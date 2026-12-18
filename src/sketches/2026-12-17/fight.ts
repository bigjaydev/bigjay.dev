import type { Ring } from "./ring";

export const ROUND_SECONDS = 90;

const FIST = 0.62;
const GUARD_Y = 0.64;
const COOL = 0.36;
const SWING_MAX = 0.48;
const MIN_TRAVEL = 0.02;

export type Winner = "you" | "them" | "draw";

export type HandRead = {
	id: string;
	x: number;
	y: number;
	yNorm: number;
	span: number;
	fist: number;
	z: number;
	radius: number;
};

export type Floater = {
	x: number;
	y: number;
	text: string;
	life: number;
	color: string;
	size: number;
};

export type Impact = { x: number; y: number; life: number; kind: "hit" | "block" | "whiff" };

export type Sfx = { kind: "punch" | "whiff" | "block" | "hurt" | "ko"; power: number };

type Sample = { t: number; span: number; yNorm: number; z: number };

type Mem = {
	samples: Sample[];
	cool: number;
	swinging: boolean;
	base: number;
	peak: number;
	aimX: number;
	aimY: number;
	swingT: number;
	last: number;
};

export type Sim = {
	you: number;
	them: number;
	time: number;
	elapsed: number;
	anim: number;
	ended: boolean;
	winner: Winner | null;
	combo: number;
	lastLand: number;
	guardUntil: number;
	message: string;
	messageUntil: number;
	shake: number;
	youFlash: number;
	themFlash: number;
	hitStop: number;
	landed: boolean;
	floaters: Floater[];
	impacts: Impact[];
	opp: {
		mode: "idle" | "cock" | "shoot" | "recover";
		t: number;
		dur: number;
		side: -1 | 1;
		lastSide: -1 | 1;
		kick: number;
		hurt: number;
	};
	mem: Map<string, Mem>;
};

function clamp(n: number, lo: number, hi: number) {
	return Math.min(hi, Math.max(lo, n));
}

export function handCovers(h: HandRead, ring: Ring, side: -1 | 1) {
	if (h.yNorm >= GUARD_Y) return false;
	if (Math.abs(h.x - ring.cx) < ring.w * 0.08) return true;
	return (h.x < ring.cx ? -1 : 1) === side;
}

export function createSim(): Sim {
	return {
		you: 100,
		them: 100,
		time: ROUND_SECONDS,
		elapsed: 0,
		anim: 0,
		ended: false,
		winner: null,
		combo: 0,
		lastLand: -10,
		guardUntil: -10,
		message: "FIGHT",
		messageUntil: 1.25,
		shake: 0,
		youFlash: 0,
		themFlash: 0,
		hitStop: 0,
		landed: false,
		floaters: [],
		impacts: [],
		opp: { mode: "idle", t: 0, dur: 1.25, side: 1, lastSide: 1, kick: 0, hurt: 0 },
		mem: new Map(),
	};
}

export function resetSim(sim: Sim) {
	const next = createSim();
	sim.you = next.you;
	sim.them = next.them;
	sim.time = next.time;
	sim.elapsed = 0;
	sim.anim = 0;
	sim.ended = false;
	sim.winner = null;
	sim.combo = 0;
	sim.lastLand = -10;
	sim.guardUntil = -10;
	sim.message = next.message;
	sim.messageUntil = next.messageUntil;
	sim.shake = 0;
	sim.youFlash = 0;
	sim.themFlash = 0;
	sim.hitStop = 0;
	sim.landed = false;
	sim.floaters = [];
	sim.impacts = [];
	sim.opp = next.opp;
	sim.mem.clear();
}

function blankMem(h: HandRead, t: number): Mem {
	return {
		samples: [],
		cool: 0,
		swinging: false,
		base: h.span,
		peak: h.span,
		aimX: h.x,
		aimY: h.y,
		swingT: 0,
		last: t,
	};
}

