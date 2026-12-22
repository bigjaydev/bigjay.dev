import {
	CELL,
	WORLD_H,
	WORLD_W,
	circleHitsSolid,
	damageBuilding,
	damageWreck,
	generateCity,
	hitSolidAlong,
	losClear,
	nearestWalkable,
	onRubble,
	spawnPoints,
	type City,
} from "./city";
import { findPath } from "./path";
import { playCannon, playExplosion, playHit, playSelect } from "./audio";

export type Team = 0 | 1;

export type Tank = {
	id: number;
	team: Team;
	x: number;
	y: number;
	hull: number;
	turret: number;
	hp: number;
	maxHp: number;
	cooldown: number;
	path: { x: number; y: number }[];
	targetId: number | null;
	attackMove: boolean;
	selected: boolean;
	alive: boolean;
	recoil: number;
	flash: number;
	radius: number;
};

export type Shell = {
	x: number;
	y: number;
	px: number;
	py: number;
	vx: number;
	vy: number;
	team: Team;
	life: number;
};

export type Particle = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	max: number;
	size: number;
	color: string;
	kind: "smoke" | "spark" | "dust" | "flash" | "debris";
};

export type Track = { x: number; y: number; angle: number; age: number; team: Team };

export type Marker = { x: number; y: number; life: number; attack: boolean };

export type Game = {
	city: City;
	tanks: Tank[];
	shells: Shell[];
	particles: Particle[];
	tracks: Track[];
	markers: Marker[];
	camX: number;
	camY: number;
	zoom: number;
	width: number;
	height: number;
	keys: Set<string>;
	pointer: { x: number; y: number; down: boolean; button: number; seen: boolean };
	drag: { x: number; y: number; active: boolean } | null;
	panning: { x: number; y: number; camX: number; camY: number } | null;
	attackMove: boolean;
	skipSelect: boolean;
	time: number;
	over: null | "win" | "lose";
	started: boolean;
	shake: number;
	nextId: number;
};

const HULL_TURN = 2.4;
const TURRET_TURN = 3.6;
const SPEED = 78;
const RANGE = 310;
const SIGHT = 420;
const FIRE_CD = 1.15;
const SHELL_SPEED = 540;

export function createGame(width: number, height: number, seed = Date.now()): Game {
	const city = generateCity(seed);
	const game: Game = {
		city,
		tanks: [],
		shells: [],
		particles: [],
		tracks: [],
		markers: [],
		camX: 220,
		camY: WORLD_H - 220,
		zoom: 1.15,
		width,
		height,
		keys: new Set(),
		pointer: { x: width / 2, y: height / 2, down: false, button: 0, seen: false },
		drag: null,
		panning: null,
		attackMove: false,
		skipSelect: false,
		time: 0,
		over: null,
		started: false,
		shake: 0,
		nextId: 1,
	};
	spawnArmy(game, 0, 6);
	spawnArmy(game, 1, 6);
	for (const tank of game.tanks) {
		if (tank.team === 0) tank.selected = true;
	}
	const lead = game.tanks.find((t) => t.team === 0);
	if (lead) {
		game.camX = lead.x + 180;
		game.camY = lead.y - 80;
	}
	return game;
}

function spawnArmy(game: Game, team: Team, count: number) {
	const spots = spawnPoints(game.city, team, count);
	for (let i = 0; i < count; i++) {
		const p = spots[i]!;
		const hull = team === 0 ? -Math.PI / 2 : Math.PI / 2;
		game.tanks.push({
			id: game.nextId++,
			team,
			x: p.x,
			y: p.y,
			hull,
			turret: hull,
			hp: 100,
			maxHp: 100,
			cooldown: Math.random() * 0.4,
			path: [],
			targetId: null,
			attackMove: false,
			selected: false,
			alive: true,
			recoil: 0,
			flash: 0,
			radius: 16,
		});
	}
}

export function resizeGame(game: Game, width: number, height: number) {
	game.width = width;
	game.height = height;
	if (!game.pointer.seen) {
		game.pointer.x = width / 2;
		game.pointer.y = height / 2;
	}
}

