import { coastRim } from "./noise";

export const BOARD = 2048;
export const MAP = 192;

const HALF = BOARD / 2;

export function emptyMask() {
	return new Float32Array(MAP * MAP);
}

/** Current coast island, so the first stroke raises or lowers the land already showing. */
export function coastMask(falloff: number) {
	const mask = emptyMask();
	for (let y = 0; y < MAP; y++) {
		const z = -HALF + (y / (MAP - 1)) * BOARD;
		for (let x = 0; x < MAP; x++) {
			const wx = -HALF + (x / (MAP - 1)) * BOARD;
			mask[y * MAP + x] = coastRim(wx, z, HALF, falloff);
		}
	}
	return mask;
}

function clampIndex(i: number) {
	return i < 0 ? 0 : i >= MAP ? MAP - 1 : i;
}

function smooth(t: number) {
	const u = t < 0 ? 0 : t > 1 ? 1 : t;
	return u * u * (3 - 2 * u);
}

/** Envelope ceiling. Past 1 the whole ground lifts, noise included. */
export const SCULPT_MAX = 2.4;

/** Add `delta` under the brush. Later dabs keep adding, so a stroke builds up. */
export function accumulate(mask: Float32Array, cx: number, cy: number, radius: number, delta: number) {
	if (delta === 0 || radius <= 0) return;
	const r = Math.ceil(radius);
	const x0 = Math.max(0, Math.floor(cx - r));
	const x1 = Math.min(MAP - 1, Math.ceil(cx + r));
	const y0 = Math.max(0, Math.floor(cy - r));
	const y1 = Math.min(MAP - 1, Math.ceil(cy + r));
	for (let y = y0; y <= y1; y++) {
		for (let x = x0; x <= x1; x++) {
			const d = Math.hypot(x - cx, y - cy);
			if (d > radius) continue;
			const i = y * MAP + x;
			const next = mask[i] + delta * smooth(1 - d / radius);
			mask[i] = next < 0 ? 0 : next > SCULPT_MAX ? SCULPT_MAX : next;
		}
	}
}

/** Dabs spaced along the segment. Overlap adds again instead of capping the stroke. */
export function accumulateLine(
	mask: Float32Array,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	radius: number,
	delta: number,
) {
	const spacing = Math.max(radius * 0.45, 1);
	const dist = Math.hypot(x1 - x0, y1 - y0);
	const steps = Math.max(1, Math.ceil(dist / spacing));
	for (let i = 1; i <= steps; i++) {
		const t = i / steps;
		accumulate(mask, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, delta);
	}
}

/** Soften a painted shore. `falloff` is the Coast slider: 0 keeps the brush edge. */
export function soften(mask: Float32Array, falloff: number) {
	const radius = Math.round(falloff * 36);
	if (radius <= 0) return mask;
	const tmp = new Float32Array(mask.length);
	const out = new Float32Array(mask.length);
	blurAxis(mask, tmp, radius, true);
	blurAxis(tmp, out, radius, false);
	return out;
}

function blurAxis(src: Float32Array, dst: Float32Array, radius: number, horizontal: boolean) {
	for (let a = 0; a < MAP; a++) {
		for (let b = 0; b < MAP; b++) {
			let sum = 0;
			const span = radius * 2 + 1;
			for (let k = -radius; k <= radius; k++) {
				const x = horizontal ? clampIndex(b + k) : a;
				const y = horizontal ? a : clampIndex(b + k);
				sum += src[y * MAP + x];
			}
			const x = horizontal ? b : a;
			const y = horizontal ? a : b;
			dst[y * MAP + x] = sum / span;
		}
	}
}

/** Pad pixel. A null mask previews the coast island faintly, before the first stroke. */
export function previewAt(mask: Float32Array | null, x: number, y: number, falloff: number) {
	if (mask) return mask[y * MAP + x];
	const wx = -HALF + (x / (MAP - 1)) * BOARD;
	const z = -HALF + (y / (MAP - 1)) * BOARD;
	return coastRim(wx, z, HALF, falloff) * 0.42;
}

export function sampleMask(mask: Float32Array, x: number, z: number) {
	const u = (x / BOARD + 0.5) * (MAP - 1);
	const v = (z / BOARD + 0.5) * (MAP - 1);
	const x0 = clampIndex(Math.floor(u));
	const y0 = clampIndex(Math.floor(v));
	const x1 = clampIndex(x0 + 1);
	const y1 = clampIndex(y0 + 1);
	const tx = u - Math.floor(u);
	const ty = v - Math.floor(v);
	const a = mask[y0 * MAP + x0];
	const b = mask[y0 * MAP + x1];
	const c = mask[y1 * MAP + x0];
	const d = mask[y1 * MAP + x1];
	return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/** Painted landscapes. Each layer is one brush, and the leftover weight is the base. */
export type Paint = {
	ids: string[];
	weights: Float32Array[];
};

export function emptyPaint(): Paint {
	return { ids: [], weights: [] };
}

export function clearPaint(paint: Paint) {
	paint.ids.length = 0;
	paint.weights.length = 0;
}

function layerOf(paint: Paint, id: string) {
	let index = paint.ids.indexOf(id);
	if (index >= 0) return index;
	paint.ids.push(id);
	paint.weights.push(new Float32Array(MAP * MAP));
	return paint.ids.length - 1;
}

/** Move coverage toward `id`. The base id fades painted brushes back. */
export function paintDab(paint: Paint, id: string, cx: number, cy: number, radius: number, amount: number) {
	if (amount <= 0 || radius <= 0) return;
	const target = id === "base" ? -1 : layerOf(paint, id);
	const r = Math.ceil(radius);
	const x0 = Math.max(0, Math.floor(cx - r));
	const x1 = Math.min(MAP - 1, Math.ceil(cx + r));
	const y0 = Math.max(0, Math.floor(cy - r));
	const y1 = Math.min(MAP - 1, Math.ceil(cy + r));
	for (let y = y0; y <= y1; y++) {
		for (let x = x0; x <= x1; x++) {
			const d = Math.hypot(x - cx, y - cy);
			if (d > radius) continue;
			const t = smooth(1 - d / radius) * amount;
			if (t <= 0) continue;
			const i = y * MAP + x;
			const keep = 1 - t;
			for (let k = 0; k < paint.weights.length; k++) paint.weights[k][i] *= keep;
			if (target >= 0) paint.weights[target][i] += t;
		}
	}
}

export function paintLine(
	paint: Paint,
	id: string,
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	radius: number,
	amount: number,
) {
	const spacing = Math.max(radius * 0.45, 1);
	const dist = Math.hypot(x1 - x0, y1 - y0);
	const steps = Math.max(1, Math.ceil(dist / spacing));
	for (let i = 1; i <= steps; i++) {
		const t = i / steps;
		paintDab(paint, id, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, amount);
	}
}

/** Keep a painted region when an example brush is forked into an editable copy. */
export function retargetPaint(paint: Paint, from: string, to: string) {
	const index = paint.ids.indexOf(from);
	if (index < 0 || from === to) return;
	const existing = paint.ids.indexOf(to);
	if (existing >= 0) {
		const dst = paint.weights[existing];
		const src = paint.weights[index];
		for (let i = 0; i < dst.length; i++) dst[i] += src[i];
		paint.ids.splice(index, 1);
		paint.weights.splice(index, 1);
		return;
	}
	paint.ids[index] = to;
}

export function forgetPaint(paint: Paint, id: string) {
	const index = paint.ids.indexOf(id);
	if (index < 0) return;
	paint.ids.splice(index, 1);
	paint.weights.splice(index, 1);
}