/** A punch is a closed fist that swells toward the lens, scored when that swell peaks. */
function takePunches(sim: Sim, hands: HandRead[], dt: number) {
	const fired: { x: number; y: number; power: number }[] = [];
	for (const mem of sim.mem.values()) mem.cool = Math.max(0, mem.cool - dt);

	for (const h of hands) {
		let mem = sim.mem.get(h.id);
		if (!mem) {
			mem = blankMem(h, sim.elapsed);
			sim.mem.set(h.id, mem);
		}
		mem.last = sim.elapsed;
		const prev = mem.samples[mem.samples.length - 1];
		if (prev && sim.elapsed - prev.t > 0.2) {
			mem.samples.length = 0;
			mem.swinging = false;
		}
		mem.samples.push({ t: sim.elapsed, span: h.span, yNorm: h.yNorm, z: h.z });
		const cutoff = sim.elapsed - 0.12;
		while (mem.samples.length > 2 && mem.samples[0].t < cutoff) mem.samples.shift();

		if (mem.cool > 0) continue;
		const origin = mem.samples[0];
		const window = Math.max(0.016, sim.elapsed - origin.t);
		const grown = h.span - origin.span;
		const spanVel = grown / window;
		const yVel = (h.yNorm - origin.yNorm) / window;
		const zVel = (h.z - origin.z) / window;
		const raising = yVel < -1.2 && spanVel < 0.45;
		const looming =
			h.fist >= FIST &&
			!raising &&
			h.yNorm > 0.03 &&
			h.yNorm < 0.97 &&
			((spanVel > 0.2 && grown > 0.008) || (zVel < -0.5 && grown > 0.006));

		if (!mem.swinging) {
			if (!looming) continue;
			mem.swinging = true;
			mem.base = origin.span;
			mem.peak = h.span;
			mem.aimX = h.x;
			mem.aimY = h.y;
			mem.swingT = 0;
			continue;
		}

		mem.swingT += dt;
		if (h.span >= mem.peak) {
			mem.peak = h.span;
			mem.aimX = h.x;
			mem.aimY = h.y;
		}
		const release = spanVel < 0.04 || h.fist < 0.4 || mem.swingT > SWING_MAX;
		if (!release) continue;
		mem.swinging = false;
		mem.cool = COOL;
		const travel = mem.peak - mem.base;
		if (travel < MIN_TRAVEL) continue;
		fired.push({
			x: mem.aimX,
			y: mem.aimY,
			power: clamp(travel / 0.09, 0.25, 1),
		});
	}

	for (const mem of sim.mem.values()) {
		if (sim.elapsed - mem.last <= 0.12 || !mem.swinging) continue;
		mem.swinging = false;
		mem.cool = COOL;
		const travel = mem.peak - mem.base;
		if (travel < MIN_TRAVEL) continue;
		fired.push({
			x: mem.aimX,
			y: mem.aimY,
			power: clamp(travel / 0.09, 0.25, 1),
		});
	}
	return fired;
}

function inHead(x: number, y: number, ring: Ring) {
	return Math.hypot(x - ring.head.x, y - ring.head.y) < ring.head.r * 2.05;
}

function inBody(x: number, y: number, ring: Ring) {
	const nx = (x - ring.body.x) / (ring.body.rx * 1.7);
	const ny = (y - ring.body.y) / (ring.body.ry * 1.55);
	return nx * nx + ny * ny <= 1;
}

function finish(sim: Sim, winner: Winner, sfx: Sfx[]) {
	sim.ended = true;
	sim.winner = winner;
	sim.time = Math.max(0, sim.time);
	sim.message = "";
	sfx.push({ kind: "ko", power: 1 });
}

function land(sim: Sim, punch: { x: number; y: number; power: number }, ring: Ring, sfx: Sfx[]) {
	const head = inHead(punch.x, punch.y, ring);
	const body = inBody(punch.x, punch.y, ring);
	if (!head && !body) {
		sim.combo = 0;
		sim.impacts.push({ x: punch.x, y: punch.y, life: 0.22, kind: "whiff" });
		sfx.push({ kind: "whiff", power: punch.power });
		return;
	}
	const toHead = Math.hypot(punch.x - ring.head.x, punch.y - ring.head.y);
	const toBody = Math.hypot(punch.x - ring.body.x, punch.y - ring.body.y);
	const isHead = head && toHead < toBody;
	const open = sim.opp.mode === "cock" || sim.opp.mode === "shoot" || sim.opp.mode === "recover";
	let dmg = isHead ? 11 + Math.round(punch.power * 7) : 8 + Math.round(punch.power * 4);
	if (!open && isHead) dmg = Math.max(4, Math.round(dmg * 0.55));
	if (sim.opp.mode === "recover") dmg = Math.round(dmg * 1.4);
	if (sim.elapsed - sim.lastLand < 1.4) sim.combo += 1;
	else sim.combo = 1;
	dmg += Math.min(sim.combo - 1, 5);
	sim.lastLand = sim.elapsed;
	sim.landed = true;
	sim.them = Math.max(0, sim.them - dmg);
	sim.themFlash = 0.16;
	sim.opp.hurt = 0.32;
	sim.opp.kick = (punch.x < ring.cx ? -1 : 1) * (isHead ? 28 : 16) * (0.6 + punch.power);
	sim.shake = Math.max(sim.shake, 0.28 + punch.power * 0.25);
	sim.hitStop = 0.045;
	const counter = sim.opp.mode === "recover";
	sim.floaters.push({
		x: punch.x,
		y: punch.y - ring.head.r * 0.4,
		text: counter ? `${dmg} COUNTER` : String(dmg),
		life: 0.85,
		color: isHead ? "#f3ead8" : "#e2b340",
		size: isHead ? 1.15 : 1,
	});
	sim.impacts.push({ x: punch.x, y: punch.y, life: 0.28, kind: "hit" });
	sfx.push({ kind: "punch", power: counter ? 1 : punch.power });
	if (sim.them <= 0) finish(sim, "you", sfx);
}

