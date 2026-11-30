import { type GroundKind } from "./catalog";

/** Metres per ground cell */
export const CELL = 0.5;

export const LOT_MIN = 12;
export const LOT_MAX = 60;

export const OPENING_DEFAULTS = {
	door: { width: 1.0, height: 2.15 },
	window: { width: 1.6, height: 1.5 },
} as const;

export function snapMetric(v: number, step = 0.25) {
	return Math.round(v / step) * step;
}

export function snapPoint(x: number, z: number, step = 0.25) {
	return { x: snapMetric(x, step), z: snapMetric(z, step) };
}

export type LotState = {
	w: number;
	d: number;
};

export type PlacedItem = {
	uid: string;
	catalogId: string;
	x: number;
	z: number;
	rotation: number;
};

export type Wall = {
	uid: string;
	x0: number;
	z0: number;
	x1: number;
	z1: number;
};

export type Slab = {
	uid: string;
	kind: "pad" | "paving";
	x: number;
	z: number;
	w: number;
	d: number;
	rotation: number;
};

export type Opening = {
	uid: string;
	kind: "door" | "window";
	wallId: string;
	along: number;
	width: number;
	height: number;
};

export type Builds = {
	walls: Wall[];
	slabs: Slab[];
	openings: Opening[];
};

export type WallHit = {
	wall: Wall;
	along: number;
	dist: number;
	px: number;
	pz: number;
	nx: number;
	nz: number;
	length: number;
};

export function gridSize(lot: LotState) {
	const cols = Math.max(8, Math.round(lot.w / CELL));
	const rows = Math.max(8, Math.round(lot.d / CELL));
	return { cols, rows };
}

export function emptyGrid(lot: LotState, fill: GroundKind = "soil"): GroundKind[] {
	const { cols, rows } = gridSize(lot);
	return Array.from({ length: cols * rows }, () => fill);
}

export function cellIndex(col: number, row: number, cols: number) {
	return row * cols + col;
}

export function worldToCell(
	x: number,
	z: number,
	lot: LotState,
): { col: number; row: number } | null {
	const { cols, rows } = gridSize(lot);
	const col = Math.floor(((x + lot.w / 2) / lot.w) * cols);
	const row = Math.floor(((z + lot.d / 2) / lot.d) * rows);
	if (col < 0 || row < 0 || col >= cols || row >= rows) return null;
	return { col, row };
}

export function cellCenter(col: number, row: number, lot: LotState) {
	const { cols, rows } = gridSize(lot);
	return {
		x: -lot.w / 2 + ((col + 0.5) / cols) * lot.w,
		z: -lot.d / 2 + ((row + 0.5) / rows) * lot.d,
	};
}

export function wallLength(w: Wall) {
	return Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
}

export function wallNormal(w: Wall) {
	const len = wallLength(w);
	if (len < 1e-8) return { nx: 0, nz: 1 };
	const dx = (w.x1 - w.x0) / len;
	const dz = (w.z1 - w.z0) / len;
	return { nx: -dz, nz: dx };
}

/** Ortho-snap end relative to start (prefer axis-aligned). */
export function snapWallEnd(x0: number, z0: number, x1: number, z1: number) {
	const p = snapPoint(x1, z1);
	const dx = Math.abs(p.x - x0);
	const dz = Math.abs(p.z - z0);
	if (dx >= dz) return { x: p.x, z: z0 };
	return { x: x0, z: p.z };
}

/** Snap a point to nearby wall endpoints. */
export function snapToWallEnds(x: number, z: number, walls: Wall[], maxDist = 0.45) {
	let best = { x, z, d: maxDist };
	for (const w of walls) {
		for (const [ex, ez] of [
			[w.x0, w.z0],
			[w.x1, w.z1],
		] as const) {
			const d = Math.hypot(x - ex, z - ez);
			if (d < best.d) best = { x: ex, z: ez, d };
		}
	}
	return { x: best.x, z: best.z };
}

