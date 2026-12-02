/**
 * Terrain Forge — pure heightmap engine.
 * No React / DOM here: fields are Float32Array(RES*RES), values nominally 0..1.
 */

/** Fixed resolution for hand-drawn heightmaps (the Custom Draw editor always works at this size). */
export const DRAW_RES = 128;

/**
 * Resolution the graph is currently being evaluated at. This is only ever different from DRAW_RES
 * *during* `evaluateHeightmap` (which sets it for the duration of the call and restores it), so the
 * generators, effects and combiners can keep using RES / FIELD_SIZE unchanged. Everything outside the
 * engine reads a field's size from the field itself (`fieldRes`).
 */
export let RES = DRAW_RES;
export let FIELD_SIZE = RES * RES;

function setResolution(n: number) {
	RES = n;
	FIELD_SIZE = n * n;
}

/** Detail levels offered in the UI: the grid size the whole graph is evaluated at. */
export const DETAIL_LEVELS = [
	{ id: "low", label: "Low · 64", res: 64 },
	{ id: "medium", label: "Medium · 128", res: 128 },
	{ id: "high", label: "High · 256", res: 256 },
	{ id: "ultra", label: "Ultra · 512", res: 512 },
] as const;

/** Side length of a square field. */
export function fieldRes(field: ArrayLike<number>): number {
	return Math.round(Math.sqrt(field.length));
}

