import type { Brush } from "./brushes";
import { BOARD, sampleMask, soften } from "./draw";
import {
	climateAt,
	coastRim,
	finalizeHeight,
	sampleStack,
	terrainSeedOffset,
	type Stack,
} from "./noise";
import type { Shape } from "./presets";

export { BOARD };

export type Field = {
	segments: number;
	size: number;
	positions: Float32Array;
	colors: Float32Array;
	indices: Uint32Array;
	minY: number;
	maxY: number;
	sea: number;
};

export type BakeInput = Shape & {
	seed: number;
	segments: number;
	stack: Stack;
};

export type UnitField = {
	segments: number;
	/** Stack height after strength, before coast, drawing, and world scale. */
	unit: Float32Array;
};

function lin(hex: string) {
	const n = Number.parseInt(hex.slice(1), 16);
	return [n >> 16, (n >> 8) & 255, n & 255].map((channel) => {
		const s = channel / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
}

const INK = {
	deep: lin("#0b1b24"),
	shallow: lin("#244c58"),
	sand: lin("#776f5e"),
	dry: lin("#6b725b"),
	grass: lin("#59634e"),
	forest: lin("#25362f"),
	dune: lin("#887e69"),
	rock: lin("#766f62"),
	rockHi: lin("#979186"),
	snow: lin("#b7b0a2"),
};

function mix(a: readonly number[], b: readonly number[], t: number) {
	const u = t < 0 ? 0 : t > 1 ? 1 : t;
	return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}

function smooth(e0: number, e1: number, x: number) {
	const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
	return t * t * (3 - 2 * t);
}

function slopeAt(heights: Float32Array, ix: number, iz: number, n: number, step: number) {
	const row = n + 1;
	const hL = heights[iz * row + Math.max(0, ix - 1)];
	const hR = heights[iz * row + Math.min(n, ix + 1)];
	const hD = heights[Math.max(0, iz - 1) * row + ix];
	const hU = heights[Math.min(n, iz + 1) * row + ix];
	const dx = (hR - hL) / ((ix === 0 || ix === n ? 1 : 2) * step);
	const dz = (hU - hD) / ((iz === 0 || iz === n ? 1 : 2) * step);
	const ny = 1 / Math.sqrt(dx * dx + dz * dz + 1);
	return 1 - ny;
}

function tint(
	y: number,
	slope: number,
	moist: number,
	temp: number,
	sea: number,
	snowLine: number,
	heightScale: number,
) {
	const h01 = y / Math.max(heightScale, 1);
	if (y < sea) {
		const depth = smooth(0, Math.max(40, heightScale * 0.12), sea - y);
		const bed = mix(INK.sand, INK.shallow, 0.55);
		return mix(bed, INK.deep, depth);
	}
	const arid = smooth(0.45, 0.85, temp) * smooth(0.45, 0.15, moist);
	const barren = smooth(0.12, 0, moist) * smooth(0.4, 0.12, temp);
	let land = mix(INK.dry, INK.grass, smooth(0.28, 0.62, moist));
	land = mix(land, INK.dune, arid);
	land = mix(land, INK.forest, smooth(0.48, 0.8, moist) * (1 - arid) * (1 - smooth(0.32, 0.78, h01)));
	land = mix(land, mix(INK.rock, INK.rockHi, 0.45), barren);
	const beach = smooth(18, 0, y - sea) * (1 - smooth(0.18, 0.5, slope));
	land = mix(land, INK.sand, beach);
	land = mix(land, mix(INK.rock, INK.rockHi, smooth(0.35, 0.8, h01)), smooth(0.34, 0.64, slope));
	land = mix(land, INK.snow, smooth(snowLine - 0.08, snowLine + 0.04, h01) * (1 - smooth(0.24, 0.56, slope)));
	const ao = 0.8 + 0.2 * (1 - slope);
	return [land[0] * ao, land[1] * ao, land[2] * ao];
}

export async function bakeField(
	input: BakeInput,
	onProgress: (t: number) => void,
	cancelled: () => boolean,
): Promise<UnitField | null> {
	const segments = input.segments;
	const row = segments + 1;
	const half = BOARD / 2;
	const step = BOARD / segments;
	const freq = (input.noiseScale * 0.1) / BOARD;
	const seed = terrainSeedOffset(input.seed);
	const domainStep = 8 * freq;
	const unit = new Float32Array(row * row);

	for (let iz = 0; iz < row; iz++) {
		if (cancelled()) return null;
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			unit[iz * row + ix] =
				sampleStack(input.stack, x * freq + seed.x, z * freq + seed.y, input.noiseStrength, input.heightScale, domainStep) *
				input.noiseStrength;
		}
		if ((iz & 3) === 0) {
			onProgress(iz / row);
			await new Promise((resolve) => setTimeout(resolve, 0));
		}
	}
	if (cancelled()) return null;
	onProgress(1);
	return { segments, unit };
}

/** Apply the coast, or a painted land shape, then scale and color the board. */
export function composeField(baked: UnitField, input: BakeInput, mask: Float32Array | null): Field {
	const segments = baked.segments;
	const row = segments + 1;
	const count = row * row;
	const half = BOARD / 2;
	const step = BOARD / segments;
	const freq = (input.noiseScale * 0.1) / BOARD;
	const seed = terrainSeedOffset(input.seed);
	const shore = mask ? soften(mask, input.falloff) : null;
	const heights = new Float32Array(count);
	let minY = Infinity;
	let maxY = -Infinity;

	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const envelope = shore ? sampleMask(shore, x, z) : coastRim(x, z, half, input.falloff);
			const gain = envelope < 0 ? 0 : envelope > 1 ? 1 : envelope;
			const lift = envelope > 1 ? envelope - 1 : 0;
			const y = (finalizeHeight(baked.unit[iz * row + ix] * gain, input.stack) + lift) * input.heightScale;
			heights[iz * row + ix] = y;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
	}

	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const y = heights[iz * row + ix];
			const i3 = (iz * row + ix) * 3;
			positions[i3] = x;
			positions[i3 + 1] = y;
			positions[i3 + 2] = z;
			const slope = slopeAt(heights, ix, iz, segments, step);
			const climate = climateAt(x * freq + seed.x, z * freq + seed.y, input.moistBias, input.tempBias);
			const rgb = tint(y, slope, climate.moist, climate.temp, input.seaLevel, input.snowLine, input.heightScale);
			colors[i3] = rgb[0];
			colors[i3 + 1] = rgb[1];
			colors[i3 + 2] = rgb[2];
		}
	}

	const indices = new Uint32Array(segments * segments * 6);
	let k = 0;
	for (let iz = 0; iz < segments; iz++) {
		for (let ix = 0; ix < segments; ix++) {
			const a = iz * row + ix;
			indices[k++] = a;
			indices[k++] = a + row;
			indices[k++] = a + 1;
			indices[k++] = a + 1;
			indices[k++] = a + row;
			indices[k++] = a + row + 1;
		}
	}

	return {
		segments,
		size: BOARD,
		positions,
		colors,
		indices,
		minY,
		maxY,
		sea: input.seaLevel,
	};
}

