import { mulberry32, pick, randInt, randRange } from "./rng";

export const WORLD_W = 2400;
export const WORLD_H = 1760;
export const CELL = 20;

export type BuildingState = "intact" | "damaged" | "rubble";

export type Hole = { x: number; y: number; r: number };

export type Building = {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	hp: number;
	maxHp: number;
	state: BuildingState;
	roof: string;
	trim: string;
	holes: Hole[];
	chip: number;
	fire: number;
	windows: number;
};

export type Wreck = {
	id: number;
	x: number;
	y: number;
	w: number;
	h: number;
	angle: number;
	hp: number;
	alive: boolean;
	hue: string;
};

export type Crater = { x: number; y: number; r: number; rot: number };

export type Patch = { x: number; y: number; w: number; h: number; color: string };

export type City = {
	seed: number;
	buildings: Building[];
	wrecks: Wreck[];
	craters: Crater[];
	patches: Patch[];
	streetsX: number[];
	streetsY: number[];
	streetW: number;
	blocked: Uint8Array;
	cost: Uint8Array;
	cols: number;
	rows: number;
	dirty: boolean;
};

const ROOFS = ["#8a7b68", "#7a6c5c", "#6f7468", "#8b7160", "#74685c", "#817868", "#6a6258"];
const TRIMS = ["#5c5348", "#4e4940", "#585248", "#53483e"];
const WRECK_HUES = ["#4a4038", "#3f3832", "#524438", "#3a3330"];

export function cellIndex(city: City, cx: number, cy: number) {
	return cy * city.cols + cx;
}

export function worldToCell(v: number) {
	return Math.floor(v / CELL);
}

export function inBoundsCell(city: City, cx: number, cy: number) {
	return cx >= 0 && cy >= 0 && cx < city.cols && cy < city.rows;
}

export function rebuildNav(city: City) {
	city.blocked.fill(0);
	city.cost.fill(1);
	const pad = 14;
	for (const b of city.buildings) {
		if (b.state === "rubble") {
			stampCost(city, b.x, b.y, b.w, b.h, 3);
			continue;
		}
		stampBlocked(city, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
	}
	for (const w of city.wrecks) {
		if (!w.alive) continue;
		stampBlocked(city, w.x - 10, w.y - 10, w.w + 20, w.h + 20);
	}
	city.dirty = true;
}

function stampBlocked(city: City, x: number, y: number, w: number, h: number) {
	const x0 = Math.max(0, worldToCell(x));
	const y0 = Math.max(0, worldToCell(y));
	const x1 = Math.min(city.cols - 1, worldToCell(x + w));
	const y1 = Math.min(city.rows - 1, worldToCell(y + h));
	for (let cy = y0; cy <= y1; cy++) {
		for (let cx = x0; cx <= x1; cx++) {
			city.blocked[cellIndex(city, cx, cy)] = 1;
		}
	}
}

function stampCost(city: City, x: number, y: number, w: number, h: number, cost: number) {
	const x0 = Math.max(0, worldToCell(x));
	const y0 = Math.max(0, worldToCell(y));
	const x1 = Math.min(city.cols - 1, worldToCell(x + w));
	const y1 = Math.min(city.rows - 1, worldToCell(y + h));
	for (let cy = y0; cy <= y1; cy++) {
		for (let cx = x0; cx <= x1; cx++) {
			const i = cellIndex(city, cx, cy);
			if (!city.blocked[i]) city.cost[i] = Math.max(city.cost[i]!, cost);
		}
	}
}

export function walkable(city: City, x: number, y: number) {
	const cx = worldToCell(x);
	const cy = worldToCell(y);
	if (!inBoundsCell(city, cx, cy)) return false;
	return city.blocked[cellIndex(city, cx, cy)] === 0;
}

export function nearestWalkable(city: City, x: number, y: number) {
	if (walkable(city, x, y)) return { x, y };
	const cx = worldToCell(x);
	const cy = worldToCell(y);
	for (let r = 1; r < 18; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
				const nx = cx + dx;
				const ny = cy + dy;
				if (!inBoundsCell(city, nx, ny)) continue;
				if (city.blocked[cellIndex(city, nx, ny)]) continue;
				return { x: nx * CELL + CELL / 2, y: ny * CELL + CELL / 2 };
			}
		}
	}
	return { x: WORLD_W / 2, y: WORLD_H / 2 };
}

export function pointInBuilding(b: Building, x: number, y: number, pad = 0) {
	return x >= b.x - pad && y >= b.y - pad && x <= b.x + b.w + pad && y <= b.y + b.h + pad;
}

export function circleHitsSolid(city: City, x: number, y: number, r: number) {
	for (const b of city.buildings) {
		if (b.state === "rubble") continue;
		const nx = Math.max(b.x, Math.min(x, b.x + b.w));
		const ny = Math.max(b.y, Math.min(y, b.y + b.h));
		const dx = x - nx;
		const dy = y - ny;
		if (dx * dx + dy * dy < r * r) return true;
	}
	for (const w of city.wrecks) {
		if (!w.alive) continue;
		const nx = Math.max(w.x, Math.min(x, w.x + w.w));
		const ny = Math.max(w.y, Math.min(y, w.y + w.h));
		const dx = x - nx;
		const dy = y - ny;
		if (dx * dx + dy * dy < r * r) return true;
	}
	return x < r || y < r || x > WORLD_W - r || y > WORLD_H - r;
}