/** Bilinear resample of a square field to another size (used to bring drawn maps to the evaluation res). */
export function resampleField(src: Float32Array, dstRes: number): Float32Array {
	const srcRes = fieldRes(src);
	if (srcRes === dstRes) return new Float32Array(src);
	const out = new Float32Array(dstRes * dstRes);
	const scale = (srcRes - 1) / Math.max(1, dstRes - 1);
	for (let y = 0; y < dstRes; y++) {
		const fy = y * scale;
		const y0 = Math.min(srcRes - 1, Math.floor(fy));
		const y1 = Math.min(srcRes - 1, y0 + 1);
		const ty = fy - y0;
		for (let x = 0; x < dstRes; x++) {
			const fx = x * scale;
			const x0 = Math.min(srcRes - 1, Math.floor(fx));
			const x1 = Math.min(srcRes - 1, x0 + 1);
			const tx = fx - x0;
			const a = src[y0 * srcRes + x0]!;
			const b = src[y0 * srcRes + x1]!;
			const c = src[y1 * srcRes + x0]!;
			const d = src[y1 * srcRes + x1]!;
			out[y * dstRes + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
		}
	}
	return out;
}

export type Field = Float32Array;

export type Category = "Noise" | "Landform" | "Drawn" | "Combine" | "Effect" | "Scene" | "Value" | "Output";

export type NodeKind =
	| "fbm"
	| "value"
	| "ridged"
	| "billow"
	| "cells"
	| "checker"
	| "stripes"
	| "gradient"
	| "mountain"
	| "ridge"
	| "valley"
	| "canyon"
	| "hills"
	| "draw"
	| "add"
	| "subtract"
	| "multiply"
	| "maximum"
	| "minimum"
	| "blend"
	| "blur"
	| "sharpen"
	| "invert"
	| "levels"
	| "gain"
	| "contrast"
	| "normalize"
	| "terrace"
	| "addnoise"
	| "ocean"
	| "clouds"
	| "fog"
	| "weather"
	| "time"
	| "lighting"
	| "constant"
	| "output";

export interface ParamDef {
	key: string;
	label: string;
	min: number;
	max: number;
	step: number;
	def: number;
}

export interface NodeDef {
	kind: NodeKind;
	label: string;
	category: Category;
	blurb: string;
	/** Input handle ids, in order. Edges connect to these handles. */
	inputs: string[];
	/** Output handle ids. */
	outputs: string[];
	params: ParamDef[];
}

const P = (
	key: string,
	label: string,
	min: number,
	max: number,
	step: number,
	def: number,
): ParamDef => ({ key, label, min, max, step, def });

const seedParam = () => P("seed", "Seed", 0, 999, 1, 7);
const scaleParam = (def = 3) => P("scale", "Scale", 0.25, 14, 0.05, def);
const octParam = () => P("octaves", "Octaves", 1, 8, 1, 4);
const persParam = () => P("persistence", "Persistence", 0.1, 1, 0.01, 0.5);

const noiseParams = (): ParamDef[] => [
	scaleParam(),
	octParam(),
	persParam(),
	seedParam(),
];

export const NODE_DEFS: Record<NodeKind, NodeDef> = {
	fbm: {
		kind: "fbm",
		label: "FBM Noise",
		category: "Noise",
		blurb: "Fractal Brownian motion — layered value noise.",
		inputs: [],
		outputs: ["out"],
		params: [...noiseParams(), P("warp", "Warp", 0, 1, 0.01, 0)],
	},
	value: {
		kind: "value",
		label: "Value Noise",
		category: "Noise",
		blurb: "Single-octave smooth value noise.",
		inputs: [],
		outputs: ["out"],
		params: [scaleParam(4), seedParam()],
	},
	ridged: {
		kind: "ridged",
		label: "Ridged Noise",
		category: "Noise",
		blurb: "Sharp crests — classic mountain ridges.",
		inputs: [],
		outputs: ["out"],
		params: [...noiseParams(), P("power", "Crest power", 0.3, 4, 0.01, 1)],
	},
	billow: {
		kind: "billow",
		label: "Billow Noise",
		category: "Noise",
		blurb: "Abs-value noise — rounded lumps and basins.",
		inputs: [],
		outputs: ["out"],
		params: noiseParams(),
	},
	cells: {
		kind: "cells",
		label: "Cells / Voronoi",
		category: "Noise",
		blurb: "Cell distance field — plateaus and cracked rock.",
		inputs: [],
		outputs: ["out"],
		params: [P("scale", "Scale", 1, 24, 0.1, 7), P("jitter", "Jitter", 0, 1, 0.01, 0.85), seedParam()],
	},
	checker: {
		kind: "checker",
		label: "Checker",
		category: "Noise",
		blurb: "Checkerboard — mesa / terrace starter blocks.",
		inputs: [],
		outputs: ["out"],
		params: [P("cells", "Cells across", 1, 32, 1, 8), P("smooth", "Smooth", 0, 1, 0.01, 0.25)],
	},
	stripes: {
		kind: "stripes",
		label: "Stripes",
		category: "Noise",
		blurb: "Directional bands — dune and strata patterns.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("scale", "Freq", 0.5, 16, 0.05, 3),
			P("angle", "Angle", 0, 180, 1, 20),
			P("soft", "Soft", 0, 1, 0.01, 0.3),
		],
	},
	gradient: {
		kind: "gradient",
		label: "Gradient",
		category: "Noise",
		blurb: "Simple ramp — tilt the whole map one way.",
		inputs: [],
		outputs: ["out"],
		params: [P("angle", "Angle", 0, 360, 1, 90)],
	},

	mountain: {
		kind: "mountain",
		label: "Mountain",
		category: "Landform",
		blurb: "A massif of jagged peaks rising from foothills.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("peaks", "Peaks", 1, 8, 1, 3),
			P("spread", "Spread", 0.15, 0.9, 0.01, 0.45),
			P("rugged", "Ruggedness", 0, 1, 0.01, 0.6),
			P("detail", "Detail", 1, 8, 1, 5),
			seedParam(),
		],
	},
	ridge: {
		kind: "ridge",
		label: "Ridge",
		category: "Landform",
		blurb: "A long, sharp-crested mountain range winding across the map.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("angle", "Angle", 0, 180, 1, 35),
			P("width", "Width", 0.05, 0.6, 0.01, 0.22),
			P("wander", "Wander", 0, 1, 0.01, 0.45),
			P("rugged", "Ruggedness", 0, 1, 0.01, 0.65),
			seedParam(),
		],
	},
	valley: {
		kind: "valley",
		label: "Valley",
		category: "Landform",
		blurb: "Highlands cut by a winding, U-shaped valley.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("angle", "Angle", 0, 180, 1, 60),
			P("width", "Width", 0.04, 0.5, 0.01, 0.2),
			P("depth", "Depth", 0.1, 1, 0.01, 0.7),
			P("wander", "Wander", 0, 1, 0.01, 0.5),
			P("rough", "Highland roughness", 0, 1, 0.01, 0.5),
			seedParam(),
		],
	},
	canyon: {
		kind: "canyon",
		label: "Canyon",
		category: "Landform",
		blurb: "A flat plateau split by a deep, terraced canyon.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("angle", "Angle", 0, 180, 1, 20),
			P("width", "Width", 0.03, 0.4, 0.01, 0.12),
			P("depth", "Depth", 0.2, 1, 0.01, 0.8),
			P("terraces", "Terraces", 1, 12, 1, 5),
			P("wander", "Wander", 0, 1, 0.01, 0.6),
			seedParam(),
		],
	},
	hills: {
		kind: "hills",
		label: "Rolling Hills",
		category: "Landform",
		blurb: "Soft, rounded hills with gentle swells between them.",
		inputs: [],
		outputs: ["out"],
		params: [
			P("scale", "Scale", 0.5, 8, 0.05, 1.8),
			P("roundness", "Roundness", 0.4, 2.5, 0.01, 1.3),
			P("height", "Height", 0.1, 1, 0.01, 0.65),
			seedParam(),
		],
	},
	draw: {
		kind: "draw",
		label: "Custom Draw",
		category: "Drawn",
		blurb: "Draw your own heightmap, then blur, sharpen or add noise to it in the editor.",
		inputs: [],
		outputs: ["out"],
		params: [],
	},

	add: {
		kind: "add",
		label: "Add",
		category: "Combine",
		blurb: "A + B, clamped to 0..1.",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},
	subtract: {
		kind: "subtract",
		label: "Subtract",
		category: "Combine",
		blurb: "A − B, clamped to 0..1.",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},
	multiply: {
		kind: "multiply",
		label: "Multiply",
		category: "Combine",
		blurb: "A × B — use one field as a mask for another.",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},
	maximum: {
		kind: "maximum",
		label: "Maximum",
		category: "Combine",
		blurb: "Per-pixel max(A, B).",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},
	minimum: {
		kind: "minimum",
		label: "Minimum",
		category: "Combine",
		blurb: "Per-pixel min(A, B).",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},
	blend: {
		kind: "blend",
		label: "Blend",
		category: "Combine",
		blurb: "Weighted average of all inputs.",
		inputs: ["in0", "in1"],
		outputs: ["out"],
		params: [],
	},

	blur: {
		kind: "blur",
		label: "Blur",
		category: "Effect",
		blurb: "Box blur — soften edges and detail.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [P("radius", "Radius", 0.5, 8, 0.5, 2)],
	},
	sharpen: {
		kind: "sharpen",
		label: "Sharpen",
		category: "Effect",
		blurb: "Push height away from its blurred version.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [P("amount", "Amount", 0, 2, 0.01, 0.8), P("radius", "Radius", 0.5, 4, 0.5, 1)],
	},
	invert: {
		kind: "invert",
		label: "Invert",
		category: "Effect",
		blurb: "1 − h. Peaks become basins.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [],
	},
	levels: {
		kind: "levels",
		label: "Levels",
		category: "Effect",
		blurb: "Black point, white point and gamma remap.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [
			P("black", "Black", 0, 0.9, 0.01, 0),
			P("white", "White", 0.1, 1, 0.01, 1),
			P("gamma", "Gamma", 0.2, 3, 0.01, 1),
		],
	},
	gain: {
		kind: "gain",
		label: "Gain / Offset",
		category: "Effect",
		blurb: "h × scale + offset.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [P("scale", "Scale", -2, 2, 0.01, 1), P("offset", "Offset", -1, 1, 0.01, 0)],
	},
	contrast: {
		kind: "contrast",
		label: "Contrast",
		category: "Effect",
		blurb: "Stretch around the midpoint.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [P("amount", "Amount", 0, 3, 0.01, 1)],
	},
	normalize: {
		kind: "normalize",
		label: "Normalize",
		category: "Effect",
		blurb: "Stretch min..max to fill 0..1.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [],
	},
	terrace: {
		kind: "terrace",
		label: "Terrace",
		category: "Effect",
		blurb: "Quantize into flat steps / strata.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [P("steps", "Steps", 2, 24, 1, 8), P("smooth", "Smooth", 0, 1, 0.01, 0.35)],
	},
	addnoise: {
		kind: "addnoise",
		label: "Add Noise",
		category: "Effect",
		blurb: "Layer fractal noise on top of the heightmap for grit and detail.",
		inputs: ["in0"],
		outputs: ["out"],
		params: [
			P("amount", "Amount", 0, 1, 0.01, 0.2),
			P("scale", "Scale", 1, 24, 0.1, 8),
			P("octaves", "Octaves", 1, 6, 1, 3),
			seedParam(),
		],
	},

	ocean: {
		kind: "ocean",
		label: "Ocean",
		category: "Scene",
		blurb: "Floods the 3D view below its level. Just having this node in the graph turns the ocean on — no wiring needed.",
		inputs: [],
		outputs: [],
		params: [P("level", "Level", 0, 1, 0.01, 0.25)],
	},
	clouds: {
		kind: "clouds",
		label: "Clouds",
		category: "Scene",
		blurb: "A drifting cloud layer above the terrain.",
		inputs: [],
		outputs: [],
		params: [
			P("coverage", "Coverage", 0, 1, 0.01, 0.5),
			P("height", "Height", 0, 1, 0.01, 0.6),
			P("size", "Size", 0.4, 2, 0.01, 1),
			P("opacity", "Opacity", 0, 1, 0.01, 0.75),
		],
	},
	fog: {
		kind: "fog",
		label: "Fog",
		category: "Scene",
		blurb: "Thickens the haze until distant terrain fades out.",
		inputs: [],
		outputs: [],
		params: [P("density", "Density", 0, 1, 0.01, 0.45)],
	},
	weather: {
		kind: "weather",
		label: "Weather",
		category: "Scene",
		blurb: "Rain falling over the terrain. Wind pushes the rain sideways and quickens the clouds.",
		inputs: [],
		outputs: [],
		params: [P("rain", "Rain", 0, 1, 0.01, 0.4), P("wind", "Wind", 0, 1, 0.01, 0.3)],
	},

	time: {
		kind: "time",
		label: "Time of Day",
		category: "Scene",
		blurb: "Moves the sun across the sky. Low sun is warm and dim, midday is bright and neutral.",
		inputs: [],
		outputs: [],
		params: [P("time", "Time", 0, 1, 0.01, 0.35)],
	},
	lighting: {
		kind: "lighting",
		label: "Lighting",
		category: "Scene",
		blurb: "How strong the sun and the ambient light are.",
		inputs: [],
		outputs: [],
		params: [P("sun", "Sun", 0, 2, 0.01, 1), P("ambient", "Ambient", 0, 2, 0.01, 1)],
	},

	constant: {
		kind: "constant",
		label: "Value",
		category: "Value",
		blurb: "A 0–1 number you can wire into any control. When wired in, it overrides that control's slider (mapped across the control's range).",
		inputs: [],
		outputs: ["out"],
		params: [P("value", "Value", 0, 1, 0.01, 0.5)],
	},

	output: {
		kind: "output",
		label: "Output",
		category: "Output",
		blurb: "The final heightmap shown in the terrain view.",
		inputs: ["in0"],
		outputs: [],
		params: [],
	},
};

