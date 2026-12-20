import { Sfx } from "./audio";
import {
	AIR,
	BRICK,
	SMOKE,
	World,
	ZONE_A,
	ZONE_B,
	ZONES,
	blockHex,
	inZone,
	isSolid,
	type Zone,
} from "./world";

export const MAG = 25;

const STAND_H = 1.72;
const CROUCH_H = 1.22;
const STAND_EYE = 1.5;
const CROUCH_EYE = 1.04;
const RADIUS = 0.27;
const GRAVITY = 26;
const JUMP = 8.4;
const WALK = 5.65;
const PLANT_TIME = 3;
const DEFUSE_TIME = 5;
const FUSE = 22;
const ROUND_TIME = 100;

const CHOKE = [
	{ x: 8.5, z: 16.5 },
	{ x: 31.5, z: 16.5 },
	{ x: 20.5, z: 14.5 },
];
const HOME = [
	{ x: 7.5, z: 22.5 },
	{ x: 32.5, z: 22.5 },
	{ x: 20.5, z: 17.5 },
];
const COVER: Record<"A" | "B", Array<{ x: number; z: number }>> = {
	A: [
		{ x: 10.5, z: 18.5 },
		{ x: 7.5, z: 18.5 },
		{ x: 4.5, z: 18.5 },
	],
	B: [
		{ x: 28.5, z: 18.5 },
		{ x: 32.5, z: 18.5 },
		{ x: 35.5, z: 18.5 },
	],
};

export type Role = "atk" | "def";
export type Phase = "freeze" | "live" | "end";

export type Input = {
	keys: Set<string>;
	dx: number;
	dy: number;
	shoot: boolean;
	locked: boolean;
};

export type Particle = {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	life: number;
	max: number;
	color: number;
};

export type Tracer = {
	x0: number;
	y0: number;
	z0: number;
	x1: number;
	y1: number;
	z1: number;
	life: number;
	team: Role;
};

export type FeedLine = { text: string; life: number };

type Body = { x: number; y: number; z: number };

export type Bot = Body & {
	name: string;
	lane: number;
	role: Role;
	ally: boolean;
	yaw: number;
	pitch: number;
	hp: number;
	alive: boolean;
	mag: number;
	reload: number;
	shootCd: number;
	burst: number;
	reaction: number;
	wasSee: boolean;
	see: boolean;
	calm: number;
	spot: number;
	markX: number;
	markZ: number;
	lastX: number;
	lastZ: number;
	path: { x: number; z: number }[];
	pathI: number;
	repath: number;
	stuck: number;
	strafeDir: number;
	strafeT: number;
	plant: number;
	defuse: number;
	turn: number;
	fireRate: number;
	goalX: number;
	goalZ: number;
};

export type Snapshot = {
	started: boolean;
	locked: boolean;
	hadLock: boolean;
	playing: boolean;
	hp: number;
	alive: boolean;
	ammo: number;
	reserve: number;
	reloading: boolean;
	role: Role;
	phase: Phase;
	round: number;
	time: number;
	spike: number | null;
	site: "A" | "B" | null;
	plant: number;
	defuse: number;
	prompt: string;
	message: string;
	sub: string;
	scoreYou: number;
	scoreThem: number;
	feed: FeedLine[];
	hit: number;
	head: boolean;
	hurt: number;
	wall: number;
	smoke: number;
	bloom: number;
	inSmoke: boolean;
	banner: string;
	detail: string;
};

function dampAngle(current: number, target: number, maxStep: number) {
	let d = target - current;
	while (d > Math.PI) d -= Math.PI * 2;
	while (d < -Math.PI) d += Math.PI * 2;
	if (d > maxStep) d = maxStep;
	if (d < -maxStep) d = -maxStep;
	return current + d;
}

function damp(current: number, target: number, maxStep: number) {
	const d = target - current;
	if (d > maxStep) return current + maxStep;
	if (d < -maxStep) return current - maxStep;
	return target;
}

export class Game {
	world = new World();
	started = false;
	hadLock = false;
	keyboard = false;
	role: Role = "atk";
	phase: Phase = "freeze";
	round = 1;
	scoreYou = 0;
	scoreThem = 0;
	message = "";
	sub = "";
	banner = "Attack";
	detail = "Plant the charge on A or B";
	prompt = "";
	feed: FeedLine[] = [];
	particles: Particle[] = [];
	tracers: Tracer[] = [];
	aim: { x: number; y: number; z: number } | null = null;
	hit = 0;
	head = false;
	hurt = 0;
	flash = 0;
	gunKick = 0;
	bloom = 0;
	recoil = 0;
	inSmoke = false;
	bots: Bot[] = [];
	player = {
		x: 20.5,
		y: 1,
		z: 3.5,
		vx: 0,
		vy: 0,
		vz: 0,
		yaw: 0,
		pitch: 0,
		hp: 100,
		alive: true,
		eye: STAND_EYE,
		height: STAND_H,
		crouch: false,
		bob: 0,
		grounded: true,
	};
	ammo = MAG;
	reserve = 75;
	reload = 0;
	shootCd = 0;
	plant = 0;
	defuse = 0;
	wallCd = 0;
	smokeCd = 0;
	roundTime = ROUND_TIME;
	freeze = 1.35;
	endLeft = 0;
	lived = 0;
	committed = false;
	allyPush = false;
	beep = 0;
	spike: { x: number; y: number; z: number; time: number; site: "A" | "B" } | null = null;
	private holdJump = false;
	private prevR = false;
	private prevQ = false;
	private prevC = false;
	private hitNote = 0;

	constructor(private sfx: Sfx) {
		this.resetRound();
	}