export function onRubble(city: City, x: number, y: number) {
	for (const b of city.buildings) {
		if (b.state === "rubble" && pointInBuilding(b, x, y)) return true;
	}
	return false;
}

export function losClear(city: City, x0: number, y0: number, x1: number, y1: number) {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const dist = Math.hypot(dx, dy);
	const steps = Math.max(2, Math.ceil(dist / 10));
	for (let i = 1; i < steps; i++) {
		const t = i / steps;
		const x = x0 + dx * t;
		const y = y0 + dy * t;
		for (const b of city.buildings) {
			if (b.state === "rubble") continue;
			if (pointInBuilding(b, x, y, 2)) return false;
		}
	}
	return true;
}

export function hitSolidAlong(
	city: City,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
): { kind: "building" | "wreck"; id: number; x: number; y: number } | null {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const dist = Math.hypot(dx, dy);
	const steps = Math.max(2, Math.ceil(dist / 6));
	for (let i = 1; i <= steps; i++) {
		const t = i / steps;
		const x = x0 + dx * t;
		const y = y0 + dy * t;
		for (const b of city.buildings) {
			if (b.state === "rubble") continue;
			if (pointInBuilding(b, x, y)) return { kind: "building", id: b.id, x, y };
		}
		for (const w of city.wrecks) {
			if (!w.alive) continue;
			if (x >= w.x && y >= w.y && x <= w.x + w.w && y <= w.y + w.h) {
				return { kind: "wreck", id: w.id, x, y };
			}
		}
	}
	return null;
}

function addBuilding(
	city: City,
	rng: () => number,
	x: number,
	y: number,
	w: number,
	h: number,
	force?: BuildingState,
) {
	if (w < 36 || h < 36) return;
	const roll = rng();
	const state: BuildingState = force ?? (roll < 0.22 ? "intact" : roll < 0.68 ? "damaged" : "rubble");
	const maxHp = state === "rubble" ? 0 : Math.round(70 + w * h * 0.012);
	const holes: Hole[] = [];
	if (state === "damaged") {
		const n = randInt(rng, 2, 5);
		for (let i = 0; i < n; i++) {
			holes.push({
				x: randRange(rng, 10, w - 10),
				y: randRange(rng, 10, h - 10),
				r: randRange(rng, 7, 16),
			});
		}
	}
	city.buildings.push({
		id: city.buildings.length,
		x,
		y,
		w,
		h,
		hp: state === "damaged" ? maxHp * randRange(rng, 0.35, 0.8) : maxHp,
		maxHp,
		state,
		roof: pick(rng, ROOFS),
		trim: pick(rng, TRIMS),
		holes,
		chip: state === "damaged" ? randRange(rng, 0.08, 0.28) : 0,
		fire: state !== "intact" && rng() < 0.28 ? randRange(rng, 0.35, 1) : 0,
		windows: randInt(rng, 2, 5),
	});
}

