import Matter from "matter-js";

const { Bodies, Body, Constraint, Composite } = Matter;

export type Side = "you" | "them";
export type Limb = "leftHand" | "rightHand" | "leftFoot" | "rightFoot";
export type Dir = "neutral" | "forward" | "back" | "up" | "down";

export interface Fighter {
	side: Side;
	facing: 1 | -1;
	group: number;
	scale: number;
	groundY: number;
	anchorX: number;
	walkPhase: number;
	head: Matter.Body;
	neck: Matter.Body;
	torso: Matter.Body;
	upperArmL: Matter.Body;
	lowerArmL: Matter.Body;
	handL: Matter.Body;
	upperArmR: Matter.Body;
	lowerArmR: Matter.Body;
	handR: Matter.Body;
	upperLegL: Matter.Body;
	lowerLegL: Matter.Body;
	footL: Matter.Body;
	upperLegR: Matter.Body;
	lowerLegR: Matter.Body;
	footR: Matter.Body;
	parts: Matter.Body[];
	constraints: Matter.Constraint[];
	gripL: Matter.Constraint | null;
	gripR: Matter.Constraint | null;
	tension: number;
	thrownT: number;
	downT: number;
	reach: Partial<Record<Limb, { x: number; y: number }>>;
	gi: string;
	belt: string;
}

function box(
	x: number,
	y: number,
	w: number,
	h: number,
	group: number,
	opts: Matter.IChamferableBodyDefinition = {},
) {
	const body = Bodies.rectangle(x, y, w, h, {
		collisionFilter: { group },
		chamfer: { radius: Math.min(w, h) * 0.28 },
		friction: 0.9,
		frictionAir: 0.08,
		restitution: 0.01,
		density: 0.0022,
		...opts,
	});
	body.plugin = { w, h };
	return body;
}

function ball(x: number, y: number, r: number, group: number, opts: Matter.IBodyDefinition = {}) {
	return Bodies.circle(x, y, r, {
		collisionFilter: { group },
		friction: 0.6,
		frictionAir: 0.08,
		restitution: 0.01,
		density: 0.0022,
		...opts,
	});
}

function joint(a: Matter.Body, b: Matter.Body, ax: number, ay: number, bx: number, by: number, stiff = 1) {
	return Constraint.create({
		bodyA: a,
		bodyB: b,
		pointA: { x: ax, y: ay },
		pointB: { x: bx, y: by },
		stiffness: stiff,
		damping: 0.22,
		length: 0,
	});
}

function wrapAngle(angle: number) {
	let a = angle;
	while (a > Math.PI) a -= Math.PI * 2;
	while (a < -Math.PI) a += Math.PI * 2;
	return a;
}

function boneAngle(ax: number, ay: number, bx: number, by: number) {
	return Math.atan2(by - ay, bx - ax) - Math.PI / 2;
}

function muscle(body: Matter.Body, x: number, y: number, angle: number, strength: number) {
	const k = Math.max(0, Math.min(0.9, strength));
	if (k <= 0.01) return;
	Body.setPosition(body, {
		x: body.position.x + (x - body.position.x) * k,
		y: body.position.y + (y - body.position.y) * k,
	});
	Body.setAngle(body, body.angle + wrapAngle(angle - body.angle) * k);
	Body.setVelocity(body, {
		x: body.velocity.x * (1 - k * 0.8),
		y: body.velocity.y * (1 - k * 0.8),
	});
	Body.setAngularVelocity(body, body.angularVelocity * (1 - k * 0.8));
}

