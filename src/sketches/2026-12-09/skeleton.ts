// Procedural creature skeleton in meters. Y is up, the animal faces +X.
// The spine is built flat, then tilted for an upright posture. Legs plant
// when the hip can reach the ground; higher pairs hang as forelimbs.

export type AnkleAxis = "pitch" | "roll";
export type KneeDirection = "forward" | "back";

export const MAX_PAIRS = 4;

export type LegPair = {
	/** 0 sits at the rear of the spine, 1 at the front. */
	station: number;
	length: number;
	stance: number;
	knee: KneeDirection;
	ankleAxis: AnkleAxis;
	ankleBend: number;
	upperMuscle: number;
	lowerMuscle: number;
};

export function createPair(over: Partial<LegPair> = {}): LegPair {
	return {
		station: 0.5,
		length: 0.72,
		stance: 0.2,
		knee: "forward",
		ankleAxis: "pitch",
		ankleBend: 0.35,
		upperMuscle: 0.065,
		lowerMuscle: 0.045,
		...over,
	};
}

export type CreatureParams = {
	upright: boolean;
	spineLength: number;
	vertebrae: number;
	neckLength: number;
	pairs: LegPair[];
	tail: boolean;
	tailLength: number;
	torsoMuscle: number;
	neckMuscle: number;
	tailMuscle: number;
	jawMuscle: number;
	skinThickness: number;
	skinBlend: number;
	skinTransparent: boolean;
	skullSize: number;
	snoutLength: number;
	eyeDirection: number;
};

export const DEFAULT_PARAMS: CreatureParams = {
	upright: false,
	spineLength: 1.05,
	vertebrae: 7,
	neckLength: 0.42,
	pairs: [
		createPair({ station: 0.08, knee: "forward" }),
		createPair({ station: 0.92, knee: "back" }),
	],
	tail: true,
	tailLength: 0.7,
	torsoMuscle: 0.075,
	neckMuscle: 0.048,
	tailMuscle: 0.035,
	jawMuscle: 0.026,
	skinThickness: 0.018,
	skinBlend: 0.65,
	skinTransparent: true,
	skullSize: 1,
	snoutLength: 0.38,
	eyeDirection: 0.35,
};

export type JointKind = "spine" | "tail" | "skull" | "limb" | "foot" | "eye";

export type Joint = {
	name: string;
	position: Vec3;
	radius: number;
	kind: JointKind;
};

export type Bone = {
	a: number;
	b: number;
	kind: JointKind;
};

export type Hinge = {
	position: Vec3;
	axis: Vec3;
};

export type Muscle = {
	name: string;
	center: Vec3;
	direction: Vec3;
	length: number;
	radius: number;
};

export type Skeleton = {
	joints: Joint[];
	bones: Bone[];
	hinges: Hinge[];
	muscles: Muscle[];
};

export type Vec3 = { x: number; y: number; z: number };

const DEG = Math.PI / 180;
const POSTURE_ANGLE = 76 * DEG;
const ANKLE_SWING = 70 * DEG;

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function num(value: number, min: number, max: number, fallback: number) {
	if (!Number.isFinite(value)) return fallback;
	return clamp(value, min, max);
}

function v(x = 0, y = 0, z = 0): Vec3 {
	return { x, y, z };
}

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

function lerpV(a: Vec3, b: Vec3, t: number): Vec3 {
	return add(mul(a, 1 - t), mul(b, t));
}

function rotateZ(p: Vec3, angle: number): Vec3 {
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	return { x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z };
}