export function generateCity(seed = Date.now()): City {
	const rng = mulberry32(seed);
	const cols = Math.ceil(WORLD_W / CELL);
	const rows = Math.ceil(WORLD_H / CELL);
	const city: City = {
		seed,
		buildings: [],
		wrecks: [],
		craters: [],
		patches: [],
		streetsX: [],
		streetsY: [],
		streetW: 70,
		blocked: new Uint8Array(cols * rows),
		cost: new Uint8Array(cols * rows),
		cols,
		rows,
		dirty: true,
	};

	const streetW = city.streetW;
	let x = 90;
	while (x < WORLD_W - 90) {
		city.streetsX.push(x);
		x += streetW + randInt(rng, 168, 230);
	}
	let y = 80;
	while (y < WORLD_H - 80) {
		city.streetsY.push(y);
		y += streetW + randInt(rng, 150, 210);
	}

	for (let i = 0; i < city.streetsX.length - 1; i++) {
		for (let j = 0; j < city.streetsY.length - 1; j++) {
			const bx = city.streetsX[i]! + streetW + 10;
			const by = city.streetsY[j]! + streetW + 10;
			const bw = city.streetsX[i + 1]! - bx - 10;
			const bh = city.streetsY[j + 1]! - by - 10;
			if (bw < 50 || bh < 50) continue;

			city.patches.push({
				x: bx - 6,
				y: by - 6,
				w: bw + 12,
				h: bh + 12,
				color: rng() < 0.5 ? "#5d574c" : "#565148",
			});

			const plaza = rng() < 0.16;
			if (plaza) {
				city.craters.push({
					x: bx + bw * randRange(rng, 0.3, 0.7),
					y: by + bh * randRange(rng, 0.3, 0.7),
					r: randRange(rng, 18, 34),
					rot: rng() * Math.PI,
				});
				if (rng() < 0.7) {
					addBuilding(city, rng, bx + 8, by + 8, bw * 0.42, bh * 0.38, "rubble");
				}
				continue;
			}

			const split = rng();
			if (split < 0.45) {
				addBuilding(city, rng, bx, by, bw, bh);
			} else if (split < 0.78) {
				const gap = 10;
				if (bw > bh) {
					const cut = bw * randRange(rng, 0.38, 0.58);
					addBuilding(city, rng, bx, by, cut, bh);
					addBuilding(city, rng, bx + cut + gap, by, bw - cut - gap, bh);
				} else {
					const cut = bh * randRange(rng, 0.38, 0.58);
					addBuilding(city, rng, bx, by, bw, cut);
					addBuilding(city, rng, bx, by + cut + gap, bw, bh - cut - gap);
				}
			} else {
				const gap = 8;
				const hw = (bw - gap) / 2;
				const hh = (bh - gap) / 2;
				addBuilding(city, rng, bx, by, hw, hh);
				addBuilding(city, rng, bx + hw + gap, by, hw, hh);
				addBuilding(city, rng, bx, by + hh + gap, hw, hh);
				if (rng() < 0.55) addBuilding(city, rng, bx + hw + gap, by + hh + gap, hw, hh);
				else {
					city.craters.push({
						x: bx + hw + gap + hw / 2,
						y: by + hh + gap + hh / 2,
						r: randRange(rng, 14, 24),
						rot: rng() * Math.PI,
					});
				}
			}
		}
	}

	for (let i = 0; i < 28; i++) {
		const sx = pick(rng, city.streetsX) + streetW * randRange(rng, 0.15, 0.7);
		const sy = pick(rng, city.streetsY) + streetW * randRange(rng, 0.15, 0.7);
		city.craters.push({
			x: sx,
			y: sy,
			r: randRange(rng, 12, 26),
			rot: rng() * Math.PI,
		});
	}

	for (let i = 0; i < 22; i++) {
		const alongX = rng() < 0.5;
		const street = alongX ? pick(rng, city.streetsY) : pick(rng, city.streetsX);
		const other = alongX
			? randRange(rng, 80, WORLD_W - 80)
			: randRange(rng, 80, WORLD_H - 80);
		const wx = alongX ? other : street + randRange(rng, 10, streetW - 34);
		const wy = alongX ? street + randRange(rng, 10, streetW - 28) : other;
		if (circleHitsSolidPreview(city, wx + 12, wy + 8, 16)) continue;
		city.wrecks.push({
			id: city.wrecks.length,
			x: wx,
			y: wy,
			w: alongX ? randRange(rng, 28, 40) : randRange(rng, 16, 22),
			h: alongX ? randRange(rng, 16, 22) : randRange(rng, 28, 40),
			angle: alongX ? randRange(rng, -0.2, 0.2) : Math.PI / 2 + randRange(rng, -0.2, 0.2),
			hp: 40,
			alive: true,
			hue: pick(rng, WRECK_HUES),
		});
	}

	rebuildNav(city);
	return city;
}

function circleHitsSolidPreview(city: City, x: number, y: number, r: number) {
	for (const b of city.buildings) {
		if (b.state === "rubble") continue;
		const nx = Math.max(b.x, Math.min(x, b.x + b.w));
		const ny = Math.max(b.y, Math.min(y, b.y + b.h));
		const dx = x - nx;
		const dy = y - ny;
		if (dx * dx + dy * dy < r * r) return true;
	}
	return false;
}

export function damageBuilding(city: City, id: number, amount: number) {
	const b = city.buildings[id];
	if (!b || b.state === "rubble") return false;
	b.hp -= amount;
	b.state = "damaged";
	b.chip = Math.min(0.4, b.chip + 0.04);
	b.holes.push({
		x: Math.random() * b.w,
		y: Math.random() * b.h,
		r: 6 + Math.random() * 10,
	});
	if (Math.random() < 0.35) b.fire = Math.min(1, b.fire + 0.25);
	if (b.hp <= 0) {
		b.hp = 0;
		b.state = "rubble";
		b.fire = Math.max(b.fire, 0.4);
		rebuildNav(city);
		return true;
	}
	city.dirty = true;
	return false;
}

export function damageWreck(city: City, id: number, amount: number) {
	const w = city.wrecks[id];
	if (!w || !w.alive) return false;
	w.hp -= amount;
	if (w.hp <= 0) {
		w.alive = false;
		rebuildNav(city);
		return true;
	}
	return false;
}

export function spawnPoints(city: City, team: 0 | 1, count: number) {
	const points: { x: number; y: number }[] = [];
	const x0 = team === 0 ? 70 : WORLD_W - 160;
	const y0 = team === 0 ? WORLD_H - 220 : 70;
	for (let i = 0; i < 80 && points.length < count; i++) {
		const x = x0 + (i % 4) * 36 + (team === 0 ? 0 : 20);
		const y = y0 + Math.floor(i / 4) * 34;
		const p = nearestWalkable(city, x, y);
		if (!points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 28)) points.push(p);
	}
	while (points.length < count) {
		points.push(nearestWalkable(city, x0 + points.length * 30, y0));
	}
	return points;
}