export const PALETTE_GROUPS: { category: Category; kinds: NodeKind[] }[] = [
	{ category: "Noise", kinds: ["fbm", "value", "ridged", "billow", "cells", "checker", "stripes", "gradient"] },
	{ category: "Landform", kinds: ["mountain", "ridge", "valley", "canyon", "hills"] },
	{ category: "Drawn", kinds: ["draw"] },
	{ category: "Combine", kinds: ["add", "subtract", "multiply", "maximum", "minimum", "blend"] },
	{
		category: "Effect",
		kinds: ["blur", "sharpen", "addnoise", "invert", "levels", "gain", "contrast", "normalize", "terrace"],
	},
	{ category: "Value", kinds: ["constant"] },
	{ category: "Output", kinds: ["output"] },
];

/** Scene effects live in the side panel's Scene tab (not the graph); NODE_DEFS still holds their controls. */
export const SCENE_KINDS = ["ocean", "clouds", "fog", "weather", "time", "lighting"] as const;
export type SceneKind = (typeof SCENE_KINDS)[number];

export function isSceneKind(kind: string): kind is SceneKind {
	return (SCENE_KINDS as readonly string[]).includes(kind);
}

export function defaultParams(kind: NodeKind): Record<string, number> {
	const out: Record<string, number> = {};
	for (const p of NODE_DEFS[kind].params) out[p.key] = p.def;
	return out;
}

/**
 * Parameters for a freshly dropped node. Landforms and noise generators get a new seed and
 * a randomised (but sensible) variation of their parameters, so every new node is a different terrain.
 */
export function randomParams(kind: NodeKind): Record<string, number> {
	const out = defaultParams(kind);
	const cat = NODE_DEFS[kind].category;
	if (cat !== "Landform" && cat !== "Noise") return out;
	for (const p of NODE_DEFS[kind].params) {
		let v: number;
		if (p.key === "seed") {
			v = 1 + Math.floor(Math.random() * 998);
		} else if (cat === "Landform") {
			// Wander around the default, covering ~40% of the slider range so results stay well-formed.
			const span = (p.max - p.min) * 0.4;
			v = p.def + (Math.random() - 0.5) * span;
			if (p.key === "angle") v = Math.random() * p.max;
		} else {
			continue; // keep noise scale/octaves defaults, only the seed (and angle) change
		}
		v = Math.min(p.max, Math.max(p.min, v));
		v = p.min + Math.round((v - p.min) / p.step) * p.step;
		out[p.key] = +Math.min(p.max, v).toFixed(4);
	}
	return out;
}

/* ------------------------- variable-input combine nodes ------------------------- */

export const COMBINE_MIN_INPUTS = 2;
export const COMBINE_MAX_INPUTS = 8;

export function isCombineKind(kind: NodeKind): boolean {
	return NODE_DEFS[kind].category === "Combine";
}

/** Number of heightmap inputs a node currently has (combine nodes are variable, others fixed). */
export function inputCountOf(kind: NodeKind, count?: number): number {
	if (!isCombineKind(kind)) return NODE_DEFS[kind].inputs.length;
	const n = Math.round(count ?? COMBINE_MIN_INPUTS);
	return Math.min(COMBINE_MAX_INPUTS, Math.max(COMBINE_MIN_INPUTS, n));
}

/** Heightmap input handle ids for a node, honouring a combine node's input count. */
export function inputHandles(kind: NodeKind, count?: number): string[] {
	if (!isCombineKind(kind)) return NODE_DEFS[kind].inputs;
	return Array.from({ length: inputCountOf(kind, count) }, (_, i) => `in${i}`);
}

export const factorKey = (i: number) => `f${i}`;
export const inputLetter = (i: number) => String.fromCharCode(65 + i);

/** Per-input factor (weight) control for a combine node. */
function factorDef(kind: NodeKind, i: number): ParamDef {
	// Additive-style combiners can push past 1; the "keep this much of the input" ones stay 0..1.
	const wide = kind === "add" || kind === "subtract" || kind === "maximum";
	return P(factorKey(i), `${inputLetter(i)} factor`, 0, wide ? 2 : 1, 0.01, 1);
}

/** Controls for a node: its fixed params, or (combine nodes) one factor per input. */
export function nodeParamDefs(kind: NodeKind, count?: number): ParamDef[] {
	if (!isCombineKind(kind)) return NODE_DEFS[kind].params;
	return Array.from({ length: inputCountOf(kind, count) }, (_, i) => factorDef(kind, i));
}

/** Input handle id for a parameter (control) on a node: `p_<key>`. */
export function paramHandle(key: string): string {
	return `p_${key}`;
}

export function isParamHandle(handle: string | null | undefined): boolean {
	return !!handle && handle.startsWith("p_");
}

export function paramKeyFromHandle(handle: string | null | undefined): string | null {
	return isParamHandle(handle) ? (handle as string).slice(2) : null;
}

/**
 * Map a Value node's 0..1 output onto a control's own range (snapped to its step).
 * So one Value node can drive any control: 0 = its minimum, 1 = its maximum.
 */
