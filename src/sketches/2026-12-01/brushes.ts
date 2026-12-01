import { cloneStack, type Stack } from "./noise";
import { PRESETS, PRESET_KEYS, presetShape, presetStack, type Shape } from "./presets";

export type Brush = {
	id: string;
	name: string;
	/** Preset brushes stay as examples. Edits fork a new brush instead of changing them. */
	example: boolean;
	seed: number;
	shape: Shape;
	stack: Stack;
};

export const BASE_ID = "base";

const SWATCH: [number, number, number][] = [
	[214, 176, 122],
	[126, 156, 112],
	[196, 132, 108],
	[132, 164, 176],
	[176, 148, 196],
	[168, 168, 112],
	[112, 148, 136],
	[186, 146, 146],
	[154, 164, 120],
	[120, 138, 168],
];

export function brushSwatch(id: string): [number, number, number] {
	let hash = 0;
	for (let i = 0; i < id.length; i++) hash = (hash * 33 + id.charCodeAt(i)) >>> 0;
	return SWATCH[hash % SWATCH.length];
}

function brushFromPreset(key: string, id: string, name: string, example: boolean): Brush {
	return {
		id,
		name,
		example,
		seed: 1337,
		shape: presetShape(key),
		stack: presetStack(key),
	};
}

export function createLibrary(): Brush[] {
	return PRESET_KEYS.map((key) => brushFromPreset(key, key, PRESETS[key].label, true));
}

function uniqueName(name: string, taken: Brush[]) {
	const stem = name.replace(/ \d+$/, "");
	let n = 2;
	while (taken.some((brush) => brush.name === `${stem} ${n}`)) n += 1;
	return `${stem} ${n}`;
}

export function forkBrush(source: Brush, taken: Brush[]): Brush {
	return {
		id: `brush-${Math.random().toString(36).slice(2, 8)}`,
		name: uniqueName(source.name, taken),
		example: false,
		seed: source.seed,
		shape: { ...source.shape },
		stack: cloneStack(source.stack),
	};
}

/** Copy relief, noise, and seed onto an existing brush. The name stays. */
export function cloneAttributes(source: Brush, target: Brush): Brush {
	return {
		...target,
		seed: source.seed,
		shape: { ...source.shape },
		stack: cloneStack(source.stack),
	};
}

/** Fields that change the baked noise. Coast, sea, and snow are applied later. */
export function brushBakeKey(brush: Brush, segments: number) {
	return JSON.stringify({
		segments,
		seed: brush.seed,
		noiseScale: brush.shape.noiseScale,
		noiseStrength: brush.shape.noiseStrength,
		heightScale: brush.shape.heightScale,
		stack: brush.stack,
	});
}
