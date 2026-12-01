/** Value-noise / FBM / ridged stack (Dave Hoskins hash), after ProceduralTerrains. */

function fract(v: number) {
	return v - Math.floor(v);
}

function clamp(n: number, lo: number, hi: number) {
	return Math.min(hi, Math.max(lo, n));
}

function lerp(a: number, b: number, t: number) {
	return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number) {
	const t = clamp((x - e0) / (e1 - e0), 0, 1);
	return t * t * (3 - 2 * t);
}

export function hash12(px: number, py: number) {
	let p3x = fract(px * 0.1031);
	let p3y = fract(py * 0.1031);
	const p3z = p3x;
	const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
	p3x += d;
	p3y += d;
	return fract((p3x + p3y) * (p3z + d));
}

export function vnoise2(px: number, py: number) {
	const ix = Math.floor(px);
	const iy = Math.floor(py);
	const fx = px - ix;
	const fy = py - iy;
	const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
	const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
	const a = hash12(ix, iy);
	const b = hash12(ix + 1, iy);
	const c = hash12(ix, iy + 1);
	const d = hash12(ix + 1, iy + 1);
	const top = a + (b - a) * ux;
	const bot = c + (d - c) * ux;
	return top + (bot - top) * uy;
}

function rot2(x: number, y: number): [number, number] {
	return [0.8 * x + 0.6 * y, -0.6 * x + 0.8 * y];
}

export function fbm2(px: number, py: number, octaves = 5, pers = 0.5, lac = 2.0): number {
	let amp = 0.5;
	let sum = 0;
	let norm = 0;
	let x = px;
	let y = py;
	const n = Math.max(1, Math.min(8, octaves | 0));
	for (let i = 0; i < n; i++) {
		sum += amp * vnoise2(x, y);
		norm += amp;
		amp *= pers;
		const r = rot2(x, y);
		x = r[0] * lac;
		y = r[1] * lac;
	}
	return sum / Math.max(norm, 1e-4);
}

export function ridged2(
	px: number,
	py: number,
	octaves = 5,
	pers = 0.5,
	lac = 2.0,
	sharp = 2.2,
): number {
	let amp = 0.5;
	let sum = 0;
	let norm = 0;
	let carry = 1;
	let x = px;
	let y = py;
	const n = Math.max(1, Math.min(8, octaves | 0));
	for (let i = 0; i < n; i++) {
		let v = 1 - Math.abs(vnoise2(x, y) * 2 - 1);
		v = Math.pow(Math.max(0, v), sharp);
		sum += amp * v * carry;
		carry = Math.max(0, Math.min(1, v * 1.4));
		norm += amp;
		amp *= pers;
		const r = rot2(x, y);
		x = r[0] * lac;
		y = r[1] * lac;
	}
	return sum / Math.max(norm, 1e-4);
}

export function domainWarp(
	px: number,
	py: number,
	scale: number,
	strength: number,
): [number, number] {
	const wx = fbm2(px * scale + 13.7, py * scale + 41.3, 4, 0.5, 2.0);
	const wy = fbm2(px * scale + 87.2, py * scale + 9.1, 4, 0.5, 2.0);
	return [px + (wx * 2 - 1) * strength, py + (wy * 2 - 1) * strength];
}

/** Half-extent of the authored board (matches mesh size / 2). Long scroll run. */
export const TERRAIN_HALF = 320;

/**
 * Full alpine noise is the surface. Macro only masks a peninsula + gentle
 * peak→ocean grade so we keep a central spine into a coastal V — without
 * turning the whole board into a smooth dome.
 */
export function sampleHeight(wx: number, wz: number, seed = 0): number {
	const half = TERRAIN_HALF;
	const ox = seed * 17.13;
	const oz = seed * 91.7;

	const z01 = clamp((wz / half + 1) * 0.5, 0, 1);

	const meander = (fbm2(wz * 0.014 + ox * 0.01, seed * 0.02 + 3.1, 4, 0.5, 2) - 0.5) * 14;
	const x = wx - meander;

	// Broad massif at the peak end → pointed V into the ocean.
	const halfWidth = lerp(118, 7, Math.pow(z01, 1.55));
	const edge = Math.abs(x) / Math.max(halfWidth, 1e-3);
	const land = 1 - smoothstep(0.84, 1.14, edge);
	if (land <= 0.001) return -0.04;

	// Soft edge only — interior stays full-strength mountain field.
	const edgeSoft = 1 - smoothstep(0.55, 1.08, edge);
	const along = lerp(1.15, 0.08, Math.pow(z01, 1.45));
	const spine = Math.exp(-(x * x) / (28 * 28));
	const peakBias = Math.pow(1 - z01, 1.15) * spine;

	// --- Alpine stack (warped FBM + ridged massif + fine detail) ---
	let nx = wx + ox;
	let nz = wz + oz;
	const warped = domainWarp(nx * 0.014, nz * 0.014, 0.95, 0.75);
	nx = warped[0] / 0.014;
	nz = warped[1] / 0.014;

	const mass = fbm2(nx * 0.007, nz * 0.007, 5, 0.52, 2.03);
	const mainRidges = ridged2(nx * 0.028, nz * 0.028, 6, 0.55, 2.05, 2.5);
	const spurRidges = ridged2(nx * 0.055, nz * 0.055, 5, 0.52, 2.1, 2.1);
	const scree = fbm2(nx * 0.13, nz * 0.13, 5, 0.5, 2.15);
	const grit = fbm2(nx * 0.28, nz * 0.28, 4, 0.48, 2.2);

	// Valleys carved between spurs (subtractive ridged).
	const valleys = ridged2(nx * 0.022 + 51.3, nz * 0.022 + 17.7, 4, 0.5, 2.0, 1.7);

	let relief =
		mass * 0.2 +
		mainRidges * (0.75 + spine * 0.45) +
		spurRidges * 0.55 +
		scree * 0.28 +
		grit * 0.16 -
		valleys * 0.3 * (0.25 + (1 - spine) * 0.75);

	// Lift the central crest + northern summit so the spine peaks at the top.
	relief += spine * 0.28 * (0.45 + mainRidges * 0.55);
	relief += peakBias * 0.35;

	// Compress spikes so local ridges stay visible instead of one tall tower.
	relief = Math.max(0, relief);
	relief = relief / (1 + relief * 0.4);

	let h = relief * along * edgeSoft * land;

	h *= 1 - smoothstep(0.8, 1.0, z01) * 0.97;
	h = Math.max(h, -0.02);
	return h;
}

export function isOcean(wx: number, wz: number, seed = 0) {
	return sampleHeight(wx, wz, seed) < 0.02;
}
