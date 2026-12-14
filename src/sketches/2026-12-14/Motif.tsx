import { useEffect, useRef, useState } from "react";
import "./motif.css";
import {
	LENGTH,
	SCALE,
	TRIES,
	bestMarks,
	describeGuess,
	freshPractice,
	loadDaily,
	loadInitial,
	remember,
	score,
	spell,
	statusOf,
	tallyLine,
	type Game,
	type Mark,
} from "./game";
import { pause, playPhrase, playPitch } from "./sound";

const NOTE_X = [108, 164, 220, 276, 332];
const LINE_YS = [18, 30, 42, 54, 66];
const CLEF =
	"M13 11V7.5l2.2-2.21c.8-.79.95-2.05.39-3.03A2.47 2.47 0 0 0 13.45 1c-.21 0-.45.03-.64.09C11.73 1.38 11 2.38 11 3.5v3.24L7.86 9.91a5.95 5.95 0 0 0-1.25 6.43c.77 1.9 2.45 3.21 4.39 3.55v.61c0 .26-.23.5-.5.5H9v2h1.5c1.35 0 2.5-1.11 2.5-2.5V20c2.03 0 4.16-1.92 4.16-4.75c0-2.3-1.92-4.25-4.16-4.25m0-7.5c0-.23.11-.41.32-.47c.22-.06.45.03.56.23a.5.5 0 0 1-.08.61l-.8.86zm-2 8c-.97.64-1.7 1.74-1.96 2.76l1.96.52v3.05a3.86 3.86 0 0 1-2.57-2.26c-.59-1.46-.27-3.12.83-4.24L11 9.5zm2 6.5v-5.06c1.17 0 2.18 1.1 2.18 2.31C15.18 17 13.91 18 13 18";

type Kind = Mark | "draft" | "answer";
type Reveal = { row: number; count: number };
type Cue = { row: number | null; index: number };

const KEY_TO_PITCH: Record<string, number> = {
	c: 0,
	d: 1,
	e: 2,
	f: 3,
	g: 4,
	a: 5,
	b: 6,
};

/** Treble staff: E4 on the bottom line, C4 on the ledger below. */
function pitchY(pitch: number) {
	return 66 - (pitch - 2) * 6;
}

function messageFor(game: Game, answerShown: boolean) {
	const last = game.guesses[game.guesses.length - 1];
	if (!last) return "Listen, then place the five pitches.";
	if (game.status === "playing" || (game.status === "lost" && !answerShown)) {
		return tallyLine(last, game.answer);
	}
	return spell(game.answer);
}

/** Which line the staff is drawing. -1 is the revealed answer. */
function shownRow(game: Game, draft: number[], reveal: Reveal | null) {
	if (draft.length > 0) return game.guesses.length;
	if (game.guesses.length === 0) return null;
	if (game.status === "lost" && !reveal) return -1;
	return game.guesses.length - 1;
}

function staffOf(game: Game, draft: number[], reveal: Reveal | null) {
	if (draft.length > 0) {
		return {
			caption: "Your guess",
			notes: draft,
			kinds: draft.map(() => "draft" as const),
		};
	}
	const last = game.guesses[game.guesses.length - 1];
	if (last && (game.status !== "lost" || reveal)) {
		const marks = score(last, game.answer);
		const kinds = marks.map((mark, index) =>
			reveal?.row === game.guesses.length - 1 && index >= reveal.count ? ("draft" as const) : mark,
		);
		return {
			caption: game.status === "won" && !reveal ? "Heard it" : "Last guess",
			notes: last,
			kinds,
		};
	}
	if (game.status === "lost") {
		return {
			caption: "Missed it",
			notes: game.answer,
			kinds: game.answer.map(() => "answer" as const),
		};
	}
	return { caption: "Five notes", notes: [] as number[], kinds: [] as Kind[] };
}