function rotateAround(p: Vec3, axis: Vec3, angle: number): Vec3 {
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

function twoBone(hip: Vec3, target: Vec3, upper: number, lower: number, pole: Vec3): Vec3 {
	const delta = sub(target, hip);
	const dist = clamp(len(delta), Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4);
	const dir = norm(delta);
	const cosA = clamp((upper * upper + dist * dist - lower * lower) / (2 * upper * dist), -1, 1);
	const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
	let poleDir = sub(pole, mul(dir, dot(pole, dir)));
	if (len(poleDir) < 1e-5) poleDir = { x: 0, y: 1, z: 0 };
	poleDir = norm(poleDir);
	return add(hip, add(mul(dir, cosA * upper), mul(poleDir, sinA * upper)));
}

function sampleChain(chain: Vec3[], t: number) {
	const scaled = clamp(t, 0, 1) * (chain.length - 1);
	const index = Math.min(chain.length - 2, Math.floor(scaled));
	return { index, point: lerpV(chain[index]!, chain[index + 1]!, scaled - index) };
}

export function creatureLine(params: CreatureParams) {
	const posture = params.upright ? "Upright" : "Horizontal";
	const count = params.pairs.length * 2;
	const legs = `${count} ${count === 1 ? "leg" : "legs"}`;
	const tail = params.tail ? `tail ${params.tailLength.toFixed(2)} m` : "no tail";
	return `${posture} · spine ${params.spineLength.toFixed(2)} m · ${legs} · ${tail}`;
}

function readPairs(input: CreatureParams): LegPair[] {
	const source = Array.isArray(input.pairs)
		? input.pairs.slice(0, MAX_PAIRS)
		: DEFAULT_PARAMS.pairs;
	return source.map((pair) => ({
		station: num(pair?.station, 0, 1, 0.5),
		length: num(pair?.length, 0.25, 1.7, 0.72),
		stance: num(pair?.stance, 0.06, 0.7, 0.2),
		knee: pair?.knee === "back" ? "back" : "forward",
		ankleAxis: pair?.ankleAxis === "roll" ? "roll" : "pitch",
		ankleBend: num(pair?.ankleBend, -1, 1, 0.35),
		upperMuscle: num(pair?.upperMuscle, 0, 0.22, 0.065),
		lowerMuscle: num(pair?.lowerMuscle, 0, 0.18, 0.045),
	}));
}

export function buildSkeleton(input: CreatureParams): Skeleton {
	const spineLength = num(input.spineLength, 0.35, 2.4, DEFAULT_PARAMS.spineLength);
	const vertebrae = Math.round(num(input.vertebrae, 3, 16, DEFAULT_PARAMS.vertebrae));
	const neckLength = num(input.neckLength, 0.08, 1.15, DEFAULT_PARAMS.neckLength);
	const tailLength = num(input.tailLength, 0.15, 2.4, DEFAULT_PARAMS.tailLength);
	const skullSize = num(input.skullSize, 0.55, 1.8, 1);
	const snoutLength = num(input.snoutLength, 0, 1.2, DEFAULT_PARAMS.snoutLength);
	const eyeDirection = num(input.eyeDirection, 0, 1, DEFAULT_PARAMS.eyeDirection);
	const upright = input.upright;
	const pairs = readPairs(input);
	const reachOf = (length: number) => length * 0.92;
	const lift =
		pairs.length === 0 ? 0.16 : Math.min(...pairs.map((pair) => reachOf(pair.length))) * 0.84;
	const posture = upright ? POSTURE_ANGLE : 0;

	const localSpine: Vec3[] = [];
	for (let i = 0; i < vertebrae; i++) {
		const t = vertebrae === 1 ? 0 : i / (vertebrae - 1);
		const arch = Math.sin(t * Math.PI) * Math.min(0.09, spineLength * 0.055);
		localSpine.push(v(t * spineLength, arch, 0));
	}

	const place = (p: Vec3) => {
		const rotated = rotateZ(p, posture);
		rotated.y += lift;
		return rotated;
	};

	const joints: Joint[] = [];
	const bones: Bone[] = [];
	const hinges: Hinge[] = [];
	const ankleMarks: { index: number; axis: Vec3 }[] = [];

	const put = (name: string, position: Vec3, radius: number, kind: JointKind) => {
		joints.push({ name, position, radius, kind });
		return joints.length - 1;
	};
	const link = (a: number, b: number, kind: JointKind) => {
		bones.push({ a, b, kind });
	};

	const spineIds: number[] = [];
	localSpine.forEach((point, i) => {
		const t = localSpine.length === 1 ? 0 : i / (localSpine.length - 1);
		const radius = lerp(0.034, 0.04, Math.sin(t * Math.PI));
		spineIds.push(put(`spine.${i}`, place(point), radius, "spine"));
	});
	for (let i = 0; i < spineIds.length - 1; i++) link(spineIds[i]!, spineIds[i + 1]!, "spine");

	const forwardFlat = norm(v(Math.cos(posture), 0, 0));
	const spinal = norm(
		sub(
			joints[spineIds[spineIds.length - 1]!]!.position,
			joints[spineIds[Math.max(0, spineIds.length - 2)]!]!.position,
		),
	);
	const headAim = norm(add(mul(forwardFlat, upright ? 0.5 : 1), v(0, upright ? 0.95 : 0.4, 0)));
	const neckCount = clamp(Math.round(neckLength / 0.12), 2, 12);
	const neckIds: number[] = [];
	let neckCursor = joints[spineIds[spineIds.length - 1]!]!.position;
	let neckDir = spinal;
	for (let i = 1; i <= neckCount; i++) {
		const t = i / neckCount;
		neckDir = norm(lerpV(spinal, headAim, t));
		neckCursor = add(neckCursor, mul(neckDir, neckLength / neckCount));
		neckIds.push(put(`neck.${i}`, { ...neckCursor }, lerp(0.036, 0.03, t), "spine"));
	}
	link(spineIds[spineIds.length - 1]!, neckIds[0]!, "spine");
	for (let i = 0; i < neckIds.length - 1; i++) link(neckIds[i]!, neckIds[i + 1]!, "spine");

	const neckEnd = joints[neckIds[neckIds.length - 1]!]!.position;
	const craniumLen = 0.17 * skullSize;
	const snoutDir = norm(v(forwardFlat.x, -0.14, forwardFlat.z));
	const skullPos = add(neckEnd, add(mul(neckDir, craniumLen * 0.42), v(0, 0.02 * skullSize, 0)));
	const skullId = put("skull", skullPos, 0.04 * Math.sqrt(skullSize), "skull");
	link(neckIds[neckIds.length - 1]!, skullId, "skull");

	const craniumFront = add(skullPos, mul(neckDir, craniumLen * 0.55));
	const craniumId = put("cranium", craniumFront, 0.032 * Math.sqrt(skullSize), "skull");
	link(skullId, craniumId, "skull");

	if (snoutLength > 0.01) {
		const nose = add(craniumFront, mul(snoutDir, snoutLength));
		const noseId = put(
			"snout",
			nose,
			lerp(0.026, 0.014, Math.min(1, snoutLength)) * skullSize,
			"skull",
		);
		link(craniumId, noseId, "skull");
	}

	const jawHinge = put(
		"jaw",
		add(skullPos, v(0, -0.05 * skullSize, 0)),
		0.024 * skullSize,
		"skull",
	);
	const jawTip = put(
		"jaw.tip",
		add(
			joints[jawHinge]!.position,
			add(mul(snoutDir, craniumLen * 0.45 + snoutLength), v(0, -0.018 * skullSize, 0)),
		),
		0.016 * skullSize,
		"skull",
	);
	link(skullId, jawHinge, "skull");
	link(jawHinge, jawTip, "skull");

	const lateral = lerp(0.072 * skullSize, 0.03 * skullSize, eyeDirection);
	const advance = lerp(0, craniumLen * 0.5, eyeDirection);
	for (const side of [1, -1] as const) {
		const eyePos = add(
			skullPos,
			add(mul(forwardFlat, advance), v(0, 0.012 * skullSize, side * lateral)),
		);
		const gaze = norm(add(mul(forwardFlat, eyeDirection), v(0, 0.05, side * (1 - eyeDirection))));
		const eyeId = put(side === 1 ? "eye.L" : "eye.R", eyePos, 0.02 * skullSize, "eye");
		const gazeId = put(
			side === 1 ? "gaze.L" : "gaze.R",
			add(eyePos, mul(gaze, 0.12 * skullSize + 0.06)),
			0.011,
			"eye",
		);
		link(skullId, eyeId, "eye");
		link(eyeId, gazeId, "eye");
	}

	if (input.tail) {
		const count = clamp(Math.round(tailLength / 0.11), 3, 22);
		let prev = spineIds[0]!;
		let cursor = joints[prev]!.position;
		for (let i = 1; i <= count; i++) {
			const t = i / count;
			const dir = norm(add(mul(forwardFlat, -1), v(0, -0.35 - t * 1.15, 0)));
			let next = add(cursor, mul(dir, tailLength / count));
			if (next.y < 0) {
				next = add(cursor, mul(forwardFlat, -tailLength / count));
				next.y = 0;
			}
			const id = put(`tail.${i}`, next, lerp(0.03, 0.011, t), "tail");
			link(prev, id, "tail");
			prev = id;
			cursor = next;
		}
	}

	pairs.forEach((pair, pairIndex) => {
		const station = pair.station;
		const upper = pair.length * 0.48;
		const lower = pair.length * 0.44;
		const footLen = pair.length * 0.3;
		const sampled = sampleChain(localSpine, station);
		const nearest = Math.round(clamp(station, 0, 1) * (localSpine.length - 1));
		const anchorId = spineIds[nearest]!;
		const label = `pair${pairIndex}`;
		for (const side of [1, -1] as const) {
			const sideName = side === 1 ? "L" : "R";
			const hipLocal = add(sampled.point, v(0, -0.02, side * pair.stance * 0.5));
			const hipPos = place(hipLocal);
			const hipId = put(`${label}.${sideName}.hip`, hipPos, 0.03, "limb");
			link(anchorId, hipId, "limb");

			const canPlant = hipPos.y < (upper + lower) * 0.96 && hipPos.y > 0.04;
			const swing = pair.ankleBend * ANKLE_SWING;
			const pitchAxis = v(0, 0, 1);
			const rollAxis = forwardFlat;
			const axis = pair.ankleAxis === "pitch" ? pitchAxis : rollAxis;
			const mirrored = pair.ankleAxis === "roll" ? -side * swing : swing;
			let footDir = norm(add(mul(forwardFlat, 0.82), v(0, -0.5, side * 0.04)));
			footDir = rotateAround(footDir, axis, mirrored);

			if (canPlant) {
				const along = (pair.knee === "forward" ? -0.05 : 0.07) * pair.length;
				const ankleY = footDir.y < 0 ? -footDir.y * footLen : 0;
				const desired = v(forwardFlat.x * along, 0, side * pair.stance);
				const vertical = Math.max(0.05, hipPos.y - ankleY);
				const reach = (upper + lower) * 0.98;
				const horizontalRoom = Math.sqrt(Math.max(0, reach * reach - vertical * vertical));
				const horizontal = len(desired);
				const planted = horizontal > horizontalRoom ? mul(norm(desired), horizontalRoom) : desired;
				const ankleTarget = add(v(hipPos.x, ankleY, hipPos.z), planted);
				const kneeSign = pair.knee === "forward" ? 1 : -1;
				const pole = add(mul(forwardFlat, kneeSign), v(0, 0.2, 0));
				const kneePos = twoBone(hipPos, ankleTarget, upper, lower, pole);
				const anklePos = ankleTarget;
				const footPos = add(anklePos, mul(footDir, footLen));
				const contact = Math.min(anklePos.y, footPos.y);
				kneePos.y -= contact;
				anklePos.y -= contact;
				footPos.y -= contact;
				const kneeId = put(`${label}.${sideName}.knee`, kneePos, 0.026, "limb");
				const ankleId = put(`${label}.${sideName}.ankle`, anklePos, 0.022, "foot");
				const footId = put(`${label}.${sideName}.foot`, footPos, 0.018, "foot");
				link(hipId, kneeId, "limb");
				link(kneeId, ankleId, "limb");
				link(ankleId, footId, "foot");
				ankleMarks.push({ index: ankleId, axis });
			} else {
				const elbow = add(
					hipPos,
					add(mul(forwardFlat, upper * 0.16), v(0, -upper * 0.94, side * upper * 0.1)),
				);
				const wrist = add(
					elbow,
					add(mul(forwardFlat, lower * 0.12), v(0, -lower * 0.92, side * lower * 0.08)),
				);
				let handDir = norm(add(mul(forwardFlat, 0.25), v(0, -0.92, side * 0.08)));
				handDir = rotateAround(handDir, axis, mirrored);
				const hand = add(wrist, mul(handDir, footLen));
				const low = Math.min(elbow.y, wrist.y, hand.y);
				if (low < 0) {
					elbow.y -= low;
					wrist.y -= low;
					hand.y -= low;
				}
				const elbowId = put(`${label}.${sideName}.elbow`, elbow, 0.024, "limb");
				const wristId = put(`${label}.${sideName}.wrist`, wrist, 0.02, "foot");
				const handId = put(`${label}.${sideName}.hand`, hand, 0.016, "foot");
				link(hipId, elbowId, "limb");
				link(elbowId, wristId, "limb");
				link(wristId, handId, "foot");
				ankleMarks.push({ index: wristId, axis });
			}
		}
	});

	for (const joint of joints) {
		if (joint.kind === "tail" && joint.position.y < 0) joint.position.y = 0;
	}
	if (pairs.length === 0) {
		let minY = Infinity;
		for (const joint of joints) minY = Math.min(minY, joint.position.y);
		if (Number.isFinite(minY) && minY !== 0) {
			for (const joint of joints) joint.position.y -= minY;
		}
	}

	for (const mark of ankleMarks) {
		const at = joints[mark.index]!.position;
		hinges.push({ position: { ...at }, axis: mark.axis });
	}

	const muscles = buildMuscles(joints, pairs, {
		torso: num(input.torsoMuscle, 0, 0.24, DEFAULT_PARAMS.torsoMuscle),
		neck: num(input.neckMuscle, 0, 0.2, DEFAULT_PARAMS.neckMuscle),
		tail: input.tail ? num(input.tailMuscle, 0, 0.16, DEFAULT_PARAMS.tailMuscle) : 0,
		jaw: num(input.jawMuscle, 0, 0.12, DEFAULT_PARAMS.jawMuscle),
	});

	return { joints, bones, hinges, muscles };
}

function reject(hint: Vec3, dir: Vec3): Vec3 {
	const perp = sub(hint, mul(dir, dot(hint, dir)));
	if (len(perp) < 1e-5) return Math.abs(dir.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0);
	return norm(perp);
}

function chainPositions(joints: Joint[], prefix: string) {
	const found: { n: number; p: Vec3 }[] = [];
	for (const joint of joints) {
		if (!joint.name.startsWith(prefix)) continue;
		const n = Number(joint.name.slice(prefix.length));
		if (!Number.isFinite(n)) continue;
		found.push({ n, p: joint.position });
	}
	found.sort((a, b) => a.n - b.n);
	return found.map((item) => item.p);
}

function pushBelly(out: Muscle[], name: string, a: Vec3, b: Vec3, radius: number, offset: Vec3) {
	if (radius <= 0.001) return;
	const delta = sub(b, a);
	const span = len(delta);
	if (span < 1e-4) return;
	out.push({
		name,
		center: add(mul(add(a, b), 0.5), offset),
		direction: mul(delta, 1 / span),
		length: Math.max(span * 0.8, radius * 2),
		radius,
	});
}

function buildMuscles(
	joints: Joint[],
	pairs: LegPair[],
	bulk: { torso: number; neck: number; tail: number; jaw: number },
) {
	const out: Muscle[] = [];
	const at = (name: string) => joints.find((joint) => joint.name === name)?.position;
	const spine = chainPositions(joints, "spine.");
	const neck = chainPositions(joints, "neck.");
	const tail = chainPositions(joints, "tail.");

	const axial = (points: Vec3[], radiusAt: (t: number) => number, name: string) => {
		for (let i = 0; i < points.length - 1; i++) {
			const t = points.length <= 2 ? 0.5 : i / (points.length - 2);
			const radius = radiusAt(t);
			const dir = norm(sub(points[i + 1]!, points[i]!));
			const dorsal = reject(v(0, 1, 0), dir);
			pushBelly(out, name, points[i]!, points[i + 1]!, radius, mul(dorsal, radius * 0.4));
			pushBelly(out, name, points[i]!, points[i + 1]!, radius * 0.82, mul(dorsal, -radius * 0.25));
		}
	};

	axial(spine, (t) => bulk.torso * (0.72 + 0.4 * Math.sin(Math.PI * t)), "torso");
	if (neck.length > 0) {
		const neckPoints = spine.length > 0 ? [spine[spine.length - 1]!, ...neck] : neck;
		axial(neckPoints, (t) => bulk.neck * (1 - t * 0.2), "neck");
	}
	if (tail.length > 0 && spine.length > 0) {
		const tailPoints = [spine[0]!, ...tail];
		for (let i = 0; i < tailPoints.length - 1; i++) {
			const t = i / Math.max(1, tailPoints.length - 2);
			pushBelly(out, "tail", tailPoints[i]!, tailPoints[i + 1]!, bulk.tail * (1 - t * 0.72), v());
		}
	}

	const skull = at("skull");
	const jawTip = at("jaw.tip");
	if (skull && jawTip) {
		for (const side of [1, -1] as const) {
			pushBelly(
				out,
				"jaw",
				skull,
				jawTip,
				bulk.jaw,
				v(0, -bulk.jaw * 0.15, side * bulk.jaw * 0.85),
			);
		}
	}

	pairs.forEach((pair, index) => {
		for (const side of ["L", "R"] as const) {
			const hip = at(`pair${index}.${side}.hip`);
			const mid = at(`pair${index}.${side}.knee`) ?? at(`pair${index}.${side}.elbow`);
			const end = at(`pair${index}.${side}.ankle`) ?? at(`pair${index}.${side}.wrist`);
			if (!hip || !mid || !end) continue;
			const flex = reject(sub(end, hip), norm(sub(mid, hip)));
			pushBelly(out, "upper", hip, mid, pair.upperMuscle, mul(flex, pair.upperMuscle * 0.5));
			pushBelly(
				out,
				"upper",
				hip,
				mid,
				pair.upperMuscle * 0.85,
				mul(flex, -pair.upperMuscle * 0.45),
			);
			const shank = reject(sub(hip, end), norm(sub(end, mid)));
			pushBelly(out, "lower", mid, end, pair.lowerMuscle, mul(shank, pair.lowerMuscle * 0.45));
		}
	});

	return out;
}

export function musclesFrom(joints: Joint[], params: CreatureParams) {
	const pairs = readPairs(params);
	return buildMuscles(joints, pairs, {
		torso: num(params.torsoMuscle, 0, 0.24, DEFAULT_PARAMS.torsoMuscle),
		neck: num(params.neckMuscle, 0, 0.2, DEFAULT_PARAMS.neckMuscle),
		tail: params.tail ? num(params.tailMuscle, 0, 0.16, DEFAULT_PARAMS.tailMuscle) : 0,
		jaw: num(params.jawMuscle, 0, 0.12, DEFAULT_PARAMS.jawMuscle),
	});
}
