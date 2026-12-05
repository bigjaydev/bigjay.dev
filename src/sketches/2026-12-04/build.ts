import {
	BufferGeometry,
	CanvasTexture,
	EquirectangularReflectionMapping,
	Float32BufferAttribute,
	NoColorSpace,
	RepeatWrapping,
	SRGBColorSpace,
} from "three";

export const L = 12.7;
export const D = 3.68;
export const FLOOR = 0.44;
export const CEIL = 3.16;
/** Living-room glass begins here. Corrugated shell is everything to the left. */
export const GLASS_X = -1.88;

const BAY_BAR = 0.064;
const backRun = L / 2 - 0.12 - GLASS_X;
const backPane = (backRun - BAY_BAR * 7) / 6;
/** Far edge of the two back bays nearest the bedroom. Outside this line the wall stays glass. */
export const BACK_SOLID_X = GLASS_X + backPane * 2 + BAY_BAR * 2;

export const PAPER = "#f4f3f0";

export function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number): number {
	let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number): number {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const a = hash2(x0, y0);
	const b = hash2(x0 + 1, y0);
	const c = hash2(x0, y0 + 1);
	const d = hash2(x0 + 1, y0 + 1);
	return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Gentle relief. Flat under the container so the cast shadow stays readable. */
export function groundHeight(x: number, z: number): number {
	const px = Math.abs(x) / 6.9;
	const pz = (z + 0.1) / 3.7;
	const pad = smoothstep(0.75, 1.5, Math.hypot(px, pz));
	const dune =
		Math.sin(x * 0.34 + 0.4) * Math.cos(z * 0.29 - 0.2) * 0.08 +
		Math.sin(x * 0.9 + z * 0.55) * 0.03;
	return Math.max(0, dune * pad);
}

/** Far side of an axis-aligned box along a ray from the origin. 0 if the ray misses. */
function rayBoxExit(dx: number, dz: number, x0: number, x1: number, z0: number, z1: number): number {
	let near = -Infinity;
	let far = Infinity;
	const slab = (d: number, min: number, max: number) => {
		if (Math.abs(d) < 1e-8) return 0 >= min && 0 <= max;
		let t0 = min / d;
		let t1 = max / d;
		if (t0 > t1) {
			const swap = t0;
			t0 = t1;
			t1 = swap;
		}
		near = Math.max(near, t0);
		far = Math.min(far, t1);
		return near <= far;
	};
	if (!slab(dx, x0, x1) || !slab(dz, z0, z1) || far < 0) return 0;
	return far;
}

export type Span = { x0: number; x1: number; z0: number; z1: number };

/** Extra rooms and the deck for the ground outline. Set while a patch is built. */
let extraSpans: Span[] = [];
let deckSpan: Span | null = null;

const FULL_DECK: Span = {
	x0: GLASS_X,
	x1: L / 2,
	z0: D / 2 - 0.08,
	z1: D / 2 + 2.52,
};

function useFootprints(spans: Span[], deck: Span | null) {
	extraSpans = spans;
	deckSpan = deck;
}

/** Distance from the origin to a margin around the house, its deck, and any added rooms. */
function apronDistance(angle: number, margin: number): number {
	const dx = Math.cos(angle);
	const dz = Math.sin(angle);
	let far = rayBoxExit(dx, dz, -L / 2 - margin, L / 2 + margin, -D / 2 - margin, D / 2 + margin);
	const boxes = deckSpan ? [deckSpan, ...extraSpans] : extraSpans;
	for (const box of boxes) {
		far = Math.max(
			far,
			rayBoxExit(dx, dz, box.x0 - margin, box.x1 + margin, box.z0 - margin, box.z1 + margin),
		);
	}
	return far;
}

/** Averages the box outline over nearby angles so the corners melt into a curve. */
function smoothedApron(angle: number, margin: number): number {
	let sum = 0;
	let weight = 0;
	const steps = 10;
	const spread = 0.95;
	for (let i = -steps; i <= steps; i++) {
		const u = i / steps;
		const w = Math.exp(-u * u * 1.35);
		sum += apronDistance(angle + u * spread, margin) * w;
		weight += w;
	}
	return sum / weight;
}

function rawShore(angle: number): number {
	return smoothedApron(angle, 0.26) + 0.14;
}

function smoothedShore(angle: number): number {
	let sum = 0;
	let weight = 0;
	const steps = 8;
	const spread = 0.42;
	for (let i = -steps; i <= steps; i++) {
		const u = i / steps;
		const w = Math.exp(-u * u * 1.6);
		sum += rawShore(angle + u * spread) * w;
		weight += w;
	}
	return sum / weight;
}

/** Irregular outward cusps. Flat stretches between them read as bites taken out of the edge. */
function erosionReach(angle: number): number {
	const gate = Math.sin(angle * 2.3 + 0.2) * 0.5 + 0.5;
	const mid = Math.sin(angle * 5.1 - 0.8);
	const odd = Math.sin(angle * 9.4 + 1.3);
	const fine = Math.sin(angle * 16.7 - 0.4);
	const lobe = Math.pow(Math.max(0, mid * 0.55 + odd * 0.45), 1.15);
	const grit = Math.max(0, fine);
	return 0.02 + lobe * (0.22 + gate * 0.4) + grit * 0.06;
}

function shoreRadius(angle: number): number {
	return (smoothedShore(angle) + erosionReach(angle)) * 1.1;
}

type TendrilSpec = {
	angle: number;
	length: number;
	width: number;
	f1: number;
	a1: number;
	p1: number;
	f2: number;
	a2: number;
	p2: number;
	rocks: boolean;
};

/** Short arms of mixed length. Two waves keep each path from turning into a regular S. */
const TENDRILS: readonly TendrilSpec[] = [
	{ angle: 6.12, length: 0.84, width: 0.26, f1: 1.15, a1: 0.18, p1: 0.5, f2: 2.7, a2: 0.07, p2: 1.4, rocks: false },
	{ angle: 0.22, length: 0.72, width: 0.28, f1: 1.3, a1: 0.16, p1: 0.2, f2: 2.5, a2: 0.08, p2: 1.1, rocks: false },
	{ angle: 0.58, length: 1.45, width: 0.38, f1: 1.25, a1: 0.32, p1: 0.4, f2: 2.6, a2: 0.14, p2: 1.3, rocks: true },
	{ angle: 0.82, length: 0.58, width: 0.24, f1: 1.45, a1: 0.12, p1: 1.1, f2: 2.4, a2: 0.06, p2: 0.3, rocks: false },
	{ angle: 1.05, length: 0.95, width: 0.3, f1: 1.1, a1: 0.22, p1: 1.8, f2: 2.9, a2: 0.1, p2: 0.6, rocks: false },
	{ angle: 1.48, length: 1.15, width: 0.32, f1: 1.05, a1: 0.26, p1: 2.2, f2: 3.1, a2: 0.1, p2: 0.4, rocks: true },
	{ angle: 1.76, length: 0.78, width: 0.27, f1: 1.3, a1: 0.2, p1: 0.35, f2: 2.55, a2: 0.09, p2: 1.7, rocks: true },
	{ angle: 2.02, length: 0.68, width: 0.26, f1: 1.4, a1: 0.14, p1: 0.9, f2: 2.7, a2: 0.07, p2: 1.8, rocks: false },
	{ angle: 2.42, length: 1.55, width: 0.36, f1: 1.5, a1: 0.34, p1: 0.7, f2: 2.35, a2: 0.14, p2: 2.1, rocks: true },
	{ angle: 2.68, length: 0.7, width: 0.25, f1: 1.2, a1: 0.15, p1: 2.1, f2: 3.15, a2: 0.07, p2: 0.9, rocks: false },
	{ angle: 2.95, length: 0.88, width: 0.28, f1: 1.2, a1: 0.2, p1: 1.4, f2: 3.2, a2: 0.08, p2: 0.3, rocks: false },
	{ angle: 3.38, length: 1.22, width: 0.3, f1: 1.15, a1: 0.28, p1: 1.5, f2: 3.4, a2: 0.1, p2: 0.8, rocks: false },
	{ angle: 3.66, length: 0.92, width: 0.29, f1: 1.35, a1: 0.22, p1: 0.85, f2: 2.6, a2: 0.1, p2: 1.9, rocks: true },
	{ angle: 3.92, length: 0.62, width: 0.24, f1: 1.35, a1: 0.12, p1: 2.4, f2: 2.8, a2: 0.06, p2: 1.2, rocks: false },
	{ angle: 4.38, length: 1.35, width: 0.34, f1: 1.4, a1: 0.3, p1: 0.15, f2: 2.85, a2: 0.12, p2: 1.6, rocks: true },
	{ angle: 4.66, length: 0.64, width: 0.23, f1: 1.5, a1: 0.13, p1: 1.6, f2: 2.9, a2: 0.06, p2: 0.4, rocks: false },
	{ angle: 4.95, length: 0.82, width: 0.26, f1: 1.1, a1: 0.18, p1: 0.6, f2: 3.0, a2: 0.08, p2: 2.2, rocks: false },
	{ angle: 5.2, length: 1.05, width: 0.3, f1: 1.25, a1: 0.24, p1: 1.2, f2: 2.75, a2: 0.1, p2: 0.7, rocks: true },
	{ angle: 5.45, length: 1.08, width: 0.28, f1: 1.2, a1: 0.22, p1: 2.5, f2: 3.05, a2: 0.09, p2: 0.55, rocks: true },
	{ angle: 5.88, length: 0.76, width: 0.25, f1: 1.4, a1: 0.17, p1: 0.45, f2: 2.65, a2: 0.08, p2: 1.5, rocks: false },
];

type TendrilSample = { x: number; z: number; half: number };

function sampleTendril(spec: TendrilSpec, t: number): TendrilSample {
	const root = spec.width * 2.5;
	const start = shoreRadius(spec.angle) - root * 0.7;
	const along = t * spec.length;
	const grow = smoothstep(0.16, 0.5, t);
	const sway =
		(Math.sin(t * spec.f1 * Math.PI + spec.p1) * spec.a1 +
			Math.sin(t * spec.f2 * Math.PI + spec.p2) * spec.a2) *
		grow;
	const x = Math.cos(spec.angle) * (start + along) - Math.sin(spec.angle) * sway;
	const z = Math.sin(spec.angle) * (start + along) + Math.cos(spec.angle) * sway;
	const body = spec.width * (1 - t);
	const flare = root * (1 - smoothstep(0.12, 0.92, t));
	const pulse = 0.94 + 0.06 * Math.sin(t * 8.4 + spec.p1);
	const half = Math.max(0.016, (body * 0.55 + flare) * pulse);
	return { x, z, half };
}

let tendrilCache: TendrilSample[][] | null = null;

function tendrilPaths(): TendrilSample[][] {
	if (tendrilCache) return tendrilCache;
	tendrilCache = TENDRILS.map((spec) => {
		const steps = 48;
		const samples: TendrilSample[] = [];
		for (let i = 0; i <= steps; i++) samples.push(sampleTendril(spec, i / steps));
		return samples;
	});
	return tendrilCache;
}

function appendTendrils(positions: number[], uvs: number[], edges: number[], indices: number[]) {
	const facesUp = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number) =>
		(bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0;
	const pushTri = (a: number, b: number, c: number) => {
		const ax = positions[a * 3];
		const az = positions[a * 3 + 2];
		const bx = positions[b * 3];
		const bz = positions[b * 3 + 2];
		const cx = positions[c * 3];
		const cz = positions[c * 3 + 2];
		if (facesUp(ax, az, bx, bz, cx, cz)) indices.push(a, b, c);
		else indices.push(a, c, b);
	};

	for (const path of tendrilPaths()) {
		const base = positions.length / 3;
		for (let i = 0; i < path.length; i++) {
			const prev = path[Math.max(0, i - 1)];
			const next = path[Math.min(path.length - 1, i + 1)];
			let tx = next.x - prev.x;
			let tz = next.z - prev.z;
			const len = Math.hypot(tx, tz) || 1;
			tx /= len;
			tz /= len;
			const lx = -tz;
			const lz = tx;
			const sample = path[i];
			const t = i / Math.max(1, path.length - 1);
			const tip = t * t;
			const xL = sample.x + lx * sample.half;
			const zL = sample.z + lz * sample.half;
			const xR = sample.x - lx * sample.half;
			const zR = sample.z - lz * sample.half;
			const yL = groundHeight(xL, zL) + 0.004;
			const yC = groundHeight(sample.x, sample.z) + 0.004;
			const yR = groundHeight(xR, zR) + 0.004;
			positions.push(xL, yL, zL, sample.x, yC, sample.z, xR, yR, zR);
			uvs.push(xL * 0.85, zL * 0.85, sample.x * 0.85, sample.z * 0.85, xR * 0.85, zR * 0.85);
			edges.push(1, tip, 1);
		}
		for (let i = 0; i < path.length - 1; i++) {
			const l0 = base + i * 3;
			const c0 = l0 + 1;
			const r0 = l0 + 2;
			const l1 = l0 + 3;
			const c1 = l0 + 4;
			const r1 = l0 + 5;
			pushTri(l0, c0, l1);
			pushTri(l1, c0, c1);
			pushTri(c0, r0, c1);
			pushTri(c1, r0, r1);
		}
	}
}

const EDGE_BLEND = 0.32;

/** Irregular patch of ground. The outer few centimetres ease into the white. */
export function createGround(spans: Span[] = [], deck: Span | null = FULL_DECK): BufferGeometry {
	useFootprints(spans, deck);
	const segments = 240;
	const rings = 18;
	const positions: number[] = [0, groundHeight(0, 0), 0];
	const uvs: number[] = [0, 0];
	const edges: number[] = [0];
	const indices: number[] = [];

	for (let ring = 1; ring <= rings; ring++) {
		const t = ring / rings;
		for (let seg = 0; seg < segments; seg++) {
			const angle = (seg / segments) * Math.PI * 2;
			const radius = shoreRadius(angle) * t;
			const x = Math.cos(angle) * radius;
			const z = Math.sin(angle) * radius;
			const inland = shoreRadius(angle) - radius;
			positions.push(x, groundHeight(x, z), z);
			uvs.push(x * 0.85, z * 0.85);
			edges.push(1 - Math.min(1, Math.max(0, inland / EDGE_BLEND)));
		}
	}

	for (let seg = 0; seg < segments; seg++) {
		const next = (seg + 1) % segments;
		indices.push(0, 1 + next, 1 + seg);
	}
	for (let ring = 1; ring < rings; ring++) {
		const inner = 1 + (ring - 1) * segments;
		const outer = 1 + ring * segments;
		for (let seg = 0; seg < segments; seg++) {
			const next = (seg + 1) % segments;
			indices.push(inner + seg, outer + next, outer + seg);
			indices.push(inner + seg, inner + next, outer + next);
		}
	}

	appendTendrils(positions, uvs, edges, indices);

	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setAttribute("aEdge", new Float32BufferAttribute(edges, 1));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	return geo;
}

export type WoodMaps = { map: CanvasTexture; bump: CanvasTexture };

function finishTexture(canvas: HTMLCanvasElement, colorSpace: CanvasTexture["colorSpace"]): CanvasTexture {
	const tex = new CanvasTexture(canvas);
	tex.colorSpace = colorSpace;
	tex.wrapS = RepeatWrapping;
	tex.wrapT = RepeatWrapping;
	tex.anisotropy = 8;
	return tex;
}

/** Oak boards: growth rings, pores, and the short pale rays that make the grain read. */
export function makeWoodMap(vertical: boolean, seed: number): WoodMaps {
	const size = 1024;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("wood texture");
	const image = ctx.createImageData(size, size);
	const data = image.data;
	const bump = new Uint8ClampedArray(size * size);
	const plankPx = vertical ? 210 : 186;

	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const along = vertical ? y : x;
			const across = vertical ? x : y;
			const plank = Math.floor(across / plankPx);
			const within = (across % plankPx) / plankPx;
			const tone = hash2(plank + seed * 17, seed * 3);
			const drift = valueNoise(along * 0.004, plank * 1.7 + seed) * 14;
			const ring =
				along * 0.055 +
				Math.sin(across * 0.012 + plank) * 3.2 +
				drift +
				valueNoise(along * 0.02, plank * 0.4 + seed) * 4;
			const band = Math.abs(Math.sin(ring + tone * 8));
			const line = band < 0.16 ? 0.93 : 0.98 + band * 0.015;
			const pore =
				hash2(Math.floor(along * 0.7) + plank * 13, Math.floor(across * 0.45) + seed) > 0.988
					? 0.92
					: 1;
			const rayCell = hash2(Math.floor(along / 22) + plank * 5, Math.floor(across / 3) + seed);
			const raySpan = (along % 22) / 22;
			const ray = rayCell > 0.92 && raySpan > 0.2 && raySpan < 0.72 ? 1.04 : 1;
			const mineral = 0.98 + valueNoise(along * 0.008, across * 0.01 + seed) * 0.04;
			const seam = within < 0.012 || within > 0.992;
			const shade = (seam ? 0.86 : line) * pore * ray * mineral;

			const i = (y * size + x) * 4;
			data[i] = Math.max(0, Math.min(255, (226 + tone * 8) * shade));
			data[i + 1] = Math.max(0, Math.min(255, (198 + tone * 6) * shade));
			data[i + 2] = Math.max(0, Math.min(255, (164 + tone * 5) * shade));
			data[i + 3] = 255;
			bump[y * size + x] = Math.max(0, Math.min(255, 128 + (shade - 0.96) * 70));
		}
	}

	ctx.putImageData(image, 0, 0);
	const bumpCanvas = document.createElement("canvas");
	bumpCanvas.width = size;
	bumpCanvas.height = size;
	const bumpCtx = bumpCanvas.getContext("2d");
	if (!bumpCtx) throw new Error("wood bump");
	const bumpImage = bumpCtx.createImageData(size, size);
	for (let i = 0; i < bump.length; i++) {
		const v = bump[i] ?? 128;
		bumpImage.data[i * 4] = v;
		bumpImage.data[i * 4 + 1] = v;
		bumpImage.data[i * 4 + 2] = v;
		bumpImage.data[i * 4 + 3] = 255;
	}
	bumpCtx.putImageData(bumpImage, 0, 0);

	return {
		map: finishTexture(canvas, SRGBColorSpace),
		bump: finishTexture(bumpCanvas, NoColorSpace),
	};
}

