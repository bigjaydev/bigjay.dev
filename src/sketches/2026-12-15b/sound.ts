export type Booth = {
	unlock: () => void;
	ready: () => void;
	draw: () => void;
	shot: (pan: number) => void;
	foul: () => void;
	close: () => void;
};

export function createBooth(): Booth {
	let ctx: AudioContext | null = null;

	const ac = (): AudioContext | null => {
		try {
			if (!ctx) ctx = new AudioContext();
			if (ctx.state === "suspended") void ctx.resume();
			return ctx;
		} catch {
			return null;
		}
	};

	const tone = (
		c: AudioContext,
		when: number,
		freq: number,
		dur: number,
		gain: number,
		type: OscillatorType,
		pan: number,
	) => {
		const osc = c.createOscillator();
		const amp = c.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(freq, when);
		amp.gain.setValueAtTime(gain, when);
		amp.gain.exponentialRampToValueAtTime(0.001, when + dur);
		osc.connect(amp);
		const dest = panNode(c, pan);
		amp.connect(dest);
		dest.connect(c.destination);
		osc.start(when);
		osc.stop(when + dur + 0.02);
	};

	return {
		unlock() {
			ac();
		},
		ready() {
			const c = ac();
			if (!c) return;
			tone(c, c.currentTime, 880, 0.05, 0.04, "sine", 0);
		},
		draw() {
			const c = ac();
			if (!c) return;
			const t = c.currentTime;
			tone(c, t, 620, 0.09, 0.12, "triangle", 0);
			tone(c, t + 0.08, 466, 0.16, 0.1, "triangle", 0);
		},
		shot(pan: number) {
			const c = ac();
			if (!c) return;
			const t = c.currentTime;
			const length = Math.floor(c.sampleRate * 0.18);
			const buffer = c.createBuffer(1, length, c.sampleRate);
			const data = buffer.getChannelData(0);
			for (let i = 0; i < length; i++) {
				const env = 1 - i / length;
				data[i] = (Math.random() * 2 - 1) * env * env;
			}
			const noise = c.createBufferSource();
			noise.buffer = buffer;
			const filter = c.createBiquadFilter();
			filter.type = "lowpass";
			filter.frequency.setValueAtTime(2200, t);
			filter.frequency.exponentialRampToValueAtTime(240, t + 0.16);
			const amp = c.createGain();
			amp.gain.setValueAtTime(0.55, t);
			amp.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
			const dest = panNode(c, pan);
			noise.connect(filter);
			filter.connect(amp);
			amp.connect(dest);
			dest.connect(c.destination);
			noise.start(t);
			tone(c, t, 110, 0.12, 0.35, "sine", pan);
		},
		foul() {
			const c = ac();
			if (!c) return;
			const t = c.currentTime;
			const osc = c.createOscillator();
			const amp = c.createGain();
			osc.type = "sawtooth";
			osc.frequency.setValueAtTime(180, t);
			osc.frequency.exponentialRampToValueAtTime(70, t + 0.28);
			amp.gain.setValueAtTime(0.06, t);
			amp.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
			osc.connect(amp);
			amp.connect(c.destination);
			osc.start(t);
			osc.stop(t + 0.32);
		},
		close() {
			void ctx?.close();
			ctx = null;
		},
	};
}

function panNode(c: AudioContext, pan: number): AudioNode {
	if (typeof c.createStereoPanner !== "function") return c.createGain();
	const panner = c.createStereoPanner();
	panner.pan.value = Math.max(-1, Math.min(1, pan));
	return panner;
}
