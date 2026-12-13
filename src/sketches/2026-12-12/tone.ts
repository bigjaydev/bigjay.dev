import type { Sfx } from "./sim";

let ctx: AudioContext | null = null;

export function unlock() {
	if (typeof AudioContext === "undefined") return;
	if (!ctx) ctx = new AudioContext();
	if (ctx.state === "suspended") void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0) {
	if (!ctx || ctx.state !== "running") return;
	const t = ctx.currentTime;
	const osc = ctx.createOscillator();
	const gain = ctx.createGain();
	osc.type = type;
	osc.frequency.setValueAtTime(freq, t);
	if (slide !== 0) {
		osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
	}
	gain.gain.setValueAtTime(vol, t);
	gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
	osc.connect(gain);
	gain.connect(ctx.destination);
	osc.start(t);
	osc.stop(t + dur + 0.02);
}

function noise(dur: number, vol: number) {
	if (!ctx || ctx.state !== "running") return;
	const length = Math.floor(ctx.sampleRate * dur);
	const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
	const source = ctx.createBufferSource();
	source.buffer = buffer;
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.value = 420;
	const gain = ctx.createGain();
	gain.gain.value = vol;
	source.connect(filter);
	filter.connect(gain);
	gain.connect(ctx.destination);
	source.start();
}

function play(sfx: Sfx) {
	if (sfx === "dig") tone(160, 0.045, "square", 0.03);
	else if (sfx === "gem") {
		tone(740, 0.07, "triangle", 0.05);
		tone(1110, 0.09, "sine", 0.035);
	} else if (sfx === "push") tone(96, 0.06, "square", 0.03);
	else if (sfx === "land") tone(64, 0.09, "sine", 0.06, -20);
	else if (sfx === "boom") noise(0.18, 0.12);
	else if (sfx === "open") {
		tone(523, 0.08, "triangle", 0.05);
		tone(659, 0.1, "triangle", 0.05);
		tone(784, 0.14, "sine", 0.04);
	} else if (sfx === "die") tone(220, 0.22, "sawtooth", 0.04, -160);
	else if (sfx === "clear") {
		tone(523, 0.1, "triangle", 0.05);
		tone(659, 0.12, "triangle", 0.045);
		tone(784, 0.16, "sine", 0.04);
	}
}

export function playAll(list: Sfx[]) {
	const heard = new Set<Sfx>();
	for (const sfx of list) {
		if (heard.has(sfx)) continue;
		heard.add(sfx);
		play(sfx);
	}
}