	snapshot(locked: boolean): Snapshot {
		return {
			started: this.started,
			locked,
			hadLock: this.hadLock,
			playing: this.started && (locked || this.keyboard),
			hp: this.player.hp,
			alive: this.player.alive,
			ammo: this.ammo,
			reserve: this.reserve,
			reloading: this.reload > 0,
			role: this.role,
			phase: this.phase,
			round: this.round,
			time: this.spike ? this.spike.time : this.roundTime,
			spike: this.spike ? this.spike.time : null,
			site: this.spike?.site ?? null,
			plant: this.plant,
			defuse: this.defuse,
			prompt: this.prompt,
			message: this.message,
			sub: this.sub,
			scoreYou: this.scoreYou,
			scoreThem: this.scoreThem,
			feed: this.feed.map((line) => ({ ...line })),
			hit: this.hit,
			head: this.head,
			hurt: this.hurt,
			wall: this.wallCd,
			smoke: this.smokeCd,
			bloom: this.bloom,
			inSmoke: this.inSmoke,
			banner: this.banner,
			detail: this.detail,
		};
	}

	update(dt: number, input: Input) {
		if (input.locked) {
			this.hadLock = true;
			this.keyboard = false;
		}
		if (!this.started || (!input.locked && !this.keyboard)) {
			input.dx = 0;
			input.dy = 0;
			return;
		}
		dt = Math.min(dt, 0.033);
		this.look(input, dt);
		input.dx = 0;
		input.dy = 0;

		if (this.phase === "end") {
			this.endLeft -= dt;
			this.decayFx(dt);
			this.world.tickSmoke(dt);
			this.tickBits(dt);
			if (this.endLeft <= 0) this.nextRound();
			return;
		}

		this.decayFx(dt);
		this.world.tickSmoke(dt);
		this.tickBits(dt);
		this.movePlayer(dt, input);

		if (this.phase === "freeze") {
			this.freeze -= dt;
			if (this.freeze <= 0) {
				this.phase = "live";
				this.sfx.beep(640);
			}
			this.aimAt();
			this.prompt = "";
			return;
		}

		this.lived += dt;
		this.channels(dt, input);
		this.combat(dt, input);
		this.abilities(input);
		this.updateBots(dt);
		this.rules(dt);
		this.aimAt();
		this.writePrompt();
	}

	private look(input: Input, dt: number) {
		const p = this.player;
		p.yaw -= input.dx * 0.00225;
		p.pitch -= input.dy * 0.00225;
		if (input.keys.has("arrowleft")) p.yaw += dt * 1.7;
		if (input.keys.has("arrowright")) p.yaw -= dt * 1.7;
		if (input.keys.has("arrowup")) p.pitch += dt * 1.4;
		if (input.keys.has("arrowdown")) p.pitch -= dt * 1.4;
		if (p.pitch > 1.2) p.pitch = 1.2;
		if (p.pitch < -1.2) p.pitch = -1.2;
	}

	private decayFx(dt: number) {
		this.hit = Math.max(0, this.hit - dt);
		this.hitNote = Math.max(0, this.hitNote - dt);
		this.hurt = Math.max(0, this.hurt - dt);
		this.flash = Math.max(0, this.flash - dt);
		this.gunKick = Math.max(0, this.gunKick - dt * 1.4);
		this.bloom = Math.max(0, this.bloom - dt * 1.8);
		this.wallCd = Math.max(0, this.wallCd - dt);
		this.smokeCd = Math.max(0, this.smokeCd - dt);
		if (this.recoil > 0) {
			const back = Math.min(this.recoil, dt * 0.55);
			this.recoil -= back;
			this.player.pitch -= back;
		}
		for (let i = this.feed.length - 1; i >= 0; i--) {
			this.feed[i]!.life -= dt;
			if (this.feed[i]!.life <= 0) this.feed.splice(i, 1);
		}
	}

	private tickBits(dt: number) {
		for (let i = this.particles.length - 1; i >= 0; i--) {
			const p = this.particles[i]!;
			p.life -= dt;
			if (p.life <= 0) {
				this.particles.splice(i, 1);
				continue;
			}
			p.vy -= 16 * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.z += p.vz * dt;
			if (p.y < 1.05) {
				p.y = 1.05;
				p.vy *= -0.28;
				p.vx *= 0.55;
				p.vz *= 0.55;
			}
		}
		for (let i = this.tracers.length - 1; i >= 0; i--) {
			this.tracers[i]!.life -= dt;
			if (this.tracers[i]!.life <= 0) this.tracers.splice(i, 1);
		}
	}

	private movePlayer(dt: number, input: Input) {
		const p = this.player;
		const wantCrouch = input.keys.has("ctrl") && p.alive && this.phase !== "end";
		const standH = wantCrouch ? CROUCH_H : STAND_H;
		if (!wantCrouch && this.collides(p.x, p.y, p.z, STAND_H)) {
			p.crouch = true;
			p.height = CROUCH_H;
		} else {
			p.crouch = wantCrouch;
			p.height = standH;
		}
		const targetEye = p.crouch ? CROUCH_EYE : STAND_EYE;
		p.eye += (targetEye - p.eye) * Math.min(1, dt * 12);

		if (!p.alive) {
			p.vx = 0;
			p.vz = 0;
			return;
		}

		const forward = (input.keys.has("w") ? 1 : 0) - (input.keys.has("s") ? 1 : 0);
		const strafe = (input.keys.has("d") ? 1 : 0) - (input.keys.has("a") ? 1 : 0);
		const fx = Math.sin(p.yaw);
		const fz = Math.cos(p.yaw);
		const rx = -Math.cos(p.yaw);
		const rz = Math.sin(p.yaw);
		let mx = fx * forward + rx * strafe;
		let mz = fz * forward + rz * strafe;
		const len = Math.hypot(mx, mz);
		let speed = p.crouch ? 2.35 : input.keys.has("shift") ? 2.75 : WALK;
		if (this.plant > 0 || this.defuse > 0) speed = 1.15;
		if (len > 0) {
			mx = (mx / len) * speed;
			mz = (mz / len) * speed;
		}
		const rate = 1 - Math.exp(-dt * (p.grounded ? 28 : 7));
		p.vx += (mx - p.vx) * rate;
		p.vz += (mz - p.vz) * rate;

		const jump = input.keys.has("space");
		if (jump && !this.holdJump && p.grounded) {
			p.vy = JUMP;
			p.grounded = false;
		}
		this.holdJump = jump;

		const mantle = p.vy > 0;
		this.stepAxis(p, "x", p.vx * dt, mantle);
		this.stepAxis(p, "z", p.vz * dt, mantle);
		if (p.grounded && !this.collides(p.x, p.y - 0.08, p.z, p.height)) p.grounded = false;
		if (!p.grounded) {
			p.vy -= GRAVITY * dt;
			if (p.vy < -18) p.vy = -18;
		}
		this.stepAxis(p, "y", p.vy * dt, false);

		const moving = p.grounded && Math.hypot(p.vx, p.vz) > 1.2;
		if (moving) p.bob += dt * Math.hypot(p.vx, p.vz) * 1.35;
		this.inSmoke = this.world.smoky(Math.floor(p.x), Math.floor(p.y + p.eye), Math.floor(p.z));
	}

