let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function audio() {
	if (!ctx) {
		ctx = new AudioContext();
		master = ctx.createGain();
		master.gain.value = 0.22;
		master.connect(ctx.destination);
	}
	if (ctx.state === "suspended") void ctx.resume();
	return { ctx, master: master! };
}

export function unlockAudio() {
	audio();
}

function envGain(duration: number, peak: number) {
	const { ctx, master } = audio();
	const g = ctx.createGain();
	g.gain.setValueAtTime(0.0001, ctx.currentTime);
	g.gain.exponentialRampToValueAtTime(peak, ctx.currentTime + 0.012);
	g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
	g.connect(master);
	return g;
}

function noiseBuffer(seconds: number) {
	const { ctx } = audio();
	const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
	return buffer;
}

export function playCannon() {
	const { ctx } = audio();
	const g = envGain(0.28, 0.9);
	const osc = ctx.createOscillator();
	osc.type = "triangle";
	osc.frequency.setValueAtTime(140, ctx.currentTime);
	osc.frequency.exponentialRampToValueAtTime(48, ctx.currentTime + 0.22);
	osc.connect(g);
	osc.start();
	osc.stop(ctx.currentTime + 0.28);

	const n = ctx.createBufferSource();
	n.buffer = noiseBuffer(0.18);
	const ng = envGain(0.16, 0.45);
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.value = 900;
	n.connect(filter);
	filter.connect(ng);
	n.start();
}

export function playExplosion(big = false) {
	const { ctx } = audio();
	const n = ctx.createBufferSource();
	n.buffer = noiseBuffer(big ? 0.55 : 0.32);
	const g = envGain(big ? 0.55 : 0.32, big ? 1 : 0.7);
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.frequency.setValueAtTime(big ? 700 : 1100, ctx.currentTime);
	filter.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + (big ? 0.5 : 0.28));
	n.connect(filter);
	filter.connect(g);
	n.start();
}

export function playHit() {
	const { ctx } = audio();
	const osc = ctx.createOscillator();
	osc.type = "square";
	osc.frequency.setValueAtTime(420, ctx.currentTime);
	osc.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 0.08);
	const g = envGain(0.09, 0.25);
	osc.connect(g);
	osc.start();
	osc.stop(ctx.currentTime + 0.09);
}

export function playSelect() {
	const { ctx } = audio();
	const osc = ctx.createOscillator();
	osc.type = "sine";
	osc.frequency.value = 620;
	const g = envGain(0.06, 0.12);
	osc.connect(g);
	osc.start();
	osc.stop(ctx.currentTime + 0.06);
}
