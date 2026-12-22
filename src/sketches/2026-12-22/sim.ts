export type Phase = "acceleration" | "valve_shut" | "delivery" | "recovery";

export type RamState = {
	phase: Phase;
	cycleCount: number;
	wasteValveOpen: boolean;
	wasteValveAngle: number; // 0=seated(closed), 1=swung fully open
	deliveryValveOpen: boolean;
	deliveryValveLift: number; // 0=seated(closed), 1=fully lifted(open)
	flowVelocity: number; // m/s
	airPressure: number; // kPa
	airVolume: number; // normalized 0-1
	maxAirVolume: number;
	waterDelivered: number; // liters
	wasteWaterLevel: number;
	pressureWave: number; // intensity 0-1
	pressureWavePos: number; // 0-1 along drive pipe
	wasteImpactFlash: number; // 0-1
	particles: Particle[];
	layout: Layout;
};

export type Particle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	size: number;
	speed: number;
	life: number;
};

export type Layout = {
	originX: number;
	originY: number;
	source: { x: number; y: number };
	drivePipeEnd: { x: number; y: number };
	wasteValvePos: { x: number; y: number };
	airChamberCenter: { x: number; y: number };
	airChamberRadius: number;
	airChamberTop: { x: number; y: number };
	airChamberBottom: { x: number; y: number };
	deliveryTop: { x: number; y: number };
};

const WATER_DENSITY = 1000;
const GRAVITY = 9.81;
const WAVE_SPEED = 100;
const ATMOSPHERIC_PRESSURE = 101.3;

export class HydraulicRam {
	private w = 0;
	private h = 0;

	private phase: Phase = "acceleration";
	private cycleCount = 0;
	private flowVelocity = 0;
	private wasteValveOpen = true;
	private deliveryValveOpen = false;

	// Valve animation (visual only)
	private wasteValveAngle = 0;
	private deliveryValveLift = 0;

	private airPressure = ATMOSPHERIC_PRESSURE;
	private airVolume = 1;
	private maxAirVolume = 1;

	private waterDelivered = 0;
	private wasteWaterLevel = 0;

	private pressureWave = 0;
	private pressureWavePos = 0;
	private wasteImpactFlash = 0;

	private phaseTimer = 0;
	private particles: Particle[] = [];

	private readonly HEAD_HEIGHT = 2;
	private readonly DRIVE_PIPE_LENGTH = 3;
	private readonly DELIVERY_HEAD = 6;
	private readonly CHAMBER_VOLUME = 0.005;
	private readonly WASTE_VALVE_CLOSE_VELOCITY = 1.8;

	layout!: Layout;

	constructor(w: number, h: number) {
		this.resize(w, h);
	}

	resize(w: number, h: number) {
		this.w = w;
		this.h = h;
		this.computeLayout();
	}

	private computeLayout() {
		const W = this.w;
		const H = this.h;

		// Source is a stream on the hillside (upper-left area)
		const source = { x: Math.min(120, W * 0.12), y: H * 0.25 };

		// Drive pipe runs downhill to the pump mechanism (bottom area)
		const drivePipeEnd = { x: W * 0.4, y: H * 0.72 };

		// Waste valve sits below the pump, draining out
		const wasteValvePos = { x: W * 0.34, y: H * 0.86 };

		// Air chamber sits above and to the right of the pump
		const airChamberRadius = Math.min(50, H * 0.09);
		const airChamberCenter = { x: W * 0.56, y: H * 0.42 };

		const airChamberTop = {
			x: airChamberCenter.x,
			y: airChamberCenter.y - airChamberRadius * 1.3,
		};
		const airChamberBottom = {
			x: airChamberCenter.x,
			y: airChamberCenter.y + airChamberRadius * 1.3,
		};

		// Delivery output is at the top — clearly above the source
		const deliveryTop = { x: airChamberCenter.x, y: H * 0.06 };

		this.layout = {
			originX: 0,
			originY: 0,
			source,
			drivePipeEnd,
			wasteValvePos,
			airChamberCenter,
			airChamberRadius,
			airChamberTop,
			airChamberBottom,
			deliveryTop,
		};
	}