function tileNoise(x: number, y: number, period: number): number {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const sx = fx * fx * (3 - 2 * fx);
	const sy = fy * fy * (3 - 2 * fy);
	const wrap = (v: number) => ((v % period) + period) % period;
	const h = (ix: number, iy: number) => hash2(wrap(ix), wrap(iy));
	const a = h(x0, y0);
	const b = h(x0 + 1, y0);
	const c = h(x0, y0 + 1);
	const d = h(x0 + 1, y0 + 1);
	return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Fine pale sand. The grain stays small so the patch reads as a beach, not gravel. */
export function makeSandMaps(): WoodMaps {
	const size = 1024;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("sand texture");
	const image = ctx.createImageData(size, size);
	const data = image.data;
	const period = 8;

	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = (x / size) * period;
			const v = (y / size) * period;
			const n =
				tileNoise(u * 2.4, v * 2.4, period * 2) * 0.45 +
				tileNoise(u * 7, v * 7, period * 6) * 0.35 +
				tileNoise(u * 16, v * 16, period * 14) * 0.2;
			const speck = hash2(x, y) > 0.972 ? -16 : hash2(x + 9, y + 4) > 0.988 ? 10 : 0;
			const r = 234 + n * 12 + speck * 0.3;
			const g = 224 + n * 10 + speck * 0.22;
			const b = 208 + n * 8 + speck * 0.12;
			const i = (y * size + x) * 4;
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
			data[i + 3] = 255;
		}
	}
	ctx.putImageData(image, 0, 0);

	const painted = ctx.getImageData(0, 0, size, size);
	const bumpCanvas = document.createElement("canvas");
	bumpCanvas.width = size;
	bumpCanvas.height = size;
	const bumpCtx = bumpCanvas.getContext("2d");
	if (!bumpCtx) throw new Error("sand bump");
	const bumpImage = bumpCtx.createImageData(size, size);
	for (let i = 0; i < size * size; i++) {
		const r = painted.data[i * 4] ?? 0;
		const g = painted.data[i * 4 + 1] ?? 0;
		const b = painted.data[i * 4 + 2] ?? 0;
		const lum = r * 0.3 + g * 0.5 + b * 0.2;
		const h = Math.max(0, Math.min(255, 128 + (lum - 234) * 2.4));
		bumpImage.data[i * 4] = h;
		bumpImage.data[i * 4 + 1] = h;
		bumpImage.data[i * 4 + 2] = h;
		bumpImage.data[i * 4 + 3] = 255;
	}
	bumpCtx.putImageData(bumpImage, 0, 0);

	return {
		map: finishTexture(canvas, SRGBColorSpace),
		bump: finishTexture(bumpCanvas, NoColorSpace),
	};
}