function strike(sim: Sim, ring: Ring, sfx: Sfx[]) {
	const blocked = sim.elapsed <= sim.guardUntil;
	const x = ring.cx + sim.opp.side * ring.head.r * 0.15;
	const y = ring.head.y + ring.head.r * 1.7;
	if (blocked) {
		sim.message = "BLOCK";
		sim.messageUntil = sim.elapsed + 0.42;
		sim.shake = Math.max(sim.shake, 0.18);
		sim.impacts.push({ x, y, life: 0.26, kind: "block" });
		sfx.push({ kind: "block", power: 0.6 });
		return true;
	}
	const dmg = 10 + Math.floor(Math.random() * 4);
	sim.you = Math.max(0, sim.you - dmg);
	sim.youFlash = 0.32;
	sim.shake = Math.max(sim.shake, 0.55);
	sim.combo = 0;
	sim.hitStop = 0.05;
	sim.floaters.push({
		x: ring.cx + sim.opp.side * ring.head.r * 1.7,
		y: ring.head.y,
		text: `−${dmg}`,
		life: 0.9,
		color: "#d6453d",
		size: 1.2,
	});
	sim.impacts.push({ x, y, life: 0.3, kind: "hit" });
	sfx.push({ kind: "hurt", power: 0.8 });
	if (sim.you <= 0) finish(sim, "them", sfx);
	return false;
}

function stepOpp(sim: Sim, ring: Ring, sfx: Sfx[]) {
	if (sim.opp.t < sim.opp.dur) return;
	sim.opp.t = 0;
	if (sim.opp.mode === "idle") {
		let side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
		if (side === sim.opp.lastSide && Math.random() < 0.65) side = side === -1 ? 1 : -1;
		sim.opp.side = side;
		sim.opp.lastSide = side;
		sim.opp.mode = "cock";
		sim.opp.dur = 0.72;
		sim.message = side < 0 ? "LEFT" : "RIGHT";
		sim.messageUntil = sim.elapsed + 0.72;
		return;
	}
	if (sim.opp.mode === "cock") {
		sim.opp.mode = "shoot";
		sim.opp.dur = 0.18;
		return;
	}
	if (sim.opp.mode === "shoot") {
		const blocked = strike(sim, ring, sfx);
		if (sim.ended) return;
		sim.opp.mode = "recover";
		sim.opp.dur = blocked ? 0.95 : 0.5;
		return;
	}
	sim.opp.mode = "idle";
	const pressure = 1 - sim.them / 100;
	let dur = 0.8 + Math.random() * 0.75 - pressure * 0.38;
	if (sim.you < 40) dur *= 0.82;
	sim.opp.dur = Math.max(0.42, dur);
}

function decay(sim: Sim, dt: number) {
	sim.shake = Math.max(0, sim.shake - dt * 1.7);
	sim.youFlash = Math.max(0, sim.youFlash - dt);
	sim.themFlash = Math.max(0, sim.themFlash - dt);
	sim.opp.kick *= Math.exp(-dt * 7);
	sim.opp.hurt = Math.max(0, sim.opp.hurt - dt);
	for (const floater of sim.floaters) {
		floater.life -= dt;
		floater.y -= dt * 52;
	}
	sim.floaters = sim.floaters.filter((floater) => floater.life > 0);
	for (const impact of sim.impacts) impact.life -= dt;
	sim.impacts = sim.impacts.filter((impact) => impact.life > 0);
}

export function step(sim: Sim, hands: HandRead[], dt: number, ring: Ring): Sfx[] {
	const sfx: Sfx[] = [];
	sim.anim += dt;
	decay(sim, dt);
	if (sim.ended) return sfx;
	if (sim.hitStop > 0) {
		sim.hitStop -= dt;
		return sfx;
	}

	sim.elapsed += dt;
	sim.time -= dt;

	const attacking = sim.opp.mode === "cock" || sim.opp.mode === "shoot";
	if (attacking && hands.some((h) => handCovers(h, ring, sim.opp.side))) {
		sim.guardUntil = sim.elapsed + 0.2;
	}

	if (!sim.ended) {
		for (const punch of takePunches(sim, hands, dt)) {
			land(sim, punch, ring, sfx);
			if (sim.ended) break;
		}
	}
	if (!sim.ended) {
		sim.opp.t += dt;
		stepOpp(sim, ring, sfx);
	}
	if (!sim.ended && sim.time <= 0) {
		sim.time = 0;
		const winner = sim.you === sim.them ? "draw" : sim.you > sim.them ? "you" : "them";
		finish(sim, winner, sfx);
	}
	return sfx;
}
