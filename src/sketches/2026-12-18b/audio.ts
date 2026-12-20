export class Sfx {
	private ctx: AudioContext | null = null;
	private noise: AudioBuffer | null = null;

	unlock() {
		if (typeof window === "undefined") return;
		const Ctx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!Ctx) return;
		this.ctx ??= new Ctx();
		void this.ctx.resume();
		if (!this.noise && this.ctx) {
			const buffer = this.ctx.createBuffer(
				1,
				Math.floor(this.ctx.sampleRate * 0.5),
				this.ctx.sampleRate,
			);
			const data = buffer.getChannelData(0);
			for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
			this.noise = buffer;
		}
	}

	shot() {
		this.tone(190, 0.07, "square", 0.035, 900, 0.07);
	}

	botShot() {
		this.tone(140, 0.06, "square", 0.02, 700, 0.04);
	}

	crack() {
		this.tone(90, 0.09, "triangle", 0.03, 400, 0.08);
	}

	chip() {
		this.tone(320, 0.04, "square", 0.015, 1400, 0.03);
	}

	hit() {
		this.tone(240, 0.05, "square", 0.02, 1800, 0.025);
	}

	hurt() {
		this.tone(70, 0.16, "sawtooth", 0.04, 180, 0.05);
	}

	beep(freq: number) {
		this.tone(freq, 0.08, "square", 0.03, 0, 0);
	}

	round(win: boolean) {
		this.tone(win ? 520 : 180, 0.18, "triangle", 0.04, 0, 0);
		setTimeout(() => this.tone(win ? 680 : 120, 0.22, "triangle", 0.035, 0, 0), 90);
	}

	boom() {
		this.tone(55, 0.55, "sawtooth", 0.06, 120, 0.2);
	}

	private tone(
		freq: number,
		dur: number,
		type: OscillatorType,
		gain: number,
		noiseFreq: number,
		noiseGain: number,
	) {
		const ctx = this.ctx;
		if (!ctx) return;
		try {
			const t = ctx.currentTime;
			const out = ctx.createGain();
			out.gain.setValueAtTime(gain, t);
			out.gain.exponentialRampToValueAtTime(0.001, t + dur);
			out.connect(ctx.destination);
			if (freq > 0) {
				const osc = ctx.createOscillator();
				osc.type = type;
				osc.frequency.setValueAtTime(freq, t);
				osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.45), t + dur);
				osc.connect(out);
				osc.start(t);
				osc.stop(t + dur + 0.02);
			}
			if (noiseGain > 0 && this.noise && noiseFreq > 0) {
				const src = ctx.createBufferSource();
				src.buffer = this.noise;
				const filter = ctx.createBiquadFilter();
				filter.type = "bandpass";
				filter.frequency.value = noiseFreq;
				filter.Q.value = 0.7;
				const ng = ctx.createGain();
				ng.gain.setValueAtTime(noiseGain, t);
				ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
				src.connect(filter);
				filter.connect(ng);
				ng.connect(ctx.destination);
				src.start(t);
				src.stop(t + dur + 0.02);
			}
		} catch {
			/* audio devices can reject a schedule after a lock-screen suspend */
		}
	}
}
