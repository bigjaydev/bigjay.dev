import * as THREE from "three";
import { GROUND, type GroundKind } from "./catalog";
import { cellIndex, gridSize, type Builds, type LotState } from "./garden";

function hash(n: number) {
	const x = Math.sin(n * 127.1) * 43758.5453;
	return x - Math.floor(x);
}

function noise2(x: number, y: number) {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const fx = x - ix;
	const fy = y - iy;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const a = hash(ix * 374761 + iy * 668265);
	const b = hash((ix + 1) * 374761 + iy * 668265);
	const c = hash(ix * 374761 + (iy + 1) * 668265);
	const d = hash((ix + 1) * 374761 + (iy + 1) * 668265);
	return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(x: number, y: number) {
	let v = 0;
	let a = 0.5;
	let f = 1;
	for (let i = 0; i < 4; i++) {
		v += a * noise2(x * f, y * f);
		a *= 0.5;
		f *= 2.05;
	}
	return v;
}

function hexToRgb(hex: string): [number, number, number] {
	const h = hex.replace("#", "");
	return [
		parseInt(h.slice(0, 2), 16),
		parseInt(h.slice(2, 4), 16),
		parseInt(h.slice(4, 6), 16),
	];
}

function shadeRgb(
	rgb: [number, number, number],
	n: number,
	sat = 1,
): [number, number, number] {
	return [
		Math.max(0, Math.min(255, rgb[0] * sat + n)),
		Math.max(0, Math.min(255, rgb[1] * sat + n * 0.9)),
		Math.max(0, Math.min(255, rgb[2] * sat + n * 0.7)),
	];
}

function sampleGround(
	kind: GroundKind,
	u: number,
	v: number,
): [number, number, number] {
	const base = hexToRgb(GROUND[kind].three);
	if (kind === "lawn") {
		const blades = fbm(u * 90, v * 90);
		const clumps = fbm(u * 18, v * 18);
		const n = (blades - 0.5) * 48 + (clumps - 0.5) * 28;
		const greenBias = clumps > 0.55 ? 12 : -6;
		return shadeRgb(
			[base[0] - 8, base[1] + greenBias, base[2] - 10],
			n,
			0.92 + blades * 0.18,
		);
	}
	if (kind === "path") {
		const n = (fbm(u * 40, v * 40) - 0.5) * 36;
		const crack = fbm(u * 12, v * 12);
		const dark = crack > 0.72 ? -22 : 0;
		return shadeRgb(base, n + dark, 1);
	}
	if (kind === "gravel") {
		const pebble = hash(Math.floor(u * 140) * 91 + Math.floor(v * 140) * 47);
		const n = (pebble - 0.5) * 55 + (fbm(u * 30, v * 30) - 0.5) * 18;
		return shadeRgb(base, n, 0.95 + pebble * 0.1);
	}
	if (kind === "mulch") {
		const n = (fbm(u * 55, v * 20) - 0.5) * 40;
		const chip = hash(Math.floor(u * 80) + Math.floor(v * 80) * 17);
		return shadeRgb(base, n + (chip > 0.85 ? 18 : -8), 1);
	}
	// soil
	const n = (fbm(u * 28, v * 28) - 0.5) * 32;
	return shadeRgb(base, n, 0.98);
}

/** Lot albedo baked from the paint grid — grass blades, gravel flecks, etc. */
export function makeLotTexture(
	grid: GroundKind[],
	lot: LotState,
	_builds: Builds,
): THREE.CanvasTexture {
	const { cols, rows } = gridSize(lot);
	const w = 640;
	const h = Math.max(64, Math.round(640 * (lot.d / lot.w)));
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d")!;
	const img = ctx.createImageData(w, h);
	const data = img.data;

	for (let py = 0; py < h; py++) {
		for (let px = 0; px < w; px++) {
			const u = px / w;
			const v = py / h;
			const col = Math.min(cols - 1, Math.floor(u * cols));
			const row = Math.min(rows - 1, Math.floor(v * rows));
			const kind = grid[cellIndex(col, row, cols)];
			const [r, g, b] = sampleGround(kind, u * lot.w, v * lot.d);
			const i = (py * w + px) * 4;
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
			data[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);

	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 8;
	tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
	tex.needsUpdate = true;
	return tex;
}

export function makeBarkTexture(): THREE.CanvasTexture {
	const s = 256;
	const canvas = document.createElement("canvas");
	canvas.width = s;
	canvas.height = s;
	const ctx = canvas.getContext("2d")!;
	const img = ctx.createImageData(s, s);
	for (let y = 0; y < s; y++) {
		for (let x = 0; x < s; x++) {
			const ridge = fbm(x * 0.08, y * 0.35);
			const n = (ridge - 0.5) * 50;
			const r = 78 + n;
			const g = 52 + n * 0.7;
			const b = 34 + n * 0.45;
			const i = (y * s + x) * 4;
			img.data[i] = r;
			img.data[i + 1] = g;
			img.data[i + 2] = b;
			img.data[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(1, 3);
	return tex;
}

export function makeStuccoTexture(): THREE.CanvasTexture {
	const s = 512;
	const canvas = document.createElement("canvas");
	canvas.width = s;
	canvas.height = s;
	const ctx = canvas.getContext("2d")!;
	const img = ctx.createImageData(s, s);
	for (let y = 0; y < s; y++) {
		for (let x = 0; x < s; x++) {
			const n = (fbm(x * 0.04, y * 0.04) - 0.5) * 22;
			const fine = (noise2(x * 0.3, y * 0.3) - 0.5) * 10;
			const i = (y * s + x) * 4;
			img.data[i] = 228 + n + fine;
			img.data[i + 1] = 220 + n + fine;
			img.data[i + 2] = 205 + n * 0.8 + fine;
			img.data[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(3, 2);
	return tex;
}

export function makeStoneTexture(): THREE.CanvasTexture {
	const s = 256;
	const canvas = document.createElement("canvas");
	canvas.width = s;
	canvas.height = s;
	const ctx = canvas.getContext("2d")!;
	const img = ctx.createImageData(s, s);
	for (let y = 0; y < s; y++) {
		for (let x = 0; x < s; x++) {
			const n = (fbm(x * 0.05, y * 0.05) - 0.5) * 40;
			const speck = hash(x * 19 + y * 47) > 0.92 ? 25 : 0;
			const i = (y * s + x) * 4;
			img.data[i] = 130 + n + speck;
			img.data[i + 1] = 128 + n + speck * 0.8;
			img.data[i + 2] = 118 + n * 0.9;
			img.data[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	return tex;
}

export function makeRoofTexture(): THREE.CanvasTexture {
	const s = 256;
	const canvas = document.createElement("canvas");
	canvas.width = s;
	canvas.height = s;
	const ctx = canvas.getContext("2d")!;
	ctx.fillStyle = "#5c3d2e";
	ctx.fillRect(0, 0, s, s);
	for (let y = 0; y < s; y += 8) {
		const offset = ((y / 8) % 2) * 10;
		for (let x = -10; x < s; x += 20) {
			const shade = 40 + ((x + y) % 17);
			ctx.fillStyle = `rgb(${70 + shade * 0.3},${45 + shade * 0.2},${32})`;
			ctx.fillRect(x + offset, y, 18, 7);
			ctx.strokeStyle = "rgba(30,18,12,0.35)";
			ctx.strokeRect(x + offset, y, 18, 7);
		}
	}
	const tex = new THREE.CanvasTexture(canvas);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(6, 4);
	return tex;
}

/** Shared static textures — created once. */
let shared: {
	bark: THREE.CanvasTexture;
	stucco: THREE.CanvasTexture;
	stone: THREE.CanvasTexture;
	roof: THREE.CanvasTexture;
} | null = null;

export function getSharedTextures() {
	if (!shared) {
		shared = {
			bark: makeBarkTexture(),
			stucco: makeStuccoTexture(),
			stone: makeStoneTexture(),
			roof: makeRoofTexture(),
		};
	}
	return shared;
}

export function displaceIcosahedron(radius: number, detail: number, seed: number) {
	const geo = new THREE.IcosahedronGeometry(radius, detail);
	const pos = geo.attributes.position;
	const v = new THREE.Vector3();
	for (let i = 0; i < pos.count; i++) {
		v.fromBufferAttribute(pos, i);
		const n = fbm(v.x * 2.2 + seed, v.z * 2.2 + seed * 1.3);
		const s = 0.78 + n * 0.45;
		v.multiplyScalar(s);
		// flatten top/bottom slightly for leaf-cloud look
		v.y *= 0.82;
		pos.setXYZ(i, v.x, v.y, v.z);
	}
	pos.needsUpdate = true;
	geo.computeVertexNormals();
	return geo;
}
