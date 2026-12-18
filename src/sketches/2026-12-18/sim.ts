import * as THREE from "three";

export const FIELD = 132;
export const ROCK_COUNT = 140;
export const ENEMY_COUNT = 4;
const BOLT_COUNT = 80;

const PLAYER_RADIUS = 0.82;
const ENEMY_RADIUS = 0.92;
const ACCEL = 86;
const BOOST_ACCEL = 168;
const DRAG = 2.7;
const BOOST_DRAG = 1.25;
const MAX_SPEED = 46;
const BOOST_MAX = 92;
const PLAYER_BOLT = 168;
const ENEMY_BOLT = 76;
const FIRE_GAP = 0.1;

export type Team = "player" | "enemy";

export type Craft = {
	pos: THREE.Vector3;
	vel: THREE.Vector3;
	quat: THREE.Quaternion;
	radius: number;
	hp: number;
	hpMax: number;
	alive: boolean;
	cool: number;
	burst: number;
	flash: number;
	iframe: number;
	sign: number;
	wait: number;
};

export type Rock = {
	pos: THREE.Vector3;
	vel: THREE.Vector3;
	quat: THREE.Quaternion;
	axis: THREE.Vector3;
	spin: number;
	radius: number;
	hp: number;
	kind: 0 | 1 | 2;
	alive: boolean;
	color: THREE.Color;
};

export type Bolt = {
	pos: THREE.Vector3;
	prev: THREE.Vector3;
	vel: THREE.Vector3;
	life: number;
	team: Team;
	alive: boolean;
};

export type Heard = {
	shot: boolean;
	foe: boolean;
	hit: boolean;
	boom: boolean;
	hurt: boolean;
};

export type Fx = {
	kind: "chip" | "boom" | "spark";
	pos: THREE.Vector3;
};

export type Sim = {
	player: Craft;
	enemies: Craft[];
	rocks: Rock[];
	bolts: Bolt[];
	time: number;
	score: number;
	kills: number;
	streak: number;
	streakLeft: number;
	shake: number;
	boosting: boolean;
	throttle: number;
	dead: boolean;
	hurtAt: number;
	heard: Heard;
	fx: Fx[];
};

export type Input = {
	forward: number;
	strafe: number;
	lift: number;
	yaw: number;
	pitch: number;
	roll: number;
	boost: boolean;
	fire: boolean;
};

const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _want = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _thrust = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _rel = new THREE.Vector3();
const _n = new THREE.Vector3();
const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _lead = new THREE.Vector3();
const _euler = new THREE.Object3D();

function heard(): Heard {
	return { shot: false, foe: false, hit: false, boom: false, hurt: false };
}

function craft(radius: number, hp: number, sign: number): Craft {
	return {
		pos: new THREE.Vector3(),
		vel: new THREE.Vector3(),
		quat: new THREE.Quaternion(),
		radius,
		hp,
		hpMax: hp,
		alive: true,
		cool: 0,
		burst: 0,
		flash: 0,
		iframe: 0,
		sign,
		wait: 0,
	};
}

function randomDir(): THREE.Vector3 {
	const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
	if (v.lengthSq() < 1e-4) v.set(0, 0, 1);
	return v.normalize();
}

function radiusFor(index: number): number {
	if (index < 24) return 6.4 + Math.random() * 4.8;
	if (index < 64) return 2.8 + Math.random() * 2.4;
	return 1.25 + Math.random() * 1.45;
}

function kindFor(radius: number): 0 | 1 | 2 {
	if (radius >= 7) return 2;
	if (radius >= 3.1) return 1;
	return 0;
}

function rockColor(radius: number): THREE.Color {
	const hue = radius >= 7 ? 0.07 : 0.06 + Math.random() * 0.06;
	const light = radius >= 7 ? 0.28 + Math.random() * 0.08 : 0.38 + Math.random() * 0.16;
	return new THREE.Color().setHSL(hue, 0.18, light);
}

function overlaps(pos: THREE.Vector3, radius: number, rocks: Rock[], pad: number): boolean {
	for (const rock of rocks) {
		if (rock.pos.distanceTo(pos) < rock.radius + radius + pad) return true;
	}
	return false;
}