	private stepAxis(
		body: { x: number; y: number; z: number; vy: number },
		axis: "x" | "y" | "z",
		delta: number,
		mantle: boolean,
	) {
		if (delta === 0) return;
		const height = this.player.height;
		const prev = body[axis];
		body[axis] = prev + delta;
		if (!this.collides(body.x, body.y, body.z, height)) return;
		body[axis] = prev;
		if (mantle && axis !== "y") {
			body.y += 1;
			body[axis] = prev + delta;
			if (!this.collides(body.x, body.y, body.z, height)) {
				body.vy = Math.min(body.vy, 1.4);
				return;
			}
			body.y -= 1;
			body[axis] = prev;
		}
		let lo = 0;
		let hi = delta;
		for (let i = 0; i < 8; i++) {
			const mid = (lo + hi) / 2;
			body[axis] = prev + mid;
			if (this.collides(body.x, body.y, body.z, height)) hi = mid;
			else lo = mid;
		}
		body[axis] = prev + lo;
		if (axis === "y") {
			body.vy = 0;
			if (delta < 0) this.player.grounded = true;
		}
	}

	private collides(x: number, y: number, z: number, height: number) {
		const x0 = Math.floor(x - RADIUS);
		const x1 = Math.floor(x + RADIUS);
		const y0 = Math.floor(y);
		const y1 = Math.floor(y + height - 0.001);
		const z0 = Math.floor(z - RADIUS);
		const z1 = Math.floor(z + RADIUS);
		for (let zz = z0; zz <= z1; zz++) {
			for (let yy = y0; yy <= y1; yy++) {
				for (let xx = x0; xx <= x1; xx++) {
					if (this.world.get(xx, yy, zz) !== AIR && this.world.get(xx, yy, zz) !== SMOKE)
						return true;
				}
			}
		}
		return false;
	}

	private overlaps(
		x: number,
		y: number,
		z: number,
		height: number,
		cx: number,
		cy: number,
		cz: number,
	) {
		return (
			x + RADIUS > cx &&
			x - RADIUS < cx + 1 &&
			z + RADIUS > cz &&
			z - RADIUS < cz + 1 &&
			y < cy + 1 &&
			y + height > cy
		);
	}

	private occupied(cx: number, cy: number, cz: number) {
		const p = this.player;
		if (p.alive && this.overlaps(p.x, p.y, p.z, p.height, cx, cy, cz)) return true;
		for (const bot of this.bots) {
			if (!bot.alive) continue;
			if (this.overlaps(bot.x, bot.y, bot.z, STAND_H, cx, cy, cz)) return true;
		}
		return false;
	}

	private eyeOf(body: Body, eye: number) {
		return { x: body.x, y: body.y + eye, z: body.z };
	}

	private forward(yaw: number, pitch: number) {
		const cp = Math.cos(pitch);
		return { x: Math.sin(yaw) * cp, y: Math.sin(pitch), z: Math.cos(yaw) * cp };
	}

	private channels(dt: number, input: Input) {
		const holding = input.keys.has("e");
		const p = this.player;
		if (!p.alive) {
			this.plant = 0;
			this.defuse = 0;
			return;
		}
		const zone = ZONES.find((item) => inZone(p.x, p.z, item)) ?? null;
		const speed = Math.hypot(p.vx, p.vz);
		if (this.role === "atk" && !this.spike && zone && holding && speed < 2.4 && this.hurt <= 0) {
			this.plant += dt;
			if (Math.floor(this.plant * 2) !== Math.floor((this.plant - dt) * 2)) this.sfx.beep(480);
			if (this.plant >= PLANT_TIME) this.doPlant(zone, "You");
		} else this.plant = 0;

		if (
			this.role === "def" &&
			this.spike &&
			holding &&
			Math.hypot(p.x - this.spike.x, p.z - this.spike.z) < 2.35 &&
			this.hurt <= 0
		) {
			this.defuse += dt;
			if (Math.floor(this.defuse * 2) !== Math.floor((this.defuse - dt) * 2)) this.sfx.beep(360);
			if (this.defuse >= DEFUSE_TIME) this.finish(true, "Charge defused");
		} else this.defuse = 0;
	}

	private doPlant(zone: Zone, who: string) {
		this.spike = { x: zone.cx, y: 1, z: zone.cz, time: FUSE, site: zone.id };
		this.plant = 0;
		this.beep = 0.2;
		this.note(`${who} planted ${zone.id}`);
		this.sfx.beep(220);
	}

	private combat(dt: number, input: Input) {
		const p = this.player;
		this.shootCd -= dt;
		if (this.reload > 0) {
			this.reload -= dt;
			if (this.reload <= 0) {
				const take = Math.min(MAG - this.ammo, this.reserve);
				this.ammo += take;
				this.reserve -= take;
				this.sfx.chip();
			}
		}
		const wantReload = input.keys.has("r");
		if (wantReload && !this.prevR && this.reload <= 0 && this.ammo < MAG && this.reserve > 0) {
			this.reload = 1.55;
		}
		this.prevR = wantReload;

		if (!p.alive) return;
		if (input.shoot && this.reload <= 0 && this.shootCd <= 0) {
			if (this.ammo <= 0) {
				if (this.reserve > 0) this.reload = 1.55;
			} else {
				this.ammo -= 1;
				this.shootCd = 0.105;
				this.recoil = Math.min(0.22, this.recoil + 0.012);
				p.pitch = Math.min(1.2, p.pitch + 0.01);
				this.bloom = Math.min(1.4, this.bloom + 0.16);
				this.gunKick = Math.min(0.18, this.gunKick + 0.045);
				this.flash = 0.045;
				this.fire(true);
				if (this.ammo === 0 && this.reserve > 0) this.reload = 1.55;
			}
		}
	}

