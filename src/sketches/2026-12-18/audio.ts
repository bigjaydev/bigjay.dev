export type Mixer = {
	arm: () => void;
	play: (kind: "shot" | "foe" | "hit" | "boom" | "hurt") => void;
	setMuted: (muted: boolean) => void;
};

export function createMixer(): Mixer {
	let ctx: AudioContext | null = null;
	let noise: AudioBuffer | null = null;
	let master: GainNode | null = null;
	let muted = false;

	function context() {
		if (!ctx) {
			const Ctx =
				window.AudioContext ||
				(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
			if (!Ctx) return null;
			ctx = new Ctx();
			master = ctx.createGain();
			master.gain.value = muted ? 0 : 0.9;
			const comp = ctx.createDynamicsCompressor();
			comp.threshold.value = -16;
			comp.knee.value = 8;
			comp.ratio.value = 6;
			comp.attack.value = 0.003;
			comp.release.value = 0.18;
			master.connect(comp);
			comp.connect(ctx.destination);
		}
		if (ctx.state === "suspended") void ctx.resume();
		if (!noise) {
			const length = Math.floor(ctx.sampleRate * 1.1);
			noise = ctx.createBuffer(1, length, ctx.sampleRate);
			const data = noise.getChannelData(0);
			for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
		}
		return ctx;
	}

	function dest() {
		return master ?? context()?.destination ?? null;
	}

	function env(audio: AudioContext, peak: number, attack: number, dur: number) {
		const amp = audio.createGain();
		const t = audio.currentTime;
		amp.gain.setValueAtTime(0.0001, t);
		amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
		amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		return amp;
	}

	function slide(
		audio: AudioContext,
		type: OscillatorType,
		from: number,
		to: number,
		dur: number,
		peak: number,
	) {
		const bus = dest();
		if (!bus) return;
		const osc = audio.createOscillator();
		const amp = env(audio, peak, 0.008, dur);
		osc.type = type;
		osc.frequency.setValueAtTime(from, audio.currentTime);
		osc.frequency.exponentialRampToValueAtTime(Math.max(28, to), audio.currentTime + dur);
		osc.connect(amp);
		amp.connect(bus);
		osc.start();
		osc.stop(audio.currentTime + dur + 0.02);
	}

	function noiseBurst(
		audio: AudioContext,
		dur: number,
		peak: number,
		from: number,
		to: number,
		type: BiquadFilterType,
	) {
		const bus = dest();
		if (!bus || !noise) return;
		const src = audio.createBufferSource();
		src.buffer = noise;
		const filter = audio.createBiquadFilter();
		filter.type = type;
		filter.Q.value = type === "lowpass" ? 0.7 : 0.8;
		filter.frequency.setValueAtTime(from, audio.currentTime);
		filter.frequency.exponentialRampToValueAtTime(Math.max(40, to), audio.currentTime + dur);
		const amp = env(audio, peak, 0.004, dur);
		src.connect(filter);
		filter.connect(amp);
		amp.connect(bus);
		src.start();
		src.stop(audio.currentTime + dur);
	}

	/** Saw sweep through a resonant filter: the arcade laser. */
	function laser(audio: AudioContext, bright: boolean) {
		const bus = dest();
		if (!bus) return;
		const dur = bright ? 0.17 : 0.22;
		const from = bright ? 1860 : 520;
		const to = bright ? 140 : 78;
		const t = audio.currentTime;
		const filter = audio.createBiquadFilter();
		filter.type = "lowpass";
		filter.Q.value = bright ? 7 : 4.5;
		filter.frequency.setValueAtTime(bright ? 3200 : 900, t);
		filter.frequency.exponentialRampToValueAtTime(bright ? 280 : 140, t + dur);
		const amp = env(audio, bright ? 0.07 : 0.055, 0.006, dur);
		filter.connect(amp);
		amp.connect(bus);

		const lead = audio.createOscillator();
		lead.type = bright ? "sawtooth" : "square";
		lead.frequency.setValueAtTime(from, t);
		lead.frequency.exponentialRampToValueAtTime(to, t + dur);
		lead.connect(filter);

		const twin = audio.createOscillator();
		twin.type = bright ? "sawtooth" : "square";
		twin.frequency.setValueAtTime(from * (bright ? 1.012 : 0.5), t);
		twin.frequency.exponentialRampToValueAtTime(to * (bright ? 1.008 : 0.5), t + dur);
		const twinAmp = audio.createGain();
		twinAmp.gain.value = bright ? 0.45 : 0.35;
		twin.connect(twinAmp);
		twinAmp.connect(filter);

		lead.start();
		twin.start();
		lead.stop(t + dur + 0.02);
		twin.stop(t + dur + 0.02);
		if (bright) noiseBurst(audio, 0.02, 0.03, 4200, 1800, "highpass");
	}

	function explosion(audio: AudioContext) {
		slide(audio, "sine", 78, 30, 0.55, 0.2);
		noiseBurst(audio, 0.62, 0.26, 2400, 70, "lowpass");
		noiseBurst(audio, 0.08, 0.14, 1800, 900, "highpass");
		noiseBurst(audio, 0.38, 0.07, 640, 180, "bandpass");
		slide(audio, "triangle", 210, 90, 0.32, 0.045);
		slide(audio, "triangle", 333, 140, 0.28, 0.03);
	}

	return {
		arm() {
			context();
		},
		setMuted(next) {
			muted = next;
			if (master) master.gain.value = next ? 0 : 0.9;
		},
		play(kind) {
			if (muted) return;
			const audio = context();
			if (!audio) return;
			if (kind === "shot") {
				laser(audio, true);
				return;
			}
			if (kind === "foe") {
				laser(audio, false);
				return;
			}
			if (kind === "hit") {
				slide(audio, "triangle", 740, 1180, 0.06, 0.04);
				return;
			}
			if (kind === "hurt") {
				slide(audio, "sine", 150, 48, 0.18, 0.1);
				noiseBurst(audio, 0.12, 0.06, 400, 120, "lowpass");
				return;
			}
			explosion(audio);
		},
	};
}
