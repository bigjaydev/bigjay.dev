/** CPU twin of the Procedural Terrains noise stack (value noise, fractals, modifiers). */

export type Blend = "add" | "subtract" | "multiply" | "max" | "min" | "replace" | "carve";

export type Mask = {
	type: "height" | "noise" | "slope";
	invert?: boolean;
	min?: number;
	max?: number;
	falloff?: number;
	scale?: number;
	threshold?: number;
	softness?: number;
};

export type LayerType =
	| "fbm"
	| "ridged"
	| "billow"
	| "white"
	| "voronoi"
	| "crater"
	| "dune"
	| "flow"
	| "domainWarp"
	| "terrace";

export type Layer = {
	name: string;
	enabled: boolean;
	type: LayerType;
	blend: Blend;
	strength: number;
	seedOffset: number;
	params: Record<string, number>;
	masks?: Mask[];
};

export type Stack = {
	layers: Layer[];
	normalize: boolean;
	outputMin: number;
	outputMax: number;
};

export type FieldSpec = {
	key: string;
	label: string;
	min: number;
	max: number;
	step: number;
	integer?: boolean;
};

const FRACTAL: FieldSpec[] = [
	{ key: "scale", label: "Scale", min: 0.1, max: 12, step: 0.05 },
	{ key: "octaves", label: "Octaves", min: 1, max: 6, step: 1, integer: true },
	{ key: "persistence", label: "Persistence", min: 0.2, max: 0.8, step: 0.01 },
	{ key: "lacunarity", label: "Lacunarity", min: 1.5, max: 3.2, step: 0.01 },
	{ key: "erosion", label: "Erosion", min: 0, max: 1, step: 0.01 },
	{ key: "warp", label: "Self warp", min: 0, max: 1.2, step: 0.01 },
];

export const FIELDS: Record<LayerType, FieldSpec[]> = {
	fbm: FRACTAL,
	billow: FRACTAL,
	ridged: [
		...FRACTAL,
		{ key: "sharpness", label: "Sharpness", min: 0.5, max: 4, step: 0.05 },
	],
	white: [
		{ key: "scale", label: "Scale", min: 0.5, max: 20, step: 0.1 },
		{ key: "smoothing", label: "Smoothing", min: 0, max: 1, step: 0.01 },
	],
	voronoi: [
		{ key: "scale", label: "Scale", min: 0.2, max: 8, step: 0.05 },
		{ key: "jitter", label: "Jitter", min: 0, max: 1, step: 0.01 },
		{ key: "outputMode", label: "Output", min: 0, max: 3, step: 1, integer: true },
	],
	crater: [
		{ key: "scale", label: "Scale", min: 0.2, max: 8, step: 0.05 },
		{ key: "density", label: "Density", min: 0, max: 1, step: 0.01 },
		{ key: "depth", label: "Depth", min: 0, max: 1.5, step: 0.01 },
		{ key: "rim", label: "Rim", min: 0, max: 1, step: 0.01 },
		{ key: "rimWidth", label: "Rim width", min: 0.05, max: 1, step: 0.01 },
	],
	dune: [
		{ key: "scale", label: "Scale", min: 0.2, max: 6, step: 0.05 },
		{ key: "windDir", label: "Wind", min: 0, max: 6.28, step: 0.01 },
		{ key: "sharpness", label: "Sharpness", min: 0.3, max: 4, step: 0.05 },
		{ key: "rippleScale", label: "Ripples", min: 0.5, max: 12, step: 0.1 },
		{ key: "rippleStrength", label: "Ripple amount", min: 0, max: 0.6, step: 0.01 },
	],
	flow: [
		{ key: "scale", label: "Scale", min: 0.2, max: 6, step: 0.05 },
		{ key: "flowDir", label: "Direction", min: 0, max: 6.28, step: 0.01 },
		{ key: "width", label: "Width", min: 0.02, max: 1.5, step: 0.01 },
		{ key: "meander", label: "Meander", min: 0, max: 4, step: 0.05 },
		{ key: "meanderScale", label: "Meander scale", min: 0.05, max: 3, step: 0.05 },
	],
	domainWarp: [
		{ key: "scale", label: "Warp scale", min: 0.1, max: 8, step: 0.05 },
		{ key: "octaves", label: "Octaves", min: 1, max: 6, step: 1, integer: true },
	],
	terrace: [
		{ key: "count", label: "Steps", min: 2, max: 24, step: 1, integer: true },
		{ key: "smoothness", label: "Smoothness", min: 0.02, max: 1, step: 0.01 },
	],
};

export const MODIFIER: ReadonlySet<LayerType> = new Set(["domainWarp", "terrace"]);