function makeRock(index: number, rocks: Rock[]): Rock {
	const radius = radiusFor(index);
	const pos = new THREE.Vector3();
	for (let n = 0; n < 80; n++) {
		const dist = 15 + Math.random() ** 0.45 * (102 - radius);
		pos.copy(randomDir()).multiplyScalar(dist);
		if (pos.length() < 14) continue;
		if (!overlaps(pos, radius, rocks, 1.4)) break;
	}
	const vel = randomDir().multiplyScalar(0.45 + Math.random() * 1.5);
	return {
		pos,
		vel,
		quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), randomDir()),
		axis: randomDir(),
		spin: 0.15 + Math.random() * 0.55,
		radius,
		hp: radius >= 7 ? Number.POSITIVE_INFINITY : radius >= 3.1 ? 3 : 1,
		kind: kindFor(radius),
		alive: true,
		color: rockColor(radius),
	};
}

function makeBolts(): Bolt[] {
	return Array.from({ length: BOLT_COUNT }, () => ({
		pos: new THREE.Vector3(),
		prev: new THREE.Vector3(),
		vel: new THREE.Vector3(),
		life: 0,
		team: "player" as Team,
		alive: false,
	}));
}

export function createSim(): Sim {
	const rocks: Rock[] = [];
	for (let i = 0; i < ROCK_COUNT; i++) rocks.push(makeRock(i, rocks));

	const enemies: Craft[] = [];
	for (let i = 0; i < ENEMY_COUNT; i++) {
		const foe = craft(ENEMY_RADIUS, 5, i % 2 === 0 ? 1 : -1);
		foe.cool = 0.6 + i * 0.25;
		enemies.push(foe);
	}

	const sim: Sim = {
		player: craft(PLAYER_RADIUS, 100, 1),
		enemies,
		rocks,
		bolts: makeBolts(),
		time: 0,
		score: 0,
		kills: 0,
		streak: 0,
		streakLeft: 0,
		shake: 0,
		boosting: false,
		throttle: 0,
		dead: false,
		hurtAt: -10,
		heard: heard(),
		fx: [],
	};

	for (const foe of enemies) parkEnemy(foe, sim);
	faceNearestRock(sim);
	return sim;
}

function faceNearestRock(sim: Sim) {
	let best: Rock | null = null;
	let bestDist = Infinity;
	for (const rock of sim.rocks) {
		if (rock.radius < 6) continue;
		const dist = rock.pos.length();
		if (dist < bestDist) {
			bestDist = dist;
			best = rock;
		}
	}
	if (!best) return;
	sim.player.quat.identity();
	_want.copy(best.pos);
	turnToward(sim.player.quat, _want, 40, 1);
}

function parkEnemy(foe: Craft, sim: Sim) {
	for (let n = 0; n < 50; n++) {
		const dist = 58 + Math.random() * 52;
		foe.pos.copy(randomDir()).multiplyScalar(dist);
		if (foe.pos.distanceTo(sim.player.pos) < 36) continue;
		if (overlaps(foe.pos, foe.radius, sim.rocks, 1.2)) continue;
		let crowded = false;
		for (const other of sim.enemies) {
			if (other === foe || !other.alive) continue;
			if (other.pos.distanceTo(foe.pos) < 16) crowded = true;
		}
		if (crowded) continue;
		break;
	}
	foe.vel.set(0, 0, 0);
	foe.hp = foe.hpMax;
	foe.alive = true;
	foe.wait = 0;
	foe.burst = 0;
	foe.cool = 0.45 + Math.random() * 0.4;
	foe.flash = 0;
	foe.iframe = 0.6;
	foe.quat.identity();
	_want.copy(sim.player.pos).sub(foe.pos);
	turnToward(foe.quat, _want, 40, 1);
	for (let k = 0; k < 6; k++) levelWings(foe.quat, 1);
}