export function screenToWorld(game: Game, sx: number, sy: number) {
	return {
		x: game.camX + (sx - game.width / 2) / game.zoom,
		y: game.camY + (sy - game.height / 2) / game.zoom,
	};
}

export function worldToScreen(game: Game, x: number, y: number) {
	return {
		x: (x - game.camX) * game.zoom + game.width / 2,
		y: (y - game.camY) * game.zoom + game.height / 2,
	};
}

export function setKey(game: Game, code: string, down: boolean) {
	if (down) game.keys.add(code);
	else game.keys.delete(code);
	if (down && code === "KeyQ") game.attackMove = true;
	if (down && (code === "KeyR" || code === "Enter") && game.over) restart(game);
}

export function restart(game: Game) {
	const next = createGame(game.width, game.height, Date.now());
	Object.assign(game, next);
}

export function pointerMove(game: Game, sx: number, sy: number) {
	game.pointer.x = sx;
	game.pointer.y = sy;
	game.pointer.seen = true;
	if (game.panning) {
		game.camX = game.panning.camX - (sx - game.panning.x) / game.zoom;
		game.camY = game.panning.camY - (sy - game.panning.y) / game.zoom;
		clampCam(game);
	}
}

export function pointerDown(game: Game, sx: number, sy: number, button: number) {
	game.started = true;
	game.pointer = { x: sx, y: sy, down: true, button, seen: true };
	if (button === 1) {
		game.panning = { x: sx, y: sy, camX: game.camX, camY: game.camY };
		return;
	}
	if (button === 0) {
		if (hitMinimap(game, sx, sy)) {
			jumpMinimap(game, sx, sy);
			game.skipSelect = true;
			return;
		}
		if (game.attackMove) {
			issueOrder(game, sx, sy);
			game.skipSelect = true;
			return;
		}
		game.drag = { x: sx, y: sy, active: false };
	}
	if (button === 2) issueOrder(game, sx, sy);
}

export function pointerUp(game: Game, sx: number, sy: number, button: number) {
	game.pointer.down = false;
	if (game.panning && (button === 1 || button === 2 || button === 0)) {
		game.panning = null;
	}
	if (button === 0 && game.skipSelect) {
		game.skipSelect = false;
		game.drag = null;
		return;
	}
	if (button === 0 && game.drag) {
		const dx = sx - game.drag.x;
		const dy = sy - game.drag.y;
		if (Math.hypot(dx, dy) > 6) boxSelect(game, game.drag.x, game.drag.y, sx, sy);
		else clickSelect(game, sx, sy);
		game.drag = null;
	}
}

export function wheelZoom(game: Game, sx: number, sy: number, delta: number) {
	const before = screenToWorld(game, sx, sy);
	game.zoom = clamp(game.zoom * (delta > 0 ? 0.9 : 1.1), 0.55, 1.55);
	const after = screenToWorld(game, sx, sy);
	game.camX += before.x - after.x;
	game.camY += before.y - after.y;
	clampCam(game);
}

function clickSelect(game: Game, sx: number, sy: number) {
	const w = screenToWorld(game, sx, sy);
	const tank = tankAt(game, w.x, w.y, 0);
	const additive = game.keys.has("ShiftLeft") || game.keys.has("ShiftRight");
	if (!additive) for (const t of game.tanks) t.selected = false;
	if (tank) {
		tank.selected = true;
		playSelect();
	}
}

function boxSelect(game: Game, x0: number, y0: number, x1: number, y1: number) {
	const additive = game.keys.has("ShiftLeft") || game.keys.has("ShiftRight");
	if (!additive) for (const t of game.tanks) t.selected = false;
	const minX = Math.min(x0, x1);
	const maxX = Math.max(x0, x1);
	const minY = Math.min(y0, y1);
	const maxY = Math.max(y0, y1);
	let any = false;
	for (const t of game.tanks) {
		if (!t.alive || t.team !== 0) continue;
		const s = worldToScreen(game, t.x, t.y);
		if (s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY) {
			t.selected = true;
			any = true;
		}
	}
	if (any) playSelect();
}