export function createFighter(
	side: Side,
	x: number,
	groundY: number,
	facing: 1 | -1,
	scale: number,
): Fighter {
	const group = Body.nextGroup(true);
	const s = scale;
	const hipY = groundY - 92 * s;
	const torso = box(x, hipY - 30 * s, 32 * s, 56 * s, group, { density: 0.0032 });
	const neck = box(x + facing * 1 * s, hipY - 66 * s, 11 * s, 18 * s, group, { density: 0.0024 });
	const head = ball(x + facing * 2 * s, hipY - 88 * s, 15 * s, group, { density: 0.0022 });

	const upperArmL = box(x - 22 * s, hipY - 40 * s, 13 * s, 30 * s, group);
	const lowerArmL = box(x - 18 * s, hipY - 12 * s, 12 * s, 28 * s, group);
	const handL = ball(x - 12 * s, hipY + 6 * s, 7.5 * s, group, { density: 0.0016 });
	const upperArmR = box(x + 22 * s, hipY - 40 * s, 13 * s, 30 * s, group);
	const lowerArmR = box(x + 18 * s, hipY - 12 * s, 12 * s, 28 * s, group);
	const handR = ball(x + 12 * s, hipY + 6 * s, 7.5 * s, group, { density: 0.0016 });

	const upperLegL = box(x - 10 * s, hipY + 22 * s, 15 * s, 36 * s, group, { density: 0.003 });
	const lowerLegL = box(x - 10 * s, hipY + 56 * s, 14 * s, 34 * s, group, { density: 0.003 });
	const footL = box(x - 8 * s, groundY - 5 * s, 26 * s, 10 * s, group, { friction: 1.3, density: 0.0032 });
	const upperLegR = box(x + 10 * s, hipY + 22 * s, 15 * s, 36 * s, group, { density: 0.003 });
	const lowerLegR = box(x + 10 * s, hipY + 56 * s, 14 * s, 34 * s, group, { density: 0.003 });
	const footR = box(x + 14 * s, groundY - 5 * s, 26 * s, 10 * s, group, { friction: 1.3, density: 0.0032 });

	const constraints = [
		joint(torso, neck, 0, -28 * s, 0, 9 * s, 1),
		joint(neck, head, 0, -9 * s, 0, 14 * s, 1),
		joint(torso, upperArmL, -16 * s, -20 * s, 0, -13 * s, 1),
		joint(upperArmL, lowerArmL, 0, 15 * s, 0, -13 * s, 0.98),
		joint(lowerArmL, handL, 0, 14 * s, 0, 0, 0.98),
		joint(torso, upperArmR, 16 * s, -20 * s, 0, -13 * s, 1),
		joint(upperArmR, lowerArmR, 0, 15 * s, 0, -13 * s, 0.98),
		joint(lowerArmR, handR, 0, 14 * s, 0, 0, 0.98),
		joint(torso, upperLegL, -8 * s, 28 * s, 0, -16 * s, 1),
		joint(upperLegL, lowerLegL, 0, 18 * s, 0, -16 * s, 1),
		joint(lowerLegL, footL, 0, 17 * s, -3 * s, 0, 1),
		joint(torso, upperLegR, 8 * s, 28 * s, 0, -16 * s, 1),
		joint(upperLegR, lowerLegR, 0, 18 * s, 0, -16 * s, 1),
		joint(lowerLegR, footR, 0, 17 * s, -3 * s, 0, 1),
	];

	const parts = [
		head,
		neck,
		torso,
		upperArmL,
		lowerArmL,
		handL,
		upperArmR,
		lowerArmR,
		handR,
		upperLegL,
		lowerLegL,
		footL,
		upperLegR,
		lowerLegR,
		footR,
	];

	return {
		side,
		facing,
		group,
		scale: s,
		groundY,
		anchorX: x,
		walkPhase: 0,
		head,
		neck,
		torso,
		upperArmL,
		lowerArmL,
		handL,
		upperArmR,
		lowerArmR,
		handR,
		upperLegL,
		lowerLegL,
		footL,
		upperLegR,
		lowerLegR,
		footR,
		parts,
		constraints,
		gripL: null,
		gripR: null,
		tension: 1,
		thrownT: 0,
		downT: 0,
		reach: {},
		gi: side === "you" ? "#f6f1e6" : "#2d4d86",
		belt: side === "you" ? "#1a1612" : "#a12d28",
	};
}

