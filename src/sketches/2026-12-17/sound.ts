export type SfxKind = "bell" | "punch" | "whiff" | "block" | "hurt" | "ko";

export type Booth = {
	resume: () => Promise<void>;
	play: (kind: SfxKind, power?: number) => void;
	close: () => void;
};

export function createBooth(): Booth {
	const ctx = new AudioContext();
	const master = ctx.createGain();
	master.gain.value = 0.85;
	master.connect(ctx.destination);

	function tone(
		type: OscillatorType,
		from: number,
		to: number,
		dur: number,
		gain: number,
		when = 0,
	) {
		const t = ctx.currentTime + when;
		const osc = ctx.createOscillator();
		const amp = ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(from, t);
		osc.frequency.exponentialRampToValueAtTime(Math.max(36, to), t + dur);
		amp.gain.setValueAtTime(0.0001, t);
		amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
		amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		osc.connect(amp);
		amp.connect(master);
		osc.start(t);
		osc.stop(t + dur + 0.02);
	}

	function noise(dur: number, gain: number, cutoff: number, when = 0) {
		const t = ctx.currentTime + when;
		const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
		const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		const src = ctx.createBufferSource();
		src.buffer = buffer;
		const filter = ctx.createBiquadFilter();
		filter.type = "lowpass";
		filter.frequency.setValueAtTime(cutoff, t);
		filter.frequency.exponentialRampToValueAtTime(140, t + dur);
		const amp = ctx.createGain();
		amp.gain.setValueAtTime(gain, t);
		amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		src.connect(filter);
		filter.connect(amp);
		amp.connect(master);
		src.start(t);
		src.stop(t + dur + 0.02);
	}

	function bell(when = 0) {
		tone("triangle", 880, 740, 0.42, 0.16, when);
		tone("triangle", 1320, 1100, 0.5, 0.07, when + 0.01);
		tone("triangle", 880, 700, 0.55, 0.18, when + 0.24);
		tone("triangle", 1760, 1400, 0.4, 0.05, when + 0.25);
	}

	return {
		resume: () => ctx.resume(),
		play(kind, power = 0.5) {
			if (ctx.state === "closed") return;
			if (ctx.state === "suspended") void ctx.resume();
			const p = Math.min(1, Math.max(0, power));
			if (kind === "bell") bell();
			else if (kind === "punch") {
				tone("sine", 150 + p * 70, 46, 0.16, 0.32 + p * 0.08);
				noise(0.1, 0.18 + p * 0.12, 980);
			} else if (kind === "whiff") {
				noise(0.08, 0.05, 1400);
			} else if (kind === "block") {
				tone("square", 640, 180, 0.07, 0.06);
				noise(0.06, 0.14, 2200);
			} else if (kind === "hurt") {
				tone("sine", 96, 38, 0.24, 0.36);
				noise(0.16, 0.22, 420);
			} else if (kind === "ko") {
				tone("sine", 70, 32, 0.6, 0.3);
				bell(0.05);
			}
		},
		close() {
			void ctx.close();
		},
	};
}