function heightGrid(unit: Float32Array, brush: Brush, segments: number) {
	const row = segments + 1;
	const half = BOARD / 2;
	const step = BOARD / segments;
	const out = new Float32Array(row * row);
	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const envelope = coastRim(x, z, half, brush.shape.falloff);
			const gain = envelope < 0 ? 0 : envelope > 1 ? 1 : envelope;
			const lift = envelope > 1 ? envelope - 1 : 0;
			out[iz * row + ix] = (finalizeHeight(unit[iz * row + ix] * gain, brush.stack) + lift) * brush.shape.heightScale;
		}
	}
	return out;
}

function brushTint(brush: Brush, y: number, slope: number, x: number, z: number) {
	const freq = (brush.shape.noiseScale * 0.1) / BOARD;
	const seed = terrainSeedOffset(brush.seed);
	const climate = climateAt(x * freq + seed.x, z * freq + seed.y, brush.shape.moistBias, brush.shape.tempBias);
	return tint(y, slope, climate.moist, climate.temp, brush.shape.seaLevel, brush.shape.snowLine, brush.shape.heightScale);
}

export type PaintedBrush = {
	brush: Brush;
	unit: UnitField;
	weight: Float32Array;
};

/** Blend the base terrain with whatever landscapes have been painted on. */
export function composeBrushes(baseBrush: Brush, baseUnit: UnitField, layers: PaintedBrush[]): Field {
	const segments = baseUnit.segments;
	const row = segments + 1;
	const count = row * row;
	const half = BOARD / 2;
	const step = BOARD / segments;
	const usable = layers.filter((layer) => layer.unit.segments === segments && layer.weight.length > 0);
	const grids = [heightGrid(baseUnit.unit, baseBrush, segments), ...usable.map((layer) => heightGrid(layer.unit.unit, layer.brush, segments))];
	const brushes = [baseBrush, ...usable.map((layer) => layer.brush)];
	const heights = new Float32Array(count);
	let minY = Infinity;
	let maxY = -Infinity;

	const weightAt = (x: number, z: number) => {
		const found: number[] = [];
		let sum = 0;
		for (const layer of usable) {
			const w = sampleMask(layer.weight, x, z);
			const clipped = w < 0 ? 0 : w;
			found.push(clipped);
			sum += clipped;
		}
		if (sum > 1) {
			for (let i = 0; i < found.length; i++) found[i] /= sum;
			sum = 1;
		}
		return { found, base: 1 - sum };
	};

	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const mix = weightAt(x, z);
			let y = grids[0][iz * row + ix] * mix.base;
			for (let i = 0; i < mix.found.length; i++) y += grids[i + 1][iz * row + ix] * mix.found[i];
			heights[iz * row + ix] = y;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
	}

	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const idx = iz * row + ix;
			const y = heights[idx];
			const i3 = idx * 3;
			positions[i3] = x;
			positions[i3 + 1] = y;
			positions[i3 + 2] = z;
			const slope = slopeAt(heights, ix, iz, segments, step);
			const mix = weightAt(x, z);
			const rgb = brushTint(brushes[0], grids[0][idx], slope, x, z).map((channel) => channel * mix.base);
			for (let i = 0; i < mix.found.length; i++) {
				const sample = brushTint(brushes[i + 1], grids[i + 1][idx], slope, x, z);
				const w = mix.found[i];
				rgb[0] += sample[0] * w;
				rgb[1] += sample[1] * w;
				rgb[2] += sample[2] * w;
			}
			colors[i3] = rgb[0];
			colors[i3 + 1] = rgb[1];
			colors[i3 + 2] = rgb[2];
		}
	}

	const indices = new Uint32Array(segments * segments * 6);
	let k = 0;
	for (let iz = 0; iz < segments; iz++) {
		for (let ix = 0; ix < segments; ix++) {
			const a = iz * row + ix;
			indices[k++] = a;
			indices[k++] = a + row;
			indices[k++] = a + 1;
			indices[k++] = a + 1;
			indices[k++] = a + row;
			indices[k++] = a + row + 1;
		}
	}

	return {
		segments,
		size: BOARD,
		positions,
		colors,
		indices,
		minY: Number.isFinite(minY) ? minY : 0,
		maxY: Number.isFinite(maxY) ? maxY : 0,
		sea: baseBrush.shape.seaLevel,
	};
}