export function addFighter(world: Matter.World, fighter: Fighter) {
	Composite.add(world, [...fighter.parts, ...fighter.constraints]);
}

export function handOf(fighter: Fighter, limb: Limb) {
	return limb === "leftHand" ? fighter.handL : fighter.handR;
}

export function footOf(fighter: Fighter, limb: Limb) {
	return limb === "leftFoot" ? fighter.footL : fighter.footR;
}

export function limbBody(fighter: Fighter, limb: Limb) {
	if (limb === "leftHand") return fighter.handL;
	if (limb === "rightHand") return fighter.handR;
	if (limb === "leftFoot") return fighter.footL;
	return fighter.footR;
}

export function clearGrip(world: Matter.World, fighter: Fighter, limb: "leftHand" | "rightHand") {
	const key = limb === "leftHand" ? "gripL" : "gripR";
	const grip = fighter[key];
	if (!grip) return;
	Composite.remove(world, grip);
	fighter[key] = null;
}

export function tryGrip(world: Matter.World, fighter: Fighter, foe: Fighter, limb: "leftHand" | "rightHand") {
	const hand = handOf(fighter, limb);
	const key = limb === "leftHand" ? "gripL" : "gripR";
	if (fighter[key]) return true;
	const dist = Math.abs(fighter.torso.position.x - foe.torso.position.x);
	if (dist > 118 * fighter.scale) return false;
	const targets = [foe.torso, foe.upperArmL, foe.upperArmR, foe.lowerArmL, foe.lowerArmR, foe.neck];
	let best: Matter.Body | null = null;
	let bestD = 72 * fighter.scale;
	for (const target of targets) {
		const d = Matter.Vector.magnitude(Matter.Vector.sub(hand.position, target.position));
		if (d < bestD) {
			bestD = d;
			best = target;
		}
	}
	if (!best) {
		best = foe.torso;
	}
	const grip = Constraint.create({
		bodyA: hand,
		bodyB: best,
		stiffness: 0.72,
		damping: 0.16,
		length: 4,
	});
	Composite.add(world, grip);
	fighter[key] = grip;
	return true;
}

function guardHand(fighter: Fighter, side: -1 | 1) {
	const s = fighter.scale;
	const hipY = fighter.groundY - 92 * s;
	return {
		x: fighter.anchorX + fighter.facing * (side < 0 ? 26 : 34) * s,
		y: hipY - (side < 0 ? 16 : 22) * s,
	};
}

function clampReach(origin: { x: number; y: number }, target: { x: number; y: number }, maxDist: number) {
	const dx = target.x - origin.x;
	const dy = target.y - origin.y;
	const dist = Math.hypot(dx, dy) || 1;
	if (dist <= maxDist) return target;
	return { x: origin.x + (dx / dist) * maxDist, y: origin.y + (dy / dist) * maxDist };
}

function solveJoint(
	root: { x: number; y: number },
	end: { x: number; y: number },
	lenA: number,
	lenB: number,
	bend: number,
) {
	const dx = end.x - root.x;
	const dy = end.y - root.y;
	let dist = Math.hypot(dx, dy) || 0.001;
	const maxDist = lenA + lenB - 0.8;
	const minDist = Math.abs(lenA - lenB) + 0.8;
	dist = Math.max(minDist, Math.min(maxDist, dist));
	const nx = dx / (Math.hypot(dx, dy) || 1);
	const ny = dy / (Math.hypot(dx, dy) || 1);
	const clampedEnd = { x: root.x + nx * dist, y: root.y + ny * dist };
	const a = (lenA * lenA - lenB * lenB + dist * dist) / (2 * dist);
	const h = Math.sqrt(Math.max(0, lenA * lenA - a * a));
	return {
		end: clampedEnd,
		joint: {
			x: root.x + nx * a + -ny * h * bend,
			y: root.y + ny * a + nx * h * bend,
		},
	};
}

