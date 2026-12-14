export const SCALE = ["C", "D", "E", "F", "G", "A", "B"] as const;
export const LENGTH = 5;
export const TRIES = 6;

export type Mark = "exact" | "present" | "absent";
export type Status = "playing" | "won" | "lost";
export type Mode = "today" | "practice";

export type Game = {
	mode: Mode;
	day: string;
	answer: number[];
	guesses: number[][];
	status: Status;
};

const DAILY_KEY = "motif-daily";
const PRACTICE_KEY = "motif-practice";
const MODE_KEY = "motif-mode";

/** Exact hits consume a pitch first; leftovers can still be marked present. */
export function score(guess: number[], answer: number[]): Mark[] {
	const marks: Mark[] = Array.from({ length: guess.length }, () => "absent");
	const left = new Map<number, number>();
	for (const pitch of answer) left.set(pitch, (left.get(pitch) ?? 0) + 1);

	guess.forEach((pitch, index) => {
		if (pitch !== answer[index]) return;
		marks[index] = "exact";
		left.set(pitch, (left.get(pitch) ?? 0) - 1);
	});

	guess.forEach((pitch, index) => {
		if (marks[index] === "exact") return;
		const count = left.get(pitch) ?? 0;
		if (count <= 0) return;
		marks[index] = "present";
		left.set(pitch, count - 1);
	});

	return marks;
}

export function statusOf(guesses: number[][], answer: number[]): Status {
	const won = guesses.some((guess) => score(guess, answer).every((mark) => mark === "exact"));
	if (won) return "won";
	if (guesses.length >= TRIES) return "lost";
	return "playing";
}

export function spell(notes: number[]) {
	return notes.map((pitch) => SCALE[pitch] ?? "?").join(" · ");
}

export function describeGuess(guess: number[], answer: number[]) {
	return score(guess, answer)
		.map((mark, index) => {
			const name = SCALE[guess[index]!] ?? "?";
			if (mark === "exact") return `${name} in place`;
			if (mark === "present") return `${name} elsewhere`;
			return `${name} absent`;
		})
		.join(", ");
}

export function tallyLine(guess: number[], answer: number[]) {
	const marks = score(guess, answer);
	const exact = marks.filter((mark) => mark === "exact").length;
	const present = marks.filter((mark) => mark === "present").length;
	if (exact === 0 && present === 0) return "None of those.";
	const parts: string[] = [];
	if (exact) parts.push(`${exact} in place`);
	if (present) parts.push(`${present} elsewhere`);
	return parts.join(" · ");
}

export function mulberry32(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

export function hashDay(day: string) {
	let hash = 2166136261;
	for (let index = 0; index < day.length; index++) {
		hash ^= day.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return hash >>> 0;
}

/** A short singable walk on the C-major scale, not a random spray of pitches. */
export function motifFrom(rng: () => number): number[] {
	for (let attempt = 0; attempt < 16; attempt++) {
		let cursor = 1 + Math.floor(rng() * 5);
		const notes = [cursor];
		for (let index = 1; index < LENGTH; index++) {
			if (rng() < 0.16) {
				notes.push(cursor);
				continue;
			}
			const direction = rng() < 0.5 ? -1 : 1;
			const leap = rng() < 0.75 ? 1 : 2;
			let next = cursor + direction * leap;
			if (next < 0 || next > 6) next = cursor - direction * leap;
			if (next < 0 || next > 6) next = Math.min(6, Math.max(0, cursor + direction));
			cursor = next;
			notes.push(cursor);
		}
		const span = Math.max(...notes) - Math.min(...notes);
		if (new Set(notes).size >= 3 && span >= 2) return notes;
	}
	return [0, 2, 4, 2, 0];
}

export function todayStamp(now = new Date()) {
	const month = String(now.getMonth() + 1).padStart(2, "0");
	const day = String(now.getDate()).padStart(2, "0");
	return `${now.getFullYear()}-${month}-${day}`;
}

function isPitch(value: unknown): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 6;
}

function isPhrase(value: unknown): value is number[] {
	return Array.isArray(value) && value.length === LENGTH && value.every(isPitch);
}

function readGuesses(value: unknown) {
	if (!Array.isArray(value)) return [];
	return value.filter(isPhrase).slice(0, TRIES);
}

function freshDaily(day: string): Game {
	return {
		mode: "today",
		day,
		answer: motifFrom(mulberry32(hashDay(day))),
		guesses: [],
		status: "playing",
	};
}

export function loadDaily(): Game {
	const day = todayStamp();
	if (typeof localStorage === "undefined") return freshDaily(day);
	try {
		const raw = localStorage.getItem(DAILY_KEY);
		if (raw) {
			const saved = JSON.parse(raw) as { day?: unknown; answer?: unknown; guesses?: unknown };
			if (saved.day === day && isPhrase(saved.answer)) {
				const guesses = readGuesses(saved.guesses);
				return {
					mode: "today",
					day,
					answer: saved.answer,
					guesses,
					status: statusOf(guesses, saved.answer),
				};
			}
		}
	} catch {
		/* start a fresh daily */
	}
	const game = freshDaily(day);
	saveDaily(game);
	return game;
}

export function saveDaily(game: Game) {
	if (typeof localStorage === "undefined") return;
	const payload = { day: game.day, answer: game.answer, guesses: game.guesses };
	localStorage.setItem(DAILY_KEY, JSON.stringify(payload));
}

export function freshPractice(day: string): Game {
	const seed = (Math.random() * 0x100000000) >>> 0;
	return {
		mode: "practice",
		day,
		answer: motifFrom(mulberry32(seed)),
		guesses: [],
		status: "playing",
	};
}

function readPractice(): Game | null {
	const raw = sessionStorage.getItem(PRACTICE_KEY);
	if (!raw) return null;
	const saved = JSON.parse(raw) as { day?: unknown; answer?: unknown; guesses?: unknown };
	if (!isPhrase(saved.answer)) return null;
	const guesses = readGuesses(saved.guesses);
	return {
		mode: "practice",
		day: typeof saved.day === "string" ? saved.day : todayStamp(),
		answer: saved.answer,
		guesses,
		status: statusOf(guesses, saved.answer),
	};
}

export function loadInitial(): Game {
	if (typeof sessionStorage !== "undefined") {
		try {
			if (sessionStorage.getItem(MODE_KEY) === "practice") {
				const practice = readPractice();
				if (practice) return practice;
			}
		} catch {
			/* fall through to the daily */
		}
	}
	return loadDaily();
}

export function remember(game: Game) {
	if (typeof sessionStorage === "undefined") return;
	sessionStorage.setItem(MODE_KEY, game.mode);
	if (game.mode === "today") {
		saveDaily(game);
		return;
	}
	const payload = { day: game.day, answer: game.answer, guesses: game.guesses };
	sessionStorage.setItem(PRACTICE_KEY, JSON.stringify(payload));
}

export function bestMarks(guesses: number[][], answer: number[]) {
	const rank: Record<Mark, number> = { absent: 0, present: 1, exact: 2 };
	const best = new Map<number, Mark>();
	for (const guess of guesses) {
		score(guess, answer).forEach((mark, index) => {
			const pitch = guess[index];
			if (pitch === undefined) return;
			const previous = best.get(pitch);
			if (!previous || rank[mark] > rank[previous]) best.set(pitch, mark);
		});
	}
	return best;
}