export function nearestWall(x: number, z: number, walls: Wall[], maxDist = 1.4): WallHit | null {
	let best: WallHit | null = null;
	for (const wall of walls) {
		const len = wallLength(wall);
		if (len < 0.4) continue;
		const dx = wall.x1 - wall.x0;
		const dz = wall.z1 - wall.z0;
		let t = ((x - wall.x0) * dx + (z - wall.z0) * dz) / (len * len);
		t = Math.max(0, Math.min(1, t));
		const px = wall.x0 + dx * t;
		const pz = wall.z0 + dz * t;
		const dist = Math.hypot(x - px, z - pz);
		const along = t * len;
		if (along < 0.35 || along > len - 0.35) continue;
		if (dist > maxDist) continue;
		const { nx, nz } = wallNormal(wall);
		const snappedAlong = snapMetric(along);
		const st = snappedAlong / len;
		if (!best || dist < best.dist) {
			best = {
				wall,
				along: snappedAlong,
				dist,
				px: wall.x0 + dx * st,
				pz: wall.z0 + dz * st,
				nx,
				nz,
				length: len,
			};
		}
	}
	return best;
}

export function clampOpeningAlong(wall: Wall, along: number, width: number) {
	const len = wallLength(wall);
	const half = width / 2;
	const min = half + 0.15;
	const max = Math.max(min, len - half - 0.15);
	return snapMetric(Math.max(min, Math.min(max, along)));
}

export function openingPose(walls: Wall[], o: Opening) {
	const wall = walls.find((w) => w.uid === o.wallId);
	if (!wall) return { x: 0, z: 0, rotY: 0, nx: 0, nz: 1 };
	const len = wallLength(wall);
	const along = Math.max(0, Math.min(len, o.along));
	const t = len < 1e-8 ? 0 : along / len;
	const x = wall.x0 + (wall.x1 - wall.x0) * t;
	const z = wall.z0 + (wall.z1 - wall.z0) * t;
	const { nx, nz } = wallNormal(wall);
	const rotY = Math.atan2(nx, nz);
	return { x, z, rotY, nx, nz };
}

export function pointInSlab(x: number, z: number, slab: Slab) {
	const c = Math.cos(-slab.rotation);
	const s = Math.sin(-slab.rotation);
	const lx = (x - slab.x) * c - (z - slab.z) * s;
	const lz = (x - slab.x) * s + (z - slab.z) * c;
	return Math.abs(lx) <= slab.w / 2 && Math.abs(lz) <= slab.d / 2;
}

export function pointOnPad(x: number, z: number, slabs: Slab[]) {
	return slabs.some((s) => s.kind === "pad" && pointInSlab(x, z, s));
}

export function resizeGrid(
	prev: GroundKind[],
	prevLot: LotState,
	nextLot: LotState,
): GroundKind[] {
	const next = emptyGrid(nextLot, "soil");
	const { cols, rows } = gridSize(nextLot);
	const prevSize = gridSize(prevLot);
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const { x, z } = cellCenter(col, row, nextLot);
			const mapped = worldToCell(x, z, prevLot);
			if (!mapped) continue;
			const pi = cellIndex(mapped.col, mapped.row, prevSize.cols);
			if (pi >= 0 && pi < prev.length) next[cellIndex(col, row, cols)] = prev[pi];
		}
	}
	return next;
}

export function clampItemsToLot(items: PlacedItem[], lot: LotState): PlacedItem[] {
	const mx = lot.w / 2 - 0.4;
	const mz = lot.d / 2 - 0.4;
	return items.map((it) => ({
		...it,
		x: Math.max(-mx, Math.min(mx, it.x)),
		z: Math.max(-mz, Math.min(mz, it.z)),
	}));
}

export function emptyBuilds(): Builds {
	return { walls: [], slabs: [], openings: [] };
}

export function defaultLot(): LotState {
	return { w: 28, d: 20 };
}