export type RubbleStone = {
	position: [number, number, number];
	rotation: [number, number, number];
	scale: [number, number, number];
};

function onSand(x: number, z: number): boolean {
	const inHouse = Math.abs(x) < L / 2 + 0.28 && Math.abs(z) < D / 2 + 0.22;
	const onDeck = x > GLASS_X - 0.2 && x < L / 2 + 0.28 && z > D / 2 - 0.08 && z < D / 2 + 2.7;
	if (inHouse || onDeck) return false;
	const angle = Math.atan2(z, x);
	if (Math.hypot(x, z) < shoreRadius(angle) - 0.06) return true;
	for (const path of tendrilPaths()) {
		for (const sample of path) {
			const dx = x - sample.x;
			const dz = z - sample.z;
			const reach = sample.half + 0.04;
			if (dx * dx + dz * dz < reach * reach) return true;
		}
	}
	return false;
}

/** Icosahedron corners plus the one-subdivision edge midpoints, all on the unit sphere. */
const ROCK_VERTS: ReadonlyArray<readonly [number, number, number]> = (() => {
	const t = (1 + Math.sqrt(5)) / 2;
	const raw: Array<[number, number, number]> = [
		[-1, t, 0],
		[1, t, 0],
		[-1, -t, 0],
		[1, -t, 0],
		[0, -1, t],
		[0, 1, t],
		[0, -1, -t],
		[0, 1, -t],
		[t, 0, -1],
		[t, 0, 1],
		[-t, 0, -1],
		[-t, 0, 1],
	];
	const base = raw.map(([x, y, z]) => {
		const len = Math.hypot(x, y, z);
		return [x / len, y / len, z / len] as [number, number, number];
	});
	const indices = [
		0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1,
		8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
	];
	const seen = new Set<string>();
	const verts: Array<[number, number, number]> = [...base];
	for (let i = 0; i < indices.length; i += 3) {
		for (let e = 0; e < 3; e++) {
			const i0 = indices[i + e];
			const i1 = indices[i + ((e + 1) % 3)];
			const key = i0 < i1 ? `${i0}-${i1}` : `${i1}-${i0}`;
			if (seen.has(key)) continue;
			seen.add(key);
			const a = base[i0];
			const b = base[i1];
			const mx = a[0] + b[0];
			const my = a[1] + b[1];
			const mz = a[2] + b[2];
			const len = Math.hypot(mx, my, mz);
			verts.push([mx / len, my / len, mz / len]);
		}
	}
	return verts;
})();