const SEA = 28;
const SHELF = 120;
const LIFT_METERS = 260;

function noiseGrid(unit: Float32Array, brush: Brush, segments: number) {
	const out = new Float32Array((segments + 1) * (segments + 1));
	for (let i = 0; i < out.length; i++) out[i] = finalizeHeight(unit[i], brush.stack) * brush.shape.heightScale;
	return out;
}

/** Land mask decides where ground exists and how high it sits. Terrain brushes only restyle that ground. */
export function composeLand(land: Float32Array, layers: PaintedBrush[], segments = 96): Field {
	const row = segments + 1;
	const count = row * row;
	const half = BOARD / 2;
	const step = BOARD / segments;
	const usable = layers.filter((layer) => layer.unit.segments === segments && layer.weight.length > 0);
	const grids = usable.map((layer) => noiseGrid(layer.unit.unit, layer.brush, segments));
	const brushes = usable.map((layer) => layer.brush);
	const heights = new Float32Array(count);
	let minY = Infinity;
	let maxY = -Infinity;

	const weightAt = (x: number, z: number) => {
		const found: number[] = [];
		let sum = 0;
		for (const layer of usable) {
			const w = sampleMask(layer.weight, x, z);
			const clipped = w < 0 ? 0 : w;
			found.push(clipped);
			sum += clipped;
		}
		if (sum > 1) {
			for (let i = 0; i < found.length; i++) found[i] /= sum;
			sum = 1;
		}
		return { found, sum };
	};

	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const ground = sampleMask(land, x, z);
			const presence = ground < 0 ? 0 : ground > 1 ? 1 : ground;
			const lift = ground > 1 ? ground - 1 : 0;
			const mix = weightAt(x, z);
			let character = SHELF * (1 - mix.sum);
			for (let i = 0; i < mix.found.length; i++) character += grids[i][iz * row + ix] * mix.found[i];
			const y = presence * character + lift * LIFT_METERS;
			heights[iz * row + ix] = y;
			if (y < minY) minY = y;
			if (y > maxY) maxY = y;
		}
	}

	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	for (let iz = 0; iz < row; iz++) {
		const z = -half + iz * step;
		for (let ix = 0; ix < row; ix++) {
			const x = -half + ix * step;
			const idx = iz * row + ix;
			const y = heights[idx];
			const i3 = idx * 3;
			positions[i3] = x;
			positions[i3 + 1] = y;
			positions[i3 + 2] = z;
			const slope = slopeAt(heights, ix, iz, segments, step);
			const mix = weightAt(x, z);
			const plain = tint(y, slope, 0.42, 0.32, SEA, 0.96, Math.max(SHELF, y));
			const rgb = plain.map((channel) => channel * (1 - mix.sum));
			for (let i = 0; i < mix.found.length; i++) {
				const sample = brushTint(brushes[i], grids[i][idx], slope, x, z);
				const w = mix.found[i];
				rgb[0] += sample[0] * w;
				rgb[1] += sample[1] * w;
				rgb[2] += sample[2] * w;
			}
			if (y < SEA) {
				const depth = Math.min(1, (SEA - y) / 40);
				const bed = tint(y, slope, 0.2, 0.2, SEA + 1, 1, SHELF);
				rgb[0] = bed[0] * (1 - depth) + 0.02 * depth;
				rgb[1] = bed[1] * (1 - depth) + 0.05 * depth;
				rgb[2] = bed[2] * (1 - depth) + 0.07 * depth;
			}
			colors[i3] = rgb[0];
			colors[i3 + 1] = rgb[1];
			colors[i3 + 2] = rgb[2];
		}
	}

	const indices = new Uint32Array(segments * segments * 6);
	let k = 0;
	for (let iz = 0; iz < segments; iz++) {
		for (let ix = 0; ix < segments; ix++) {
			const a = iz * row + ix;
			indices[k++] = a;
			indices[k++] = a + row;
			indices[k++] = a + 1;
			indices[k++] = a + 1;
			indices[k++] = a + row;
			indices[k++] = a + row + 1;
		}
	}

	return {
		segments,
		size: BOARD,
		positions,
		colors,
		indices,
		minY: Number.isFinite(minY) ? minY : 0,
		maxY: Number.isFinite(maxY) ? maxY : 0,
		sea: SEA,
	};
}
