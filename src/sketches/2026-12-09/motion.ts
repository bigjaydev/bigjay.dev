// In-place walk. With two leg pairs, a hind foot lifts as the opposite front
// foot comes down, a little before that front foot plants. Further pairs are
// spread through the cycle so each one steps on its own. The spine and tail
// sway, hanging forelimbs swing, and the skin follows the bones.

import type { SkinMesh } from "./skin";
import { musclesFrom, type CreatureParams, type Joint, type Skeleton, type Vec3 } from "./skeleton";

export type Walk = {
	playing: boolean;
	speed: number;
	stride: number;
};

export const DEFAULT_WALK: Walk = {
	playing: true,
	speed: 0.75,
	stride: 0.55,
};

export type SkinBinding = {
	count: number;
	a0: Uint16Array;
	b0: Uint16Array;
	a1: Uint16Array;
	b1: Uint16Array;
	t0: Float32Array;
	t1: Float32Array;
	p0: Float32Array;
	p1: Float32Array;
	w: Float32Array;
	restNormals: Float32Array;
};

type Leg = {
	hip: number;
	mid: number;
	end: number;
	tip: number;
	planted: boolean;
	upper: number;
	lower: number;
	footOff: Vec3;
	along: number;
	lateral: number;
	plantY: number;
	pole: Vec3;
	spine: number;
	left: boolean;
	phase: number;
};

type PoseCache = {
	spine: number[];
	neck: number[];
	tail: number[];
	head: number[];
	legs: Leg[];
	hingeJoints: number[];
	forward: Vec3;
	side: Vec3;
};

const caches = new WeakMap<Skeleton, PoseCache>();
const scratch: Vec3 = { x: 0, y: 0, z: 0 };

// Long ground contact, so the two feet that aren't in the diagonal exchange stay down.
const STANCE = 0.66;
// The front foot lands this far after the opposite hind foot has started to lift.
const LEAD = 0.06;