function turnToward(quat: THREE.Quaternion, direction: THREE.Vector3, rate: number, dt: number) {
	_fwd.set(0, 0, -1).applyQuaternion(quat);
	_want.copy(direction);
	const len = _want.length();
	if (len < 1e-5) return;
	_want.multiplyScalar(1 / len);
	_axis.crossVectors(_fwd, _want);
	const sin = _axis.length();
	const cos = THREE.MathUtils.clamp(_fwd.dot(_want), -1, 1);
	if (sin < 1e-5) {
		if (cos > 0) return;
		_axis.set(0, 1, 0).applyQuaternion(quat);
		if (_axis.lengthSq() < 1e-6) return;
		_axis.normalize();
		_q.setFromAxisAngle(_axis, Math.min(Math.PI, rate * dt));
		quat.premultiply(_q);
		quat.normalize();
		return;
	}
	_axis.multiplyScalar(1 / sin);
	const angle = Math.atan2(sin, cos);
	_q.setFromAxisAngle(_axis, Math.min(angle, rate * dt));
	quat.premultiply(_q);
	quat.normalize();
}

function levelWings(quat: THREE.Quaternion, dt: number) {
	_fwd.set(0, 0, -1).applyQuaternion(quat);
	_up.set(0, 1, 0).applyQuaternion(quat);
	_want.set(0, 1, 0).addScaledVector(_fwd, -_fwd.y);
	if (_want.lengthSq() < 1e-4) return;
	_want.normalize();
	_axis.crossVectors(_up, _want);
	const sinA = THREE.MathUtils.clamp(_axis.dot(_fwd), -1, 1);
	const cosA = THREE.MathUtils.clamp(_up.dot(_want), -1, 1);
	const angle = Math.atan2(sinA, cosA);
	const step = THREE.MathUtils.clamp(angle, -1.4 * dt, 1.4 * dt);
	_q.setFromAxisAngle(_fwd, step);
	quat.premultiply(_q);
	quat.normalize();
}

function applyLook(quat: THREE.Quaternion, pitch: number, yaw: number, roll: number) {
	_euler.quaternion.copy(quat);
	_euler.rotateX(pitch);
	_euler.rotateY(yaw);
	_euler.rotateZ(roll);
	quat.copy(_euler.quaternion);
}

function contain(pos: THREE.Vector3, vel: THREE.Vector3, limit: number, dt: number) {
	const r = pos.length();
	if (r < 1e-4) return;
	const start = limit * 0.8;
	if (r < start) return;
	_n.copy(pos).multiplyScalar(1 / Math.max(r, 0.001));
	const depth = Math.min(1, (r - start) / Math.max(1, limit - start));
	vel.addScaledVector(_n, -(50 + depth * depth * 340) * dt);
	if (r > limit) {
		pos.multiplyScalar(limit / r);
		const outward = vel.dot(_n);
		if (outward > 0) vel.addScaledVector(_n, -outward);
	}
}

function segmentHits(a: THREE.Vector3, b: THREE.Vector3, center: THREE.Vector3, radius: number) {
	_ab.subVectors(b, a);
	const lenSq = _ab.lengthSq();
	if (lenSq < 1e-8) return a.distanceTo(center) <= radius;
	const t = THREE.MathUtils.clamp(_ac.subVectors(center, a).dot(_ab) / lenSq, 0, 1);
	_hit.copy(a).addScaledVector(_ab, t);
	return _hit.distanceTo(center) <= radius;
}

function blocked(from: THREE.Vector3, to: THREE.Vector3, rocks: Rock[]) {
	for (const rock of rocks) {
		if (!rock.alive) continue;
		if (segmentHits(from, to, rock.pos, rock.radius + 0.3)) return true;
	}
	return false;
}

function spawnBolt(sim: Sim, owner: Craft, team: Team, speed: number, spread: number) {
	const bolt = sim.bolts.find((item) => !item.alive);
	if (!bolt) return;
	_fwd.set(0, 0, -1).applyQuaternion(owner.quat);
	if (spread > 0) {
		_fwd.x += (Math.random() - 0.5) * spread;
		_fwd.y += (Math.random() - 0.5) * spread;
		_fwd.normalize();
	}
	bolt.alive = true;
	bolt.team = team;
	bolt.life = 1.25;
	bolt.pos.copy(owner.pos).addScaledVector(_fwd, owner.radius + 0.7);
	bolt.prev.copy(bolt.pos);
	bolt.vel.copy(_fwd).multiplyScalar(speed).addScaledVector(owner.vel, 0.22);
}