/** How much sand is actually visible here. The outer rim and tendril edges fade to the white. */
function sandCover(x: number, z: number): number {
	const inland = shoreRadius(Math.atan2(z, x)) - Math.hypot(x, z);
	let cover = inland >= EDGE_BLEND ? 1 : inland <= 0 ? 0 : inland / EDGE_BLEND;
	if (cover >= 1) return 1;
	for (const path of tendrilPaths()) {
		const steps = path.length - 1;
		for (let i = 0; i < path.length; i++) {
			const sample = path[i];
			const dx = x - sample.x;
			const dz = z - sample.z;
			const dist2 = dx * dx + dz * dz;
			if (dist2 >= sample.half * sample.half) continue;
			const across = Math.sqrt(dist2) / Math.max(sample.half, 1e-4);
			const tip = i / steps;
			const fade = across + (1 - across) * tip * tip;
			cover = Math.max(cover, 1 - fade);
			if (cover >= 0.98) return 1;
		}
	}
	return cover;
}

/** Height of the surface a stone can rest on, including where the sand has faded away. */
function visualGround(x: number, z: number): number {
	const cover = sandCover(x, z);
	const sand = groundHeight(x, z);
	return sand * cover + -0.006 * (1 - cover);
}

/** Center height that puts every vertex on or above the visible ground. */
function seatStone(
	x: number,
	z: number,
	sx: number,
	sy: number,
	sz: number,
	rx: number,
	ry: number,
	rz: number,
) {
	const a = Math.cos(rx);
	const b = Math.sin(rx);
	const c = Math.cos(ry);
	const d = Math.sin(ry);
	const e = Math.cos(rz);
	const f = Math.sin(rz);
	const m00 = c * e;
	const m01 = -c * f;
	const m02 = d;
	const m10 = a * f + b * e * d;
	const m11 = a * e - b * f * d;
	const m12 = -b * c;
	const m20 = b * f - a * e * d;
	const m21 = b * e + a * f * d;
	const m22 = a * c;
	let lift = -Infinity;
	for (const [vx0, vy0, vz0] of ROCK_VERTS) {
		const vx = sx * vx0;
		const vy = sy * vy0;
		const vz = sz * vz0;
		const py = m10 * vx + m11 * vy + m12 * vz;
		const ox = m00 * vx + m01 * vy + m02 * vz;
		const oz = m20 * vx + m21 * vy + m22 * vz;
		lift = Math.max(lift, visualGround(x + ox, z + oz) - py);
	}
	return lift;
}

