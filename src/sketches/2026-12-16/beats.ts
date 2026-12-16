export type Cut =
	| "up"
	| "down"
	| "left"
	| "right"
	| "upLeft"
	| "upRight"
	| "downLeft"
	| "downRight"
	| "any";

export type Hand = "left" | "right";

export type Note = {
	time: number;
	lane: number;
	row: number;
	hand: Hand;
	cut: Cut;
};

export type Chart = {
	bpm: number;
	notes: Note[];
};

type Onset = { time: number; flux: number };

const FFT = 512;
const HOP = 256;
const TARGET_RATE = 11025;

function percentile(sorted: number[], p: number): number {
	if (!sorted.length) return 0;
	const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
	return sorted[index] ?? 0;
}

function fft(re: Float32Array, im: Float32Array) {
	const n = re.length;
	for (let i = 1, j = 0; i < n; i++) {
		let bit = n >> 1;
		for (; j & bit; bit >>= 1) j ^= bit;
		j ^= bit;
		if (i < j) {
			const swapRe = re[i] ?? 0;
			re[i] = re[j] ?? 0;
			re[j] = swapRe;
			const swapIm = im[i] ?? 0;
			im[i] = im[j] ?? 0;
			im[j] = swapIm;
		}
	}
	for (let len = 2; len <= n; len <<= 1) {
		const ang = (-2 * Math.PI) / len;
		const wlenRe = Math.cos(ang);
		const wlenIm = Math.sin(ang);
		for (let i = 0; i < n; i += len) {
			let wRe = 1;
			let wIm = 0;
			const half = len >> 1;
			for (let k = 0; k < half; k++) {
				const evenRe = re[i + k] ?? 0;
				const evenIm = im[i + k] ?? 0;
				const oddRe = re[i + k + half] ?? 0;
				const oddIm = im[i + k + half] ?? 0;
				const vRe = oddRe * wRe - oddIm * wIm;
				const vIm = oddRe * wIm + oddIm * wRe;
				re[i + k] = evenRe + vRe;
				im[i + k] = evenIm + vIm;
				re[i + k + half] = evenRe - vRe;
				im[i + k + half] = evenIm - vIm;
				const nextRe = wRe * wlenRe - wIm * wlenIm;
				wIm = wRe * wlenIm + wIm * wlenRe;
				wRe = nextRe;
			}
		}
	}
}

function mono(buffer: AudioBuffer): Float32Array {
	const left = buffer.getChannelData(0);
	const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
	const step = buffer.sampleRate / TARGET_RATE;
	const length = Math.max(0, Math.floor(left.length / step));
	const data = new Float32Array(length);
	let prev = 0;
	let high = 0;
	for (let i = 0; i < length; i++) {
		const x = i * step;
		const i0 = Math.floor(x);
		const i1 = Math.min(left.length - 1, i0 + 1);
		const blend = x - i0;
		const s0 = 0.5 * ((left[i0] ?? 0) + (right[i0] ?? 0));
		const s1 = 0.5 * ((left[i1] ?? 0) + (right[i1] ?? 0));
		const sample = s0 + (s1 - s0) * blend;
		high = 0.995 * (high + sample - prev);
		prev = sample;
		data[i] = high;
	}
	return data;
}

async function fluxOf(
	data: Float32Array,
	onStatus: (status: string) => void,
): Promise<Float32Array> {
	const frames = Math.max(0, Math.floor((data.length - FFT) / HOP));
	const flux = new Float32Array(frames);
	const re = new Float32Array(FFT);
	const im = new Float32Array(FFT);
	const prev = new Float32Array(FFT / 2);
	const hann = new Float32Array(FFT);
	for (let i = 0; i < FFT; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT - 1)));

	for (let frame = 0; frame < frames; frame++) {
		const offset = frame * HOP;
		re.fill(0);
		im.fill(0);
		for (let i = 0; i < FFT; i++) re[i] = (data[offset + i] ?? 0) * (hann[i] ?? 0);
		fft(re, im);
		let energy = 0;
		for (let bin = 1; bin < FFT / 2; bin++) {
			const mag = Math.hypot(re[bin] ?? 0, im[bin] ?? 0);
			const diff = mag - (prev[bin] ?? 0);
			if (diff > 0) {
				const weight = bin < 8 ? 3 : bin < 20 ? 1.35 : bin < 64 ? 0.4 : 0.12;
				energy += diff * weight;
			}
			prev[bin] = mag;
		}
		flux[frame] = energy;
		if (frame > 0 && frame % 1800 === 0) {
			onStatus("Reading the beat…");
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
	}
	return flux;
}