export function holdPose(fighter: Fighter) {
	if (fighter.tension < 0.36 || fighter.thrownT > 0) {
		fighter.anchorX = fighter.torso.position.x;
		return;
	}

	const s = fighter.scale;
	const f = fighter.facing;
	const x = fighter.anchorX;
	const g = fighter.groundY;
	const hipY = g - 92 * s;
	const t = fighter.tension;
	const muscleT = t < 0.38 ? t * 0.55 : 0.42 + t * 0.58;
	const lean = f * 0.08 + (1 - t) * f * 0.22;
	const stride = Math.sin(fighter.walkPhase) * 11 * s;
	const liftL = Math.max(0, Math.sin(fighter.walkPhase)) * 7 * s;
	const liftR = Math.max(0, Math.sin(fighter.walkPhase + Math.PI)) * 7 * s;

	const torsoX = x;
	const torsoY = hipY - 30 * s;
	const neckX = x + f * 2 * s;
	const neckY = hipY - 66 * s;
	const headX = x + f * 3 * s;
	const headY = hipY - 88 * s;

	muscle(fighter.torso, torsoX, torsoY, lean, 0.62 * muscleT);
	muscle(fighter.neck, neckX, neckY, lean, 0.74 * muscleT);
	muscle(fighter.head, headX, headY, 0, 0.7 * muscleT);

	const grippedL = Boolean(fighter.gripL);
	const grippedR = Boolean(fighter.gripR);
	const shoulderL = { x: torsoX - 16 * s, y: torsoY - 18 * s };
	const shoulderR = { x: torsoX + 16 * s, y: torsoY - 18 * s };
	const armReach = 54 * s;
	const rawHandL = fighter.reach.leftHand ?? (grippedL && fighter.gripL?.bodyB
		? { x: fighter.gripL.bodyB.position.x, y: fighter.gripL.bodyB.position.y }
		: guardHand(fighter, -1));
	const rawHandR = fighter.reach.rightHand ?? (grippedR && fighter.gripR?.bodyB
		? { x: fighter.gripR.bodyB.position.x, y: fighter.gripR.bodyB.position.y }
		: guardHand(fighter, 1));
	const handL = clampReach(shoulderL, rawHandL, armReach);
	const handR = clampReach(shoulderR, rawHandR, armReach);
	const armL = solveJoint(shoulderL, handL, 28 * s, 26 * s, -f);
	const armR = solveJoint(shoulderR, handR, 28 * s, 26 * s, f);

	muscle(fighter.handL, armL.end.x, armL.end.y, 0, (grippedL ? 0.34 : 0.58) * muscleT);
	muscle(fighter.handR, armR.end.x, armR.end.y, 0, (grippedR ? 0.34 : 0.58) * muscleT);
	muscle(
		fighter.upperArmL,
		(shoulderL.x + armL.joint.x) / 2,
		(shoulderL.y + armL.joint.y) / 2,
		boneAngle(shoulderL.x, shoulderL.y, armL.joint.x, armL.joint.y),
		0.6 * muscleT,
	);
	muscle(
		fighter.lowerArmL,
		(armL.joint.x + armL.end.x) / 2,
		(armL.joint.y + armL.end.y) / 2,
		boneAngle(armL.joint.x, armL.joint.y, armL.end.x, armL.end.y),
		0.6 * muscleT,
	);
	muscle(
		fighter.upperArmR,
		(shoulderR.x + armR.joint.x) / 2,
		(shoulderR.y + armR.joint.y) / 2,
		boneAngle(shoulderR.x, shoulderR.y, armR.joint.x, armR.joint.y),
		0.6 * muscleT,
	);
	muscle(
		fighter.lowerArmR,
		(armR.joint.x + armR.end.x) / 2,
		(armR.joint.y + armR.end.y) / 2,
		boneAngle(armR.joint.x, armR.joint.y, armR.end.x, armR.end.y),
		0.6 * muscleT,
	);

	const hipL = { x: torsoX - 8 * s, y: torsoY + 26 * s };
	const hipR = { x: torsoX + 8 * s, y: torsoY + 26 * s };
	const rawFootL = fighter.reach.leftFoot ?? { x: x - f * 12 * s + stride, y: g - 5 * s - liftL };
	const rawFootR = fighter.reach.rightFoot ?? { x: x + f * 16 * s - stride, y: g - 5 * s - liftR };
	const footL = clampReach(hipL, rawFootL, 66 * s);
	const footR = clampReach(hipR, rawFootR, 66 * s);
	const legL = solveJoint(hipL, footL, 34 * s, 32 * s, f);
	const legR = solveJoint(hipR, footR, 34 * s, 32 * s, f);

	muscle(fighter.footL, legL.end.x, legL.end.y, 0, 0.7 * muscleT);
	muscle(fighter.footR, legR.end.x, legR.end.y, 0, 0.7 * muscleT);
	muscle(
		fighter.upperLegL,
		(hipL.x + legL.joint.x) / 2,
		(hipL.y + legL.joint.y) / 2,
		boneAngle(hipL.x, hipL.y, legL.joint.x, legL.joint.y),
		0.64 * muscleT,
	);
	muscle(
		fighter.lowerLegL,
		(legL.joint.x + legL.end.x) / 2,
		(legL.joint.y + legL.end.y) / 2,
		boneAngle(legL.joint.x, legL.joint.y, legL.end.x, legL.end.y),
		0.64 * muscleT,
	);
	muscle(
		fighter.upperLegR,
		(hipR.x + legR.joint.x) / 2,
		(hipR.y + legR.joint.y) / 2,
		boneAngle(hipR.x, hipR.y, legR.joint.x, legR.joint.y),
		0.64 * muscleT,
	);
	muscle(
		fighter.lowerLegR,
		(legR.joint.x + legR.end.x) / 2,
		(legR.joint.y + legR.end.y) / 2,
		boneAngle(legR.joint.x, legR.joint.y, legR.end.x, legR.end.y),
		0.64 * muscleT,
	);
}

