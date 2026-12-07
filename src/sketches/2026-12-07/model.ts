export type FormulaId = "bulb" | "box" | "julia" | "sponge";

export type Params = {
	formula: FormulaId;
	power: number;
	iterations: number;
	scale: number;
	fold: number;
	gap: number;
	juliaX: number;
	juliaY: number;
	juliaZ: number;
	juliaW: number;
	palette: number;
	zoom: number;
	spin: boolean;
	detail: number;
};

export type Look = {
	id: string;
	label: string;
	yaw: number;
	pitch: number;
	params: Params;
};

const SHARED: Pick<
	Params,
	"power" | "iterations" | "scale" | "fold" | "gap" | "juliaX" | "juliaY" | "juliaZ" | "juliaW"
> = {
	power: 8,
	iterations: 7,
	scale: -1.72,
	fold: 1,
	gap: 1,
	juliaX: -0.162,
	juliaY: 0.68,
	juliaZ: 0.18,
	juliaW: 0.12,
};

function params(partial: Pick<Params, "formula" | "palette" | "zoom"> & Partial<Params>): Params {
	return {
		...SHARED,
		spin: true,
		detail: 1,
		...partial,
	};
}

export const LOOKS: Look[] = [
	{
		id: "eight",
		label: "Eight",
		yaw: 0.58,
		pitch: 0.36,
		params: params({ formula: "bulb", palette: 1, zoom: 1.14, power: 8, iterations: 7 }),
	},
	{
		id: "cathedral",
		label: "Cathedral",
		yaw: 0.74,
		pitch: 0.4,
		params: params({
			formula: "box",
			palette: 0,
			zoom: 0.92,
			scale: -1.68,
			fold: 1,
			iterations: 8,
		}),
	},
	{
		id: "seed",
		label: "Seed",
		yaw: 0.22,
		pitch: 0.28,
		params: params({
			formula: "julia",
			palette: 3,
			zoom: 1.22,
			iterations: 11,
			juliaX: -0.162,
			juliaY: 0.68,
			juliaZ: 0.18,
			juliaW: 0.12,
		}),
	},
	{
		id: "corner",
		label: "Corner",
		yaw: 0.78,
		pitch: 0.5,
		params: params({ formula: "sponge", palette: 2, zoom: 1.06, iterations: 3, gap: 1 }),
	},
];

export const FORMULAS: { id: FormulaId; label: string; blurb: string }[] = [
	{ id: "bulb", label: "Bulb", blurb: "Spherical power fold" },
	{ id: "box", label: "Box", blurb: "Box and sphere folds" },
	{ id: "julia", label: "Julia", blurb: "Quaternion constant" },
	{ id: "sponge", label: "Sponge", blurb: "Cut cube, repeated" },
];

export const FORMULA_INDEX: Record<FormulaId, number> = {
	bulb: 0,
	box: 1,
	julia: 2,
	sponge: 3,
};

export const SCENE: Record<FormulaId, { dist: number; bound: number; relax: number }> = {
	bulb: { dist: 3.25, bound: 1.6, relax: 0.68 },
	box: { dist: 9.4, bound: 6.4, relax: 0.48 },
	julia: { dist: 3.15, bound: 2.05, relax: 0.66 },
	sponge: { dist: 4.85, bound: 2.05, relax: 0.92 },
};

export const ITER_RANGE: Record<FormulaId, [number, number]> = {
	bulb: [4, 8],
	box: [4, 12],
	julia: [6, 14],
	sponge: [1, 4],
};

export const PALETTES = [
	{ id: 0, label: "Bone", stops: "#1a1814, #c9bfb2, #f6f3ee" },
	{ id: 1, label: "Steel", stops: "#152731, #5e7f92, #d5e0e6" },
	{ id: 2, label: "Ember", stops: "#1a100c, #8a3a22, #e6b089" },
	{ id: 3, label: "Tide", stops: "#0e1c1a, #1f6a62, #c5ddd6" },
];

export const DETAILS = [
	{ id: 0, label: "Fast", steps: 48, scale: 0.5 },
	{ id: 1, label: "Fine", steps: 72, scale: 0.72 },
	{ id: 2, label: "Sharp", steps: 96, scale: 0.92 },
];

export function lookFor(formula: FormulaId): Look {
	return LOOKS.find((look) => look.params.formula === formula) ?? LOOKS[0]!;
}

export function preset(formula: FormulaId): Params {
	return { ...lookFor(formula).params };
}

const JULIA_SEEDS: Array<[number, number, number, number]> = [
	[-0.162, 0.68, 0.18, 0.12],
	[-0.45, 0.55, 0.22, 0.08],
	[0.18, 0.62, -0.1, 0.16],
	[-0.22, 0.8, 0.04, -0.06],
	[0.06, 0.48, 0.32, 0.14],
	[-0.62, 0.28, 0.2, 0.1],
];

function mulberry32(seed: number) {
	let a = seed >>> 0;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function clampIter(formula: FormulaId, value: number) {
	const [min, max] = ITER_RANGE[formula];
	return Math.min(max, Math.max(min, Math.round(value)));
}

export function fromSeed(seed: number): { params: Params; yaw: number; pitch: number } {
	const rand = mulberry32(seed);
	const formula = FORMULAS[Math.floor(rand() * FORMULAS.length)]!.id;
	const base = preset(formula);
	const palette = Math.floor(rand() * PALETTES.length);
	const zoom = 0.9 + rand() * 0.42;
	const yaw = rand() * Math.PI * 2;
	const pitch = 0.16 + rand() * 0.48;

	if (formula === "bulb") {
		base.power = 4 + rand() * 6;
		base.iterations = clampIter(formula, 5 + Math.floor(rand() * 3));
	} else if (formula === "box") {
		base.scale = -2.35 + rand() * 0.9;
		base.fold = 0.82 + rand() * 0.36;
		base.iterations = clampIter(formula, 6 + Math.floor(rand() * 4));
	} else if (formula === "julia") {
		const seedC = JULIA_SEEDS[Math.floor(rand() * JULIA_SEEDS.length)]!;
		base.juliaX = seedC[0] + (rand() - 0.5) * 0.08;
		base.juliaY = seedC[1] + (rand() - 0.5) * 0.08;
		base.juliaZ = seedC[2] + (rand() - 0.5) * 0.08;
		base.juliaW = seedC[3] + (rand() - 0.5) * 0.06;
		base.iterations = clampIter(formula, 9 + Math.floor(rand() * 4));
	} else {
		base.iterations = clampIter(formula, 2 + Math.floor(rand() * 2));
		base.gap = 0.9 + rand() * 0.18;
	}

	base.palette = palette;
	base.zoom = zoom;
	return { params: base, yaw, pitch };
}

export function statusLine(params: Params): string {
	if (params.formula === "bulb") {
		return `Bulb · power ${params.power.toFixed(1)} · ${params.iterations} iter`;
	}
	if (params.formula === "box") {
		return `Box · scale ${params.scale.toFixed(2)} · ${params.iterations} iter`;
	}
	if (params.formula === "julia") {
		return `Julia · ${params.iterations} iter`;
	}
	return `Sponge · depth ${params.iterations}`;
}
