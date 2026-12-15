/** Wrist must sit below this fraction of the frame (0 is the top). */
export const HOLSTER_Y = 0.62;
/** How far the wrist must rise above its holstered spot to count as a draw. */
export const RISE = 0.16;
export const HOLD_MS = 520;
export const RESULT_MS = 2100;
export const TIE_MS = 50;
const WAIT_MIN = 1200;
const WAIT_SPAN = 2200;
const FIRE_STREAK = 2;
const FOUL_STREAK = 4;

export type Phase = "seek" | "holster" | "wait" | "draw" | "result";
export type Outcome = "you" | "them" | "foul" | "even";

export type Sample = {
	seen: boolean;
	/** Wrist vertical position. 0 is the top of the camera frame. */
	y: number;
	gun: boolean;
};

export type Duel = {
	phase: Phase;
	you: number;
	them: number;
	outcome: Outcome | null;
	holsterY: number;
	holdSince: number | null;
	/** During the wait, the scheduled call. After DRAW, the moment it was called. */
	callAt: number;
	youAt: number | null;
	themAt: number;
	themDelay: number;
	resultUntil: number;
	gunStreak: number;
};

export function createDuel(): Duel {
	return {
		phase: "seek",
		you: 0,
		them: 0,
		outcome: null,
		holsterY: 0.8,
		holdSince: null,
		callAt: 0,
		youAt: null,
		themAt: 0,
		themDelay: 480,
		resultUntil: 0,
		gunStreak: 0,
	};
}

export function isLow(y: number): boolean {
	return y > HOLSTER_Y;
}

/** Mostly beatable, sometimes a crack shot, sometimes slow. */
export function reactionMs(rand: () => number): number {
	const roll = rand();
	if (roll < 0.12) return 300 + rand() * 60;
	if (roll < 0.3) return 720 + rand() * 180;
	return 440 + rand() * 170;
}

/** Gun pose held for `need` frames, with the wrist clearly above the holster. */
function drawn(d: Duel, sample: Sample, need: number): boolean {
	if (!sample.seen || d.gunStreak < need) return false;
	const line = Math.min(HOLSTER_Y - 0.02, d.holsterY - RISE);
	return sample.y < line;
}

function finish(d: Duel, outcome: Outcome, now: number): Duel {
	return {
		...d,
		phase: "result",
		outcome,
		resultUntil: now + RESULT_MS,
		you: d.you + (outcome === "you" ? 1 : 0),
		them: d.them + (outcome === "them" || outcome === "foul" ? 1 : 0),
	};
}

function resolve(d: Duel, now: number): Duel {
	const you = d.youAt;
	const them = d.themAt;
	if (you != null && you <= them - TIE_MS) return finish(d, "you", now);
	if (you != null && Math.abs(you - them) <= TIE_MS) return finish(d, "even", now);
	if (you != null && you > them + TIE_MS) return finish(d, "them", now);
	if (you == null && now >= them + TIE_MS) return finish(d, "them", now);
	return d;
}

export function step(
	duel: Duel,
	sample: Sample,
	now: number,
	rand: () => number = Math.random,
): Duel {
	const gunStreak = sample.seen && sample.gun ? duel.gunStreak + 1 : 0;
	let d: Duel = { ...duel, gunStreak };

	if (d.phase === "seek") {
		if (!sample.seen) return d;
		return { ...d, phase: "holster", holdSince: null, outcome: null };
	}

	if (d.phase === "holster") {
		if (!sample.seen) return { ...d, phase: "seek", holdSince: null };
		const fist = isLow(sample.y) && gunStreak < FIRE_STREAK;
		if (!fist) return { ...d, holdSince: null };
		const since = d.holdSince ?? now;
		if (now - since < HOLD_MS) return { ...d, holdSince: since };
		return {
			...d,
			phase: "wait",
			holsterY: sample.y,
			holdSince: null,
			callAt: now + WAIT_MIN + rand() * WAIT_SPAN,
			youAt: null,
			themAt: 0,
			outcome: null,
		};
	}

	if (d.phase === "wait") {
		if (drawn(d, sample, FOUL_STREAK)) {
			return finish({ ...d, youAt: now }, "foul", now);
		}
		if (now < d.callAt) return d;
		const delay = reactionMs(rand);
		d = {
			...d,
			phase: "draw",
			callAt: now,
			themDelay: delay,
			themAt: now + delay,
			youAt: drawn(d, sample, FIRE_STREAK) ? now : null,
		};
		return resolve(d, now);
	}

	if (d.phase === "draw") {
		if (d.youAt == null && drawn(d, sample, FIRE_STREAK)) d = { ...d, youAt: now };
		return resolve(d, now);
	}

	if (d.youAt == null && drawn(d, sample, FIRE_STREAK)) d = { ...d, youAt: now };
	if (now < d.resultUntil) return d;
	return {
		...d,
		phase: sample.seen ? "holster" : "seek",
		holdSince: null,
		outcome: null,
		youAt: null,
		themAt: 0,
		callAt: 0,
	};
}

export function holdAmount(duel: Duel, now: number): number {
	if (duel.phase !== "holster" || duel.holdSince == null) return 0;
	return Math.min(1, (now - duel.holdSince) / HOLD_MS);
}

export function hint(duel: Duel, sample: Sample): string {
	if (duel.phase === "seek") return "Show one hand to the camera.";
	if (duel.phase === "holster") {
		if (!sample.seen) return "Show one hand to the camera.";
		if (!isLow(sample.y)) return "Drop a fist below the holster line.";
		if (duel.gunStreak >= FIRE_STREAK) return "Curl your fingers. A point is a shot.";
		return "Hold the fist there.";
	}
	if (duel.phase === "wait") return "Wait for the call. Keep the fist low.";
	if (duel.phase === "draw") return "Lift your hand and point a finger gun.";
	if (duel.outcome === "foul") return "That was before the call.";
	if (duel.outcome === "even") return "Same breath. Holster to go again.";
	if (duel.outcome === "you" && duel.youAt != null && duel.themAt > 0) {
		return `Faster by ${Math.max(0, duel.themAt - duel.youAt)} ms. Holster to go again.`;
	}
	if (duel.outcome === "them" && duel.youAt != null && duel.themAt > 0) {
		return `Slower by ${Math.max(0, duel.youAt - duel.themAt)} ms. Holster to go again.`;
	}
	if (duel.outcome === "them") return "The shot is a finger gun. They fired first.";
	return "Holster to go again.";
}

export function banner(duel: Duel): string {
	if (duel.phase === "draw") return "DRAW";
	if (duel.outcome === "you") return "YOU";
	if (duel.outcome === "them") return "THEM";
	if (duel.outcome === "foul") return "FOUL";
	if (duel.outcome === "even") return "EVEN";
	return "";
}