function pushStone(
	stones: RubbleStone[],
	x: number,
	z: number,
	size: number,
	rand: () => number,
) {
	const sx = size * (0.7 + rand() * 0.65);
	const sy = size * (0.55 + rand() * 0.45);
	const sz = size * (0.65 + rand() * 0.7);
	const rx = (rand() - 0.5) * 0.6;
	const ry = rand() * Math.PI * 2;
	const rz = (rand() - 0.5) * 0.6;
	stones.push({
		position: [x, seatStone(x, z, sx, sy, sz, rx, ry, rz) - 0.01 - Math.min(sx, sy, sz) * 0.16, z],
		rotation: [rx, ry, rz],
		scale: [sx, sy, sz],
	});
}

/** Hard little rocks in a few larger piles, plus a scatter in the shadow under the house. */
export function scatterRubble(spans: Span[] = [], deck: Span | null = FULL_DECK): RubbleStone[] {
	useFootprints(spans, deck);
	const rand = mulberry32(41);
	const stones: RubbleStone[] = [];

	const dropPile = (cx: number, cz: number, spread: number, count: number, big: number) => {
		for (let i = 0; i < count; i++) {
			const x = cx + (rand() - 0.5) * spread;
			const z = cz + (rand() - 0.5) * spread * 0.8;
			if (!onSand(x, z) || extraSpans.some((box) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1))
				continue;
			const size = i < 2 ? big * (0.65 + rand() * 0.45) : 0.03 + rand() ** 2 * big;
			pushStone(stones, x, z, size, rand);
		}
	};

	dropPile((GLASS_X + L / 2) / 2, D / 2 + 2.52 + 0.32, 1.15, 16, 0.28);

	for (let pile = 0; pile < 7; pile++) {
		const angle = rand() * Math.PI * 2;
		const edge = shoreRadius(angle);
		const inner = apronDistance(angle, 0.5);
		const radius = inner + rand() * Math.max(0.25, edge - inner - 0.25);
		dropPile(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.85 + rand() * 0.7, 9 + Math.floor(rand() * 8), 0.22 + rand() * 0.1);
	}

	tendrilPaths().forEach((path, index) => {
		if (!TENDRILS[index]?.rocks) return;
		const mid = path[Math.floor(path.length * 0.46)];
		const far = path[Math.floor(path.length * 0.72)];
		if (mid) dropPile(mid.x, mid.z, Math.min(0.32, mid.half * 1.5), 5, 0.09);
		if (far && far.half > 0.1) dropPile(far.x, far.z, 0.22, 4, 0.06);
	});

	for (let i = 0; i < 28; i++) {
		const x = (rand() - 0.5) * (L - 1.1);
		const z = (rand() - 0.5) * (D - 0.7);
		const size = 0.025 + rand() ** 2 * 0.09;
		pushStone(stones, x, z, size, rand);
	}

	return stones;
}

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

