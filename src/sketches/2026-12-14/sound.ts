import { SCALE } from "./game";

/** C4–B4, equal temperament. */
const FREQ = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88];

const STEP = 0.38;

let ctx: AudioContext | null = null;
let token = 0;

function audio(): AudioContext | null {
	if (typeof window === "undefined") return null;
	const Context = window.AudioContext;
	if (!Context) return null;
	if (!ctx) ctx = new Context();
	if (ctx.state === "suspended") void ctx.resume();
	return ctx;
}

function pluck(
	context: AudioContext,
	pitch: number,
	time: number,
	duration: number,
	amount: number,
) {
	const frequency = FREQ[pitch] ?? 440;
	const filter = context.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.setValueAtTime(2200, time);
	filter.frequency.exponentialRampToValueAtTime(880, time + duration);

	const master = context.createGain();
	master.gain.setValueAtTime(0.0001, time);
	master.gain.exponentialRampToValueAtTime(amount, time + 0.018);
	master.gain.exponentialRampToValueAtTime(0.0001, time + duration);

	filter.connect(master);
	master.connect(context.destination);

	const partials: [OscillatorType, number, number][] = [
		["triangle", 1, 0.78],
		["sine", 2, 0.16],
		["sine", 3, 0.05],
	];
	for (const [type, multiple, amp] of partials) {
		const osc = context.createOscillator();
		const gain = context.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(frequency * multiple, time);
		gain.gain.value = amp;
		osc.connect(gain);
		gain.connect(filter);
		osc.start(time);
		osc.stop(time + duration + 0.03);
	}
}

export function playPitch(pitch: number) {
	const context = audio();
	if (!context || pitch < 0 || pitch >= SCALE.length) return;
	pluck(context, pitch, context.currentTime, 0.42, 0.2);
}

export function playPhrase(notes: number[], onStep?: (index: number) => void) {
	const context = audio();
	const id = ++token;
	if (!context || notes.length === 0) {
		onStep?.(0);
		return Promise.resolve();
	}
	const start = context.currentTime + 0.04;
	notes.forEach((pitch, index) => {
		pluck(context, pitch, start + index * STEP, 0.5, 0.2);
	});
	notes.forEach((_, index) => {
		window.setTimeout(
			() => {
				if (id === token) onStep?.(index);
			},
			(0.04 + index * STEP) * 1000,
		);
	});
	return new Promise<void>((resolve) => {
		window.setTimeout(() => resolve(), (0.06 + notes.length * STEP) * 1000);
	});
}

export function pause(ms: number) {
	return new Promise((resolve) => window.setTimeout(resolve, ms));
}