	getState(): RamState {
		return {
			phase: this.phase,
			cycleCount: this.cycleCount,
			wasteValveOpen: this.wasteValveOpen,
			wasteValveAngle: this.wasteValveAngle,
			deliveryValveOpen: this.deliveryValveOpen,
			deliveryValveLift: this.deliveryValveLift,
			flowVelocity: this.flowVelocity,
			airPressure: this.airPressure,
			airVolume: this.airVolume,
			maxAirVolume: this.maxAirVolume,
			waterDelivered: this.waterDelivered,
			wasteWaterLevel: this.wasteWaterLevel,
			pressureWave: this.pressureWave,
			pressureWavePos: this.pressureWavePos,
			wasteImpactFlash: this.wasteImpactFlash,
			particles: this.particles,
			layout: this.layout,
		};
	}

	tick(dt: number) {
		this.phaseTimer += dt;

		// Decay visual effects
		this.pressureWave *= Math.exp(-dt * 4);
		this.wasteImpactFlash *= Math.exp(-dt * 3);
		this.pressureWavePos = (this.pressureWavePos + dt * 0.6) % 1;

		// Animate valve positions smoothly
		const valveAnimSpeed = 5;
		if (this.wasteValveOpen) {
			this.wasteValveAngle = Math.min(1, this.wasteValveAngle + valveAnimSpeed * dt);
		} else {
			this.wasteValveAngle = Math.max(0, this.wasteValveAngle - valveAnimSpeed * dt);
		}
		if (this.deliveryValveOpen) {
			this.deliveryValveLift = Math.min(1, this.deliveryValveLift + valveAnimSpeed * dt);
		} else {
			this.deliveryValveLift = Math.max(0, this.deliveryValveLift - valveAnimSpeed * dt);
		}

		// Update particles
		this.updateParticles(dt);
		this.spawnParticles(dt);

		switch (this.phase) {
			case "acceleration":
				this.tickAcceleration(dt);
				break;
			case "valve_shut":
				this.tickValveShut(dt);
				break;
			case "delivery":
				this.tickDelivery(dt);
				break;
			case "recovery":
				this.tickRecovery(dt);
				break;
		}
	}

	private tickAcceleration(dt: number) {
		this.wasteValveOpen = true;
		this.deliveryValveOpen = false;

		const headPressure = WATER_DENSITY * GRAVITY * this.HEAD_HEIGHT;
		const frictionFactor = 0.5;
		const dragForce = frictionFactor * this.flowVelocity * this.flowVelocity;

		const acceleration =
			(headPressure / (WATER_DENSITY * this.DRIVE_PIPE_LENGTH) -
				dragForce / this.DRIVE_PIPE_LENGTH) *
			dt;

		this.flowVelocity = Math.max(0, this.flowVelocity + acceleration);

		if (this.flowVelocity >= this.WASTE_VALVE_CLOSE_VELOCITY) {
			this.transitionToValveShut();
		}

		this.wasteWaterLevel += this.flowVelocity * dt * 0.05;
	}

	private transitionToValveShut() {
		this.phase = "valve_shut";
		this.wasteValveOpen = false;
		this.phaseTimer = 0;

		const deltaV = this.flowVelocity;
		const pressureSpike = (WATER_DENSITY * WAVE_SPEED * deltaV) / 1000;

		this.airPressure += pressureSpike;
		this.pressureWave = Math.min(pressureSpike / 500, 1);
		this.pressureWavePos = 0;
		this.wasteImpactFlash = 1;
	}

	private tickValveShut(dt: number) {
		this.wasteValveOpen = false;

		const decayRate = 2;
		this.airPressure *= Math.exp(-decayRate * dt);

		const deliveryPressure = (WATER_DENSITY * GRAVITY * this.DELIVERY_HEAD) / 1000;

		if (this.airPressure > deliveryPressure + 5) {
			this.phase = "delivery";
			this.deliveryValveOpen = true;
			this.phaseTimer = 0;
		} else if (this.phaseTimer > 0.3) {
			this.phase = "recovery";
			this.phaseTimer = 0;
		}

		this.flowVelocity *= Math.exp(-dt * 3);
	}