/** Long ridge behind the house. The foot stays low so it can fade into the white ground. */
export function createRidge(): BufferGeometry {
	const cols = 160;
	const rows = 96;
	const x0 = -32;
	const x1 = 32;
	const zNear = -18;
	const zFar = -54;
	const positions: number[] = [];
	const uvs: number[] = [];
	const indices: number[] = [];

	const heightAt = (x: number, z: number) => {
		const depth = (zNear - z) / (zNear - zFar);
		const along = x / 22;
		const spine = Math.exp(-along * along * 0.38);
		const rise = Math.exp(-((depth - 0.46) ** 2) / 0.085);
		const crest = Math.pow(rise, 0.5);
		const roll = 0.86 + 0.14 * Math.cos(along * 1.7 + 0.6);
		const grain =
			(valueNoise(x * 0.16 + 2.2, z * 0.14) - 0.5) * 1.25 +
			(valueNoise(x * 0.42 - 1.4, z * 0.36 + 6) - 0.5) * 0.48 +
			(valueNoise(x * 0.95 + 4, z * 0.8 - 2) - 0.5) * 0.18;
		let h = (crest * roll * 8.4 + grain * (0.45 + crest)) * spine;
		h *= smoothstep(0, 0.28, depth);
		h *= smoothstep(1, 0.78, depth);
		return Math.max(0, h);
	};

	for (let iz = 0; iz <= rows; iz++) {
		const z = zFar + ((zNear - zFar) * iz) / rows;
		for (let ix = 0; ix <= cols; ix++) {
			const x = x0 + ((x1 - x0) * ix) / cols;
			positions.push(x, heightAt(x, z), z);
			uvs.push(x * 0.14, z * 0.14);
		}
	}

	const stride = cols + 1;
	for (let iz = 0; iz < rows; iz++) {
		for (let ix = 0; ix < cols; ix++) {
			const a = ix + iz * stride;
			const b = a + 1;
			const c = a + stride;
			const d = c + 1;
			indices.push(a, c, b, b, c, d);
		}
	}

	const geo = new BufferGeometry();
	geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(indices);
	geo.computeVertexNormals();
	return geo;
}