export function mapDrivenValue(def: ParamDef, v: number): number {
	const t = v < 0 ? 0 : v > 1 ? 1 : v;
	const raw = def.min + t * (def.max - def.min);
	const snapped = def.min + Math.round((raw - def.min) / def.step) * def.step;
	const clamped = snapped < def.min ? def.min : snapped > def.max ? def.max : snapped;
	return +clamped.toFixed(4);
}

export function createDrawField(): Field {
	return new Float32Array(DRAW_RES * DRAW_RES);
}

export function isDrawnKind(kind: NodeKind): boolean {
	return NODE_DEFS[kind].category === "Drawn";
}

/* ---------------------------------- noise ---------------------------------- */

function hash2(ix: number, iy: number, seed: number): number {
	let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 1, 1274126177);
	h = Math.imul(h ^ (h >>> 13), 1103515245);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
	const xi = Math.floor(x);
	const yi = Math.floor(y);
	const xf = x - xi;
	const yf = y - yi;
	const u = xf * xf * (3 - 2 * xf);
	const v = yf * yf * (3 - 2 * yf);
	const a = hash2(xi, yi, seed);
	const b = hash2(xi + 1, yi, seed);
	const c = hash2(xi, yi + 1, seed);
	const d = hash2(xi + 1, yi + 1, seed);
	return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, scale: number, oct: number, pers: number, seed: number): number {
	let amp = 1;
	let f = scale;
	let sum = 0;
	let norm = 0;
	const n = Math.max(1, Math.round(oct));
	for (let i = 0; i < n; i++) {
		sum += amp * valueNoise(x * f, y * f, seed + i * 101);
		norm += amp;
		amp *= pers;
		f *= 2.03;
	}
	return norm > 0 ? sum / norm : 0;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/* --------------------------------- fields ops ------------------------------- */

export function blurField(src: Field, radius: number): Field {
	const r = Math.round(radius);
	const out = new Float32Array(FIELD_SIZE);
	if (r <= 0) {
		out.set(src);
		return out;
	}
	const tmp = new Float32Array(FIELD_SIZE);
	const win = 2 * r + 1;
	// horizontal
	for (let y = 0; y < RES; y++) {
		for (let x = 0; x < RES; x++) {
			let s = 0;
			for (let k = -r; k <= r; k++) {
				s += src[y * RES + clamp(x + k, 0, RES - 1)];
			}
			tmp[y * RES + x] = s / win;
		}
	}
	// vertical
	for (let y = 0; y < RES; y++) {
		for (let x = 0; x < RES; x++) {
			let s = 0;
			for (let k = -r; k <= r; k++) {
				s += tmp[clamp(y + k, 0, RES - 1) * RES + x];
			}
			out[y * RES + x] = s / win;
		}
	}
	return out;
}

/**
 * Paint a soft brush dab into a drawn field.
 * strength >= 0: raise toward strength (max). strength < 0: erase toward 0.
 */
export function paintBrush(field: Field, cx: number, cy: number, radius: number, strength: number) {
	const r = Math.max(1, radius);
	const x0 = Math.max(0, Math.floor(cx - r));
	const x1 = Math.min(RES - 1, Math.ceil(cx + r));
	const y0 = Math.max(0, Math.floor(cy - r));
	const y1 = Math.min(RES - 1, Math.ceil(cy + r));
	for (let y = y0; y <= y1; y++) {
		for (let x = x0; x <= x1; x++) {
			const dx = (x - cx) / r;
			const dy = (y - cy) / r;
			const d2 = dx * dx + dy * dy;
			if (d2 >= 1) continue;
			const w = 1 - d2;
			const i = y * RES + x;
			if (strength >= 0) field[i] = Math.max(field[i], strength * w);
			else field[i] *= 1 - w;
		}
	}
}

/** Stroke a polyline of RES-space points into a drawn field (used by presets). */
export function paintStroke(
	field: Field,
	pts: [number, number][],
	radius: number,
	strength = 1,
) {
	for (let s = 0; s < pts.length - 1; s++) {
		const [x0, y0] = pts[s]!;
		const [x1, y1] = pts[s + 1]!;
		const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (radius * 0.35)));
		for (let i = 0; i <= steps; i++) {
			paintBrush(field, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, radius, strength);
		}
	}
}

export type SculptTool = "raise" | "lower" | "smooth" | "paint";

/**
 * One soft brush dab for the draw editor.
 * raise / lower add or remove `flow` height, smooth relaxes toward the local average,
 * paint pulls toward a chosen `level`. `hardness` 0 = fully soft edge, 1 = hard edge.
 */
export function sculptDab(
	field: Field,
	tool: SculptTool,
	cx: number,
	cy: number,
	radius: number,
	flow: number,
	hardness: number,
	level: number,
) {
	const r = Math.max(1, radius);
	const x0 = Math.max(0, Math.floor(cx - r));
	const x1 = Math.min(RES - 1, Math.ceil(cx + r));
	const y0 = Math.max(0, Math.floor(cy - r));
	const y1 = Math.min(RES - 1, Math.ceil(cy + r));
	const weight = (x: number, y: number) => {
		const d = Math.hypot(x - cx, y - cy) / r;
		return d >= 1 ? 0 : 1 - smoothstep(hardness, 1, d);
	};

	if (tool === "smooth") {
		const w = x1 - x0 + 1;
		const avg = new Float32Array(w * (y1 - y0 + 1));
		for (let y = y0; y <= y1; y++) {
			for (let x = x0; x <= x1; x++) {
				let s = 0;
				let n = 0;
				for (let dy = -2; dy <= 2; dy++) {
					for (let dx = -2; dx <= 2; dx++) {
						s += field[clamp(y + dy, 0, RES - 1) * RES + clamp(x + dx, 0, RES - 1)];
						n++;
					}
				}
				avg[(y - y0) * w + (x - x0)] = s / n;
			}
		}
		for (let y = y0; y <= y1; y++) {
			for (let x = x0; x <= x1; x++) {
				const wt = weight(x, y);
				if (wt <= 0) continue;
				const i = y * RES + x;
				field[i] += (avg[(y - y0) * w + (x - x0)]! - field[i]) * clamp01(wt * flow * 2);
			}
		}
		return;
	}

	for (let y = y0; y <= y1; y++) {
		for (let x = x0; x <= x1; x++) {
			const wt = weight(x, y);
			if (wt <= 0) continue;
			const i = y * RES + x;
			if (tool === "raise") field[i] = clamp01(field[i] + wt * flow);
			else if (tool === "lower") field[i] = clamp01(field[i] - wt * flow);
			else field[i] += (level - field[i]) * clamp01(wt * flow * 2);
		}
	}
}

/* -------------------------------- generation -------------------------------- */

function pget(prm: Record<string, number>, key: string, def: number): number {
	const v = prm[key];
	return typeof v === "number" && Number.isFinite(v) ? v : def;
}