	private tickDelivery(dt: number) {
		this.wasteValveOpen = false;
		this.deliveryValveOpen = true;

		const deliveryPressure = (WATER_DENSITY * GRAVITY * this.DELIVERY_HEAD) / 1000;
		const pressureDiff = this.airPressure - deliveryPressure;
		const flowRate = Math.max(0, pressureDiff * 0.00005);

		const volumeChange = flowRate * dt;
		const newVolume = Math.max(0.15, this.airVolume - volumeChange / this.CHAMBER_VOLUME);
		this.airVolume = newVolume;
		this.airPressure = (ATMOSPHERIC_PRESSURE * this.maxAirVolume) / this.airVolume;

		this.waterDelivered += flowRate * dt * 1000;
		this.flowVelocity *= Math.exp(-dt * 2);

		if (this.airPressure < deliveryPressure + 2 || this.phaseTimer > 1.5) {
			this.phase = "recovery";
			this.deliveryValveOpen = false;
			this.phaseTimer = 0;
		}
	}

	private tickRecovery(dt: number) {
		this.wasteValveOpen = false;
		this.deliveryValveOpen = false;

		this.flowVelocity *= Math.exp(-dt * 2);

		this.airPressure += (ATMOSPHERIC_PRESSURE - this.airPressure) * 0.1 * dt;
		this.airVolume += (this.maxAirVolume - this.airVolume) * 0.08 * dt;

		if (this.phaseTimer > 0.4) {
			this.wasteValveOpen = true;
			this.phase = "acceleration";
			this.phaseTimer = 0;
			this.cycleCount++;
		}
	}

	private updateParticles(dt: number) {
		for (let i = this.particles.length - 1; i >= 0; i--) {
			const p = this.particles[i];
			p.x += p.vx * dt * 60;
			p.y += p.vy * dt * 60;
			p.vy += 0.02;
			p.life -= dt;
			p.speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);

			if (p.life <= 0) {
				this.particles.splice(i, 1);
			}
		}
	}

	private spawnParticles(dt: number) {
		const count = Math.floor(this.flowVelocity * dt * 20);
		const layout = this.layout;

		for (let i = 0; i < count && this.particles.length < 250; i++) {
			let x: number, y: number, vx: number, vy: number;

			if (this.wasteValveAngle > 0.3) {
				// Particles gushing out of the waste valve
				x = layout.wasteValvePos.x + (Math.random() - 0.5) * 6;
				y = layout.wasteValvePos.y + 4;
				vx = (Math.random() - 0.5) * 0.8;
				vy = 1 + Math.random() * 2;
			} else if (this.deliveryValveLift > 0.3) {
				// Particles rushing up through the delivery valve into air chamber
				x = layout.airChamberBottom.x + (Math.random() - 0.5) * 4;
				y = layout.airChamberBottom.y;
				vx = (Math.random() - 0.5) * 0.3;
				vy = -(0.5 + Math.random() * 1);
			} else if (this.flowVelocity > 0.1) {
				// Particles flowing along the drive pipe
				const t = Math.random();
				const sx = layout.source.x;
				const sy = layout.source.y;
				const ex = layout.drivePipeEnd.x;
				const ey = layout.drivePipeEnd.y;
				x = sx + (ex - sx) * t + (Math.random() - 0.5) * 4;
				y = sy + (ey - sy) * t + (Math.random() - 0.5) * 4;
				const angle = Math.atan2(ey - sy, ex - sx);
				vx = Math.cos(angle) * (0.5 + Math.random() * 0.5);
				vy = Math.sin(angle) * (0.5 + Math.random() * 0.5);
			} else {
				continue; // skip this particle
			}

			this.particles.push({
				x,
				y,
				vx,
				vy,
				size: 0.4 + Math.random() * 0.8,
				speed: Math.sqrt(vx * vx + vy * vy),
				life: 0.6 + Math.random() * 1.5,
			});
		}

		// Delivery output spray
		if (this.deliveryValveLift > 0.3 && this.particles.length < 300) {
			const sprayCount = Math.floor(this.flowVelocity * dt * 8);
			for (let i = 0; i < sprayCount; i++) {
				const dx = layout.deliveryTop.x + (Math.random() - 0.5) * 10;
				const dy = layout.deliveryTop.y;
				this.particles.push({
					x: dx,
					y: dy,
					vx: (Math.random() - 0.5) * 1.5,
					vy: -(0.5 + Math.random() * 1),
					size: 0.3 + Math.random() * 0.6,
					speed: 1 + Math.random(),
					life: 0.4 + Math.random() * 0.8,
				});
			}
		}
	}
}