export function makeRidgeBump(): CanvasTexture {
	const size = 256;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const g = canvas.getContext("2d");
	if (!g) throw new Error("ridge bump");
	const image = g.createImageData(size, size);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const n =
				valueNoise(x * 0.08, y * 0.08) * 0.55 +
				valueNoise(x * 0.22 + 4, y * 0.22) * 0.3 +
				valueNoise(x * 0.55 - 2, y * 0.55) * 0.15;
			const shade = Math.max(0, Math.min(255, Math.round(n * 255)));
			const i = (y * size + x) * 4;
			image.data[i] = shade;
			image.data[i + 1] = shade;
			image.data[i + 2] = shade;
			image.data[i + 3] = 255;
		}
	}
	g.putImageData(image, 0, 0);
	const tex = new CanvasTexture(canvas);
	tex.wrapS = RepeatWrapping;
	tex.wrapT = RepeatWrapping;
	tex.colorSpace = NoColorSpace;
	return tex;
}

export function makeSkyMap(): CanvasTexture {
	const canvas = document.createElement("canvas");
	canvas.width = 1024;
	canvas.height = 512;
	const g = canvas.getContext("2d");
	if (!g) throw new Error("sky texture");
	const sky = g.createLinearGradient(0, 0, 0, 512);
	sky.addColorStop(0, "#f7f6f3");
	sky.addColorStop(0.38, "#f3f0ea");
	sky.addColorStop(0.5, "#e7ddd2");
	sky.addColorStop(1, "#cbbfae");
	g.fillStyle = sky;
	g.fillRect(0, 0, 1024, 512);
	const sun = g.createRadialGradient(680, 150, 8, 680, 150, 160);
	sun.addColorStop(0, "rgba(255, 252, 246, 0.9)");
	sun.addColorStop(1, "rgba(255, 252, 246, 0)");
	g.fillStyle = sun;
	g.beginPath();
	g.arc(680, 150, 160, 0, Math.PI * 2);
	g.fill();
	const tex = new CanvasTexture(canvas);
	tex.colorSpace = SRGBColorSpace;
	tex.mapping = EquirectangularReflectionMapping;
	return tex;
}