function genNoise(kind: NodeKind, prm: Record<string, number>, out: Field) {
	const seed = Math.round(pget(prm, "seed", 7));
	const scale = pget(prm, "scale", 3);
	const oct = pget(prm, "octaves", 4);
	const pers = pget(prm, "persistence", 0.5);
	const warp = pget(prm, "warp", 0);
	const cellsAcross = pget(prm, "cells", 8);
	const angle = (pget(prm, "angle", 0) * Math.PI) / 180;
	const soft = pget(prm, "soft", 0.3);
	const jitter = pget(prm, "jitter", 0.85);
	const power = pget(prm, "power", 1);
	const cosA = Math.cos(angle);
	const sinA = Math.sin(angle);

	for (let y = 0; y < RES; y++) {
		for (let x = 0; x < RES; x++) {
			const u = x / (RES - 1);
			const v = y / (RES - 1);
			let h = 0;
			switch (kind) {
				case "value":
					h = valueNoise(u * scale, v * scale, seed);
					break;
				case "fbm": {
					if (warp > 0.001) {
						const wx = (fbm(u, v, scale * 0.6, 2, 0.5, seed + 7) - 0.5) * warp;
						const wy = (fbm(u, v, scale * 0.6, 2, 0.5, seed + 13) - 0.5) * warp;
						h = fbm(u + wx, v + wy, scale, oct, pers, seed);
					} else {
						h = fbm(u, v, scale, oct, pers, seed);
					}
					break;
				}
				case "ridged": {
					const n = fbm(u, v, scale, oct, pers, seed);
					const r = 1 - Math.abs(2 * n - 1);
					h = Math.pow(clamp01(r), power);
					break;
				}
				case "billow": {
					const n = fbm(u, v, scale, oct, pers, seed);
					h = Math.abs(2 * n - 1);
					break;
				}
				case "cells": {
					const gx = u * scale;
					const gy = v * scale;
					const xi = Math.floor(gx);
					const yi = Math.floor(gy);
					let minD = Infinity;
					for (let dy = -1; dy <= 1; dy++) {
						for (let dx = -1; dx <= 1; dx++) {
							const px = xi + dx + hash2(xi + dx, yi + dy, seed) * jitter;
							const py = yi + dy + hash2(xi + dx, yi + dy, seed + 31) * jitter;
							const d = Math.hypot(gx - px, gy - py);
							if (d < minD) minD = d;
						}
					}
					h = clamp01(Math.pow(minD, 0.85));
					break;
				}
				case "checker": {
					const cx = u * cellsAcross;
					const cy = v * cellsAcross;
					const ix = Math.floor(cx);
					const iy = Math.floor(cy);
					const parity = (((ix + iy) % 2) + 2) % 2;
					if (soft <= 0.001) {
						h = parity;
					} else {
						const fx = cx - ix;
						const fy = cy - iy;
						const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
						const t = clamp01(edge / (0.5 * soft + 0.001));
						h = parity === 0 ? t : 1 - t;
					}
					break;
				}
				case "stripes": {
					const s = u * cosA + v * sinA;
					let t = 0.5 + 0.5 * Math.sin(s * scale * Math.PI * 2);
					if (soft > 0.001) {
						const c = (t - 0.5) * (1 - soft * 0.85);
						t = 0.5 + c;
					}
					h = clamp01(t);
					break;
				}
				case "gradient": {
					const a = (pget(prm, "angle", 0) * Math.PI) / 180;
					const s = (u - 0.5) * Math.cos(a) + (v - 0.5) * Math.sin(a);
					h = clamp01(0.5 + s);
					break;
				}
				default:
					h = 0;
			}
			out[y * RES + x] = h;
		}
	}
}