function onsetsFrom(flux: Float32Array): Onset[] {
	const hopSec = HOP / TARGET_RATE;
	const copy = Array.from(flux).sort((a, b) => a - b);
	const floor = percentile(copy, 0.62);
	const win = Math.max(3, Math.round(0.32 / hopSec));
	const onsets: Onset[] = [];
	let last = -1;
	for (let i = 2; i < flux.length - 2; i++) {
		const value = flux[i] ?? 0;
		if (value < (flux[i - 1] ?? 0) || value < (flux[i + 1] ?? 0)) continue;
		let mean = 0;
		let count = 0;
		const from = Math.max(0, i - win);
		const to = Math.min(flux.length - 1, i + win);
		for (let j = from; j <= to; j++) {
			mean += flux[j] ?? 0;
			count++;
		}
		mean /= count || 1;
		if (value < mean * 1.45 || value < floor) continue;
		const time = (i * HOP) / TARGET_RATE;
		if (time - last < 0.14) continue;
		onsets.push({ time, flux: value });
		last = time;
	}
	return onsets;
}

function tempo(onsets: Onset[]): number {
	const bin = 0.005;
	const hist = new Map<number, number>();
	const add = (dt: number, weight: number) => {
		if (dt < 0.28 || dt > 1.05) return;
		const key = Math.round(dt / bin) * bin;
		hist.set(key, (hist.get(key) ?? 0) + weight);
	};
	for (let i = 1; i < onsets.length; i++) {
		const current = onsets[i];
		const previous = onsets[i - 1];
		if (!current || !previous) continue;
		add(current.time - previous.time, current.flux);
	}
	for (let i = 2; i < onsets.length; i++) {
		const current = onsets[i];
		const previous = onsets[i - 2];
		if (!current || !previous) continue;
		add(current.time - previous.time, current.flux * 0.7);
	}
	let period = 0.5;
	let best = -1;
	for (const [key, value] of hist) {
		if (value > best) {
			best = value;
			period = key;
		}
	}
	let bpm = 60 / period;
	while (bpm < 92) bpm *= 2;
	while (bpm > 168) bpm /= 2;
	return Math.round(bpm);
}

function nearby(onsets: Onset[], time: number, radius: number): number {
	let total = 0;
	for (let i = 0; i < onsets.length; i++) {
		const onset = onsets[i];
		if (!onset) continue;
		if (onset.time < time - radius) continue;
		if (onset.time > time + radius) break;
		const closeness = 1 - Math.abs(onset.time - time) / radius;
		total += onset.flux * closeness;
	}
	return total;
}

const CUTS: Cut[] = ["down", "up", "downRight", "upLeft", "down", "up", "downLeft", "upRight"];
const LEFT_LANES = [0, 1, 0, 1, 1, 0];
const RIGHT_LANES = [3, 2, 3, 2, 2, 3];
const ROWS = [1, 1, 2, 1, 0, 1];

function buildNotes(onsets: Onset[], bpm: number): Note[] {
	const period = 60 / bpm;
	let offset = onsets[0]?.time ?? 0;
	let best = -1;
	for (let step = 0; step < 48; step++) {
		const candidate = (period * step) / 48;
		let score = 0;
		for (const onset of onsets) {
			const beat = Math.round((onset.time - candidate) / period);
			const error = Math.abs(onset.time - (candidate + beat * period));
			if (error < 0.07) score += onset.flux * (1 - error / 0.07);
		}
		if (score > best) {
			best = score;
			offset = candidate;
		}
	}

	const strengths: number[] = [];
	const times: number[] = [];
	const end = onsets[onsets.length - 1]?.time ?? 0;
	for (let time = offset; time < end - 0.12; time += period) {
		if (time < 0.35) continue;
		const strength = nearby(onsets, time, 0.08);
		times.push(time);
		strengths.push(strength);
	}
	const sorted = [...strengths].filter((value) => value > 0).sort((a, b) => a - b);
	const gate = percentile(sorted, 0.42);
	const strong = percentile(sorted, 0.78);

	const notes: Note[] = [];
	let hand: Hand = "right";
	let leftCount = 0;
	let rightCount = 0;
	const place = (time: number, which: Hand, salt: number) => {
		const count = which === "left" ? leftCount++ : rightCount++;
		const lanes = which === "left" ? LEFT_LANES : RIGHT_LANES;
		notes.push({
			time,
			hand: which,
			lane: lanes[(count + salt) % lanes.length] ?? (which === "left" ? 0 : 3),
			row: ROWS[(count + salt) % ROWS.length] ?? 1,
			cut: count % 6 === 5 ? "any" : (CUTS[(count + salt) % CUTS.length] ?? "down"),
		});
	};

	times.forEach((time, index) => {
		const strength = strengths[index] ?? 0;
		if (strength < gate) return;
		hand = hand === "left" ? "right" : "left";
		place(time, hand, 0);
		if (strength >= strong) place(time, hand === "left" ? "right" : "left", 2);
	});
	notes.sort((a, b) => a.time - b.time || a.lane - b.lane);
	return notes;
}

export async function chartFrom(
	buffer: AudioBuffer,
	onStatus: (status: string) => void,
): Promise<Chart> {
	onStatus("Reading the beat…");
	const data = mono(buffer);
	const flux = await fluxOf(data, onStatus);
	const onsets = onsetsFrom(flux);
	if (onsets.length < 8) throw new Error("Couldn't find a beat in that audio.");
	const bpm = tempo(onsets);
	const notes = buildNotes(onsets, bpm);
	if (notes.length < 8) throw new Error("Couldn't find a beat in that audio.");
	return { bpm, notes };
}