export function cloneStack(stack: Stack): Stack {
	return {
		...stack,
		layers: stack.layers.map((layer) => ({
			...layer,
			params: { ...layer.params },
			masks: layer.masks?.map((mask) => ({ ...mask })),
		})),
	};
}

function fract(v: number) {
	return v - Math.floor(v);
}

function clamp01(v: number) {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number) {
	const t = clamp01((x - e0) / (e1 - e0));
	return t * t * (3 - 2 * t);
}

function hash12(px: number, py: number) {
	let p3x = fract(px * 0.1031);
	let p3y = fract(py * 0.1031);
	const p3z = p3x;
	const d = p3x * (p3y + 33.33) + p3y * (p3z + 33.33) + p3z * (p3x + 33.33);
	p3x += d;
	p3y += d;
	return fract((p3x + p3y) * (p3z + d));
}

function vnoise2(px: number, py: number) {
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

function vnoised2(px: number, py: number) {
	const ix = Math.floor(px);
	const iy = Math.floor(py);
	const fx = px - ix;
	const fy = py - iy;
	const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
	const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
	const dux = 30 * fx * fx * (fx - 1) * (fx - 1);
	const duy = 30 * fy * fy * (fy - 1) * (fy - 1);
	const a = hash12(ix, iy);
	const b = hash12(ix + 1, iy);
	const c = hash12(ix, iy + 1);
	const d = hash12(ix + 1, iy + 1);
	const top = a + (b - a) * ux;
	const bot = c + (d - c) * ux;
	return [
		top + (bot - top) * uy,
		((b - a) + ((d - c) - (b - a)) * uy) * dux,
		(bot - top) * duy,
	] as const;
}

function rot2(x: number, y: number) {
	return [0.8 * x + 0.6 * y, -0.6 * x + 0.8 * y] as const;
}

function octavesOf(n: number, cap = 6) {
	return Math.max(1, Math.min(cap, n | 0));
}

function fbm2(px: number, py: number, octaves: number, pers: number, lac: number, erosion = 0, warp = 0) {
	const n = octavesOf(octaves);
	if (erosion <= 0 && warp <= 0) {
		let amp = 0.5;
		let sum = 0;
		let norm = 0;
		let x = px;
		let y = py;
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
	let amp = 0.5;
	let sum = 0;
	let norm = 0;
	let x = px;
	let y = py;
	let dx = 0;
	let dy = 0;
	for (let i = 0; i < n; i++) {
		const vd = vnoised2(x + dx * warp, y + dy * warp);
		const damp = 1 / (1 + erosion * 4 * (dx * dx + dy * dy));
		sum += amp * vd[0] * damp;
		norm += amp * damp;
		dx += vd[1] * amp;
		dy += vd[2] * amp;
		amp *= pers;
		const r = rot2(x, y);
		x = r[0] * lac;
		y = r[1] * lac;
	}
	return sum / Math.max(norm, 1e-4);
}

function ridged2(
	px: number,
	py: number,
	octaves: number,
	pers: number,
	lac: number,
	sharp: number,
	erosion = 0,
	warp = 0,
) {
	const n = octavesOf(octaves);
	if (erosion <= 0 && warp <= 0) {
		let amp = 0.5;
		let sum = 0;
		let norm = 0;
		let carry = 1;
		let x = px;
		let y = py;
		for (let i = 0; i < n; i++) {
			let v = 1 - Math.abs(vnoise2(x, y) * 2 - 1);
			v = Math.pow(v, sharp);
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
	let amp = 0.5;
	let sum = 0;
	let norm = 0;
	let carry = 1;
	let x = px;
	let y = py;
	let dx = 0;
	let dy = 0;
	for (let i = 0; i < n; i++) {
		const vd = vnoised2(x + dx * warp, y + dy * warp);
		const raw = vd[0] * 2 - 1;
		const ridge = 1 - Math.abs(raw);
		let v = Math.max(0, ridge);
		v = Math.pow(v, sharp);
		const damp = 1 / (1 + erosion * 4 * (dx * dx + dy * dy));
		sum += amp * v * carry * damp;
		norm += amp * damp;
		const sign = raw < 0 ? 1 : -1;
		const dscale = sign * 2 * sharp * Math.pow(Math.max(ridge, 1e-4), sharp - 1) * amp * carry;
		dx += vd[1] * dscale;
		dy += vd[2] * dscale;
		carry = Math.max(0, Math.min(1, v * 1.4));
		amp *= pers;
		const r = rot2(x, y);
		x = r[0] * lac;
		y = r[1] * lac;
	}
	return sum / Math.max(norm, 1e-4);
}

function billow2(px: number, py: number, octaves: number, pers: number, lac: number, erosion = 0, warp = 0) {
	const n = octavesOf(octaves);
	if (erosion <= 0 && warp <= 0) {
		let amp = 0.5;
		let sum = 0;
		let norm = 0;
		let x = px;
		let y = py;
		for (let i = 0; i < n; i++) {
			sum += amp * Math.abs(vnoise2(x, y) * 2 - 1);
			norm += amp;
			amp *= pers;
			const r = rot2(x, y);
			x = r[0] * lac;
			y = r[1] * lac;
		}
		return sum / Math.max(norm, 1e-4);
	}
	let amp = 0.5;
	let sum = 0;
	let norm = 0;
	let x = px;
	let y = py;
	let dx = 0;
	let dy = 0;
	for (let i = 0; i < n; i++) {
		const vd = vnoised2(x + dx * warp, y + dy * warp);
		const raw = vd[0] * 2 - 1;
		const damp = 1 / (1 + erosion * 4 * (dx * dx + dy * dy));
		sum += amp * Math.abs(raw) * damp;
		norm += amp * damp;
		const sign = raw < 0 ? -1 : 1;
		dx += sign * 2 * vd[1] * amp;
		dy += sign * 2 * vd[2] * amp;
		amp *= pers;
		const r = rot2(x, y);
		x = r[0] * lac;
		y = r[1] * lac;
	}
	return sum / Math.max(norm, 1e-4);
}

function voronoi2(px: number, pz: number, jitter: number, omode: number) {
	const ipx = Math.floor(px);
	const ipz = Math.floor(pz);
	const fpx = px - ipx;
	const fpz = pz - ipz;
	let f1 = 8;
	let f2 = 8;
	let cell = 0;
	for (let y = -1; y <= 1; y++) {
		for (let x = -1; x <= 1; x++) {
			const ox = hash12(ipx + x, ipz + y);
			const oy = hash12(ipx + x + 41.3, ipz + y + 13.7);
			const rx = x + ox * jitter - fpx;
			const ry = y + oy * jitter - fpz;
			const d = rx * rx + ry * ry;
			if (d < f1) {
				f2 = f1;
				f1 = d;
				cell = hash12(ipx + x + 7.1, ipz + y + 91.7);
			} else if (d < f2) f2 = d;
		}
	}
	const d1 = Math.sqrt(f1);
	const d2 = Math.sqrt(f2);
	if (omode === 0) return clamp01(cell);
	if (omode === 1) return clamp01(d1);
	if (omode === 2) return clamp01(d2 - d1);
	return clamp01(1 - (d2 - d1) * 3);
}

function crater2(px: number, pz: number, density: number, depth: number, rim: number, rimWidth: number) {
	const ipx = Math.floor(px);
	const ipz = Math.floor(pz);
	const fpx = px - ipx;
	const fpz = pz - ipz;
	let best = 8;
	let rnd = 0;
	for (let y = -1; y <= 1; y++) {
		for (let x = -1; x <= 1; x++) {
			const ox = hash12(ipx + x, ipz + y);
			const oy = hash12(ipx + x + 23.7, ipz + y + 5.9);
			const d = Math.hypot(x + ox - fpx, y + oy - fpz);
			if (d < best) {
				best = d;
				rnd = hash12(ipx + x + 61.1, ipz + y + 7.3);
			}
		}
	}
	if (rnd > density) return 0;
	const radius = 0.18 + 0.28 * hash12(ipx + rnd * 17, ipz + rnd * 17);
	const t = best / Math.max(radius, 0.02);
	const bowl = -depth * (1 - smoothstep(0, 1, t));
	const rimv = rim * Math.exp(-Math.pow((t - 1) / Math.max(rimWidth, 0.02), 2));
	return bowl + rimv;
}

function dune2(px: number, pz: number, p: Record<string, number>) {
	const dirx = Math.cos(p.windDir);
	const diry = Math.sin(p.windDir);
	const across = px * -diry + pz * dirx;
	const along = px * dirx + pz * diry;
	const warp = (vnoise2(px * 0.5, pz * 0.5) - 0.5) * 2;
	let dunes = 1 - Math.abs(Math.sin(across + warp));
	dunes = Math.pow(clamp01(dunes), Math.max(p.sharpness, 0.1));
	const ripples = (vnoise2(across * p.rippleScale, along * 0.3) - 0.5) * p.rippleStrength;
	return clamp01(dunes + ripples);
}

function flow2(px: number, pz: number, p: Record<string, number>) {
	const dirx = Math.cos(p.flowDir);
	const diry = Math.sin(p.flowDir);
	const along = px * dirx + pz * diry;
	let across = px * -diry + pz * dirx;
	across += (vnoise2(along * p.meanderScale, 13.1) - 0.5) * p.meander;
	return clamp01(Math.exp(-Math.pow(across / Math.max(p.width, 0.02), 2)));
}

function evalLayer(type: LayerType, px: number, pz: number, p: Record<string, number>) {
	const pers = p.persistence ?? 0.5;
	const lac = p.lacunarity ?? 2;
	const oct = p.octaves ?? 4;
	const erosion = p.erosion ?? 0;
	const warp = p.warp ?? 0;
	switch (type) {
		case "fbm":
			return fbm2(px, pz, oct, pers, lac, erosion, warp);
		case "ridged":
			return ridged2(px, pz, oct, pers, lac, p.sharpness ?? 2, erosion, warp);
		case "billow":
			return billow2(px, pz, oct, pers, lac, erosion, warp);
		case "white": {
			const blocky = hash12(Math.floor(px) + 0.5, Math.floor(pz) + 0.5);
			return blocky + (vnoise2(px, pz) - blocky) * clamp01(p.smoothing ?? 0);
		}
		case "voronoi":
			return voronoi2(px, pz, p.jitter ?? 1, p.outputMode ?? 2);
		case "crater":
			return crater2(px, pz, p.density ?? 0.55, p.depth ?? 0.6, p.rim ?? 0.3, p.rimWidth ?? 0.35);
		case "dune":
			return dune2(px, pz, p);
		case "flow":
			return flow2(px, pz, p);
		default:
			return 0;
	}
}

function warpDomain(px: number, pz: number, layer: Layer) {
	const s = layer.params.scale ?? 1;
	const oct = layer.params.octaves ?? 4;
	const eff = layer.strength;
	const wx = fbm2(px * s + 13.7, pz * s + 41.3, oct, 0.5, 2);
	const wz = fbm2(px * s + 87.2, pz * s + 9.1, oct, 0.5, 2);
	return [px + (wx - 0.5) * eff, pz + (wz - 0.5) * eff] as const;
}

function terraceHeight(h: number, layer: Layer) {
	const steps = Math.max(1, layer.params.count ?? 8);
	const t = h * steps;
	const smooth = layer.params.smoothness ?? 0.5;
	const s = smoothstep(0.5 - smooth * 0.5, 0.5 + smooth * 0.5, fract(t));
	const terr = (Math.floor(t) + s) / steps;
	return h + (terr - h) * layer.strength;
}

function blend(mode: Blend, acc: number, val: number) {
	switch (mode) {
		case "subtract":
			return acc - val;
		case "multiply":
			return acc * (1 + val);
		case "max":
			return Math.max(acc, val);
		case "min":
			return Math.min(acc, val);
		case "replace":
			return val;
		case "carve":
			return acc - Math.max(val, 0);
		default:
			return acc + val;
	}
}

function layerMask(layer: Layer, h: number, slope: number, px: number, pz: number) {
	let m = 1;
	for (const mask of layer.masks ?? []) {
		let mm = 1;
		if (mask.type === "height") {
			const min = mask.min ?? 0;
			const max = mask.max ?? 1.35;
			const fall = mask.falloff ?? 0.06;
			const lo = smoothstep(min - fall, min + fall, h);
			const hi = 1 - smoothstep(max - fall, max + fall, h);
			mm = clamp01(lo * hi);
		} else if (mask.type === "noise") {
			const n = vnoise2(px * (mask.scale ?? 1) + 53.2, pz * (mask.scale ?? 1) + 11.7);
			const soft = mask.softness ?? 0.1;
			const threshold = mask.threshold ?? 0.5;
			mm = smoothstep(threshold - soft, threshold + soft, n);
		} else {
			const min = mask.min ?? 0;
			const max = mask.max ?? 1;
			const fall = mask.falloff ?? 0.1;
			const lo = smoothstep(min - fall, min + fall, slope);
			const hi = 1 - smoothstep(max - fall, max + fall, slope);
			mm = clamp01(lo * hi);
		}
		if (mask.invert) mm = 1 - mm;
		m *= mm;
	}
	return m;
}

function seedDomainOffset(value: number) {
	if (!Number.isFinite(value) || value === 0) return 0;
	let hash = Math.trunc(value) >>> 0;
	hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
	hash = Math.imul(hash ^ (hash >>> 15), 0x846ca68b);
	hash = (hash ^ (hash >>> 16)) >>> 0;
	return Math.fround((hash / 0x100000000) * 2048 - 1024);
}

function sampleAt(layer: Layer, px: number, pz: number) {
	const seed = seedDomainOffset(layer.seedOffset);
	const scale = layer.params.scale ?? 1;
	return evalLayer(layer.type, px * scale + seed, pz * scale + seed * 1.7 + 3.1, layer.params);
}

/** Raw stack height at a noise-domain coordinate, before amplitude and coast falloff. */
export function sampleStack(
	stack: Stack,
	px: number,
	pz: number,
	amplitude: number,
	heightScale: number,
	domainStep: number,
) {
	const sloped = stack.layers.some(
		(layer) => layer.enabled && layer.masks?.some((mask) => mask.type === "slope"),
	);
	if (!sloped) {
		let x = px;
		let z = pz;
		let h = 0;
		for (const layer of stack.layers) {
			if (!layer.enabled) continue;
			if (layer.type === "domainWarp") {
				[x, z] = warpDomain(x, z, layer);
				continue;
			}
			if (layer.type === "terrace") {
				h = terraceHeight(h, layer);
				continue;
			}
			const m = layerMask(layer, h, 0, x, z);
			h = blend(layer.blend, h, sampleAt(layer, x, z) * layer.strength * m);
		}
		return h;
	}

	let x0 = px;
	let z0 = pz;
	let x1 = px + domainStep;
	let z1 = pz;
	let x2 = px;
	let z2 = pz + domainStep;
	let h0 = 0;
	let h1 = 0;
	let h2 = 0;
	for (const layer of stack.layers) {
		if (!layer.enabled) continue;
		if (layer.type === "domainWarp") {
			[x0, z0] = warpDomain(x0, z0, layer);
			[x1, z1] = warpDomain(x1, z1, layer);
			[x2, z2] = warpDomain(x2, z2, layer);
			continue;
		}
		if (layer.type === "terrace") {
			h0 = terraceHeight(h0, layer);
			h1 = terraceHeight(h1, layer);
			h2 = terraceHeight(h2, layer);
			continue;
		}
		const slope =
			Math.hypot(h1 - h0, h2 - h0) * Math.max(amplitude, 0) * Math.max(heightScale, 1) / 8;
		const m = layerMask(layer, h0, slope, x0, z0);
		const eff = layer.strength * m;
		h0 = blend(layer.blend, h0, sampleAt(layer, x0, z0) * eff);
		h1 = blend(layer.blend, h1, sampleAt(layer, x1, z1) * eff);
		h2 = blend(layer.blend, h2, sampleAt(layer, x2, z2) * eff);
	}
	return h0;
}

function mulberry32(seed: number) {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function terrainSeedOffset(seed: number) {
	const rng = mulberry32(seed >>> 0);
	return {
		x: Math.fround(rng() * 2048 - 1024),
		y: Math.fround(rng() * 2048 - 1024),
	};
}

export function climateAt(px: number, pz: number, moistBias: number, tempBias: number) {
	const fbm = (x: number, y: number) => {
		let v = 0;
		const w = [0.55, 0.3, 0.15];
		for (let i = 0; i < 3; i++) {
			v += vnoise2(x, y) * w[i];
			const r = rot2(x, y);
			x = r[0] * 2.13;
			y = r[1] * 2.13;
		}
		return v;
	};
	const temp = clamp01(fbm(px * 0.15 + 71.7, pz * 0.15 + 313.1) * 1.5 - 0.25 + tempBias);
	const moist = clamp01(fbm(px * 0.13 + 91.7, pz * 0.13 + 53.9) * 1.5 - 0.25 + moistBias);
	return { temp, moist };
}

export function finalizeHeight(h: number, stack: Stack) {
	if (!stack.normalize) return Math.min(1.35, Math.max(0, h));
	const outMin = stack.outputMin;
	const outMax = Math.max(stack.outputMax, outMin + 0.0001);
	const n = (h - outMin) / (outMax - outMin);
	if (n <= 0) return 0;
	if (n <= 1) return n;
	return Math.min(1.35, 1 + 0.35 * (1 - Math.exp(-(n - 1) / 0.35)));
}

/** Square board with a radial corner blend. 1 inland, 0 on the perimeter. */
export function coastRim(x: number, z: number, half: number, falloff: number) {
	if (falloff <= 0) return 1;
	const ex = Math.abs(x) / half;
	const ez = Math.abs(z) / half;
	const edge = Math.max(ex, ez) * 0.5 + Math.hypot(ex, ez) * 0.7071 * 0.5;
	const t = clamp01((1 - edge) / falloff);
	return t * t * (3 - 2 * t);
}