const smoothstep = (e0: number, e1: number, x: number) => {
	const t = clamp01((x - e0) / (e1 - e0 || 1e-6));
	return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth 1D noise in roughly -0.5..0.5 (used to make spines meander). */
function noise1(t: number, seed: number): number {
	return valueNoise(t, seed * 3.7 + 0.5, seed) - 0.5;
}

function stretchToUnit(f: Field) {
	let lo = Infinity;
	let hi = -Infinity;
	for (let i = 0; i < FIELD_SIZE; i++) {
		if (f[i] < lo) lo = f[i];
		if (f[i] > hi) hi = f[i];
	}
	const span = Math.max(1e-6, hi - lo);
	for (let i = 0; i < FIELD_SIZE; i++) f[i] = (f[i] - lo) / span;
}

function genLandform(kind: NodeKind, prm: Record<string, number>, out: Field) {
	const seed = Math.round(pget(prm, "seed", 7));
	const angle = (pget(prm, "angle", 0) * Math.PI) / 180;
	const cosA = Math.cos(angle);
	const sinA = Math.sin(angle);
	const width = pget(prm, "width", 0.2);
	const depth = pget(prm, "depth", 0.7);
	const wander = pget(prm, "wander", 0.5);
	const rugged = pget(prm, "rugged", 0.6);

	// Mountain peak layout.
	const peakCount = Math.max(1, Math.round(pget(prm, "peaks", 3)));
	const spread = pget(prm, "spread", 0.45);
	const detail = pget(prm, "detail", 5);
	const peaks: { x: number; y: number; h: number; r: number }[] = [];
	if (kind === "mountain") {
		for (let k = 0; k < peakCount; k++) {
			peaks.push({
				x: 0.5 + (hash2(k, 1, seed) - 0.5) * spread * 1.4,
				y: 0.5 + (hash2(k, 2, seed) - 0.5) * spread * 1.4,
				h: k === 0 ? 1 : 0.55 + 0.4 * hash2(k, 3, seed),
				r: spread * (0.42 + 0.38 * hash2(k, 4, seed)) + 0.08,
			});
		}
	}

	// Canyon tributary direction.
	const branchSide = hash2(5, 5, seed) < 0.5 ? -1 : 1;
	const angle2 = angle + branchSide * (0.55 + 0.8 * hash2(6, 6, seed));
	const branchPos = (hash2(7, 7, seed) - 0.5) * 0.5; // where the tributary leaves the main channel
	// Hills: seed-driven lattice rotation and phase so every node gets a different arrangement.
	const hillRot = hash2(8, 8, seed) * Math.PI;
	const hillCos = Math.cos(hillRot);
	const hillSin = Math.sin(hillRot);
	const hillPhaseX = hash2(9, 9, seed) * Math.PI * 2;
	const hillPhaseY = hash2(10, 10, seed) * Math.PI * 2;
	// Ridge: an optional secondary range branching off at a seeded angle.
	const spurOn = hash2(11, 11, seed) < 0.7;
	const spurAngle = angle + (hash2(12, 12, seed) < 0.5 ? -1 : 1) * (0.5 + 0.7 * hash2(13, 13, seed));
	const spurCos = Math.cos(spurAngle);
	const spurSin = Math.sin(spurAngle);
	const spurShift = (hash2(14, 14, seed) - 0.5) * 0.4;
	const cos2 = Math.cos(angle2);
	const sin2 = Math.sin(angle2);

	for (let y = 0; y < RES; y++) {
		for (let x = 0; x < RES; x++) {
			const u = x / (RES - 1);
			const v = y / (RES - 1);
			const cx = u - 0.5;
			const cy = v - 0.5;
			const along = cx * cosA + cy * sinA;
			const across = -cx * sinA + cy * cosA;
			const wig = noise1(along * 2.2 + 11, seed) * 2 * wander * 0.4;
			let h = 0;

			switch (kind) {
				case "mountain": {
					let base = 0;
					for (const p of peaks) {
						const d = Math.hypot(u - p.x, v - p.y) / p.r;
						const val = p.h * Math.pow(Math.max(0, 1 - d), 1.5);
						if (val > base) base = val;
					}
					// Thin bright ridge lines (where the noise crosses 0.5) become spurs and gullies.
					const n = fbm(u, v, 5, detail, 0.55, seed + 3);
					const lines = Math.pow(clamp01(1 - Math.abs(2 * n - 1)), 3.2);
					const crag = 1 - rugged * 0.8 + rugged * 0.8 * lines * 1.5;
					const foothills = fbm(u, v, 2.6, 3, 0.5, seed + 5) * 0.16;
					h = foothills * (1 - base * 0.7) + Math.pow(base, 1.15) * crag;
					break;
				}
				case "ridge": {
					const d = Math.abs(across - wig) / Math.max(0.01, width);
					let profile = Math.pow(Math.max(0, 1 - d), 1.4);
					if (spurOn) {
						const sx = cx - spurShift * cosA;
						const sy = cy - spurShift * sinA;
						const sAlong = sx * spurCos + sy * spurSin;
						const sAcross = -sx * spurSin + sy * spurCos;
						const sw = noise1(sAlong * 2.4 + 40, seed + 1) * 2 * wander * 0.4;
						const sd = Math.abs(sAcross - sw) / Math.max(0.01, width * 0.7);
						// The spur starts at the main spine and fades out towards the map edge.
						const fade = smoothstep(-0.05, 0.12, sAlong) * (1 - smoothstep(0.15, 0.5, sAlong));
						profile = Math.max(profile, 0.7 * fade * Math.pow(Math.max(0, 1 - sd), 1.4));
					}
					// Peaks and saddles along the crest, plus sharp spurs falling away from it.
					const mod = 0.3 + 0.7 * smoothstep(0.15, 0.85, valueNoise(along * 4 + 10, 0.5, seed + 2));
					const n = fbm(u, v, 6, 5, 0.55, seed + 3);
					const lines = Math.pow(clamp01(1 - Math.abs(2 * n - 1)), 3);
					const crag = 1 - rugged * 0.75 + rugged * 0.75 * lines * 1.5;
					h = profile * mod * crag + 0.06 * fbm(u, v, 3, 3, 0.5, seed + 9);
					break;
				}
				case "valley": {
					const rough = pget(prm, "rough", 0.5);
					// Highlands: busy, higher-frequency relief so the valley reads against it.
					const base = fbm(u, v, 5.5, 5, 0.55, seed + 2);
					const highland = clamp01(0.78 + (base - 0.5) * (0.2 + rough * 1.2));
					const d = Math.abs(across - wig) / Math.max(0.01, width);
					// Flat floor out to ~0.45 widths, then steep U-shaped walls up to the rim.
					const carve = 1 - smoothstep(0.45, 1.3, d);
					const floor = 0.05 + 0.05 * fbm(u, v, 9, 2, 0.5, seed + 6) + (along + 0.5) * 0.08;
					const k = carve * depth;
					h = highland * (1 - k) + floor * k;
					break;
				}
				case "canyon": {
					const terraces = Math.max(1, Math.round(pget(prm, "terraces", 5)));
					const plateau = 0.82 + (fbm(u, v, 6, 3, 0.5, seed + 1) - 0.5) * 0.08;
					const w = Math.max(0.01, width);
					const d1 = Math.abs(across - wig) / w;
					// Tributary canyon branching off the main one.
					const bx = cx - branchPos * cosA;
					const by = cy - branchPos * sinA;
					const along2 = bx * cos2 + by * sin2;
					const across2 = -bx * sin2 + by * cos2;
					const wig2 = noise1(along2 * 2.4 + 30, seed) * 2 * wander * 0.35;
					const w2 = w * 0.65;
					const d2 =
						along2 < 0
							? Math.hypot(along2, across2 - wig2) / w2
							: Math.abs(across2 - wig2) / w2;
					const d = Math.min(d1, d2);
					const t = smoothstep(0.25, 1.2, d);
					const s = t * terraces;
					const f = Math.floor(s);
					const step = (f + smoothstep(0.55, 0.95, s - f)) / terraces;
					const wall = t * (1 - t) * 4;
					const erosion = (fbm(u, v, 14, 2, 0.5, seed + 8) - 0.5) * 0.05 * wall;
					h = plateau * (1 - depth * (1 - step)) + erosion;
					break;
				}
				case "hills": {
					const scale = pget(prm, "scale", 2.2);
					const roundness = pget(prm, "roundness", 1.3);
					const height = pget(prm, "height", 0.55);
					// A domain-warped lattice of domes gives distinct, irregular rounded hills.
					const wx = (fbm(u, v, 1.7, 3, 0.5, seed + 1) - 0.5) * 0.55;
					const wy = (fbm(u, v, 1.7, 3, 0.5, seed + 2) - 0.5) * 0.55;
					const freq = scale * 1.3 * Math.PI * 2;
					const pu = (cx + wx) * hillCos - (cy + wy) * hillSin + 0.5;
					const pv = (cx + wx) * hillSin + (cy + wy) * hillCos + 0.5;
					const dome =
						0.5 + 0.5 * Math.sin(pu * freq + hillPhaseX) * Math.sin(pv * freq + hillPhaseY);
					const rounded = Math.pow(clamp01(dome), roundness);
					const vary = clamp01(0.45 + 1.1 * fbm(u, v, scale * 0.6, 2, 0.5, seed + 4));
					const swell = fbm(u, v, scale * 0.5, 2, 0.5, seed + 5);
					h = 0.1 + height * (0.8 * rounded * vary + 0.2 * swell);
					break;
				}
				default:
					h = 0;
			}
			out[y * RES + x] = clamp01(h);
		}
	}

	if (kind === "mountain" || kind === "ridge") stretchToUnit(out);
}

/* --------------------------------- effects ---------------------------------- */

function applyEffect(kind: NodeKind, prm: Record<string, number>, src: Field, out: Field) {
	switch (kind) {
		case "invert":
			for (let i = 0; i < FIELD_SIZE; i++) out[i] = 1 - src[i];
			break;
		case "blur":
			// Radii are authored in 128-grid pixels; scale so the blur looks the same at any detail level.
			out.set(blurField(src, (pget(prm, "radius", 2) * RES) / DRAW_RES));
			break;
		case "sharpen": {
			const amount = pget(prm, "amount", 0.8);
			const b = blurField(src, (pget(prm, "radius", 1) * RES) / DRAW_RES);
			for (let i = 0; i < FIELD_SIZE; i++) out[i] = clamp01(src[i] + amount * (src[i] - b[i]));
			break;
		}
		case "levels": {
			const black = pget(prm, "black", 0);
			const white = Math.max(black + 0.001, pget(prm, "white", 1));
			const gamma = Math.max(0.05, pget(prm, "gamma", 1));
			for (let i = 0; i < FIELD_SIZE; i++) {
				const t = clamp01((src[i] - black) / (white - black));
				out[i] = Math.pow(t, gamma);
			}
			break;
		}
		case "gain": {
			const s = pget(prm, "scale", 1);
			const o = pget(prm, "offset", 0);
			for (let i = 0; i < FIELD_SIZE; i++) out[i] = clamp01(src[i] * s + o);
			break;
		}
		case "contrast": {
			const a = pget(prm, "amount", 1);
			for (let i = 0; i < FIELD_SIZE; i++) out[i] = clamp01((src[i] - 0.5) * a + 0.5);
			break;
		}
		case "normalize": {
			let lo = Infinity;
			let hi = -Infinity;
			for (let i = 0; i < FIELD_SIZE; i++) {
				if (src[i] < lo) lo = src[i];
				if (src[i] > hi) hi = src[i];
			}
			const span = Math.max(1e-6, hi - lo);
			for (let i = 0; i < FIELD_SIZE; i++) out[i] = (src[i] - lo) / span;
			break;
		}
		case "terrace": {
			const steps = Math.max(2, Math.round(pget(prm, "steps", 8)));
			const smooth = pget(prm, "smooth", 0.35);
			for (let i = 0; i < FIELD_SIZE; i++) {
				const t = clamp01(src[i]);
				const q = Math.round(t * (steps - 1)) / (steps - 1);
				out[i] = t * smooth + q * (1 - smooth);
			}
			break;
		}
		case "addnoise": {
			const amount = pget(prm, "amount", 0.2);
			const scale = pget(prm, "scale", 8);
			const oct = pget(prm, "octaves", 3);
			const seed = Math.round(pget(prm, "seed", 7));
			for (let y = 0; y < RES; y++) {
				for (let x = 0; x < RES; x++) {
					const i = y * RES + x;
					const n = fbm(x / (RES - 1), y / (RES - 1), scale, oct, 0.5, seed) - 0.5;
					out[i] = clamp01(src[i] + n * 2 * amount);
				}
			}
			break;
		}
		default:
			out.set(src);
	}
}

/** Effect kinds that can be applied directly to a field (used by the draw editor). */
export type FieldEffect = "blur" | "sharpen" | "addnoise" | "invert" | "levels" | "contrast" | "normalize" | "terrace";

export function applyFieldEffect(kind: FieldEffect, prm: Record<string, number>, src: Field): Field {
	const out = new Float32Array(FIELD_SIZE);
	applyEffect(kind, prm, src, out);
	return out;
}

/**
 * Combine any number of inputs. Each connected input has its own factor (weight);
 * unconnected inputs are ignored (except Subtract's first input, which is the base and counts as 0 if missing).
 *
 *  add       Σ f·in
 *  subtract  f0·A − Σ f·in (the rest)
 *  multiply  Π lerp(1, in, f)   — f = how strongly that input masks the result
 *  maximum   max f·in
 *  minimum   min lerp(1, in, f)
 *  blend     Σ f·in / Σ f        — weighted average
 */
function applyCombine(
	kind: NodeKind,
	prm: Record<string, number>,
	inputs: (Field | null)[],
	out: Field,
) {
	const items: { f: number; src: Field; index: number }[] = [];
	inputs.forEach((src, index) => {
		if (src) items.push({ f: pget(prm, factorKey(index), 1), src, index });
	});
	if (items.length === 0) {
		out.fill(0);
		return;
	}

	switch (kind) {
		case "add":
			for (let i = 0; i < FIELD_SIZE; i++) {
				let s = 0;
				for (const it of items) s += it.f * it.src[i]!;
				out[i] = clamp01(s);
			}
			break;
		case "subtract":
			for (let i = 0; i < FIELD_SIZE; i++) {
				let s = 0;
				for (const it of items) s += (it.index === 0 ? 1 : -1) * it.f * it.src[i]!;
				out[i] = clamp01(s);
			}
			break;
		case "multiply":
			for (let i = 0; i < FIELD_SIZE; i++) {
				let p = 1;
				for (const it of items) p *= 1 - it.f + it.f * it.src[i]!;
				out[i] = clamp01(p);
			}
			break;
		case "maximum":
			for (let i = 0; i < FIELD_SIZE; i++) {
				let m = 0;
				for (const it of items) m = Math.max(m, it.f * it.src[i]!);
				out[i] = clamp01(m);
			}
			break;
		case "minimum":
			for (let i = 0; i < FIELD_SIZE; i++) {
				let m = 1;
				for (const it of items) m = Math.min(m, 1 - it.f + it.f * it.src[i]!);
				out[i] = clamp01(m);
			}
			break;
		case "blend": {
			let total = 0;
			for (const it of items) total += it.f;
			if (total <= 1e-6) {
				out.fill(0);
				break;
			}
			for (let i = 0; i < FIELD_SIZE; i++) {
				let s = 0;
				for (const it of items) s += it.f * it.src[i]!;
				out[i] = s / total;
			}
			break;
		}
		default:
			out.set(items[0]!.src);
	}
}

/* -------------------------------- evaluation -------------------------------- */

export interface GraphNode {
	id: string;
	kind: NodeKind;
	params: Record<string, number>;
	/** Number of heightmap inputs (combine nodes only; defaults to 2). */
	inputCount?: number;
}

export interface GraphEdge {
	id: string;
	source: string;
	target: string;
	sourceHandle?: string | null;
	targetHandle?: string | null;
}

/** A scene-effect node (Ocean, Clouds, …) present in the graph, with its effective parameters. */
export interface SceneEffect {
	kind: NodeKind;
	params: Record<string, number>;
}

export interface EvalResult {
	field: Field;
	outputId: string | null;
	error: string | null;
	/** Evaluated output field for every node, keyed by node id (for previews). */
	fields: Map<string, Field>;
	/** Unconnected input handle ids per node id (only nodes that have inputs). */
	missing: Map<string, string[]>;
	/** Scalar output (0..1) for every Value node, keyed by node id. */
	values: Map<string, number>;
	/** Scene-effect nodes present in the graph, with their effective (driven) parameters. */
	scene: SceneEffect[];
	/** Effective (driven) parameter values: node id → param key → value. Only wired controls appear. */
	driven: Map<string, Map<string, number>>;
}

const zeros = () => new Float32Array(FIELD_SIZE);

/**
 * Evaluate the graph at `res` × `res` (the "detail level"). The module-level RES / FIELD_SIZE are
 * switched to `res` for the duration of the call, then restored, so all returned fields are `res` wide.
 */
export function evaluateHeightmap(
	nodes: GraphNode[],
	edges: GraphEdge[],
	draws: Map<string, Field>,
	res: number = DRAW_RES,
): EvalResult {
	const prev = RES;
	setResolution(res);
	try {
		return evaluateGraph(nodes, edges, draws);
	} finally {
		setResolution(prev);
	}
}

function evaluateGraph(nodes: GraphNode[], edges: GraphEdge[], draws: Map<string, Field>): EvalResult {
	const byId = new Map(nodes.map((n) => [n.id, n]));
	const outputs = nodes.filter((n) => n.kind === "output");

	const incoming = new Map<string, Map<string, string>>();
	for (const e of edges) {
		let m = incoming.get(e.target);
		if (!m) {
			m = new Map();
			incoming.set(e.target, m);
		}
		const handle = e.targetHandle ?? "in0";
		if (!m.has(handle)) m.set(handle, e.source);
	}

	const memo = new Map<string, Field>();
	const visiting = new Set<string>();
	const valueMemo = new Map<string, number>();
	const valueVisiting = new Set<string>();
	const driven = new Map<string, Map<string, number>>();

	/** Scalar output of a Value node: its own slider, or a wired-in Value node mapped onto it. */
	const evalValue = (id: string): number | null => {
		const node = byId.get(id);
		if (!node || NODE_DEFS[node.kind].category !== "Value") return null;
		const cached = valueMemo.get(id);
		if (cached !== undefined) return cached;
		const def = NODE_DEFS[node.kind];
		const valueDef = def.params.find((p) => p.key === "value")!;
		const own = pget(node.params ?? {}, "value", valueDef.def);
		if (valueVisiting.has(id)) return own; // cycle guard
		valueVisiting.add(id);
		let v = own;
		const srcId = incoming.get(id)?.get(paramHandle("value"));
		if (srcId && srcId !== id) {
			const src = evalValue(srcId);
			if (src !== null) v = mapDrivenValue(valueDef, src);
		}
		valueVisiting.delete(id);
		valueMemo.set(id, v);
		return v;
	};

	/**
	 * Effective parameters for a node: a control with a Value node wired into it
	 * (`p_<key>`) uses that value (mapped across its range); otherwise its own slider value.
	 */
	const effectiveParams = (node: GraphNode): Record<string, number> => {
		const prm: Record<string, number> = { ...(node.params ?? {}) };
		const drivenHere = new Map<string, number>();
		for (const p of nodeParamDefs(node.kind, node.inputCount)) {
			const srcId = incoming.get(node.id)?.get(paramHandle(p.key));
			if (!srcId) continue;
			const v = evalValue(srcId);
			if (v === null) continue;
			const mapped = mapDrivenValue(p, v);
			prm[p.key] = mapped;
			drivenHere.set(p.key, mapped);
		}
		if (drivenHere.size > 0) driven.set(node.id, drivenHere);
		return prm;
	};

	const evalNode = (id: string): Field => {
		const cached = memo.get(id);
		if (cached) return cached;
		if (visiting.has(id)) return zeros(); // cycle guard
		const node = byId.get(id);
		if (!node) return zeros();
		visiting.add(id);
		const def = NODE_DEFS[node.kind];
		const prm = effectiveParams(node);
		const input = (handle: string): Field => {
			const srcId = incoming.get(id)?.get(handle);
			return srcId ? evalNode(srcId) : zeros();
		};

		let result: Field;
		if (def.category === "Noise") {
			result = zeros();
			genNoise(node.kind, prm, result);
		} else if (def.category === "Landform") {
			result = zeros();
			genLandform(node.kind, prm, result);
		} else if (def.category === "Drawn") {
			// Custom Draw node: its output is the heightmap painted in the editor.
			// Drawn maps live at the fixed draw resolution; resample to the current detail level.
			const painted = draws.get(id);
			result = painted ? resampleField(painted, RES) : zeros();
		} else if (def.category === "Combine") {
			result = zeros();
			const wired = inputHandles(node.kind, node.inputCount).map((h) => {
				const srcId = incoming.get(id)?.get(h);
				return srcId ? evalNode(srcId) : null;
			});
			applyCombine(node.kind, prm, wired, result);
		} else if (def.category === "Effect") {
			result = zeros();
			applyEffect(node.kind, prm, input("in0"), result);
		} else if (def.category === "Value" || def.category === "Scene") {
			// No heightmap. Value nodes resolve via evalValue; scene effects via `scene` below.
			result = zeros();
		} else {
			// Output: pass through its input.
			result = input("in0");
		}
		visiting.delete(id);
		memo.set(id, result);
		return result;
	};

	// Evaluate every node so each card can show its own heightmap preview,
	// even if it isn't (yet) wired into the output chain.
	for (const n of nodes) evalNode(n.id);

	const values = new Map<string, number>();
	for (const n of nodes) {
		if (NODE_DEFS[n.kind].category !== "Value") continue;
		const v = evalValue(n.id);
		if (v !== null) values.set(n.id, v);
	}

	// Scene effects: their mere presence switches them on; sliders (or wired-in Value nodes) set how strong.
	const scene: SceneEffect[] = [];
	for (const n of nodes) {
		if (NODE_DEFS[n.kind].category !== "Scene") continue;
		scene.push({ kind: n.kind, params: effectiveParams(n) });
	}

	const missing = new Map<string, string[]>();
	for (const n of nodes) {
		const inputs = inputHandles(n.kind, n.inputCount);
		if (inputs.length === 0) continue;
		const wired = incoming.get(n.id);
		missing.set(
			n.id,
			inputs.filter((h) => !wired?.has(h)),
		);
	}

	if (outputs.length === 0) {
		return {
			field: zeros(),
			outputId: null,
			error: "Add an Output node and connect a heightmap to it.",
			fields: memo,
			missing,
			values,
			scene,
			driven,
		};
	}
	const outNode = outputs[0]!;
	const field = evalNode(outNode.id);
	return { field, outputId: outNode.id, error: null, fields: memo, missing, values, scene, driven };
}

export function computeStats(field: Field): { min: number; max: number; mean: number } {
	let lo = Infinity;
	let hi = -Infinity;
	let sum = 0;
	const n = field.length;
	for (let i = 0; i < n; i++) {
		const v = field[i]!;
		if (v < lo) lo = v;
		if (v > hi) hi = v;
		sum += v;
	}
	return { min: lo, max: hi, mean: sum / Math.max(1, n) };
}