function add(a: Vec3, b: Vec3): Vec3 {
	return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: Vec3, b: Vec3): Vec3 {
	return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function mul(a: Vec3, s: number): Vec3 {
	return { x: a.x * s, y: a.y * s, z: a.z * s };
}

function dot(a: Vec3, b: Vec3) {
	return a.x * b.x + a.y * b.y + a.z * b.z;
}

function len(a: Vec3) {
	return Math.hypot(a.x, a.y, a.z);
}

function norm(a: Vec3): Vec3 {
	const l = len(a);
	if (l < 1e-8) return { x: 1, y: 0, z: 0 };
	return mul(a, 1 / l);
}

function lerp(a: number, b: number, t: number) {
	return a + (b - a) * t;
}

function smooth(t: number) {
	return t * t * (3 - 2 * t);
}

function frac(value: number) {
	return value - Math.floor(value);
}

function rotate(p: Vec3, axis: Vec3, angle: number): Vec3 {
	const k = norm(axis);
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	const t = 1 - c;
	return {
		x:
			(t * k.x * k.x + c) * p.x + (t * k.x * k.y - s * k.z) * p.y + (t * k.x * k.z + s * k.y) * p.z,
		y:
			(t * k.x * k.y + s * k.z) * p.x + (t * k.y * k.y + c) * p.y + (t * k.y * k.z - s * k.x) * p.z,
		z:
			(t * k.x * k.z - s * k.y) * p.x + (t * k.y * k.z + s * k.x) * p.y + (t * k.z * k.z + c) * p.z,
	};
}

function rotateAroundPoint(p: Vec3, origin: Vec3, axis: Vec3, angle: number) {
	return add(origin, rotate(sub(p, origin), axis, angle));
}

function twoBone(hip: Vec3, target: Vec3, upper: number, lower: number, pole: Vec3): Vec3 {
	const delta = sub(target, hip);
	const dist = Math.min(Math.max(len(delta), Math.abs(upper - lower) + 1e-4), upper + lower - 1e-4);
	const dir = norm(delta);
	const cosA = Math.min(
		1,
		Math.max(-1, (upper * upper + dist * dist - lower * lower) / (2 * upper * dist)),
	);
	const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
	let poleDir = sub(pole, mul(dir, dot(pole, dir)));
	if (len(poleDir) < 1e-5) poleDir = { x: 0, y: 1, z: 0 };
	else poleDir = norm(poleDir);
	return add(hip, add(mul(dir, cosA * upper), mul(poleDir, sinA * upper)));
}

function bendPole(hip: Vec3, knee: Vec3, ankle: Vec3): Vec3 {
	const dir = norm(sub(ankle, hip));
	const along = dot(sub(knee, hip), dir);
	const pole = sub(knee, add(hip, mul(dir, along)));
	if (len(pole) < 1e-5) return { x: 0, y: 1, z: 0 };
	return norm(pole);
}

function phaseForPlant(plant: number) {
	const wrapped = plant - Math.floor(plant);
	return wrapped === 0 ? 0 : 1 - wrapped;
}

function assignPhases(legs: Leg[], joints: Joint[], forward: Vec3) {
	const station = (leg: Leg) => {
		const p = joints[leg.hip]!.position;
		return p.x * forward.x + p.z * forward.z;
	};
	const byStation = (a: Leg, b: Leg) => station(a) - station(b);
	for (const left of [true, false]) {
		const side = legs.filter((leg) => leg.planted && leg.left === left).sort(byStation);
		const hind = left ? 0 : 0.5;
		if (side.length > 2) {
			for (let i = 0; i < side.length; i++) {
				side[i]!.phase = phaseForPlant(hind + i / side.length);
			}
			continue;
		}
		const oppositeLift = (left ? 0.5 : 0) + STANCE;
		const fore = oppositeLift + LEAD - Math.floor(oppositeLift + LEAD);
		for (let i = 0; i < side.length; i++) {
			const t = side.length === 1 ? 0 : i / (side.length - 1);
			side[i]!.phase = phaseForPlant(hind + (fore - hind) * t);
		}
	}
	for (const left of [true, false]) {
		const side = legs.filter((leg) => !leg.planted && leg.left === left).sort(byStation);
		for (let i = 0; i < side.length; i++) {
			const step = side.length <= 1 ? 0 : i / side.length;
			side[i]!.phase = left ? step : step + 0.5;
		}
	}
}

function named(joints: Joint[], name: string) {
	return joints.findIndex((joint) => joint.name === name);
}

function numbered(joints: Joint[], prefix: string) {
	const found: { n: number; index: number }[] = [];
	for (let i = 0; i < joints.length; i++) {
		const name = joints[i]!.name;
		if (!name.startsWith(prefix)) continue;
		const n = Number(name.slice(prefix.length));
		if (!Number.isFinite(n)) continue;
		found.push({ n, index: i });
	}
	found.sort((a, b) => a.n - b.n);
	return found.map((item) => item.index);
}

function buildCache(rest: Skeleton): PoseCache {
	const joints = rest.joints;
	const spine = numbered(joints, "spine.");
	const neck = numbered(joints, "neck.");
	const tail = numbered(joints, "tail.");
	const head: number[] = [];
	for (let i = 0; i < joints.length; i++) {
		const kind = joints[i]!.kind;
		if (kind === "skull" || kind === "eye") head.push(i);
	}
	const a = joints[spine[0] ?? 0]?.position ?? { x: 0, y: 0, z: 0 };
	const b = joints[spine[spine.length - 1] ?? 0]?.position ?? { x: 1, y: 0, z: 0 };
	let fx = b.x - a.x;
	let fz = b.z - a.z;
	const fl = Math.hypot(fx, fz);
	if (fl < 0.05) {
		fx = 1;
		fz = 0;
	} else {
		fx /= fl;
		fz /= fl;
	}
	const forward = { x: fx, y: 0, z: fz };
	const side = { x: -fz, y: 0, z: fx };

	const legs: Leg[] = [];
	for (let pair = 0; pair < 4; pair++) {
		for (const which of ["L", "R"] as const) {
			const hip = named(joints, `pair${pair}.${which}.hip`);
			if (hip < 0) continue;
			const knee = named(joints, `pair${pair}.${which}.knee`);
			const elbow = named(joints, `pair${pair}.${which}.elbow`);
			const mid = knee >= 0 ? knee : elbow;
			const ankle = named(joints, `pair${pair}.${which}.ankle`);
			const wrist = named(joints, `pair${pair}.${which}.wrist`);
			const end = ankle >= 0 ? ankle : wrist;
			const foot = named(joints, `pair${pair}.${which}.foot`);
			const hand = named(joints, `pair${pair}.${which}.hand`);
			const tip = foot >= 0 ? foot : hand;
			if (mid < 0 || end < 0 || tip < 0) continue;
			const hipP = joints[hip]!.position;
			const midP = joints[mid]!.position;
			const endP = joints[end]!.position;
			const tipP = joints[tip]!.position;
			let spineId = spine[0] ?? 0;
			let best = Infinity;
			for (const id of spine) {
				const p = joints[id]!.position;
				const d = (p.x - hipP.x) ** 2 + (p.y - hipP.y) ** 2 + (p.z - hipP.z) ** 2;
				if (d < best) {
					best = d;
					spineId = id;
				}
			}
			const fromHip = sub(endP, hipP);
			legs.push({
				hip,
				mid,
				end,
				tip,
				planted: knee >= 0,
				upper: len(sub(midP, hipP)),
				lower: len(sub(endP, midP)),
				footOff: sub(tipP, endP),
				along: dot(fromHip, forward),
				lateral: dot(fromHip, side),
				plantY: endP.y,
				pole: bendPole(hipP, midP, endP),
				spine: spineId,
				left: which === "L",
				phase: 0,
			});
		}
	}
	assignPhases(legs, joints, forward);

	const hingeJoints = rest.hinges.map((hinge) => {
		let best = 0;
		let bestD = Infinity;
		for (let i = 0; i < joints.length; i++) {
			const p = joints[i]!.position;
			const d =
				(p.x - hinge.position.x) ** 2 +
				(p.y - hinge.position.y) ** 2 +
				(p.z - hinge.position.z) ** 2;
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		return best;
	});

	return { spine, neck, tail, head, legs, hingeJoints, forward, side };
}

function cacheFor(rest: Skeleton) {
	let found = caches.get(rest);
	if (!found) {
		found = buildCache(rest);
		caches.set(rest, found);
	}
	return found;
}

export function poseCreature(
	rest: Skeleton,
	params: CreatureParams,
	cycle: number,
	stride: number,
): Skeleton {
	const amount = Math.min(1, Math.max(0, stride));
	const cache = cacheFor(rest);
	const joints = rest.joints.map((joint) => ({
		name: joint.name,
		kind: joint.kind,
		radius: joint.radius,
		position: { x: joint.position.x, y: joint.position.y, z: joint.position.z },
	}));
	const step = cycle * Math.PI * 2;
	const sway = 0.01 + amount * 0.018;
	const bob = 0.005 + amount * 0.01;
	const ox = new Float64Array(joints.length);
	const oy = new Float64Array(joints.length);
	const oz = new Float64Array(joints.length);
	const { spine, forward, side } = cache;

	for (let i = 0; i < spine.length; i++) {
		const station = spine.length <= 1 ? 0.5 : i / (spine.length - 1);
		const lateral = Math.sin(step - station * 2.4) * sway;
		const vertical = Math.sin(step * 2 - station * 1.5) * bob;
		const id = spine[i]!;
		ox[id] = side.x * lateral;
		oy[id] = vertical;
		oz[id] = side.z * lateral;
		const p = joints[id]!.position;
		p.x += ox[id]!;
		p.y += oy[id]!;
		p.z += oz[id]!;
	}

	const root = spine[0] ?? -1;
	const crown = spine[spine.length - 1] ?? -1;
	for (const id of cache.neck) {
		const p = joints[id]!.position;
		if (crown >= 0) {
			p.x += ox[crown]!;
			p.y += oy[crown]!;
			p.z += oz[crown]!;
		}
	}
	const pivotId = cache.neck.length > 0 ? cache.neck[cache.neck.length - 1]! : crown;
	if (pivotId >= 0) {
		const pivot = joints[pivotId]!.position;
		const nod = Math.sin(step * 2) * (0.04 + amount * 0.05);
		for (const id of cache.head) {
			const p = joints[id]!.position;
			if (crown >= 0) {
				p.x += ox[crown]!;
				p.y += oy[crown]!;
				p.z += oz[crown]!;
			}
			joints[id]!.position = rotateAroundPoint(p, pivot, side, nod);
		}
	}

	const wagAmp = 0.018 + amount * 0.065;
	for (let i = 0; i < cache.tail.length; i++) {
		const t = (i + 1) / cache.tail.length;
		const wag = Math.sin(step * 1.35 - t * 5.2) * wagAmp * t;
		const p = joints[cache.tail[i]!]!.position;
		if (root >= 0) {
			p.x += ox[root]!;
			p.y += oy[root]!;
			p.z += oz[root]!;
		}
		p.x += side.x * wag;
		p.z += side.z * wag;
		if (p.y < 0) p.y = 0;
	}

	for (const leg of cache.legs) {
		const hip = joints[leg.hip]!.position;
		hip.x += ox[leg.spine] ?? 0;
		hip.y += oy[leg.spine] ?? 0;
		hip.z += oz[leg.spine] ?? 0;
		if (!leg.planted) {
			const angle = Math.sin((cycle + leg.phase) * Math.PI * 2) * (0.16 + amount * 0.42);
			const restHip = rest.joints[leg.hip]!.position;
			const delta = sub(hip, restHip);
			for (const id of [leg.mid, leg.end, leg.tip]) {
				joints[id]!.position = add(
					rotateAroundPoint(rest.joints[id]!.position, restHip, side, angle),
					delta,
				);
			}
			continue;
		}
		const reach = leg.upper + leg.lower;
		const stepLen = reach * 0.4 * amount;
		const lift = reach * 0.14 * amount;
		const local = frac(cycle + leg.phase);
		let footX = 0;
		let footY = 0;
		if (local < STANCE) {
			footX = lerp(stepLen, -stepLen, smooth(local / STANCE));
		} else {
			const u = (local - STANCE) / (1 - STANCE);
			footX = lerp(-stepLen, stepLen, smooth(u));
			footY = Math.sin(u * Math.PI) * lift;
		}
		const along = leg.along + footX;
		let target: Vec3 = {
			x: hip.x + forward.x * along + side.x * leg.lateral,
			y: Math.max(0, leg.plantY + footY),
			z: hip.z + forward.z * along + side.z * leg.lateral,
		};
		const minD = Math.abs(leg.upper - leg.lower) + 0.001;
		const maxD = reach * 0.985;
		const dx = target.x - hip.x;
		const dy = target.y - hip.y;
		const dz = target.z - hip.z;
		const dist = Math.hypot(dx, dy, dz);
		if (dist > 1e-6) {
			const clamped = Math.min(maxD, Math.max(minD, dist));
			const scale = clamped / dist;
			target = { x: hip.x + dx * scale, y: hip.y + dy * scale, z: hip.z + dz * scale };
		}
		if (target.y < 0) target.y = 0;
		joints[leg.mid]!.position = twoBone(hip, target, leg.upper, leg.lower, add(hip, leg.pole));
		joints[leg.end]!.position = target;
		const foot = add(target, leg.footOff);
		if (foot.y < 0) foot.y = 0;
		joints[leg.tip]!.position = foot;
	}

	const posed: Skeleton = {
		joints,
		bones: rest.bones,
		hinges: cache.hingeJoints.map((index, hingeIndex) => ({
			position: { ...joints[index]!.position },
			axis: rest.hinges[hingeIndex]!.axis,
		})),
		muscles: [],
	};
	posed.muscles = musclesFrom(joints, params);
	return posed;
}

function rotateFromTo(
	fx: number,
	fy: number,
	fz: number,
	tx: number,
	ty: number,
	tz: number,
	vx: number,
	vy: number,
	vz: number,
	out: Vec3,
) {
	const fl = Math.hypot(fx, fy, fz);
	const tl = Math.hypot(tx, ty, tz);
	if (fl < 1e-8 || tl < 1e-8) {
		out.x = vx;
		out.y = vy;
		out.z = vz;
		return;
	}
	fx /= fl;
	fy /= fl;
	fz /= fl;
	tx /= tl;
	ty /= tl;
	tz /= tl;
	const c = fx * tx + fy * ty + fz * tz;
	if (c > 0.9999) {
		out.x = vx;
		out.y = vy;
		out.z = vz;
		return;
	}
	let ax = fy * tz - fz * ty;
	let ay = fz * tx - fx * tz;
	let az = fx * ty - fy * tx;
	const s = Math.hypot(ax, ay, az);
	if (s < 1e-8) {
		if (Math.abs(fy) < 0.9) {
			ax = 0;
			ay = 1;
			az = 0;
		} else {
			ax = 1;
			ay = 0;
			az = 0;
		}
		const along = ax * vx + ay * vy + az * vz;
		out.x = -vx + ax * along * 2;
		out.y = -vy + ay * along * 2;
		out.z = -vz + az * along * 2;
		return;
	}
	ax /= s;
	ay /= s;
	az /= s;
	const kx = ay * vz - az * vy;
	const ky = az * vx - ax * vz;
	const kz = ax * vy - ay * vx;
	const along = ax * vx + ay * vy + az * vz;
	const oneC = 1 - c;
	out.x = vx * c + kx * s + ax * along * oneC;
	out.y = vy * c + ky * s + ay * along * oneC;
	out.z = vz * c + kz * s + az * along * oneC;
}

export function bindSkin(mesh: SkinMesh, rest: Skeleton): SkinBinding {
	const count = mesh.positions.length / 3;
	const binding: SkinBinding = {
		count,
		a0: new Uint16Array(count),
		b0: new Uint16Array(count),
		a1: new Uint16Array(count),
		b1: new Uint16Array(count),
		t0: new Float32Array(count),
		t1: new Float32Array(count),
		p0: new Float32Array(count * 3),
		p1: new Float32Array(count * 3),
		w: new Float32Array(count),
		restNormals: new Float32Array(mesh.normals),
	};
	const bones = rest.bones.filter((bone) => bone.kind !== "eye");
	if (bones.length === 0 || count === 0) return binding;
	const ax = new Float32Array(bones.length);
	const ay = new Float32Array(bones.length);
	const az = new Float32Array(bones.length);
	const bx = new Float32Array(bones.length);
	const by = new Float32Array(bones.length);
	const bz = new Float32Array(bones.length);
	const ja = new Uint16Array(bones.length);
	const jb = new Uint16Array(bones.length);
	for (let i = 0; i < bones.length; i++) {
		const bone = bones[i]!;
		const a = rest.joints[bone.a]!.position;
		const b = rest.joints[bone.b]!.position;
		ja[i] = bone.a;
		jb[i] = bone.b;
		ax[i] = a.x;
		ay[i] = a.y;
		az[i] = a.z;
		bx[i] = b.x;
		by[i] = b.y;
		bz[i] = b.z;
	}
	for (let v = 0; v < count; v++) {
		const px = mesh.positions[v * 3]!;
		const py = mesh.positions[v * 3 + 1]!;
		const pz = mesh.positions[v * 3 + 2]!;
		let best = 0;
		let second = 0;
		let bestD = Infinity;
		let secondD = Infinity;
		for (let i = 0; i < bones.length; i++) {
			const abx = bx[i]! - ax[i]!;
			const aby = by[i]! - ay[i]!;
			const abz = bz[i]! - az[i]!;
			const ab2 = abx * abx + aby * aby + abz * abz;
			let t = 0;
			if (ab2 > 1e-10) {
				t = ((px - ax[i]!) * abx + (py - ay[i]!) * aby + (pz - az[i]!) * abz) / ab2;
				if (t < 0) t = 0;
				else if (t > 1) t = 1;
			}
			const dx = px - (ax[i]! + abx * t);
			const dy = py - (ay[i]! + aby * t);
			const dz = pz - (az[i]! + abz * t);
			const d = dx * dx + dy * dy + dz * dz;
			if (d < bestD) {
				second = best;
				secondD = bestD;
				best = i;
				bestD = d;
			} else if (d < secondD) {
				second = i;
				secondD = d;
			}
		}
		const store = (slot: 0 | 1, bone: number) => {
			const abx = bx[bone]! - ax[bone]!;
			const aby = by[bone]! - ay[bone]!;
			const abz = bz[bone]! - az[bone]!;
			const ab = Math.hypot(abx, aby, abz);
			const dirx = ab > 1e-8 ? abx / ab : 1;
			const diry = ab > 1e-8 ? aby / ab : 0;
			const dirz = ab > 1e-8 ? abz / ab : 0;
			const rx = px - ax[bone]!;
			const ry = py - ay[bone]!;
			const rz = pz - az[bone]!;
			const along = rx * dirx + ry * diry + rz * dirz;
			const t = ab > 1e-8 ? along / ab : 0;
			if (slot === 0) {
				binding.a0[v] = ja[bone]!;
				binding.b0[v] = jb[bone]!;
				binding.t0[v] = t;
				binding.p0[v * 3] = rx - dirx * along;
				binding.p0[v * 3 + 1] = ry - diry * along;
				binding.p0[v * 3 + 2] = rz - dirz * along;
			} else {
				binding.a1[v] = ja[bone]!;
				binding.b1[v] = jb[bone]!;
				binding.t1[v] = t;
				binding.p1[v * 3] = rx - dirx * along;
				binding.p1[v * 3 + 1] = ry - diry * along;
				binding.p1[v * 3 + 2] = rz - dirz * along;
			}
		};
		store(0, best);
		store(1, second);
		const da = Math.sqrt(bestD);
		const db = Math.sqrt(secondD);
		binding.w[v] = second === best || db > da * 4 ? 1 : db / (da + db);
	}
	return binding;
}

function influence(
	rest: Skeleton,
	posed: Skeleton,
	a: number,
	b: number,
	t: number,
	px: number,
	py: number,
	pz: number,
	out: Vec3,
) {
	const ra = rest.joints[a]!.position;
	const rb = rest.joints[b]!.position;
	const pa = posed.joints[a]!.position;
	const pb = posed.joints[b]!.position;
	rotateFromTo(
		rb.x - ra.x,
		rb.y - ra.y,
		rb.z - ra.z,
		pb.x - pa.x,
		pb.y - pa.y,
		pb.z - pa.z,
		px,
		py,
		pz,
		out,
	);
	const poseLen = Math.hypot(pb.x - pa.x, pb.y - pa.y, pb.z - pa.z);
	const inv = poseLen > 1e-8 ? poseLen / poseLen : 0;
	const dirx = inv ? (pb.x - pa.x) / poseLen : 1;
	const diry = inv ? (pb.y - pa.y) / poseLen : 0;
	const dirz = inv ? (pb.z - pa.z) / poseLen : 0;
	out.x += pa.x + dirx * t * poseLen;
	out.y += pa.y + diry * t * poseLen;
	out.z += pa.z + dirz * t * poseLen;
}

export function deformSkin(
	binding: SkinBinding,
	rest: Skeleton,
	posed: Skeleton,
	positions: Float32Array,
	normals: Float32Array,
) {
	const count = Math.min(binding.count, positions.length / 3);
	const other: Vec3 = { x: 0, y: 0, z: 0 };
	for (let v = 0; v < count; v++) {
		const w = binding.w[v]!;
		influence(
			rest,
			posed,
			binding.a0[v]!,
			binding.b0[v]!,
			binding.t0[v]!,
			binding.p0[v * 3]!,
			binding.p0[v * 3 + 1]!,
			binding.p0[v * 3 + 2]!,
			scratch,
		);
		const x0 = scratch.x;
		const y0 = scratch.y;
		const z0 = scratch.z;
		influence(
			rest,
			posed,
			binding.a1[v]!,
			binding.b1[v]!,
			binding.t1[v]!,
			binding.p1[v * 3]!,
			binding.p1[v * 3 + 1]!,
			binding.p1[v * 3 + 2]!,
			other,
		);
		positions[v * 3] = x0 * w + other.x * (1 - w);
		positions[v * 3 + 1] = y0 * w + other.y * (1 - w);
		positions[v * 3 + 2] = z0 * w + other.z * (1 - w);

		const nx = binding.restNormals[v * 3]!;
		const ny = binding.restNormals[v * 3 + 1]!;
		const nz = binding.restNormals[v * 3 + 2]!;
		const ra = rest.joints[binding.a0[v]!]!.position;
		const rb = rest.joints[binding.b0[v]!]!.position;
		const pa = posed.joints[binding.a0[v]!]!.position;
		const pb = posed.joints[binding.b0[v]!]!.position;
		rotateFromTo(
			rb.x - ra.x,
			rb.y - ra.y,
			rb.z - ra.z,
			pb.x - pa.x,
			pb.y - pa.y,
			pb.z - pa.z,
			nx,
			ny,
			nz,
			scratch,
		);
		let nnx = scratch.x * w;
		let nny = scratch.y * w;
		let nnz = scratch.z * w;
		if (w < 0.999) {
			const ra2 = rest.joints[binding.a1[v]!]!.position;
			const rb2 = rest.joints[binding.b1[v]!]!.position;
			const pa2 = posed.joints[binding.a1[v]!]!.position;
			const pb2 = posed.joints[binding.b1[v]!]!.position;
			rotateFromTo(
				rb2.x - ra2.x,
				rb2.y - ra2.y,
				rb2.z - ra2.z,
				pb2.x - pa2.x,
				pb2.y - pa2.y,
				pb2.z - pa2.z,
				nx,
				ny,
				nz,
				scratch,
			);
			nnx += scratch.x * (1 - w);
			nny += scratch.y * (1 - w);
			nnz += scratch.z * (1 - w);
		}
		const nl = Math.hypot(nnx, nny, nnz) || 1;
		normals[v * 3] = nnx / nl;
		normals[v * 3 + 1] = nny / nl;
		normals[v * 3 + 2] = nnz / nl;
	}
}