function issueOrder(game: Game, sx: number, sy: number) {
	const selected = game.tanks.filter((t) => t.alive && t.selected && t.team === 0);
	if (!selected.length) return;
	const w = screenToWorld(game, sx, sy);
	const enemy = tankAt(game, w.x, w.y, 1);
	if (enemy && !game.attackMove) {
		for (const t of selected) {
			t.targetId = enemy.id;
			t.attackMove = true;
			t.path = [];
		}
		game.markers.push({ x: enemy.x, y: enemy.y, life: 0.7, attack: true });
		game.attackMove = false;
		return;
	}
	const dest = nearestWalkable(game.city, w.x, w.y);
	const cols = Math.ceil(Math.sqrt(selected.length));
	selected.forEach((t, i) => {
		const ox = ((i % cols) - (cols - 1) / 2) * 34;
		const oy = (Math.floor(i / cols) - (Math.ceil(selected.length / cols) - 1) / 2) * 34;
		const goal = nearestWalkable(game.city, dest.x + ox, dest.y + oy);
		t.path = findPath(game.city, t.x, t.y, goal.x, goal.y);
		t.attackMove = game.attackMove;
		if (!game.attackMove) t.targetId = null;
	});
	game.markers.push({ x: dest.x, y: dest.y, life: 0.8, attack: game.attackMove });
	game.attackMove = false;
}

function tankAt(game: Game, x: number, y: number, team: Team) {
	let best: Tank | null = null;
	let bestD = 22;
	for (const t of game.tanks) {
		if (!t.alive || t.team !== team) continue;
		const d = Math.hypot(t.x - x, t.y - y);
		if (d < bestD) {
			bestD = d;
			best = t;
		}
	}
	return best;
}

export function minimapRect(game: Game) {
	const w = 168;
	const h = Math.round((WORLD_H / WORLD_W) * w);
	return { x: game.width - w - 14, y: game.height - h - 14, w, h };
}

function hitMinimap(game: Game, sx: number, sy: number) {
	const m = minimapRect(game);
	return sx >= m.x && sy >= m.y && sx <= m.x + m.w && sy <= m.y + m.h;
}

function jumpMinimap(game: Game, sx: number, sy: number) {
	const m = minimapRect(game);
	game.camX = ((sx - m.x) / m.w) * WORLD_W;
	game.camY = ((sy - m.y) / m.h) * WORLD_H;
	clampCam(game);
}

function clampCam(game: Game) {
	const hw = game.width / 2 / game.zoom;
	const hh = game.height / 2 / game.zoom;
	game.camX = clamp(game.camX, hw * 0.35, WORLD_W - hw * 0.35);
	game.camY = clamp(game.camY, hh * 0.35, WORLD_H - hh * 0.35);
}

function clamp(v: number, a: number, b: number) {
	return Math.max(a, Math.min(b, v));
}

function wrapAngle(a: number) {
	while (a > Math.PI) a -= Math.PI * 2;
	while (a < -Math.PI) a += Math.PI * 2;
	return a;
}

function turnToward(current: number, target: number, max: number) {
	const d = wrapAngle(target - current);
	if (Math.abs(d) <= max) return target;
	return current + Math.sign(d) * max;
}

export function stepGame(game: Game, dt: number) {
	dt = Math.min(dt, 0.05);
	game.time += dt;
	game.shake = Math.max(0, game.shake - dt * 8);
	panCamera(game, dt);

	if (!game.over && game.started) {
		for (const tank of game.tanks) {
			if (!tank.alive) continue;
			think(game, tank, dt);
			moveTank(game, tank, dt);
			tryFire(game, tank, dt);
		}
		separate(game);
		stepShells(game, dt);
		checkEnd(game);
	}

	stepFx(game, dt);
}