export function walkFighter(fighter: Fighter, dir: Dir, dt: number, minX: number, maxX: number) {
	if (fighter.tension < 0.5) return;
	const speed = 240 * fighter.scale;
	let moving = false;
	if (dir === "forward") {
		fighter.anchorX += fighter.facing * speed * dt;
		moving = true;
	}
	if (dir === "back") {
		fighter.anchorX -= fighter.facing * speed * dt;
		moving = true;
	}
	if (moving) fighter.walkPhase += dt * 10;
	fighter.anchorX = Math.max(minX, Math.min(maxX, fighter.anchorX));
}

export function faceToward(fighter: Fighter, foe: Fighter) {
	const dx = foe.torso.position.x - fighter.torso.position.x;
	if (Math.abs(dx) > 18) fighter.facing = dx >= 0 ? 1 : -1;
}

export function breakBalance(fighter: Fighter, dirX: number, lift = 0) {
	fighter.tension = Math.min(fighter.tension, 0.14);
	fighter.thrownT = 1.35;
	fighter.anchorX = fighter.torso.position.x;
	Body.setVelocity(fighter.torso, { x: dirX * 7.5, y: -2.2 - lift });
	Body.setAngularVelocity(fighter.torso, dirX * 0.28);
	Body.setVelocity(fighter.head, { x: dirX * 8.2, y: -1.4 - lift });
	Body.setVelocity(fighter.footL, { x: dirX * 3.2, y: -3.4 });
	Body.setVelocity(fighter.footR, { x: dirX * 2.4, y: -2.6 });
}

export function isDown(fighter: Fighter) {
	if (fighter.thrownT <= 0 && fighter.tension > 0.4) return false;
	return Math.abs(wrapAngle(fighter.torso.angle)) > 0.7 || fighter.torso.position.y > fighter.groundY - 68 * fighter.scale;
}