/** Demo layout: simple rectangular pad + walls, plus garden. */
export function seedGarden(lot = defaultLot()) {
	const { cols, rows } = gridSize(lot);
	const grid = emptyGrid(lot, "soil");
	const pad: Slab = {
		uid: "pad1",
		kind: "pad",
		x: 0,
		z: -3.5,
		w: 10,
		d: 7,
		rotation: 0,
	};
	const walls: Wall[] = [
		{ uid: "wa", x0: -5, z0: -7, x1: 5, z1: -7 },
		{ uid: "wb", x0: 5, z0: -7, x1: 5, z1: 0 },
		{ uid: "wc", x0: 5, z0: 0, x1: -5, z1: 0 },
		{ uid: "wd", x0: -5, z0: 0, x1: -5, z1: -7 },
	];
	const openings: Opening[] = [
		{
			uid: "d1",
			kind: "door",
			wallId: "wc",
			along: 5,
			...OPENING_DEFAULTS.door,
		},
		{
			uid: "w1",
			kind: "window",
			wallId: "wc",
			along: 2,
			...OPENING_DEFAULTS.window,
		},
		{
			uid: "w2",
			kind: "window",
			wallId: "wc",
			along: 8,
			...OPENING_DEFAULTS.window,
		},
		{
			uid: "w3",
			kind: "window",
			wallId: "wa",
			along: 3,
			...OPENING_DEFAULTS.window,
		},
		{
			uid: "w4",
			kind: "window",
			wallId: "wa",
			along: 7,
			...OPENING_DEFAULTS.window,
		},
	];
	const paving: Slab = {
		uid: "pv1",
		kind: "paving",
		x: 0,
		z: 2.2,
		w: 2.5,
		d: 3,
		rotation: 0,
	};

	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			const { x, z } = cellCenter(col, row, lot);
			if (pointInSlab(x, z, pad)) continue;
			if (z > 1.2) grid[cellIndex(col, row, cols)] = "lawn";
			if (Math.abs(x) < 0.55 && z > 0 && z < 4) {
				grid[cellIndex(col, row, cols)] = "path";
			}
		}
	}

	const items: PlacedItem[] = [
		{ uid: "t1", catalogId: "lemon", x: -9, z: 6, rotation: 0.2 },
		{ uid: "t2", catalogId: "maple", x: -7.2, z: 7.2, rotation: 1.1 },
		{ uid: "t3", catalogId: "olive", x: 8.5, z: -6, rotation: 0.4 },
		{ uid: "t4", catalogId: "apple", x: -11, z: -2, rotation: 0 },
		{ uid: "t5", catalogId: "fig", x: -11, z: 0.5, rotation: 0.3 },
		{ uid: "p1", catalogId: "lavender", x: -4, z: 4.5, rotation: 0 },
		{ uid: "p2", catalogId: "lavender", x: -3.2, z: 4.8, rotation: 0.5 },
		{ uid: "p3", catalogId: "rose", x: 3.5, z: 4.2, rotation: 0.2 },
		{ uid: "p4", catalogId: "hydrangea", x: -8, z: -6.5, rotation: 0 },
		{ uid: "p5", catalogId: "hedge", x: 0, z: 8.5, rotation: 0 },
		{ uid: "p6", catalogId: "hedge", x: 1.4, z: 8.5, rotation: 0 },
		{ uid: "p7", catalogId: "hedge", x: -1.4, z: 8.5, rotation: 0 },
		{ uid: "f1", catalogId: "pond", x: -8.5, z: 3.2, rotation: 0.3 },
		{ uid: "f2", catalogId: "waterfall", x: -9.8, z: 2.2, rotation: 0.6 },
		{ uid: "f3", catalogId: "bench", x: -6.2, z: 4.8, rotation: -0.8 },
		{ uid: "f4", catalogId: "rocks", x: -7.4, z: 2.4, rotation: 1 },
	];

	return {
		lot,
		builds: { walls, slabs: [pad, paving], openings } satisfies Builds,
		grid,
		items: clampItemsToLot(items, lot),
	};
}

export function uid(prefix = "p") {
	return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