	private fire(fromPlayer: boolean, bot?: Bot) {
		const yaw = fromPlayer ? this.player.yaw : bot!.yaw;
		const pitch = fromPlayer ? this.player.pitch : bot!.pitch;
		const eye = fromPlayer ? this.eyeOf(this.player, this.player.eye) : this.eyeOf(bot!, STAND_EYE);
		const dir = this.forward(yaw, pitch);
		const spread = fromPlayer
			? 0.004 + this.bloom * 0.012 + (Math.hypot(this.player.vx, this.player.vz) > 3 ? 0.012 : 0)
			: bot!.ally
				? 0.03
				: 0.045;
		dir.x += (Math.random() - 0.5) * spread;
		dir.y += (Math.random() - 0.5) * spread;
		dir.z += (Math.random() - 0.5) * spread;
		const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
		dir.x /= len;
		dir.y /= len;
		dir.z /= len;
		const ox = eye.x + dir.x * 0.35;
		const oy = eye.y + dir.y * 0.35;
		const oz = eye.z + dir.z * 0.35;
		const hit = this.cast(ox, oy, oz, dir.x, dir.y, dir.z, fromPlayer ? null : bot!);
		const endT = hit.t;
		this.tracers.push({
			x0: ox,
			y0: oy,
			z0: oz,
			x1: ox + dir.x * endT,
			y1: oy + dir.y * endT,
			z1: oz + dir.z * endT,
			life: 0.07,
			team: fromPlayer ? this.role : bot!.role,
		});
		if (this.tracers.length > 24) this.tracers.shift();

		if (fromPlayer) {
			this.sfx.shot();
			this.hear(this.player.x, this.player.z, false);
		} else if (bot) {
			this.sfx.botShot();
			this.hear(bot.x, bot.z, !bot.ally);
		}

		if (hit.kind === "block") {
			const type = this.world.get(hit.x, hit.y, hit.z);
			const result = this.world.damage(hit.x, hit.y, hit.z);
			if (result === "destroyed") {
				this.burst(hit.x, hit.y, hit.z, blockHex(type), hit.nx, hit.ny, hit.nz, 7);
				this.sfx.crack();
			} else if (result === "chip") {
				this.burst(hit.x, hit.y, hit.z, blockHex(type), hit.nx, hit.ny, hit.nz, 2);
				this.sfx.chip();
			} else this.burst(hit.x, hit.y, hit.z, 0xd5d8dc, hit.nx, hit.ny, hit.nz, 2);
		} else if (hit.kind === "bot") {
			const dmg = fromPlayer ? (hit.head ? 100 : 34) : hit.head ? 28 : 11;
			this.hurtBot(hit.bot, dmg, hit.head, fromPlayer ? null : (bot ?? null));
		} else if (hit.kind === "player" && bot && !bot.ally) {
			this.hurtPlayer(hit.head ? 32 : 11, bot);
		}
	}

	private cast(
		ox: number,
		oy: number,
		oz: number,
		dx: number,
		dy: number,
		dz: number,
		ignore: Bot | null,
	) {
		let bestT = 48;
		let kind: "none" | "block" | "bot" | "player" = "none";
		let block: { x: number; y: number; z: number; nx: number; ny: number; nz: number } | null =
			null;
		let botHit: Bot | null = null;
		let head = false;
		const voxel = this.world.voxelRay(ox, oy, oz, dx, dy, dz, 48);
		if (voxel && voxel.t < bestT) {
			bestT = voxel.t;
			kind = "block";
			block = voxel;
		}
		if (this.player.alive && ignore && !ignore.ally) {
			const t = rayBox(
				ox,
				oy,
				oz,
				dx,
				dy,
				dz,
				this.player.x - RADIUS,
				this.player.y,
				this.player.z - RADIUS,
				this.player.x + RADIUS,
				this.player.y + this.player.height,
				this.player.z + RADIUS,
			);
			if (t !== null && t < bestT) {
				bestT = t;
				kind = "player";
				head = oy + dy * t > this.player.y + this.player.height - 0.34;
			}
		}
		for (const bot of this.bots) {
			if (!bot.alive || bot === ignore) continue;
			if (ignore ? ignore.ally === bot.ally : bot.ally) continue;
			const t = rayBox(
				ox,
				oy,
				oz,
				dx,
				dy,
				dz,
				bot.x - RADIUS,
				bot.y,
				bot.z - RADIUS,
				bot.x + RADIUS,
				bot.y + STAND_H,
				bot.z + RADIUS,
			);
			if (t !== null && t < bestT) {
				bestT = t;
				kind = "bot";
				botHit = bot;
				head = oy + dy * t > bot.y + STAND_H - 0.34;
			}
		}
		if (kind === "block" && block) return { kind, t: bestT, ...block };
		if (kind === "bot" && botHit) return { kind, t: bestT, bot: botHit, head };
		if (kind === "player") return { kind, t: bestT, head };
		return { kind: "none" as const, t: 40 };
	}

	private hurtBot(bot: Bot, amount: number, head: boolean, killer: Bot | null) {
		if (!bot.alive) return;
		bot.hp -= amount;
		bot.plant = 0;
		bot.defuse = 0;
		if (!bot.ally) {
			bot.spot = 2;
			bot.markX = bot.x;
			bot.markZ = bot.z;
		}
		if (!killer) {
			this.hit = 0.14;
			this.head = head;
			this.sfx.hit();
		}
		if (bot.hp <= 0) {
			bot.hp = 0;
			bot.alive = false;
			this.note(killer ? `${killer.name} dropped ${bot.name}` : `${bot.name} down`);
			this.burst(
				Math.floor(bot.x),
				1,
				Math.floor(bot.z),
				bot.ally ? 0x2f9a78 : 0xc45a32,
				0,
				1,
				0,
				8,
			);
			if (this.bots.every((item) => item.ally || !item.alive)) this.finish(true, "Enemies cleared");
			else this.checkWipe();
		}
	}

