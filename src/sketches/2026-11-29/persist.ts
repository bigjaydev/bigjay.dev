import { BY_ID, type GroundKind } from "./catalog";
import {
	LOT_MAX,
	LOT_MIN,
	OPENING_DEFAULTS,
	emptyBuilds,
	gridSize,
	seedGarden,
	type Builds,
	type LotState,
	type Opening,
	type PlacedItem,
	type Slab,
	type Wall,
} from "./garden";

const KEY = "bigjay.plot.v2";

export type SavedPlot = {
	lot: LotState;
	builds: Builds;
	grid: GroundKind[];
	items: PlacedItem[];
	view?: "plan" | "walk";
};

const GROUNDS = new Set<GroundKind>(["soil", "lawn", "path", "mulch", "gravel"]);

function num(v: unknown, fallback: number) {
	return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function parseLot(raw: unknown): LotState | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	const w = Math.min(LOT_MAX, Math.max(LOT_MIN, num(o.w, 0)));
	const d = Math.min(LOT_MAX, Math.max(LOT_MIN, num(o.d, 0)));
	if (w < LOT_MIN || d < LOT_MIN) return null;
	return { w, d };
}

function parseWall(raw: unknown): Wall | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	if (typeof o.uid !== "string") return null;
	return {
		uid: o.uid,
		x0: num(o.x0, 0),
		z0: num(o.z0, 0),
		x1: num(o.x1, 1),
		z1: num(o.z1, 0),
	};
}

function parseSlab(raw: unknown): Slab | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	if (typeof o.uid !== "string") return null;
	if (o.kind !== "pad" && o.kind !== "paving") return null;
	return {
		uid: o.uid,
		kind: o.kind,
		x: num(o.x, 0),
		z: num(o.z, 0),
		w: num(o.w, 4),
		d: num(o.d, 4),
		rotation: num(o.rotation, 0),
	};
}

function parseOpening(raw: unknown): Opening | null {
	if (!raw || typeof raw !== "object") return null;
	const o = raw as Record<string, unknown>;
	if (typeof o.uid !== "string" || typeof o.wallId !== "string") return null;
	if (o.kind !== "door" && o.kind !== "window") return null;
	const defaults = OPENING_DEFAULTS[o.kind];
	return {
		uid: o.uid,
		kind: o.kind,
		wallId: o.wallId,
		along: num(o.along, 1),
		width: num(o.width, defaults.width),
		height: num(o.height, defaults.height),
	};
}

function parseBuilds(raw: unknown): Builds {
	if (!raw || typeof raw !== "object") return emptyBuilds();
	const o = raw as Record<string, unknown>;
	return {
		walls: Array.isArray(o.walls)
			? o.walls.map(parseWall).filter((x): x is Wall => !!x)
			: [],
		slabs: Array.isArray(o.slabs)
			? o.slabs.map(parseSlab).filter((x): x is Slab => !!x)
			: [],
		openings: Array.isArray(o.openings)
			? o.openings.map(parseOpening).filter((x): x is Opening => !!x)
			: [],
	};
}

function parseItems(raw: unknown): PlacedItem[] {
	if (!Array.isArray(raw)) return [];
	const out: PlacedItem[] = [];
	for (const it of raw) {
		if (!it || typeof it !== "object") continue;
		const o = it as Record<string, unknown>;
		if (typeof o.uid !== "string" || typeof o.catalogId !== "string") continue;
		const cat = BY_ID[o.catalogId];
		if (!cat || cat.kind === "build") continue;
		out.push({
			uid: o.uid,
			catalogId: o.catalogId,
			x: num(o.x, 0),
			z: num(o.z, 0),
			rotation: num(o.rotation, 0),
		});
	}
	return out;
}

function parseGrid(raw: unknown, lot: LotState): GroundKind[] | null {
	if (!Array.isArray(raw)) return null;
	const { cols, rows } = gridSize(lot);
	const need = cols * rows;
	if (raw.length !== need) return null;
	const out: GroundKind[] = [];
	for (const g of raw) {
		if (typeof g !== "string" || !GROUNDS.has(g as GroundKind)) return null;
		out.push(g as GroundKind);
	}
	return out;
}

export function loadPlot(): SavedPlot | null {
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return null;
		const data = JSON.parse(raw) as Record<string, unknown>;
		const lot = parseLot(data.lot);
		if (!lot) return null;
		const grid = parseGrid(data.grid, lot);
		if (!grid) return null;
		return {
			lot,
			builds: parseBuilds(data.builds),
			grid,
			items: parseItems(data.items),
			view: data.view === "walk" || data.view === "plan" ? data.view : "plan",
		};
	} catch {
		return null;
	}
}

export function savePlot(state: SavedPlot) {
	try {
		localStorage.setItem(KEY, JSON.stringify(state));
	} catch {
		/* quota / private mode */
	}
}

export function clearPlot() {
	try {
		localStorage.removeItem(KEY);
		localStorage.removeItem("bigjay.plot.v1");
	} catch {
		/* ignore */
	}
}

export function initialPlot(): SavedPlot {
	return loadPlot() ?? { ...seedGarden(), view: "plan" };
}