function panCamera(game: Game, dt: number) {
	const speed = 520 / game.zoom;
	let dx = 0;
	let dy = 0;
	if (game.keys.has("KeyA") || game.keys.has("ArrowLeft")) dx -= 1;
	if (game.keys.has("KeyD") || game.keys.has("ArrowRight")) dx += 1;
	if (game.keys.has("KeyW") || game.keys.has("ArrowUp")) dy -= 1;
	if (game.keys.has("KeyS") || game.keys.has("ArrowDown")) dy += 1;
	const edge = 18;
	if (game.pointer.seen) {
		if (game.pointer.x < edge) dx -= 1;
		if (game.pointer.x > game.width - edge) dx += 1;
		if (game.pointer.y < edge) dy -= 1;
		if (game.pointer.y > game.height - edge) dy += 1;
	}
	if (dx || dy) {
		const len = Math.hypot(dx, dy) || 1;
		game.camX += (dx / len) * speed * dt;
		game.camY += (dy / len) * speed * dt;
		clampCam(game);
	}
}

function think(game: Game, tank: Tank, dt: number) {
	tank.cooldown = Math.max(0, tank.cooldown - dt);
	tank.recoil = Math.max(0, tank.recoil - dt * 6);
	tank.flash = Math.max(0, tank.flash - dt * 8);

	if (tank.targetId) {
		const target = game.tanks.find((t) => t.id === tank.targetId && t.alive);
		if (!target) tank.targetId = null;
		else {
			const dist = Math.hypot(target.x - tank.x, target.y - tank.y);
			const seen = dist < SIGHT && losClear(game.city, tank.x, tank.y, target.x, target.y);
			if (seen && dist <= RANGE * 0.92) {
				tank.path = [];
			} else if (tank.path.length === 0 || game.time % 0.6 < dt) {
				const goal = nearestWalkable(game.city, target.x, target.y);
				tank.path = findPath(game.city, tank.x, tank.y, goal.x, goal.y);
			}
			return;
		}
	}

	const foe = nearestFoe(game, tank, tank.attackMove || tank.team === 1 ? SIGHT : RANGE, true);
	if (foe) {
		tank.targetId = foe.id;
		return;
	}

	if (tank.team === 1 && tank.path.length === 0 && Math.random() < dt * 0.35) {
		const player = nearestFoe(game, tank, 9999, false);
		if (player) {
			const goal = nearestWalkable(
				game.city,
				player.x + (Math.random() - 0.5) * 80,
				player.y + (Math.random() - 0.5) * 80,
			);
			tank.path = findPath(game.city, tank.x, tank.y, goal.x, goal.y);
			tank.attackMove = true;
		}
	}
}

function nearestFoe(game: Game, tank: Tank, range: number, requireLos: boolean) {
	let best: Tank | null = null;
	let bestD = range;
	for (const other of game.tanks) {
		if (!other.alive || other.team === tank.team) continue;
		const d = Math.hypot(other.x - tank.x, other.y - tank.y);
		if (d >= bestD) continue;
		if (requireLos && !losClear(game.city, tank.x, tank.y, other.x, other.y)) continue;
		bestD = d;
		best = other;
	}
	return best;
}

function moveTank(game: Game, tank: Tank, dt: number) {
	if (!tank.path.length) return;
	const wp = tank.path[0]!;
	const dx = wp.x - tank.x;
	const dy = wp.y - tank.y;
	const dist = Math.hypot(dx, dy);
	if (dist < 12) {
		tank.path.shift();
		return;
	}
	const desired = Math.atan2(dy, dx);
	tank.hull = turnToward(tank.hull, desired, HULL_TURN * dt);
	const aligned = Math.abs(wrapAngle(desired - tank.hull)) < 0.45;
	if (!aligned) return;
	const rubble = onRubble(game.city, tank.x, tank.y) ? 0.55 : 1;
	const step = SPEED * rubble * dt;
	const nx = tank.x + Math.cos(tank.hull) * step;
	const ny = tank.y + Math.sin(tank.hull) * step;
	if (!circleHitsSolid(game.city, nx, ny, tank.radius)) {
		tank.x = nx;
		tank.y = ny;
	} else if (!circleHitsSolid(game.city, nx, tank.y, tank.radius)) {
		tank.x = nx;
	} else if (!circleHitsSolid(game.city, tank.x, ny, tank.radius)) {
		tank.y = ny;
	} else {
		tank.path = findPath(game.city, tank.x, tank.y, tank.path[tank.path.length - 1]!.x, tank.path[tank.path.length - 1]!.y);
	}
	if (Math.random() < dt * 18) {
		game.tracks.push({ x: tank.x, y: tank.y, angle: tank.hull, age: 0, team: tank.team });
		if (game.tracks.length > 700) game.tracks.shift();
		burst(game, tank.x - Math.cos(tank.hull) * 12, tank.y - Math.sin(tank.hull) * 12, 1, "dust");
	}
}