	private hurtPlayer(amount: number, bot: Bot) {
		if (!this.player.alive || this.phase !== "live") return;
		this.player.hp = Math.max(0, this.player.hp - amount);
		this.hurt = 0.32;
		this.plant = 0;
		this.defuse = 0;
		this.player.pitch = Math.min(1.2, this.player.pitch + 0.03);
		this.sfx.hurt();
		if (this.hitNote <= 0) {
			this.note(`${bot.name} hit you`);
			this.hitNote = 0.85;
		}
		if (this.player.hp <= 0) {
			this.player.alive = false;
			this.player.vx = 0;
			this.player.vz = 0;
			if (this.bots.some((item) => item.ally && item.alive)) this.note("Teammates are still up");
			else this.checkWipe();
		}
	}

	private hear(x: number, z: number, allies: boolean) {
		for (const bot of this.bots) {
			if (!bot.alive || bot.ally !== allies) continue;
			if (Math.hypot(bot.x - x, bot.z - z) > 24) continue;
			bot.lastX = x;
			bot.lastZ = z;
			if (bot.calm > 0.35) bot.calm = 1.05;
		}
	}

	private checkWipe() {
		if (this.phase !== "live") return;
		const teamUp = this.player.alive || this.bots.some((bot) => bot.ally && bot.alive);
		if (teamUp) return;
		if (this.role === "atk" && this.spike) return;
		this.finish(false, "Team down");
	}

	private burst(
		x: number,
		y: number,
		z: number,
		color: number,
		nx: number,
		ny: number,
		nz: number,
		n: number,
	) {
		for (let i = 0; i < n; i++) {
			if (this.particles.length > 150) this.particles.shift();
			this.particles.push({
				x: x + 0.2 + Math.random() * 0.6,
				y: y + 0.2 + Math.random() * 0.6,
				z: z + 0.2 + Math.random() * 0.6,
				vx: (Math.random() - 0.5) * 3.2 + nx * 1.6,
				vy: 1 + Math.random() * 2.4 + ny,
				vz: (Math.random() - 0.5) * 3.2 + nz * 1.6,
				life: 0.35 + Math.random() * 0.3,
				max: 0.65,
				color,
			});
		}
	}

	private abilities(input: Input) {
		const q = input.keys.has("q");
		const c = input.keys.has("c");
		if (q && !this.prevQ) this.tryWall();
		if (c && !this.prevC) this.trySmoke();
		this.prevQ = q;
		this.prevC = c;
	}

	private tryWall() {
		if (this.wallCd > 0 || !this.player.alive) return;
		const eye = this.eyeOf(this.player, this.player.eye);
		const dir = this.forward(this.player.yaw, this.player.pitch);
		const hit = this.world.voxelRay(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, 7);
		if (!hit) return;
		const ax = hit.x + (hit.nx || 0);
		const ay = Math.max(1, hit.y + (hit.ny || 0));
		const az = hit.z + (hit.nz || 0);
		const alongX = Math.abs(dir.z) >= Math.abs(dir.x);
		let placed = 0;
		for (let i = -1; i <= 1; i++) {
			for (let h = 0; h < 2; h++) {
				const x = alongX ? ax + i : ax;
				const y = ay + h;
				const z = alongX ? az : az + i;
				if (!this.world.in(x, y, z)) continue;
				if (this.world.get(x, y, z) !== AIR) continue;
				if (!isSolid(this.world.get(x, y - 1, z))) continue;
				if (this.occupied(x, y, z)) continue;
				this.world.fill(x, y, z, x, y, z, BRICK);
				this.world.dirty = true;
				this.world.rev++;
				placed++;
			}
		}
		if (placed) {
			this.wallCd = 14;
			this.sfx.crack();
		}
	}

