/** Grid, building placement, and the street-locked flight. */

export const PITCH = 72;
export const ROAD = 24;
export const CAR_SPACING = 54;
export const LAMP_SPACING = 38;
export const LATERAL_MAX = 2.8;

export const LANES = [
	{ offset: -8.6, dir: -1, speed: 16 },
	{ offset: -5.0, dir: -1, speed: 23 },
	{ offset: 5.0, dir: 1, speed: 19 },
	{ offset: 8.6, dir: 1, speed: 28 },
] as const;

export const FOG = [0.078, 0.046, 0.068] as const;

export type Block = {
	x: number;
	y: number;
	z: number;
	sx: number;
	sy: number;
	sz: number;
	lit: number;
	hue: number;
	seed: number;
	kind: number;
	style: number;
};

export type Beacon = { x: number; y: number; z: number; phase: number };
export type Lamp = { x: number; z: number };

export type Rig = {
	x: number;
	y: number;
	z: number;
	axis: "x" | "z";
	sign: 1 | -1;
	centerX: number;
	centerZ: number;
	next: number;
	yaw: number;
	pitch: number;
	roll: number;
	lateral: number;
	speed: number;
	traveled: number;
	lastTurn: number;
	intent: -1 | 0 | 1;
	intentFor: number;
	swingFromFx: number;
	swingFromFz: number;
	swingToFx: number;
	swingToFz: number;
};

const TURN_GAP = PITCH * 0.7;
const ARC = 58;
const RING = PITCH * 3;

/** Clockwise around the square three blocks out, towers on the right. */
function wantHeading(x: number, z: number): { fx: number; fz: number } {
	const far = 48;
	if (Math.abs(x) > RING + far || Math.abs(z) > RING + far) {
		if (Math.abs(x) >= Math.abs(z)) return { fx: x > 0 ? -1 : 1, fz: 0 };
		return { fx: 0, fz: z > 0 ? -1 : 1 };
	}
	if (Math.abs(x) < RING - far && Math.abs(z) < RING - far) {
		if (Math.abs(z) >= Math.abs(x)) return { fx: 0, fz: z >= 0 ? 1 : -1 };
		return { fx: x >= 0 ? 1 : -1, fz: 0 };
	}
	const edge = 4;
	const north = z >= RING - edge;
	const south = z <= -RING + edge;
	const east = x >= RING - edge;
	const west = x <= -RING + edge;
	if (north && east) return { fx: 0, fz: -1 };
	if (south && east) return { fx: -1, fz: 0 };
	if (south && west) return { fx: 0, fz: 1 };
	if (north && west) return { fx: 1, fz: 0 };
	if (north) return { fx: 1, fz: 0 };
	if (east) return { fx: 0, fz: -1 };
	if (south) return { fx: -1, fz: 0 };
	if (west) return { fx: 0, fz: 1 };
	if (Math.abs(z) >= Math.abs(x)) return { fx: 0, fz: z >= 0 ? 1 : -1 };
	return { fx: x >= 0 ? 1 : -1, fz: 0 };
}

/** Keep the loop. Right is +1, left is -1. */
function autopilotTurn(rig: Rig): -1 | 0 | 1 {
	const x = rig.axis === "z" ? rig.centerX : rig.next;
	const z = rig.axis === "x" ? rig.centerZ : rig.next;
	const want = wantHeading(x, z);
	const straight = headingOf(rig.axis, rig.sign);
	const right = turnedHeading(rig.axis, rig.sign, 1);
	const left = turnedHeading(rig.axis, rig.sign, -1);
	const score = (h: { fx: number; fz: number }) => h.fx * want.fx + h.fz * want.fz;
	const straightScore = score(straight);
	const rightScore = score(right);
	const leftScore = score(left);
	if (straightScore >= rightScore && straightScore >= leftScore) return 0;
	return rightScore >= leftScore ? 1 : -1;
}