function pushFx(sim: Sim, kind: Fx["kind"], pos: THREE.Vector3) {
	sim.fx.push({ kind, pos: pos.clone() });
}

function hurt(craftBody: Craft, amount: number, sim: Sim, gate: boolean) {
	if (!craftBody.alive || amount <= 0) return;
	if (gate && craftBody.iframe > 0) return;
	craftBody.hp = Math.max(0, craftBody.hp - amount);
	craftBody.flash = 0.16;
	if (gate) craftBody.iframe = craftBody === sim.player ? 0.4 : 0.18;
	sim.shake = Math.min(1, sim.shake + Math.min(0.45, amount * 0.012));
	if (craftBody === sim.player) {
		sim.hurtAt = sim.time;
		sim.heard.hurt = true;
		if (craftBody.hp <= 0) {
			craftBody.alive = false;
			sim.dead = true;
			sim.heard.boom = true;
			pushFx(sim, "boom", craftBody.pos);
		}
	} else if (craftBody.hp <= 0) {
		killEnemy(craftBody, sim);
	}
}

function killEnemy(foe: Craft, sim: Sim) {
	if (!foe.alive) return;
	foe.alive = false;
	foe.hp = 0;
	foe.wait = 2.5;
	foe.vel.set(0, 0, 0);
	sim.kills += 1;
	sim.streak = sim.streakLeft > 0 ? sim.streak + 1 : 1;
	sim.streakLeft = 4.5;
	sim.score += 100 * sim.streak;
	sim.heard.boom = true;
	sim.shake = Math.min(1, sim.shake + 0.28);
	pushFx(sim, "boom", foe.pos);
}

function chipRock(rock: Rock, sim: Sim, at: THREE.Vector3) {
	if (!rock.alive) return;
	pushFx(sim, "spark", at);
	sim.heard.hit = true;
	if (!Number.isFinite(rock.hp)) return;
	rock.hp -= 1;
	if (rock.hp > 0) return;
	rock.alive = false;
	sim.score += rock.radius >= 3.1 ? 40 : 15;
	sim.heard.boom = true;
	pushFx(sim, "chip", rock.pos);
}

/** Kinetic hit: faster and larger rocks hurt more. Slow contact does not. */
function impactDamage(closing: number, radius: number) {
	const excess = closing - 8;
	if (excess <= 0) return 0;
	return Math.min(90, excess * excess * radius * 0.003);
}

function collideCraftRocks(body: Craft, sim: Sim, emit: boolean) {
	for (const rock of sim.rocks) {
		if (!rock.alive) continue;
		_delta.subVectors(body.pos, rock.pos);
		const dist = _delta.length();
		const min = body.radius + rock.radius;
		if (dist >= min || dist < 1e-5) continue;
		_delta.multiplyScalar(1 / dist);
		body.pos.addScaledVector(_delta, min - dist);
		_rel.subVectors(body.vel, rock.vel);
		const closing = -_rel.dot(_delta);
		if (closing > 0) {
			body.vel.addScaledVector(_delta, closing * 1.4);
			const give = Math.min(0.35, 1.6 / rock.radius);
			rock.vel.addScaledVector(_delta, -closing * give);
		}
		const hit = impactDamage(closing, rock.radius);
		if (hit >= 1) hurt(body, hit, sim, true);
		if (emit && closing > 8) {
			_hit.copy(body.pos).addScaledVector(_delta, -body.radius);
			pushFx(sim, "spark", _hit);
		}
		if (sim.dead) return;
	}
}