	private trySmoke() {
		if (this.smokeCd > 0 || !this.player.alive) return;
		const eye = this.eyeOf(this.player, this.player.eye);
		const dir = this.forward(this.player.yaw, this.player.pitch);
		const hit = this.cast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, null);
		let x: number;
		let y: number;
		let z: number;
		if (hit.kind === "block") {
			x = hit.x + hit.nx;
			y = hit.y + hit.ny;
			z = hit.z + hit.nz;
		} else if (hit.kind === "bot") {
			x = Math.floor(hit.bot.x);
			y = 1;
			z = Math.floor(hit.bot.z);
		} else {
			x = Math.floor(eye.x + dir.x * 10);
			y = Math.floor(eye.y + dir.y * 10);
			z = Math.floor(eye.z + dir.z * 10);
		}
		let placed = 0;
		for (let dz = -1; dz <= 1; dz++) {
			for (let dx = -1; dx <= 1; dx++) {
				for (let dy = 0; dy <= 1; dy++) {
					if (this.occupied(x + dx, y + dy, z + dz)) continue;
					if (this.world.placeSmoke(x + dx, y + dy, z + dz, 8)) placed++;
				}
			}
		}
		if (placed) {
			this.smokeCd = 16;
			this.sfx.beep(180);
		}
	}

	private updateBots(dt: number) {
		const enemiesSee = this.bots.some((bot) => !bot.ally && bot.see);
		if (!this.committed && (this.lived > 9 || enemiesSee)) {
			this.committed = true;
			for (const bot of this.bots) if (!bot.ally) bot.repath = 0;
		}
		if (!this.allyPush && (this.lived > 4 || this.bots.some((bot) => bot.ally && bot.see))) {
			this.allyPush = true;
			for (const bot of this.bots) if (bot.ally) bot.repath = 0;
		}
		for (const bot of this.bots) this.updateBot(bot, dt);
	}

	private updateBot(bot: Bot, dt: number) {
		if (!bot.alive) return;
		bot.shootCd -= dt;
		if (bot.reload > 0) {
			bot.reload -= dt;
			if (bot.reload <= 0) bot.mag = 18;
		}
		const target = this.acquire(bot);
		const see = target !== null;
		bot.see = see;
		const aimX = target?.x ?? this.player.x;
		const aimY = target?.y ?? this.player.y + 1.05;
		const aimZ = target?.z ?? this.player.z;
		const dx = aimX - bot.x;
		const dy = aimY - (bot.y + STAND_EYE);
		const dz = aimZ - bot.z;
		const dist = Math.hypot(dx, dz);
		const wantYaw = Math.atan2(dx, dz);
		const wantPitch = Math.atan2(dy, Math.hypot(dx, dz));
		if (see) {
			if (!bot.wasSee) bot.reaction = 0.24 + Math.random() * 0.34;
			bot.wasSee = true;
			bot.calm = 0;
			bot.lastX = aimX;
			bot.lastZ = aimZ;
			if (!bot.ally) {
				bot.spot = 1.6;
				bot.markX = bot.x;
				bot.markZ = bot.z;
			} else if (target?.bot) {
				target.bot.spot = 1.6;
				target.bot.markX = target.bot.x;
				target.bot.markZ = target.bot.z;
			}
			bot.yaw = dampAngle(bot.yaw, wantYaw, bot.turn * dt);
			bot.pitch = damp(bot.pitch, wantPitch, bot.turn * dt);
			if (bot.reaction > 0) bot.reaction -= dt;
			const aligned =
				Math.abs(Math.atan2(Math.sin(wantYaw - bot.yaw), Math.cos(wantYaw - bot.yaw))) < 0.14;
			if (bot.reaction <= 0 && aligned && bot.shootCd <= 0 && bot.reload <= 0 && bot.mag > 0) {
				bot.mag -= 1;
				bot.burst -= 1;
				bot.shootCd = bot.burst > 0 ? bot.fireRate : 0.42 + Math.random() * 0.35;
				if (bot.burst <= 0) bot.burst = 3 + ((Math.random() * 3) | 0);
				if (bot.mag <= 0) bot.reload = 1.7;
				this.fire(false, bot);
				if (!bot.ally) bot.spot = 2;
			}
		} else {
			bot.wasSee = false;
			bot.calm += dt;
			bot.spot = Math.max(0, bot.spot - dt);
			bot.reaction = 0.28;
		}

		const urgent = !!(this.spike && bot.role === "def" && this.spike.time < 8);
		this.pickGoal(bot);
		const channeling = bot.plant > 0.08 || bot.defuse > 0.08;
		if (channeling) {
			/* hold still while planting or defusing */
		} else if (see && !urgent && dist < 20) {
			bot.strafeT -= dt;
			if (bot.strafeT <= 0) {
				bot.strafeDir *= -1;
				bot.strafeT = 0.4 + Math.random() * 0.75;
			}
			const speed = 3.15;
			const rx = Math.cos(bot.yaw) * bot.strafeDir;
			const rz = -Math.sin(bot.yaw) * bot.strafeDir;
			this.slide(bot, rx * speed * dt, rz * speed * dt);
			if (dist < 2.6)
				this.slide(bot, -Math.sin(bot.yaw) * speed * dt, -Math.cos(bot.yaw) * speed * dt);
			else if (dist > 8)
				this.slide(
					bot,
					Math.sin(bot.yaw) * speed * 0.55 * dt,
					Math.cos(bot.yaw) * speed * 0.55 * dt,
				);
		} else {
			bot.repath -= dt;
			if (bot.repath <= 0 || bot.path.length === 0) {
				bot.path = this.world.path(bot.x, bot.z, bot.goalX, bot.goalZ);
				bot.pathI = 0;
				bot.repath = 0.65 + Math.random() * 0.45;
			}
			const wp = bot.path[bot.pathI];
			if (!wp) {
				if (!see) {
					bot.yaw = dampAngle(bot.yaw, bot.role === "def" ? Math.PI : 0, bot.turn * 0.4 * dt);
					bot.pitch = damp(bot.pitch, 0, bot.turn * dt);
				}
			} else {
				const wx = wp.x - bot.x;
				const wz = wp.z - bot.z;
				const wd = Math.hypot(wx, wz);
				if (wd < 0.28) bot.pathI += 1;
				else {
					const step = Math.min((urgent ? 5.4 : 4.5) * dt, wd);
					const moved = this.slide(bot, (wx / wd) * step, (wz / wd) * step);
					if (!see) {
						bot.yaw = dampAngle(bot.yaw, Math.atan2(wx, wz), bot.turn * dt);
						bot.pitch = damp(bot.pitch, 0, bot.turn * dt);
					}
					if (moved < step * 0.25) bot.stuck += dt;
					else bot.stuck = 0;
					if (bot.stuck > 0.55) {
						bot.stuck = 0;
						bot.repath = 0;
					}
				}
			}
		}
		this.separate(bot);
		this.botChannel(bot, dt, see);
	}

	private acquire(bot: Bot) {
		const eye = this.eyeOf(bot, STAND_EYE);
		if (this.world.smoky(Math.floor(eye.x), Math.floor(eye.y), Math.floor(eye.z))) return null;
		let best: { x: number; y: number; z: number; bot: Bot | null; dist: number } | null = null;
		const foes: Array<{ x: number; y: number; z: number; bot: Bot | null }> = [];
		if (!bot.ally && this.player.alive) {
			foes.push({ x: this.player.x, y: this.player.y + 1.05, z: this.player.z, bot: null });
		}
		for (const other of this.bots) {
			if (!other.alive || other.ally === bot.ally) continue;
			foes.push({ x: other.x, y: other.y + 1.05, z: other.z, bot: other });
		}
		for (const foe of foes) {
			const smoky = foe.bot
				? this.world.smoky(Math.floor(foe.x), Math.floor(foe.y), Math.floor(foe.z))
				: this.world.smoky(
						Math.floor(this.player.x),
						Math.floor(this.player.y + this.player.eye),
						Math.floor(this.player.z),
					);
			if (smoky) continue;
			const heights = foe.bot
				? [foe.bot.y + STAND_EYE, foe.bot.y + 0.85]
				: [this.player.y + this.player.eye, this.player.y + 0.85];
			for (const py of heights) {
				const dx = foe.x - eye.x;
				const dy = py - eye.y;
				const dz = foe.z - eye.z;
				const dist = Math.hypot(dx, dy, dz);
				if (dist > 34) continue;
				if (dist > 0.05) {
					const hit = this.world.voxelRay(
						eye.x,
						eye.y,
						eye.z,
						dx / dist,
						dy / dist,
						dz / dist,
						dist,
					);
					if (hit && hit.t < dist - 0.25) continue;
				}
				const flat = Math.hypot(foe.x - bot.x, foe.z - bot.z);
				if (!best || flat < best.dist)
					best = { x: foe.x, y: foe.y, z: foe.z, bot: foe.bot, dist: flat };
				break;
			}
		}
		return best;
	}

	private pickGoal(bot: Bot) {
		if (bot.role === "def" && this.spike) {
			bot.goalX = this.spike.x;
			bot.goalZ = this.spike.z;
			return;
		}
		if (bot.calm > 0.2 && bot.calm < 3.4) {
			bot.goalX = bot.lastX;
			bot.goalZ = bot.lastZ;
			return;
		}
		if (bot.role === "atk") {
			const pushing = bot.ally ? this.allyPush : this.committed;
			if (!pushing) {
				bot.goalX = CHOKE[bot.lane]!.x;
				bot.goalZ = CHOKE[bot.lane]!.z;
			} else if (this.spike) {
				const cover = COVER[this.spike.site][bot.lane]!;
				bot.goalX = cover.x;
				bot.goalZ = cover.z;
			} else {
				const zone = this.siteFor(bot);
				bot.goalX = zone.cx;
				bot.goalZ = zone.cz;
			}
			return;
		}
		bot.goalX = HOME[bot.lane]!.x;
		bot.goalZ = HOME[bot.lane]!.z;
	}

	private siteFor(bot: Bot): Zone {
		if (bot.lane === 0) return ZONE_A;
		if (bot.lane === 1) return ZONE_B;
		return this.round % 2 === 0 ? ZONE_A : ZONE_B;
	}

	private slide(bot: Bot, dx: number, dz: number) {
		const x0 = bot.x;
		const z0 = bot.z;
		if (!this.collides(bot.x + dx, bot.y, bot.z, STAND_H)) bot.x += dx;
		if (!this.collides(bot.x, bot.y, bot.z + dz, STAND_H)) bot.z += dz;
		return Math.hypot(bot.x - x0, bot.z - z0);
	}

	private separate(bot: Bot) {
		const others: Body[] = this.bots.filter((item) => item !== bot && item.alive);
		if (this.player.alive) others.push(this.player);
		for (const other of others) {
			let dx = bot.x - other.x;
			let dz = bot.z - other.z;
			let dist = Math.hypot(dx, dz);
			if (dist < 0.001) {
				dx = 0.02;
				dz = 0;
				dist = 0.02;
			}
			if (dist >= 0.64) continue;
			const push = (0.64 - dist) * 0.55;
			const nx = (dx / dist) * push;
			const nz = (dz / dist) * push;
			if (!this.collides(bot.x + nx, bot.y, bot.z, STAND_H)) bot.x += nx;
			if (!this.collides(bot.x, bot.y, bot.z + nz, STAND_H)) bot.z += nz;
		}
	}

	private botChannel(bot: Bot, dt: number, see: boolean) {
		const pushing = bot.ally ? this.allyPush : this.committed;
		if (bot.role === "atk" && !this.spike && pushing) {
			const zone = ZONES.find((item) => inZone(bot.x, bot.z, item));
			if (zone && !see) {
				bot.plant += dt;
				if (bot.plant >= 3.4) this.doPlant(zone, bot.name);
				return;
			}
		}
		bot.plant = 0;
		if (
			bot.role === "def" &&
			this.spike &&
			Math.hypot(bot.x - this.spike.x, bot.z - this.spike.z) < 2.2
		) {
			if (!see || this.spike.time < 8) {
				bot.defuse += dt;
				if (bot.defuse >= DEFUSE_TIME) this.finish(bot.ally, "Charge defused");
				return;
			}
		}
		bot.defuse = 0;
	}

	private rules(dt: number) {
		if (this.phase !== "live") return;
		if (this.spike) {
			this.spike.time -= dt;
			this.beep -= dt;
			if (this.beep <= 0) {
				this.sfx.beep(this.spike.time < 7 ? 880 : 520);
				this.beep = this.spike.time < 7 ? 0.16 : 0.55;
			}
			if (this.spike.time <= 0) {
				this.sfx.boom();
				this.finish(this.role === "atk", "Charge detonated");
			}
		} else {
			this.roundTime -= dt;
			if (this.roundTime <= 0) this.finish(this.role === "def", "Time ran out");
		}
	}

	private writePrompt() {
		if (!this.player.alive && this.spike && this.role === "atk") {
			this.prompt = "Charge is live";
			return;
		}
		if (this.plant > 0) {
			this.prompt = "Planting";
			return;
		}
		if (this.defuse > 0) {
			this.prompt = "Defusing";
			return;
		}
		const zone = ZONES.find((item) => inZone(this.player.x, this.player.z, item));
		if (this.role === "atk" && zone && !this.spike && this.player.alive) {
			this.prompt = `Hold E to plant ${zone.id}`;
			return;
		}
		if (
			this.role === "def" &&
			this.spike &&
			this.player.alive &&
			Math.hypot(this.player.x - this.spike.x, this.player.z - this.spike.z) < 2.35
		) {
			this.prompt = "Hold E to defuse";
			return;
		}
		this.prompt = "";
	}

	private aimAt() {
		if (!this.player.alive) {
			this.aim = null;
			return;
		}
		const eye = this.eyeOf(this.player, this.player.eye);
		const dir = this.forward(this.player.yaw, this.player.pitch);
		const hit = this.world.voxelRay(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, 28);
		if (!hit || !this.world.in(hit.x, hit.y, hit.z)) {
			this.aim = null;
			return;
		}
		const type = this.world.get(hit.x, hit.y, hit.z);
		this.aim = type === AIR ? null : { x: hit.x, y: hit.y, z: hit.z };
	}

	private note(text: string) {
		this.feed.unshift({ text, life: 4.5 });
		if (this.feed.length > 4) this.feed.pop();
	}

	private finish(win: boolean, reason: string) {
		if (this.phase === "end") return;
		this.phase = "end";
		this.endLeft = 3.4;
		this.plant = 0;
		this.defuse = 0;
		if (win) this.scoreYou += 1;
		else this.scoreThem += 1;
		this.message = win ? "Round won" : "Round lost";
		this.sub = reason;
		this.prompt = "";
		this.sfx.round(win);
	}

	private nextRound() {
		this.role = this.role === "atk" ? "def" : "atk";
		this.round += 1;
		this.resetRound();
	}

	resetRound() {
		this.world.generate();
		this.particles.length = 0;
		this.tracers.length = 0;
		this.spike = null;
		this.plant = 0;
		this.defuse = 0;
		this.ammo = MAG;
		this.reserve = 75;
		this.reload = 0;
		this.shootCd = 0;
		this.wallCd = 0;
		this.smokeCd = 0;
		this.roundTime = ROUND_TIME;
		this.freeze = 1.35;
		this.lived = 0;
		this.committed = false;
		this.allyPush = false;
		this.phase = "freeze";
		this.hit = 0;
		this.hurt = 0;
		this.bloom = 0;
		this.recoil = 0;
		this.aim = null;
		this.prompt = "";
		const spawn =
			this.role === "atk" ? { x: 20.5, z: 3.5, yaw: 0 } : { x: 20.5, z: 26.5, yaw: Math.PI };
		this.player.x = spawn.x;
		this.player.y = 1;
		this.player.z = spawn.z;
		this.player.vx = 0;
		this.player.vy = 0;
		this.player.vz = 0;
		this.player.yaw = spawn.yaw;
		this.player.pitch = 0;
		this.player.hp = 100;
		this.player.alive = true;
		this.player.eye = STAND_EYE;
		this.player.height = STAND_H;
		this.player.crouch = false;
		this.player.grounded = true;
		this.banner = this.role === "atk" ? "Attack" : "Defend";
		this.detail =
			this.role === "atk" ? "Plant the charge on A or B" : "Stop the plant, or defuse it";
		const enemy: Role = this.role === "atk" ? "def" : "atk";
		const enemySpots =
			enemy === "def"
				? HOME
				: [
						{ x: 7.5, z: 8.5 },
						{ x: 32.5, z: 8.5 },
						{ x: 20.5, z: 5.5 },
					];
		const allySpots =
			this.role === "atk"
				? [
						{ x: 14.5, z: 3.5 },
						{ x: 26.5, z: 3.5 },
					]
				: [
						{ x: 15.5, z: 26.5 },
						{ x: 25.5, z: 26.5 },
					];
		const roster: Array<{
			name: string;
			lane: number;
			ally: boolean;
			x: number;
			z: number;
			turn: number;
			rate: number;
		}> = [
			{
				name: "Flint",
				lane: 0,
				ally: true,
				x: allySpots[0]!.x,
				z: allySpots[0]!.z,
				turn: 4.4,
				rate: 0.18,
			},
			{
				name: "Clay",
				lane: 2,
				ally: true,
				x: allySpots[1]!.x,
				z: allySpots[1]!.z,
				turn: 4.8,
				rate: 0.17,
			},
			{
				name: "Kiln",
				lane: 0,
				ally: false,
				x: enemySpots[0]!.x,
				z: enemySpots[0]!.z,
				turn: 3.4,
				rate: 0.2,
			},
			{
				name: "Pebble",
				lane: 1,
				ally: false,
				x: enemySpots[1]!.x,
				z: enemySpots[1]!.z,
				turn: 5.1,
				rate: 0.16,
			},
			{
				name: "Mortar",
				lane: 2,
				ally: false,
				x: enemySpots[2]!.x,
				z: enemySpots[2]!.z,
				turn: 4.2,
				rate: 0.18,
			},
		];
		this.bots = roster.map((entry, index) => ({
			name: entry.name,
			lane: entry.lane,
			role: entry.ally ? this.role : enemy,
			ally: entry.ally,
			x: entry.x,
			y: 1,
			z: entry.z,
			yaw: (entry.ally ? this.role : enemy) === "def" ? Math.PI : 0,
			pitch: 0,
			hp: 100,
			alive: true,
			mag: 18,
			reload: 0,
			shootCd: 0.2 + index * 0.05,
			burst: 4,
			reaction: 0.3,
			wasSee: false,
			see: false,
			calm: 8,
			spot: 0,
			markX: entry.x,
			markZ: entry.z,
			lastX: entry.x,
			lastZ: entry.z,
			path: [],
			pathI: 0,
			repath: 0.2,
			stuck: 0,
			strafeDir: index % 2 === 0 ? 1 : -1,
			strafeT: 0.6,
			plant: 0,
			defuse: 0,
			turn: entry.turn,
			fireRate: entry.rate,
			goalX: entry.x,
			goalZ: entry.z,
		}));
	}
}

function rayBox(
	ox: number,
	oy: number,
	oz: number,
	dx: number,
	dy: number,
	dz: number,
	minx: number,
	miny: number,
	minz: number,
	maxx: number,
	maxy: number,
	maxz: number,
) {
	let tmin = 0;
	let tmax = Infinity;
	const slabs: Array<[number, number, number]> = [
		[ox, dx, minx],
		[oy, dy, miny],
		[oz, dz, minz],
	];
	const maxs = [maxx, maxy, maxz];
	for (let i = 0; i < 3; i++) {
		const origin = slabs[i]![0];
		const dir = slabs[i]![1];
		const min = slabs[i]![2];
		const max = maxs[i]!;
		if (Math.abs(dir) < 1e-8) {
			if (origin < min || origin > max) return null;
			continue;
		}
		let t1 = (min - origin) / dir;
		let t2 = (max - origin) / dir;
		if (t1 > t2) [t1, t2] = [t2, t1];
		tmin = Math.max(tmin, t1);
		tmax = Math.min(tmax, t2);
		if (tmax < tmin) return null;
	}
	if (tmax < 0) return null;
	return tmin >= 0 ? tmin : 0;
}