function rowLabel(index: number, notes: number[], marks: Mark[] | null, active: boolean) {
	const attempt = `Try ${index + 1}`;
	if (marks) {
		const detail = marks
			.map((mark, noteIndex) => {
				const name = SCALE[notes[noteIndex]!] ?? "?";
				if (mark === "exact") return `${name} in place`;
				if (mark === "present") return `${name} elsewhere`;
				return `${name} absent`;
			})
			.join(", ");
		return `${attempt}: ${detail}`;
	}
	if (active) {
		const placed = notes.map((pitch) => SCALE[pitch]).join(" ");
		return placed ? `${attempt}, current: ${placed}` : `${attempt}, current`;
	}
	return `${attempt}, empty`;
}

export default function Motif() {
	const [start] = useState(() => {
		const initial = loadInitial();
		return { game: initial, answerShown: initial.status === "lost" };
	});
	const [game, setGame] = useState<Game>(start.game);
	const [answerShown, setAnswerShown] = useState(start.answerShown);
	const [draft, setDraft] = useState<number[]>([]);
	const [reveal, setReveal] = useState<Reveal | null>(null);
	const [cue, setCue] = useState<Cue | null>(null);
	const [busy, setBusy] = useState(false);
	const [hearing, setHearing] = useState<"phrase" | "guess" | null>(null);
	const [shake, setShake] = useState(false);
	const stateRef = useRef({ game, draft, busy });
	const reducedRef = useRef(false);
	stateRef.current = { game, draft, busy };

	useEffect(() => {
		reducedRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}, []);

	useEffect(() => {
		remember(game);
	}, [game]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
			const target = event.target;
			if (!(target instanceof HTMLElement)) return;
			const tag = target.tagName;
			if (tag === "INPUT" || tag === "TEXTAREA" || target.isContentEditable) return;
			if (tag === "BUTTON" && (event.key === "Enter" || event.key === " ")) return;

			const pitch = KEY_TO_PITCH[event.key.toLowerCase()];
			if (pitch !== undefined) {
				event.preventDefault();
				addPitch(pitch);
				return;
			}
			if (event.key === "Backspace") {
				event.preventDefault();
				undo();
				return;
			}
			if (event.key === "Enter") {
				event.preventDefault();
				void commit();
				return;
			}
			if (event.key.toLowerCase() === "l") {
				event.preventDefault();
				void listen();
				return;
			}
			if (event.key.toLowerCase() === "y") {
				event.preventDefault();
				void playYours();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	function addPitch(pitch: number) {
		const { game: current, busy: locked } = stateRef.current;
		if (locked) return;
		playPitch(pitch);
		if (current.status !== "playing") return;
		setDraft((notes) => (notes.length >= LENGTH ? notes : [...notes, pitch]));
	}

	function undo() {
		const { busy: locked, game: current } = stateRef.current;
		if (locked || current.status !== "playing") return;
		setDraft((notes) => notes.slice(0, -1));
	}

	async function commit() {
		const { game: current, draft: notes, busy: locked } = stateRef.current;
		if (locked || current.status !== "playing") return;
		if (notes.length < LENGTH) {
			setShake(true);
			window.setTimeout(() => setShake(false), 420);
			return;
		}
		const guesses = [...current.guesses, notes];
		const next: Game = {
			...current,
			guesses,
			status: statusOf(guesses, current.answer),
		};
		const row = guesses.length - 1;
		stateRef.current = { game: next, draft: [], busy: true };
		setReveal({ row, count: reducedRef.current ? LENGTH : 0 });
		setDraft([]);
		setGame(next);
		setBusy(true);
		setHearing("guess");
		await playPhrase(notes, (index) => {
			setCue({ row, index });
			setReveal((prev) => {
				if (!prev || prev.row !== row) return prev;
				return { row, count: Math.max(prev.count, index + 1) };
			});
		});
		setCue(null);
		if (next.status === "lost") {
			await pause(280);
			setHearing("phrase");
			setAnswerShown(true);
			setReveal(null);
			await playPhrase(next.answer, (index) => setCue({ row: -1, index }));
			setCue(null);
		} else {
			setReveal(null);
		}
		setHearing(null);
		stateRef.current = { ...stateRef.current, busy: false };
		setBusy(false);
	}

	async function listen() {
		const { game: current, busy: locked } = stateRef.current;
		if (locked) return;
		stateRef.current = { ...stateRef.current, busy: true };
		setBusy(true);
		setHearing("phrase");
		await playPhrase(current.answer);
		setHearing(null);
		setBusy(false);
	}

	async function playNotes(notes: number[], row: number) {
		if (stateRef.current.busy || notes.length === 0) return;
		stateRef.current = { ...stateRef.current, busy: true };
		setBusy(true);
		setHearing("guess");
		await playPhrase(notes, (index) => setCue({ row, index }));
		setCue(null);
		setHearing(null);
		stateRef.current = { ...stateRef.current, busy: false };
		setBusy(false);
	}

	function playYours() {
		const { game: current, draft: notes } = stateRef.current;
		if (notes.length > 0) {
			void playNotes(notes, current.guesses.length);
			return;
		}
		const last = current.guesses[current.guesses.length - 1];
		if (last) void playNotes(last, current.guesses.length - 1);
	}

	function another() {
		if (stateRef.current.busy) return;
		setDraft([]);
		setReveal(null);
		setCue(null);
		setAnswerShown(false);
		setGame(freshPractice(game.day));
	}

	function backToToday() {
		if (stateRef.current.busy) return;
		const daily = loadDaily();
		setDraft([]);
		setReveal(null);
		setCue(null);
		setAnswerShown(daily.status === "lost");
		setGame(daily);
	}

	const staff = staffOf(game, draft, reveal);
	const keys = bestMarks(game.guesses, game.answer);
	const message = messageFor(game, answerShown);
	const ended =
		game.status === "won" || (game.status === "lost" && answerShown) ? game.status : "play";
	const live =
		ended === "won"
			? `Heard it. ${message}`
			: ended === "lost"
				? `Missed it. ${message}`
				: game.guesses.length > 0
					? `${message}. ${describeGuess(game.guesses[game.guesses.length - 1]!, game.answer)}`
					: message;

	return (
		<div className="motif">
			<div className="column" data-over={ended === "play" ? "false" : "true"}>
				<div className="board">
					<header className="top">
						<div>
							<h2 className="word">Motif</h2>
							<p className="kicker">
								{game.mode === "today" ? "Today" : "Practice"} · {game.guesses.length}/{TRIES}
							</p>
						</div>
						<div className="hear">
							<button
								type="button"
								className="yours"
								onClick={playYours}
								disabled={busy || (draft.length === 0 && game.guesses.length === 0)}
								aria-keyshortcuts="Y"
								aria-label="Play your guess"
							>
								{hearing === "guess" ? "Playing" : "Yours"}
							</button>
							<button
								type="button"
								className="listen"
								onClick={() => void listen()}
								disabled={busy}
								aria-keyshortcuts="L"
							>
								{hearing === "phrase" ? "Playing" : "Listen"}
							</button>
						</div>
					</header>

					<p className="message" data-tone={ended}>
						{ended === "play" ? (
							message
						) : (
							<>
								<strong>{ended === "won" ? "Heard it" : "Missed it"}</strong>
								<span>{message}</span>
							</>
						)}
					</p>

					<div className={shake && draft.length > 0 ? "staff-wrap is-shake" : "staff-wrap"}>
						<p className="staff-caption">{staff.caption}</p>
						<Staff
							notes={staff.notes}
							kinds={staff.kinds}
							sounding={cue && cue.row === shownRow(game, draft, reveal) ? cue.index : null}
						/>
					</div>

					<ol className="grid" aria-label="Guesses">
						{Array.from({ length: TRIES }, (_, row) => {
							const guess = game.guesses[row];
							const active = game.status === "playing" && row === game.guesses.length;
							const notes = guess ?? (active ? draft : []);
							const marks = guess ? score(guess, game.answer) : null;
							return (
								<li
									key={row}
									className={shake && active ? "guess is-shake" : "guess"}
									data-active={active ? "true" : "false"}
									data-playable={notes.length > 0 ? "true" : "false"}
									data-win={
										game.status === "won" && marks?.every((mark) => mark === "exact")
											? "true"
											: "false"
									}
									aria-label={rowLabel(row, notes, marks, active)}
									onClick={() => {
										if (notes.length === 0) return;
										void playNotes(notes, guess ? row : game.guesses.length);
									}}
								>
									{Array.from({ length: LENGTH }, (_, index) => {
										const pitch = notes[index];
										const hidden = reveal?.row === row && index >= reveal.count;
										const kind: Kind | "empty" =
											pitch === undefined ? "empty" : hidden || !marks ? "draft" : marks[index]!;
										const sounding = cue?.row === row && cue.index === index;
										return (
											<span
												key={index}
												className="tile"
												data-kind={kind}
												data-sounding={sounding ? "true" : "false"}
											>
												{pitch === undefined ? "" : SCALE[pitch]}
											</span>
										);
									})}
								</li>
							);
						})}
					</ol>
				</div>

				<div className="dock">
					<ul className="legend">
						<li>
							<i data-kind="exact" /> In place
						</li>
						<li>
							<i data-kind="present" /> Elsewhere
						</li>
						<li>
							<i data-kind="absent" /> Absent
						</li>
					</ul>

					<div className="keys" role="group" aria-label="Notes">
						{SCALE.map((name, pitch) => (
							<button
								key={name}
								type="button"
								className="key"
								data-mark={keys.get(pitch) ?? "open"}
								onClick={() => addPitch(pitch)}
								aria-label={`Play ${name}`}
							>
								{name}
							</button>
						))}
					</div>

					<div className="actions">
						<button
							type="button"
							className="action"
							onClick={undo}
							disabled={busy || draft.length === 0 || game.status !== "playing"}
							aria-keyshortcuts="Backspace"
						>
							Delete
						</button>
						<button
							type="button"
							className="action"
							data-ready={draft.length === LENGTH && game.status === "playing" ? "true" : "false"}
							onClick={() => void commit()}
							disabled={busy || game.status !== "playing"}
							aria-keyshortcuts="Enter"
						>
							Guess
						</button>
					</div>

					<div className="links">
						{game.mode === "practice" ? (
							<button type="button" className="link" onClick={backToToday} disabled={busy}>
								Today
							</button>
						) : null}
						<button type="button" className="link" onClick={another} disabled={busy}>
							New phrase
						</button>
					</div>
				</div>
			</div>
			<p className="sr" aria-live="polite">
				{live}
			</p>
		</div>
	);
}

function Staff({
	notes,
	kinds,
	sounding,
}: {
	notes: number[];
	kinds: Kind[];
	sounding: number | null;
}) {
	const label =
		notes.length === 0 ? "Empty staff" : notes.map((pitch) => SCALE[pitch] ?? "?").join(" ");
	return (
		<svg className="staff" viewBox="0 0 380 108" role="img" aria-label={label}>
			<g className="clef" transform="translate(4 6) scale(2.45)">
				<path fill="currentColor" d={CLEF} />
			</g>
			{LINE_YS.map((y) => (
				<line key={y} className="staff-line" x1="72" x2="364" y1={y} y2={y} />
			))}
			{NOTE_X.map((x, index) =>
				notes[index] === undefined ? (
					<line key={x} className="slot" x1={x} x2={x} y1="54" y2="66" />
				) : null,
			)}
			{notes.map((pitch, index) => {
				const x = NOTE_X[index]!;
				const y = pitchY(pitch);
				const stemDown = pitch >= 6;
				const stemX = stemDown ? x - 6.4 : x + 6.4;
				const kind = kinds[index] ?? "draft";
				return (
					<g
						key={`${pitch}-${index}`}
						className={index === sounding ? `note note-${kind} is-on` : `note note-${kind}`}
					>
						{pitch === 0 ? <line className="ledger" x1={x - 12} x2={x + 12} y1={y} y2={y} /> : null}
						<line x1={stemX} y1={y} x2={stemX} y2={stemDown ? y + 24 : y - 24} />
						<ellipse cx={x} cy={y} rx="8" ry="5.6" transform={`rotate(-18 ${x} ${y})`} />
					</g>
				);
			})}
		</svg>
	);
}