function separatePair(a: Craft, b: Craft, sim: Sim) {
	if (!a.alive || !b.alive) return;
	_delta.subVectors(a.pos, b.pos);
	const dist = _delta.length();
	const min = a.radius + b.radius;
	if (dist >= min || dist < 1e-5) return;
	_delta.multiplyScalar(1 / dist);
	const push = (min - dist) * 0.5;
	a.pos.addScaledVector(_delta, push);
	b.pos.addScaledVector(_delta, -push);
	_rel.subVectors(b.vel, a.vel);
	const closing = _rel.dot(_delta);
	if (closing > 0) {
		a.vel.addScaledVector(_delta, -closing * 0.55);
		b.vel.addScaledVector(_delta, closing * 0.55);
	}
	if (closing > 12) {
		const dmg = 8 + (closing - 12) * 0.25;
		hurt(a, dmg, sim, true);
		hurt(b, dmg * 0.6, sim, true);
	}
}

function resolveRocks(rocks: Rock[]) {
	for (let i = 0; i < rocks.length; i++) {
		const a = rocks[i]!;
		if (!a.alive) continue;
		for (let j = i + 1; j < rocks.length; j++) {
			const b = rocks[j]!;
			if (!b.alive) continue;
			_delta.subVectors(b.pos, a.pos);
			const dist = _delta.length();
			const min = a.radius + b.radius;
			if (dist >= min || dist < 1e-5) continue;
			_delta.multiplyScalar(1 / dist);
			const overlap = min - dist;
			const ma = a.radius ** 3;
			const mb = b.radius ** 3;
			const inv = 1 / (ma + mb);
			a.pos.addScaledVector(_delta, -overlap * mb * inv);
			b.pos.addScaledVector(_delta, overlap * ma * inv);
			_rel.subVectors(b.vel, a.vel);
			const closing = _rel.dot(_delta);
			if (closing < 0) {
				const impulse = closing * 0.85;
				a.vel.addScaledVector(_delta, impulse * mb * inv);
				b.vel.addScaledVector(_delta, -impulse * ma * inv);
			}
		}
	}
}

function avoidRocks(pos: THREE.Vector3, radius: number, rocks: Rock[], out: THREE.Vector3) {
	out.set(0, 0, 0);
	for (const rock of rocks) {
		if (!rock.alive) continue;
		_delta.subVectors(pos, rock.pos);
		const dist = _delta.length();
		const pad = rock.radius + radius + 7.5;
		if (dist >= pad || dist < 1e-4) continue;
		out.addScaledVector(_delta, (pad - dist) / pad / dist);
	}
}

function steerEnemy(foe: Craft, sim: Sim, dt: number, emitShot: boolean) {
	if (!foe.alive) {
		foe.wait -= dt;
		if (foe.wait <= 0) parkEnemy(foe, sim);
		return;
	}

	const pressure = THREE.MathUtils.clamp(1 + sim.kills * 0.045, 1, 2.15);
	_fwd.set(0, 0, -1).applyQuaternion(foe.quat);
	_delta.subVectors(sim.player.pos, foe.pos);
	const dist = Math.max(0.001, _delta.length());

	const leadT = THREE.MathUtils.clamp(dist / ENEMY_BOLT, 0, 1.15);
	_want.copy(sim.player.pos).addScaledVector(sim.player.vel, leadT).sub(foe.pos);

	_right.crossVectors(_delta, _up.set(0, 1, 0));
	if (_right.lengthSq() < 0.05) _right.set(1, 0, 0);
	_right.normalize();

	_thrust.copy(_want).normalize();
	_thrust.addScaledVector(_right, foe.sign * (dist < 52 ? 0.85 : 0.25));
	if (dist < 18) _thrust.addScaledVector(_delta, -1.4 / dist);
	if (dist > 96) _thrust.copy(_delta);

	avoidRocks(foe.pos, foe.radius, sim.rocks, _n);
	_thrust.addScaledVector(_n, 34);

	for (const bolt of sim.bolts) {
		if (!bolt.alive || bolt.team !== "player") continue;
		_ac.subVectors(foe.pos, bolt.pos);
		const gap = _ac.length();
		if (gap > 16 || gap < 1e-4) continue;
		if (bolt.vel.dot(_ac) < 0) continue;
		_thrust.addScaledVector(_ac, 8 / gap);
	}

	if (foe.pos.length() > FIELD * 0.78) _thrust.addScaledVector(foe.pos, -0.04);

	const turn = 2.05 * pressure;
	turnToward(foe.quat, _thrust, turn, dt);
	levelWings(foe.quat, dt);

	_fwd.set(0, 0, -1).applyQuaternion(foe.quat);
	const speed = 30 + pressure * 6;
	foe.vel.addScaledVector(_fwd, speed * dt);
	foe.vel.multiplyScalar(Math.exp(-1.55 * dt));
	if (foe.vel.length() > speed) foe.vel.setLength(speed);

	foe.cool -= dt;
	if (!emitShot || sim.dead || foe.cool > 0 || dist > 82 || dist < 11) return;
	_lead.copy(sim.player.pos).addScaledVector(sim.player.vel, leadT).sub(foe.pos);
	const leadLen = _lead.length();
	_fwd.set(0, 0, -1).applyQuaternion(foe.quat);
	const facing = leadLen > 0.001 ? _fwd.dot(_lead) / leadLen : 0;
	if (facing < 0.972) return;
	if (blocked(foe.pos, sim.player.pos, sim.rocks)) return;
	spawnBolt(sim, foe, "enemy", ENEMY_BOLT, 0.045);
	if (!sim.heard.foe) sim.heard.foe = true;
	foe.burst += 1;
	if (foe.burst >= 3) {
		foe.burst = 0;
		foe.cool = THREE.MathUtils.clamp(1.45 - pressure * 0.22, 0.7, 1.45);
	} else {
		foe.cool = 0.14;
	}
}