/** Positive lateral is +X on a north-south street and +Z on an east-west street. This is the sign of a right turn. */
function rightHand(axis: "x" | "z", sign: number) {
	return axis === "z" ? sign : -sign;
}

export function hash2(ix: number, iz: number, salt = 0): number {
	let n = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function createRig(speed = 34): Rig {
	const ring = RING;
	return {
		x: -ring + 24,
		y: 14,
		z: ring,
		axis: "x",
		sign: 1,
		centerX: -ring,
		centerZ: ring,
		next: -ring + PITCH,
		yaw: -Math.PI / 2,
		pitch: 0.16,
		roll: 0,
		lateral: 0,
		speed,
		traveled: 0,
		lastTurn: -1000,
		intent: 0,
		intentFor: -1e9,
		swingFromFx: 1,
		swingFromFz: 0,
		swingToFx: 1,
		swingToFz: 0,
	};
}

export function headingOf(axis: "x" | "z", sign: number): { fx: number; fz: number } {
	return axis === "x" ? { fx: sign, fz: 0 } : { fx: 0, fz: sign };
}

/** Right is +1, left is -1. +Z is north, +X is east. */
export function turnedHeading(axis: "x" | "z", sign: number, dir: 1 | -1): { fx: number; fz: number } {
	if (axis === "z") return headingOf("x", sign * dir);
	return headingOf("z", -sign * dir);
}

function asSign(n: number): 1 | -1 {
	return n >= 0 ? 1 : -1;
}

function nextGrid(value: number, sign: 1 | -1) {
	return sign > 0 ? Math.ceil((value + 0.02) / PITCH) * PITCH : Math.floor((value - 0.02) / PITCH) * PITCH;
}

function applyTurn(rig: Rig, dir: 1 | -1) {
	const prev = headingOf(rig.axis, rig.sign);
	const at = rig.next;
	const next = turnedHeading(rig.axis, rig.sign, dir);
	rig.swingFromFx = prev.fx;
	rig.swingFromFz = prev.fz;
	rig.swingToFx = next.fx;
	rig.swingToFz = next.fz;
	if (rig.axis === "z") {
		rig.z = at;
		rig.centerZ = at;
		rig.axis = "x";
		rig.sign = asSign(next.fx);
		rig.next = nextGrid(rig.x, rig.sign);
	} else {
		rig.x = at;
		rig.centerX = at;
		rig.axis = "z";
		rig.sign = asSign(next.fz);
		rig.next = nextGrid(rig.z, rig.sign);
	}
	rig.lateral = 0;
	rig.lastTurn = rig.traveled;
}

export function stepRig(rig: Rig, dt: number, steerX: number, steerY: number) {
	if (rig.intentFor !== rig.next) {
		rig.intent = autopilotTurn(rig);
		rig.intentFor = rig.next;
	}
	const userTurn = Math.abs(steerX) > 0.5;
	const dir: -1 | 0 | 1 = userTurn ? (steerX > 0 ? 1 : -1) : rig.intent;
	const armed = dir !== 0 && rig.traveled - rig.lastTurn > TURN_GAP;

	const moving0 = rig.axis === "x" ? rig.x : rig.z;
	const dist0 = Math.abs(rig.next - moving0);
	const into = armed && dist0 < ARC ? 1 - dist0 / ARC : 0;
	let pace = rig.speed * (1 - 0.16 * into * into);

	rig.traveled += pace * dt;
	let remaining = pace * dt;
	let guard = 0;
	let crossed = false;

	while (remaining > 1e-4 && guard++ < 6) {
		const moving = rig.axis === "x" ? rig.x : rig.z;
		const toward = Math.sign(rig.next - moving) || rig.sign;
		const dist = Math.abs(rig.next - moving);
		if (remaining < dist) {
			if (rig.axis === "x") rig.x += toward * remaining;
			else rig.z += toward * remaining;
			remaining = 0;
			break;
		}
		if (rig.axis === "x") rig.x = rig.next;
		else rig.z = rig.next;
		remaining -= dist;
		if (armed) {
			applyTurn(rig, dir as 1 | -1);
			crossed = true;
		} else {
			const at = rig.axis === "x" ? rig.x : rig.z;
			rig.next = at + rig.sign * PITCH;
		}
	}

	const carve =
		!crossed && armed && dist0 < ARC
			? smooth01(1 - dist0 / ARC) * 8.5 * dir * rightHand(rig.axis, rig.sign)
			: 0;
	const latTarget = clamp(steerX, -1, 1) * 2.1 + carve;
	rig.lateral += (latTarget - rig.lateral) * (1 - Math.exp(-2.4 * dt));
	if (rig.axis === "z") rig.x = rig.centerX + rig.lateral;
	else rig.z = rig.centerZ + rig.lateral;

	const moving = rig.axis === "x" ? rig.x : rig.z;
	const distNext = Math.abs(rig.next - moving);
	const since = rig.traveled - rig.lastTurn;
	const swinging = rig.swingFromFx !== rig.swingToFx || rig.swingFromFz !== rig.swingToFz;
	let look = headingOf(rig.axis, rig.sign);
	let inCorner = 0;
	if (since < ARC && swinging) {
		const t = smooth01(since / ARC);
		look = mixLook(
			{ fx: rig.swingFromFx, fz: rig.swingFromFz },
			{ fx: rig.swingToFx, fz: rig.swingToFz },
			0.52 + 0.48 * t,
		);
		inCorner = 1 - t;
	} else if (!crossed && armed && distNext < ARC) {
		const next = turnedHeading(rig.axis, rig.sign, dir as 1 | -1);
		const t = smooth01(1 - distNext / ARC);
		look = mixLook(look, next, t * 0.52);
		inCorner = t;
	}

	const autoY =
		12.5 +
		Math.sin(rig.traveled * 0.009) * 2.6 +
		Math.sin(rig.traveled * 0.0037 + 0.8) * 1.6 +
		inCorner * 2.6;
	const targetY = Math.abs(steerY) > 0.22 ? clamp(13 + steerY * 24, 6, 48) : clamp(autoY, 8, 24);
	rig.y += (targetY - rig.y) * (1 - Math.exp(-1.05 * dt));

	const targetYaw = Math.atan2(-look.fx, -look.fz);
	const dy = Math.atan2(Math.sin(targetYaw - rig.yaw), Math.cos(targetYaw - rig.yaw));
	const yawStep = dy * (1 - Math.exp(-(2.6 + inCorner * 1.6) * dt));
	rig.yaw += yawStep;
	rig.yaw = Math.atan2(Math.sin(rig.yaw), Math.cos(rig.yaw));
	const climb = (targetY - rig.y) * 0.02;
	const targetPitch = Math.abs(steerY) > 0.22 ? 0.14 - steerY * 0.36 : 0.12 + inCorner * 0.09 - climb;
	rig.pitch += (targetPitch - rig.pitch) * (1 - Math.exp(-1.7 * dt));
	const yawRate = yawStep / Math.max(dt, 1 / 120);
	const targetRoll = clamp(yawRate * 0.36 + clamp(steerX, -1, 1) * 0.08, -0.48, 0.48);
	rig.roll += (targetRoll - rig.roll) * (1 - Math.exp(-2.2 * dt));
}

function smooth01(t: number) {
	const x = clamp(t, 0, 1);
	return x * x * (3 - 2 * x);
}

function mixLook(a: { fx: number; fz: number }, b: { fx: number; fz: number }, t: number) {
	return { fx: a.fx + (b.fx - a.fx) * t, fz: a.fz + (b.fz - a.fz) * t };
}

function clamp(v: number, min: number, max: number) {
	return Math.max(min, Math.min(max, v));
}

/** Along-track position of car `index`. Matches the street shader. */
export function carAlong(time: number, dir: number, speed: number, index: number) {
	return dir * (time * speed + 2 + index * CAR_SPACING);
}

export function carIndexRange(camAlong: number, time: number, dir: number, speed: number, reach: number) {
	const indexAt = (along: number) => (dir * along - time * speed - 2) / CAR_SPACING;
	const a = indexAt(camAlong - reach);
	const b = indexAt(camAlong + reach);
	return [Math.floor(Math.min(a, b)) - 1, Math.ceil(Math.max(a, b)) + 1] as const;
}

function blankBlock(): Block {
	return { x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, lit: 0, hue: 0, seed: 0, kind: 0, style: 0 };
}

export function createBlocks(max: number): Block[] {
	return Array.from({ length: max }, blankBlock);
}

export function createBeacons(max: number): Beacon[] {
	return Array.from({ length: max }, () => ({ x: 0, y: 0, z: 0, phase: 0 }));
}

export function createLamps(max: number): Lamp[] {
	return Array.from({ length: max }, () => ({ x: 0, z: 0 }));
}

export function fillCity(
	cx: number,
	cz: number,
	blocks: Block[],
	beacons: Beacon[],
	lamps: Lamp[],
): { blocks: number; beacons: number; lamps: number } {
	let nb = 0;
	let nbe = 0;
	let nl = 0;

	const pushBlock = (
		x: number,
		y: number,
		z: number,
		sx: number,
		sy: number,
		sz: number,
		lit: number,
		hue: number,
		seed: number,
		kind: number,
		style: number,
	) => {
		if (nb >= blocks.length) return false;
		const b = blocks[nb]!;
		b.x = x;
		b.y = y;
		b.z = z;
		b.sx = sx;
		b.sy = sy;
		b.sz = sz;
		b.lit = lit;
		b.hue = hue;
		b.seed = seed;
		b.kind = kind;
		b.style = style;
		nb += 1;
		return true;
	};

	const addTower = (
		x: number,
		z: number,
		sx: number,
		sz: number,
		h: number,
		lit: number,
		hue: number,
		seed: number,
		style: number,
	) => {
		const tiers = h > 96 ? 3 : h > 28 ? 2 : 1;
		const cutA = 0.16 + hash2((seed * 3) | 0, 1, 6) * 0.14;
		const cutB = 0.3 + hash2((seed * 3) | 0, 2, 6) * 0.18;
		const podium = 0.16 + hash2((seed * 3) | 0, 3, 6) * 0.2;
		const fractions = tiers === 3 ? [cutA, cutB, Math.max(0.22, 1 - cutA - cutB)] : tiers === 2 ? [podium, 1 - podium] : [1];
		let y0 = 0;
		let w = sx;
		let d = sz;
		let tx = x;
		let tz = z;
		for (let t = 0; t < tiers; t++) {
			const th = h * fractions[t]!;
			const tierLit = t === 0 ? Math.max(lit, 0.35) : lit * (0.55 + 0.2 * (1 - t / tiers));
			const tierStyle = t === 0 && tiers > 1 && style === 1 ? 0 : style;
			if (!pushBlock(tx, y0 + th / 2, tz, w, th, d, tierLit, hue, seed + t * 1.37, 0, tierStyle)) return;
			y0 += th;
			if (t === tiers - 1) break;
			pushBlock(tx, y0 + 0.35, tz, w + 1.8, 0.7, d + 1.8, 0, hue, seed + 20 + t, 1, style);
			const nw = w * (0.4 + hash2((seed * 10) | 0, t, 2) * 0.28);
			const nd = d * (0.4 + hash2((seed * 10) | 0, t, 3) * 0.28);
			const corner = hash2((seed * 10) | 0, t, 8) > 0.46;
			const flipX = hash2((seed * 10) | 0, t, 4) > 0.5 ? 1 : -1;
			const flipZ = hash2((seed * 10) | 0, t, 5) > 0.5 ? 1 : -1;
			tx += corner ? (w - nw) * 0.46 * flipX : (w - nw) * (hash2((seed * 10) | 0, t, 4) - 0.5) * 0.7;
			tz += corner ? (d - nd) * 0.46 * flipZ : (d - nd) * (hash2((seed * 10) | 0, t, 5) - 0.5) * 0.7;
			w = nw;
			d = nd;
		}
		if (h > 12) {
			pushBlock(tx, y0 + 0.45, tz, w + 1.1, 0.9, d + 1.1, 0, hue, seed + 8, 1, style);
		}
		if (h > 20) {
			const pentW = Math.max(3.2, w * (0.32 + hash2((seed * 10) | 0, 1, 9) * 0.28));
			const pentD = Math.max(2.8, d * (0.28 + hash2((seed * 10) | 0, 2, 9) * 0.24));
			const px = tx + (hash2((seed * 10) | 0, 3, 9) - 0.5) * Math.max(0, w - pentW) * 0.7;
			const pz = tz + (hash2((seed * 10) | 0, 4, 9) - 0.5) * Math.max(0, d - pentD) * 0.7;
			pushBlock(px, y0 + 2.4, pz, pentW, 4.2, pentD, 0.22, hue + 0.2, seed + 9, 0, style === 1 ? 1 : 0);
			pushBlock(tx - w * 0.18, y0 + 1.15, tz + d * 0.16, Math.max(2.2, w * 0.22), 2.1, Math.max(1.8, d * 0.16), 0, hue, seed + 12, 1, style);
		}
		if (h > 52) {
			pushBlock(tx + w * 0.12, y0 + 6.4, tz - d * 0.08, 0.28, 11, 0.28, 0, hue, seed + 11, 1, style);
			if (hash2((seed * 13) | 0, 2, 11) > 0.45) {
				pushBlock(tx - w * 0.16, y0 + 4.2, tz + d * 0.12, 0.22, 6.5, 0.22, 0, hue, seed + 14, 1, style);
			}
			if (nbe < beacons.length) {
				const beacon = beacons[nbe]!;
				beacon.x = tx + w * 0.12;
				beacon.y = y0 + 12.2;
				beacon.z = tz - d * 0.08;
				beacon.phase = hash2((seed * 17) | 0, (z * 0.1) | 0, 2);
				nbe += 1;
			}
		}
	};

	const addLot = (i: number, j: number) => {
		const gate = hash2(i, j, 1);
		if (gate < 0.04) return;
		const x0 = i * PITCH + ROAD / 2 + 2.5;
		const x1 = (i + 1) * PITCH - ROAD / 2 - 2.5;
		const z0 = j * PITCH + ROAD / 2 + 2.5;
		const z1 = (j + 1) * PITCH - ROAD / 2 - 2.5;
		const lotW = x1 - x0;
		const lotD = z1 - z0;
		if (lotW < 8 || lotD < 8) return;

		const core = Math.exp(-Math.hypot((i + 0.5) * PITCH, (j + 0.5) * PITCH) / 240);
		const roll = hash2(i, j, 2);
		const cx = (x0 + x1) / 2;
		const cz = (z0 + z1) / 2;
		const seed = 1 + hash2(i, j, 10) * 90;
		const hScale = 0.7 + core * 0.6;

		if (core < 0.16) {
			if (roll < 0.4) {
				const h = 8 + hash2(i, j, 7) * 7;
				addTower(cx, cz + lotD * 0.06, lotW * 0.9, lotD * 0.62, h, 0.08 + hash2(i, j, 8) * 0.1, 0.2, seed, 2);
				pushBlock(cx, 3.3, z0 + 2.2, lotW * 0.55, 0.28, 4.2, 0.15, 0.15, seed + 4, 0, 2);
				return;
			}
			const count = 3;
			const gap = 1.5;
			const sw = (lotW - gap * (count - 1)) / count;
			pushBlock(cx, 2.1, cz, lotW * 0.96, 4.2, lotD * 0.42, 0.55, 0.12, seed, 0, 3);
			for (let s = 0; s < count; s++) {
				const h = 12 + hash2(i, j, 7 + s) * 14;
				const depth = lotD * (0.42 + hash2(i, j, 3 + s) * 0.22);
				const x = x0 + (sw + gap) * s + sw / 2;
				addTower(x, cz + lotD * 0.08, sw * 0.9, depth, h, 0.45 + hash2(i, j, 8 + s) * 0.35, 0.08, seed + s, 3);
			}
			return;
		}

		if (core < 0.42) {
			if (roll < 0.2) {
				const wing = lotW * 0.26;
				const barH = 16 + hash2(i, j, 7) * 18;
				addTower(cx, z0 + lotD * 0.22, lotW * 0.88, lotD * 0.32, barH, 0.4, 0.15, seed, 0);
				addTower(x0 + wing * 0.7, cz + lotD * 0.08, wing, lotD * 0.62, barH * (0.7 + hash2(i, j, 5) * 0.5), 0.32, 0.45, seed + 1, 1);
				addTower(x1 - wing * 0.7, cz + lotD * 0.08, wing, lotD * 0.58, barH * (0.55 + hash2(i, j, 6) * 0.45), 0.28, 0.6, seed + 2, 0);
				return;
			}
			if (roll < 0.42) {
				const gap = 3.2 + hash2(i, j, 4) * 2.4;
				const slabW = (lotW * 0.86 - gap) / 2;
				const hL = (22 + hash2(i, j, 7) * 28) * (0.8 + core);
				const hR = hL * (0.55 + hash2(i, j, 6) * 0.4);
				addTower(cx - (slabW + gap) / 2, cz, slabW, lotD * 0.7, hL, 0.34, 0.62, seed, 1);
				addTower(cx + (slabW + gap) / 2, cz + lotD * 0.04, slabW * 0.92, lotD * 0.55, hR, 0.3, 0.35, seed + 2, 0);
				const bridgeY = Math.min(hL, hR) * (0.42 + hash2(i, j, 9) * 0.2);
				pushBlock(cx, bridgeY, cz, gap + 1.2, 3.4, lotD * 0.22, 0.45, 0.5, seed + 5, 0, 1);
				return;
			}
			if (roll < 0.68) {
				pushBlock(cx, 6, cz, lotW * 0.92, 12, lotD * 0.78, 0.5, 0.2, seed, 0, 0);
				const tw = lotW * (0.28 + hash2(i, j, 4) * 0.14);
				const td = lotD * (0.28 + hash2(i, j, 5) * 0.16);
				const cornerX = hash2(i, j, 12) > 0.5 ? x1 - tw * 0.65 : x0 + tw * 0.65;
				const cornerZ = hash2(i, j, 15) > 0.5 ? z1 - td * 0.65 : z0 + td * 0.65;
				addTower(cornerX, cornerZ, tw, td, (36 + hash2(i, j, 7) * 40) * (0.75 + core), 0.3, 0.7, seed + 3, 1);
				return;
			}
			const count = roll > 0.86 ? 3 : 2;
			for (let s = 0; s < count; s++) {
				const gap = 2.2;
				const sw = (lotW - gap * (count - 1)) / count;
				const h = (14 + hash2(i, j, 7 + s) * 32) * (0.7 + core);
				const depth = lotD * (0.4 + hash2(i, j, 3 + s) * 0.4);
				const x = x0 + (sw + gap) * s + sw / 2;
				addTower(x, cz, sw * 0.92, depth, h, 0.25 + hash2(i, j, 8 + s) * 0.4, hash2(i, j, 9 + s), seed + s, s === count - 1 ? 1 : 0);
			}
			return;
		}

		if (roll > 0.78) {
			const foot = 9 + hash2(i, j, 13) * 5;
			addTower(cx, cz, foot, foot * (0.72 + hash2(i, j, 14) * 0.35), (120 + hash2(i, j, 7) * 100) * hScale, 0.32, 0.75, seed, 1);
			return;
		}
		if (roll > 0.52) {
			pushBlock(cx, 7, cz, lotW * 0.84, 14, lotD * 0.72, 0.48, 0.25, seed, 0, 0);
			const gap = 4;
			const tw = (lotW * 0.62 - gap) / 2;
			addTower(cx - (tw + gap) / 2, cz, tw, lotD * 0.34, (70 + hash2(i, j, 7) * 50) * hScale, 0.3, 0.7, seed + 1, 1);
			addTower(cx + (tw + gap) / 2, cz, tw * 0.85, lotD * 0.3, (48 + hash2(i, j, 6) * 40) * hScale, 0.26, 0.45, seed + 2, 1);
			return;
		}
		if (roll > 0.28) {
			const gap = 3.6;
			const slabW = lotW * 0.28;
			addTower(cx - slabW * 0.7, cz, slabW, lotD * 0.55, (80 + hash2(i, j, 7) * 60) * hScale, 0.28, 0.68, seed, 1);
			addTower(cx + slabW * 0.85, cz + 1.5, slabW * 0.8, lotD * 0.4, (50 + hash2(i, j, 6) * 36) * hScale, 0.34, 0.4, seed + 2, 0);
			pushBlock(cx, 28 + hash2(i, j, 9) * 16, cz, gap + slabW * 0.3, 3.2, lotD * 0.16, 0.4, 0.55, seed + 4, 0, 1);
			return;
		}
		pushBlock(cx, 5.5, cz, lotW * 0.9, 11, lotD * 0.8, 0.52, 0.18, seed, 0, 0);
		addTower(
			cx + (hash2(i, j, 12) - 0.5) * lotW * 0.28,
			cz + (hash2(i, j, 15) - 0.5) * lotD * 0.22,
			lotW * (0.3 + hash2(i, j, 4) * 0.12),
			lotD * (0.3 + hash2(i, j, 5) * 0.12),
			(60 + hash2(i, j, 7) * 55) * hScale,
			0.3,
			0.58,
			seed + 2,
			1,
		);
	};

	const radius = 8;
	const ci = Math.floor(cx / PITCH);
	const cj = Math.floor(cz / PITCH);
	for (let ring = 0; ring <= radius; ring++) {
		for (let j = -ring; j <= ring; j++) {
			for (let i = -ring; i <= ring; i++) {
				if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
				addLot(ci + i, cj + j);
				if (nb >= blocks.length) break;
			}
		}
	}

	const reach = 6;
	const spacing = LAMP_SPACING;
	const side = ROAD / 2 + 0.85;
	for (let i = ci - reach; i <= ci + reach; i++) {
		const roadX = i * PITCH;
		const z0 = Math.floor((cz - reach * PITCH) / spacing) * spacing;
		const z1 = cz + reach * PITCH;
		for (let z = z0; z <= z1 && nl + 2 <= lamps.length; z += spacing) {
			lamps[nl]!.x = roadX - side;
			lamps[nl]!.z = z;
			nl += 1;
			lamps[nl]!.x = roadX + side;
			lamps[nl]!.z = z;
			nl += 1;
		}
		const roadZ = i * PITCH;
		const x0 = Math.floor((cx - reach * PITCH) / spacing) * spacing;
		const x1 = cx + reach * PITCH;
		for (let x = x0; x <= x1 && nl + 2 <= lamps.length; x += spacing) {
			lamps[nl]!.x = x;
			lamps[nl]!.z = roadZ - side;
			nl += 1;
			lamps[nl]!.x = x;
			lamps[nl]!.z = roadZ + side;
			nl += 1;
		}
	}

	return { blocks: nb, beacons: nbe, lamps: nl };
}