function separate(game: Game) {
	const live = game.tanks.filter((t) => t.alive);
	for (let i = 0; i < live.length; i++) {
		for (let j = i + 1; j < live.length; j++) {
			const a = live[i]!;
			const b = live[j]!;
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const d = Math.hypot(dx, dy) || 0.001;
			const min = a.radius + b.radius + 2;
			if (d >= min) continue;
			const push = (min - d) / 2;
			const px = (dx / d) * push;
			const py = (dy / d) * push;
			if (!circleHitsSolid(game.city, a.x - px, a.y - py, a.radius)) {
				a.x -= px;
				a.y -= py;
			}
			if (!circleHitsSolid(game.city, b.x + px, b.y + py, b.radius)) {
				b.x += px;
				b.y += py;
			}
		}
	}
}

function tryFire(game: Game, tank: Tank, dt: number) {
	const target = tank.targetId
		? game.tanks.find((t) => t.id === tank.targetId && t.alive)
		: nearestFoe(game, tank, RANGE, true);
	if (!target) {
		tank.turret = turnToward(tank.turret, tank.hull, TURRET_TURN * dt);
		return;
	}
	const aim = Math.atan2(target.y - tank.y, target.x - tank.x);
	tank.turret = turnToward(tank.turret, aim, TURRET_TURN * dt);
	const dist = Math.hypot(target.x - tank.x, target.y - tank.y);
	if (tank.cooldown > 0 || dist > RANGE) return;
	if (Math.abs(wrapAngle(aim - tank.turret)) > 0.12) return;
	if (!losClear(game.city, tank.x, tank.y, target.x, target.y)) return;
	tank.cooldown = FIRE_CD + Math.random() * 0.2;
	tank.recoil = 1;
	tank.flash = 1;
	const muzzle = 26;
	const sx = tank.x + Math.cos(tank.turret) * muzzle;
	const sy = tank.y + Math.sin(tank.turret) * muzzle;
	game.shells.push({
		x: sx,
		y: sy,
		px: sx,
		py: sy,
		vx: Math.cos(tank.turret) * SHELL_SPEED,
		vy: Math.sin(tank.turret) * SHELL_SPEED,
		team: tank.team,
		life: 1.1,
	});
	burst(game, sx, sy, 6, "flash");
	playCannon();
}

function stepShells(game: Game, dt: number) {
	for (const s of game.shells) {
		s.life -= dt;
		s.px = s.x;
		s.py = s.y;
		s.x += s.vx * dt;
		s.y += s.vy * dt;
		const hitTank = game.tanks.find(
			(t) => t.alive && t.team !== s.team && Math.hypot(t.x - s.x, t.y - s.y) < t.radius + 4,
		);
		if (hitTank) {
			s.life = 0;
			hurtTank(game, hitTank, 22 + Math.random() * 10);
			explode(game, s.x, s.y, false);
			continue;
		}
		const solid = hitSolidAlong(game.city, s.px, s.py, s.x, s.y);
		if (solid) {
			s.life = 0;
			if (solid.kind === "building") {
				const collapsed = damageBuilding(game.city, solid.id, 28);
				explode(game, solid.x, solid.y, collapsed);
			} else {
				const gone = damageWreck(game.city, solid.id, 30);
				explode(game, solid.x, solid.y, gone);
			}
			continue;
		}
		if (s.x < 0 || s.y < 0 || s.x > WORLD_W || s.y > WORLD_H) s.life = 0;
	}
	game.shells = game.shells.filter((s) => s.life > 0);
}