function moveBolts(sim: Sim, dt: number) {
	for (const bolt of sim.bolts) {
		if (!bolt.alive) continue;
		bolt.prev.copy(bolt.pos);
		bolt.pos.addScaledVector(bolt.vel, dt);
		bolt.life -= dt;
		if (bolt.life <= 0 || bolt.pos.length() > FIELD + 20) {
			bolt.alive = false;
			continue;
		}

		let spent = false;
		for (const rock of sim.rocks) {
			if (!rock.alive) continue;
			if (!segmentHits(bolt.prev, bolt.pos, rock.pos, rock.radius)) continue;
			chipRock(rock, sim, bolt.pos);
			bolt.alive = false;
			spent = true;
			break;
		}
		if (spent) continue;

		if (bolt.team === "player") {
			for (const foe of sim.enemies) {
				if (!foe.alive) continue;
				if (!segmentHits(bolt.prev, bolt.pos, foe.pos, foe.radius + 0.28)) continue;
				bolt.alive = false;
				foe.flash = 0.1;
				sim.heard.hit = true;
				pushFx(sim, "spark", bolt.pos);
				hurt(foe, 1, sim, false);
				break;
			}
		} else if (
			sim.player.alive &&
			segmentHits(bolt.prev, bolt.pos, sim.player.pos, sim.player.radius + 0.2)
		) {
			bolt.alive = false;
			pushFx(sim, "spark", bolt.pos);
			hurt(sim.player, 8, sim, false);
		}
	}
}

