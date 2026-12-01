import { BufferGeometry, Color, Float32BufferAttribute } from "three";
import { TERRAIN_HALF, sampleHeight } from "./noise";

export type SurveyMark = {
	id: number;
	x: number;
	y: number;
	z: number;
	label: string;
};

export type TerrainBuild = {
	geometry: BufferGeometry;
	marks: SurveyMark[];
	size: number;
	heightScale: number;
	minH: number;
	maxH: number;
};

const DEEP = new Color("#1c1c22");
const ROCK = new Color("#4a4a54");
const LIT = new Color("#8a8a96");
const HIGH = new Color("#c4c4ce");
const SHORE = new Color("#221418");

export function buildTerrain(seed = 42, segments = 256): TerrainBuild {
	const size = TERRAIN_HALF * 2;
	const heightScale = 30;
	const geo = new BufferGeometry();
	const verts: number[] = [];
	const colors: number[] = [];
	const uvs: number[] = [];
	const heights: number[] = [];

	let minH = Infinity;
	let maxH = -Infinity;

	for (let iz = 0; iz <= segments; iz++) {
		for (let ix = 0; ix <= segments; ix++) {
			const u = ix / segments;
			const v = iz / segments;
			const x = (u - 0.5) * size;
			const z = (v - 0.5) * size;
			const h = sampleHeight(x, z, seed);
			heights.push(h);
			if (h < minH) minH = h;
			if (h > maxH) maxH = h;
			verts.push(x, Math.max(h, 0) * heightScale, z);
			uvs.push(u, v);
		}
	}

	const span = Math.max(1e-4, maxH - minH);
	const tmp = new Color();
	for (let i = 0; i < heights.length; i++) {
		const h = heights[i]!;
		const n = (h - minH) / span;
		if (h < 0.035) tmp.copy(SHORE);
		else if (n > 0.78) tmp.copy(HIGH).lerp(LIT, (1 - n) / 0.22);
		else if (n > 0.4) tmp.copy(LIT).lerp(ROCK, (0.78 - n) / 0.38);
		else tmp.copy(ROCK).lerp(DEEP, (0.4 - n) / 0.4);
		tmp.multiplyScalar(0.75 + Math.max(0, n) * 0.4);
		colors.push(tmp.r, tmp.g, tmp.b);
	}

	const indices: number[] = [];
	const stride = segments + 1;
	for (let iz = 0; iz < segments; iz++) {
		for (let ix = 0; ix < segments; ix++) {
			const a = iz * stride + ix;
			const b = a + 1;
			const c = a + stride;
			const d = c + 1;
			indices.push(a, c, b, b, c, d);
		}
	}

	geo.setAttribute("position", new Float32BufferAttribute(verts, 3));
	geo.setAttribute("color", new Float32BufferAttribute(colors, 3));
	geo.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	geo.setIndex(indices);
	geo.computeVertexNormals();

	const marks = pickSurveyMarks(heights, segments, size, heightScale, minH, maxH, seed);
	return { geometry: geo, marks, size, heightScale, minH, maxH };
}

function pickSurveyMarks(
	heights: number[],
	segments: number,
	size: number,
	heightScale: number,
	minH: number,
	maxH: number,
	seed: number,
): SurveyMark[] {
	const stride = segments + 1;
	const span = Math.max(1e-4, maxH - minH);
	const candidates: SurveyMark[] = [];
	const step = 6;
	let id = 0;
	for (let iz = step; iz < segments - step; iz += step) {
		for (let ix = step; ix < segments - step; ix += step) {
			const i = iz * stride + ix;
			const h = heights[i]!;
			const n = (h - minH) / span;
			if (n < 0.2 || h < 0.04) continue;
			const u = ix / segments;
			const x = (u - 0.5) * size;
			// Prefer the central spine (wider allowance near the peak end).
			if (Math.abs(x) > size * 0.16) continue;
			let localMax = true;
			for (let dz = -1; dz <= 1 && localMax; dz++) {
				for (let dx = -1; dx <= 1; dx++) {
					if (dx === 0 && dz === 0) continue;
					const j = (iz + dz) * stride + (ix + dx);
					if (heights[j]! > h + 0.0015) localMax = false;
				}
			}
			if (!localMax) continue;
			const v = iz / segments;
			candidates.push({
				id: id++,
				x,
				y: Math.max(h, 0) * heightScale + 0.4,
				z: (v - 0.5) * size,
				label: hashLabel(seed, id),
			});
		}
	}
	candidates.sort((a, b) => a.z - b.z);
	return candidates.slice(0, 48);
}

function hashLabel(seed: number, id: number) {
	const n = Math.imul(seed ^ id * 2654435761, 1597334677) >>> 0;
	const code = String.fromCharCode(65 + (n % 26));
	return `${code}-${(n % 900) + 100}`;
}