function hurtTank(game: Game, tank: Tank, amount: number) {
	tank.hp -= amount;
	playHit();
	burst(game, tank.x, tank.y, 8, "spark");
	if (tank.hp <= 0) {
		tank.alive = false;
		tank.selected = false;
		explode(game, tank.x, tank.y, true);
		game.city.craters.push({ x: tank.x, y: tank.y, r: 16 + Math.random() * 8, rot: Math.random() * Math.PI });
		game.city.dirty = true;
	}
}

function explode(game: Game, x: number, y: number, big: boolean) {
	playExplosion(big);
	game.shake = Math.min(10, game.shake + (big ? 6 : 2.5));
	burst(game, x, y, big ? 22 : 12, "flash");
	burst(game, x, y, big ? 18 : 10, "smoke");
	burst(game, x, y, big ? 14 : 8, "debris");
	for (const t of game.tanks) {
		if (!t.alive) continue;
		const d = Math.hypot(t.x - x, t.y - y);
		if (d < (big ? 46 : 28) && d > 4) t.hp -= big ? 10 : 4;
		if (t.hp <= 0 && t.alive) {
			t.alive = false;
			t.selected = false;
		}
	}
}

function burst(game: Game, x: number, y: number, n: number, kind: Particle["kind"]) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * Math.PI * 2;
		const sp = kind === "smoke" ? 12 + Math.random() * 22 : 40 + Math.random() * 90;
		game.particles.push({
			x,
			y,
			vx: Math.cos(a) * sp,
			vy: Math.sin(a) * sp,
			life: kind === "smoke" ? 0.8 + Math.random() * 0.7 : 0.25 + Math.random() * 0.35,
			max: 1,
			size: kind === "flash" ? 6 + Math.random() * 8 : 2 + Math.random() * 3,
			color:
				kind === "smoke"
					? "rgba(70,66,60,0.7)"
					: kind === "dust"
						? "rgba(150,138,112,0.45)"
						: kind === "flash"
							? "rgba(255,196,92,0.9)"
							: kind === "spark"
								? "#f0d7a0"
								: "#6a5a48",
			kind,
		});
	}
	if (game.particles.length > 500) game.particles.splice(0, game.particles.length - 500);
}

function stepFx(game: Game, dt: number) {
	for (const p of game.particles) {
		p.life -= dt;
		p.x += p.vx * dt;
		p.y += p.vy * dt;
		p.vx *= 0.96;
		p.vy *= 0.96;
		if (p.kind === "smoke") p.vy -= 8 * dt;
	}
	game.particles = game.particles.filter((p) => p.life > 0);
	for (const t of game.tracks) t.age += dt;
	game.tracks = game.tracks.filter((t) => t.age < 8);
	for (const m of game.markers) m.life -= dt;
	game.markers = game.markers.filter((m) => m.life > 0);
	for (const b of game.city.buildings) {
		if (b.fire > 0 && Math.random() < dt * 8 * b.fire) {
			game.particles.push({
				x: b.x + Math.random() * b.w,
				y: b.y + Math.random() * b.h,
				vx: (Math.random() - 0.5) * 10,
				vy: -18 - Math.random() * 16,
				life: 0.9,
				max: 1,
				size: 5 + Math.random() * 6,
				color: "rgba(80,74,68,0.55)",
				kind: "smoke",
			});
		}
	}
}

function checkEnd(game: Game) {
	const player = game.tanks.some((t) => t.alive && t.team === 0);
	const enemy = game.tanks.some((t) => t.alive && t.team === 1);
	if (!player) game.over = "lose";
	else if (!enemy) game.over = "win";
}

export function selectedCount(game: Game) {
	return game.tanks.filter((t) => t.selected && t.alive).length;
}

export function liveCount(game: Game, team: Team) {
	return game.tanks.filter((t) => t.alive && t.team === team).length;
}

export { CELL, WORLD_H, WORLD_W };