function substep(sim: Sim, input: Input, dt: number, allowFire: boolean) {
	const body = sim.player;
	if (body.alive) {
		const stick = _thrust.set(input.strafe, input.lift, -input.forward);
		const mag = stick.length();
		if (mag > 1) stick.multiplyScalar(1 / mag);
		sim.throttle = THREE.MathUtils.clamp(mag * (input.boost ? 1 : 0.72), 0, 1);
		sim.boosting = input.boost && mag > 0.05;
		stick.applyQuaternion(body.quat);
		const accel = sim.boosting ? BOOST_ACCEL : ACCEL;
		body.vel.addScaledVector(stick, accel * dt);
		body.vel.multiplyScalar(Math.exp(-(sim.boosting ? BOOST_DRAG : DRAG) * dt));
		const cap = sim.boosting ? BOOST_MAX : MAX_SPEED;
		if (body.vel.length() > cap) body.vel.setLength(cap);
		body.pos.addScaledVector(body.vel, dt);
		contain(body.pos, body.vel, FIELD, dt);
		collideCraftRocks(body, sim, allowFire);
		if (allowFire && input.fire && body.cool <= 0 && body.alive) {
			spawnBolt(sim, body, "player", PLAYER_BOLT, 0);
			body.cool = FIRE_GAP;
			sim.heard.shot = true;
		}
	} else {
		sim.throttle = 0;
		sim.boosting = false;
	}

	for (const foe of sim.enemies) steerEnemy(foe, sim, dt, allowFire);

	for (const foe of sim.enemies) {
		if (!foe.alive) continue;
		foe.pos.addScaledVector(foe.vel, dt);
		contain(foe.pos, foe.vel, FIELD, dt);
		collideCraftRocks(foe, sim, false);
		separatePair(sim.player, foe, sim);
	}

	for (const rock of sim.rocks) {
		if (!rock.alive) continue;
		rock.pos.addScaledVector(rock.vel, dt);
		contain(rock.pos, rock.vel, FIELD - rock.radius * 0.35, dt);
	}
	moveBolts(sim, dt);

	if (body.cool > 0) body.cool -= dt;
	if (body.iframe > 0) body.iframe -= dt;
	if (body.flash > 0) body.flash -= dt;
	for (const foe of sim.enemies) {
		if (foe.iframe > 0) foe.iframe -= dt;
		if (foe.flash > 0) foe.flash -= dt;
	}

	if (body.alive && sim.time - sim.hurtAt > 2.5 && body.hp < body.hpMax) {
		body.hp = Math.min(body.hpMax, body.hp + 15 * dt);
	}
}

export function step(sim: Sim, input: Input, dt: number) {
	sim.heard = heard();
	const stepDt = Math.min(dt, 0.05);
	if (sim.player.alive) applyLook(sim.player.quat, input.pitch, input.yaw, input.roll);

	const pieces = Math.min(6, Math.max(1, Math.ceil(stepDt / (1 / 120))));
	const h = stepDt / pieces;
	for (let i = 0; i < pieces; i++) {
		substep(sim, input, h, i === 0);
		if (sim.dead) break;
	}

	resolveRocks(sim.rocks);
	for (const rock of sim.rocks) {
		_q.setFromAxisAngle(rock.axis, rock.spin * stepDt);
		rock.quat.multiply(_q);
	}

	sim.time += stepDt;
	sim.shake = Math.max(0, sim.shake - stepDt * 1.7);
	if (sim.streakLeft > 0) {
		sim.streakLeft -= stepDt;
		if (sim.streakLeft <= 0) sim.streak = 0;
	}
}

export function coast(sim: Sim, dt: number) {
	const stepDt = Math.min(dt, 0.05);
	for (const rock of sim.rocks) {
		_q.setFromAxisAngle(rock.axis, rock.spin * stepDt * 0.35);
		rock.quat.multiply(_q);
	}
	sim.fx.length = 0;
}

export function aimingAtEnemy(sim: Sim): boolean {
	if (!sim.player.alive) return false;
	_fwd.set(0, 0, -1).applyQuaternion(sim.player.quat);
	for (const foe of sim.enemies) {
		if (!foe.alive) continue;
		_delta.subVectors(foe.pos, sim.player.pos);
		const dist = _delta.length();
		if (dist > 95 || dist < 0.001) continue;
		if (_fwd.dot(_delta) / dist > 0.988) return true;
	}
	return false;
}

export function boltIncoming(sim: Sim): boolean {
	if (!sim.player.alive) return false;
	for (const bolt of sim.bolts) {
		if (!bolt.alive || bolt.team !== "enemy") continue;
		_delta.subVectors(sim.player.pos, bolt.pos);
		const dist = _delta.length();
		if (dist > 42 || dist < 0.001) continue;
		const speed = bolt.vel.length();
		if (speed < 1) continue;
		if (bolt.vel.dot(_delta) / dist < 24) continue;
		const t = dist / speed;
		_hit.copy(bolt.pos).addScaledVector(bolt.vel, t);
		if (_hit.distanceTo(sim.player.pos) < 3.4) return true;
	}
	return false;
}

export const emptyInput = (): Input => ({
	forward: 0,
	strafe: 0,
	lift: 0,
	yaw: 0,
	pitch: 0,
	roll: 0,
	boost: false,
	fire: false,
});