export type Rib = { position: [number, number, number]; scale: [number, number, number] };

const BED_WIN = { x: -4.15, w: 1.7, y: 1.72, h: 1.18 };
const END_WIN = { z: 0.42, w: 1.2, y: 1.78, h: 1.22 };

export const WINDOWS = { bed: BED_WIN, end: END_WIN };

export function corrugationRibs(): Rib[] {
	const ribs: Rib[] = [];
	const y0 = 0.34;
	const y1 = 3.12;
	const fullH = y1 - y0;
	const yMid = (y0 + y1) / 2;

	const push = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
		if (sy < 0.06 || sx < 0.01 || sz < 0.01) return;
		ribs.push({ position: [x, y, z], scale: [sx, sy, sz] });
	};

	const splitY = (x: number, z: number, sx: number, sz: number, winY: number, winH: number) => {
		const bottom = winY - winH / 2;
		const top = winY + winH / 2;
		push(x, (y0 + bottom) / 2, z, sx, bottom - y0, sz);
		push(x, (top + y1) / 2, z, sx, y1 - top, sz);
	};

	for (let x = -L / 2 + 0.22; x <= BACK_SOLID_X - 0.08; x += 0.16) {
		push(x, yMid, -D / 2 - 0.05, 0.046, fullH, 0.04);
	}

	for (let x = -L / 2 + 0.22; x <= GLASS_X - 0.12; x += 0.16) {
		const z = D / 2 + 0.05;
		if (Math.abs(x - BED_WIN.x) < BED_WIN.w / 2 + 0.02) splitY(x, z, 0.046, 0.04, BED_WIN.y, BED_WIN.h);
		else push(x, yMid, z, 0.046, fullH, 0.04);
	}

	for (let z = -D / 2 + 0.22; z <= D / 2 - 0.22; z += 0.16) {
		const x = -L / 2 - 0.05;
		if (Math.abs(z - END_WIN.z) < END_WIN.w / 2 + 0.02) splitY(x, z, 0.04, 0.046, END_WIN.y, END_WIN.h);
		else push(x, yMid, z, 0.04, fullH, 0.046);
	}

	return ribs;
}
