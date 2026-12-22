export class FuseAudio {
	ctx: AudioContext | null = null;
	master: GainNode | null = null;
	ambient: { stop: () => void } | null = null;

	unlock() {
		if (!this.ctx) {
			this.ctx = new AudioContext();
			this.master = this.ctx.createGain();
			this.master.gain.value = 0.9;
			this.master.connect(this.ctx.destination);
		}
		if (this.ctx.state === "suspended") void this.ctx.resume();
	}

	private dest() {
		return this.master ?? this.ctx?.destination;
	}

	private tone(
		freq: number,
		dur: number,
		type: OscillatorType,
		gain: number,
		slide = 0,
		delay = 0,
	) {
		if (!this.ctx || !this.dest()) return;
		const t = this.ctx.currentTime + delay;
		const osc = this.ctx.createOscillator();
		const g = this.ctx.createGain();
		osc.type = type;
		osc.frequency.setValueAtTime(freq, t);
		if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
		g.gain.setValueAtTime(0.0001, t);
		g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		osc.connect(g);
		g.connect(this.dest()!);
		osc.start(t);
		osc.stop(t + dur + 0.03);
	}

	private noise(dur: number, gain: number, hp = 400, lp = 8000) {
		if (!this.ctx || !this.dest()) return;
		const t = this.ctx.currentTime;
		const n = Math.floor(this.ctx.sampleRate * dur);
		const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
		const data = buf.getChannelData(0);
		for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
		const src = this.ctx.createBufferSource();
		src.buffer = buf;
		const high = this.ctx.createBiquadFilter();
		high.type = "highpass";
		high.frequency.value = hp;
		const low = this.ctx.createBiquadFilter();
		low.type = "lowpass";
		low.frequency.value = lp;
		const g = this.ctx.createGain();
		g.gain.setValueAtTime(gain, t);
		g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		src.connect(high);
		high.connect(low);
		low.connect(g);
		g.connect(this.dest()!);
		src.start(t);
	}

	startAmbient() {
		if (!this.ctx || this.ambient) return;
		const ctx = this.ctx;
		const oscA = ctx.createOscillator();
		const oscB = ctx.createOscillator();
		const g = ctx.createGain();
		const filter = ctx.createBiquadFilter();
		oscA.type = "sine";
		oscB.type = "triangle";
		oscA.frequency.value = 55;
		oscB.frequency.value = 82.5;
		filter.type = "lowpass";
		filter.frequency.value = 240;
		g.gain.value = 0.025;
		oscA.connect(filter);
		oscB.connect(filter);
		filter.connect(g);
		g.connect(this.dest()!);
		oscA.start();
		oscB.start();
		this.ambient = {
			stop: () => {
				oscA.stop();
				oscB.stop();
				this.ambient = null;
			},
		};
	}

	stopAmbient() {
		this.ambient?.stop();
	}

	cast(kind: string) {
		if (kind === "fire" || kind === "inferno") {
			this.noise(0.18, 0.09, 180, 2400);
			this.tone(160, 0.2, "sawtooth", 0.045, -70);
			this.tone(420, 0.12, "triangle", 0.02, 80, 0.02);
		} else if (kind === "ice" || kind === "blizzard" || kind === "glacier" || kind === "cryotoxin") {
			this.tone(980, 0.12, "triangle", 0.045, 280);
			this.tone(1480, 0.16, "sine", 0.025, -200, 0.03);
			this.noise(0.1, 0.03, 2000, 7000);
		} else if (
			kind === "lightning" ||
			kind === "storm" ||
			kind === "plasma" ||
			kind === "shock" ||
			kind === "neuroshock"
		) {
			this.tone(380, 0.07, "square", 0.03, 900);
			this.tone(1200, 0.05, "sawtooth", 0.02, -400, 0.02);
			this.noise(0.09, 0.06, 1400, 9000);
		} else if (kind === "earth" || kind === "quake" || kind === "shatter" || kind === "magma" || kind === "mire") {
			this.tone(78, 0.24, "sine", 0.09, -30);
			this.noise(0.16, 0.07, 80, 600);
			this.tone(140, 0.1, "triangle", 0.03, -40, 0.04);
		} else if (kind === "poison" || kind === "miasma" || kind === "combustion") {
			this.noise(0.26, 0.06, 300, 1800);
			this.tone(210, 0.22, "sine", 0.035, 40);
			this.tone(90, 0.18, "triangle", 0.03, -20, 0.05);
		} else if (kind === "steam") {
			this.noise(0.32, 0.08, 700, 4000);
			this.tone(520, 0.18, "sine", 0.025, -180);
		} else {
			this.tone(320, 0.1, "triangle", 0.04);
		}
	}

	hit() {
		this.tone(260, 0.07, "square", 0.035, -140);
		this.noise(0.05, 0.03, 800, 3000);
	}

	hurt() {
		this.tone(150, 0.18, "sawtooth", 0.05, -80);
		this.noise(0.1, 0.04, 200, 1200);
	}

	brk() {
		this.noise(0.12, 0.08, 220, 1800);
		this.tone(120, 0.1, "triangle", 0.035, -50);
	}

	place() {
		this.tone(240, 0.05, "triangle", 0.03);
		this.tone(360, 0.06, "sine", 0.02, 0, 0.03);
	}

	jump() {
		this.tone(200, 0.09, "sine", 0.03, 90);
	}

	pause() {
		this.tone(180, 0.08, "triangle", 0.03, -40);
	}

	win() {
		this.tone(392, 0.12, "triangle", 0.05);
		this.tone(523, 0.16, "triangle", 0.04, 0, 0.1);
		this.tone(659, 0.2, "sine", 0.03, 0, 0.2);
	}

	die() {
		this.tone(180, 0.34, "sawtooth", 0.05, -120);
		this.noise(0.2, 0.04, 100, 800);
	}
}
