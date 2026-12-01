import { cloneStack, type Layer, type Stack } from "./noise";

export type Shape = {
	heightScale: number;
	seaLevel: number;
	noiseScale: number;
	noiseStrength: number;
	falloff: number;
	snowLine: number;
	moistBias: number;
	tempBias: number;
};

export type Preset = {
	label: string;
	stack: Stack;
	shape: Shape;
};

const shape = (patch: Partial<Shape>): Shape => ({
	heightScale: 520,
	seaLevel: 80,
	noiseScale: 45,
	noiseStrength: 1,
	falloff: 0.2,
	snowLine: 0.72,
	moistBias: 0,
	tempBias: 0,
	...patch,
});

function L(
	name: string,
	type: Layer["type"],
	blend: Layer["blend"],
	strength: number,
	params: Record<string, number>,
	masks?: Layer["masks"],
): Layer {
	return { name, enabled: true, type, blend, strength, seedOffset: 0, params, masks };
}

function stack(layers: Layer[], normalize = false, outputMin = 0, outputMax = 1.35): Stack {
	return { layers, normalize, outputMin, outputMax };
}

const FBM = { persistence: 0.5, lacunarity: 2, erosion: 0, warp: 0 };

export const PRESETS: Record<string, Preset> = {
	sharpMountains: {
		label: "Sharp Mountains",
		shape: shape({ heightScale: 680, seaLevel: 90, noiseScale: 40, noiseStrength: 1.05, falloff: 0.18, snowLine: 0.62 }),
		stack: stack([
			L("Continents", "fbm", "add", 0.45, { scale: 0.6, octaves: 4, ...FBM }),
			L("Breakup Warp", "domainWarp", "add", 0.6, { scale: 1.2, octaves: 4 }),
			L("Mountain Ridges", "ridged", "add", 0.9, { scale: 2.4, octaves: 5, persistence: 0.5, lacunarity: 2, sharpness: 2.5, erosion: 0, warp: 0 }),
			L("Small Details", "fbm", "add", 0.05, { scale: 8, octaves: 3, ...FBM }),
		]),
	},
	rollingHills: {
		label: "Rolling Hills",
		shape: shape({ heightScale: 280, seaLevel: 36, noiseScale: 52, falloff: 0.24, snowLine: 0.92 }),
		stack: stack([
			L("Base", "fbm", "add", 0.5, { scale: 1, octaves: 4, ...FBM }),
			L("Soft Hills", "billow", "add", 0.25, { scale: 2.2, octaves: 3, ...FBM }),
			L("Detail", "fbm", "add", 0.06, { scale: 6, octaves: 3, ...FBM }),
		]),
	},
	canyonTerraces: {
		label: "Canyon Terraces",
		shape: shape({ heightScale: 440, seaLevel: 28, noiseScale: 42, falloff: 0.12, snowLine: 0.96, moistBias: -0.45, tempBias: 0.35 }),
		stack: stack([
			L("Base", "fbm", "add", 0.5, { scale: 0.8, octaves: 4, ...FBM }),
			L("Mesa Edges", "ridged", "add", 0.35, { scale: 2, octaves: 4, persistence: 0.5, lacunarity: 2, sharpness: 3, erosion: 0, warp: 0 }),
			L("Strata", "terrace", "replace", 0.9, { count: 14, smoothness: 0.35 }),
		]),
	},
	desertDunes: {
		label: "Desert Dunes",
		shape: shape({ heightScale: 160, seaLevel: 6, noiseScale: 58, falloff: 0.08, snowLine: 1, moistBias: -0.8, tempBias: 0.55 }),
		stack: stack([
			L("Base", "fbm", "add", 0.3, { scale: 0.6, octaves: 3, ...FBM }),
			L("Dunes", "dune", "add", 0.35, { scale: 1.4, windDir: 0.7, sharpness: 1.4, rippleScale: 4, rippleStrength: 0.12 }),
			L("Grain", "white", "add", 0.02, { scale: 10, smoothing: 0 }),
		]),
	},
	moonCraters: {
		label: "Moon Craters",
		shape: shape({ heightScale: 240, seaLevel: 0, noiseScale: 48, falloff: 0, snowLine: 1, moistBias: -1, tempBias: -0.35 }),
		stack: stack([
			L("Regolith", "fbm", "add", 0.25, { scale: 1.2, octaves: 4, ...FBM }),
			L("Large Craters", "crater", "add", 0.7, { scale: 1, density: 0.5, depth: 0.7, rim: 0.35, rimWidth: 0.35 }),
			L("Small Craters", "crater", "add", 0.35, { scale: 3.5, density: 0.4, depth: 0.4, rim: 0.2, rimWidth: 0.28 }),
		]),
	},
	alienCellular: {
		label: "Alien Cellular",
		shape: shape({ heightScale: 460, seaLevel: 70, noiseScale: 36, falloff: 0.2, snowLine: 0.84, moistBias: 0.1, tempBias: 0.15 }),
		stack: stack([
			L("Base", "fbm", "add", 0.3, { scale: 0.8, octaves: 3, ...FBM }),
			L("Plates", "voronoi", "add", 0.5, { scale: 1.8, jitter: 1, outputMode: 3 }),
			L("Twist", "domainWarp", "add", 0.8, { scale: 1.5, octaves: 4 }),
		]),
	},
	islandContinents: {
		label: "Island Continents",
		shape: shape({ heightScale: 520, seaLevel: 150, noiseScale: 38, falloff: 0.38, snowLine: 0.7 }),
		stack: stack([
			L("Continents", "fbm", "add", 0.7, { scale: 0.4, octaves: 5, ...FBM }),
			L("Coastal Hills", "billow", "add", 0.15, { scale: 2, octaves: 3, ...FBM }),
			L("Detail", "fbm", "add", 0.05, { scale: 7, octaves: 3, ...FBM }),
		]),
	},
	erodedValleys: {
		label: "Eroded Valleys",
		shape: shape({ heightScale: 560, seaLevel: 80, noiseScale: 44, falloff: 0.2, snowLine: 0.74 }),
		stack: stack([
			L("Highlands", "ridged", "add", 0.7, { scale: 1.4, octaves: 5, persistence: 0.5, lacunarity: 2, sharpness: 1.8, erosion: 0, warp: 0 }),
			L("River Carving", "flow", "subtract", 0.4, { scale: 0.8, flowDir: 1.2, width: 0.3, meander: 1.2, meanderScale: 0.6 }),
			L("Detail", "fbm", "add", 0.06, { scale: 8, octaves: 3, ...FBM }),
		]),
	},
	geologicalHybrid: {
		label: "Geological Hybrid",
		shape: shape({ heightScale: 620, seaLevel: 90, noiseScale: 42, noiseStrength: 1, falloff: 0.16, snowLine: 0.76 }),
		stack: stack(
			[
				L("Geological Warp", "domainWarp", "add", 0.62, { scale: 0.58, octaves: 4 }),
				L("Terraced Massif", "fbm", "add", 0.68, { scale: 0.55, octaves: 6, persistence: 0.51, lacunarity: 2.03, erosion: 0.12, warp: 0.18 }),
				L("Weathered Terraces", "terrace", "replace", 0.68, { count: 7, smoothness: 0.34 }),
				L("Derivative Weathering", "fbm", "add", 0.2, { scale: 0.72, octaves: 6, persistence: 0.51, lacunarity: 2.03, erosion: 0.62, warp: 0.25 }),
				L("Rock Ridges", "ridged", "add", 0.12, { scale: 1.7, octaves: 6, persistence: 0.51, lacunarity: 2.03, sharpness: 2.25, erosion: 0.28, warp: 0.2 }),
				L("Fine Detail", "fbm", "add", 0.05, { scale: 2.9, octaves: 4, persistence: 0.48, lacunarity: 2.08, erosion: 0.16, warp: 0 }),
			],
			true,
			0.05,
			0.92,
		),
	},
	alpineRanges: {
		label: "Alpine Ranges",
		shape: shape({ heightScale: 640, seaLevel: 80, noiseScale: 40, falloff: 0.18, snowLine: 0.58 }),
		stack: stack(
			[
				L("Massif Base", "fbm", "add", 0.42, { scale: 0.55, octaves: 4, persistence: 0.5, lacunarity: 2, erosion: 0.25, warp: 0.45 }),
				L("Range Bend", "domainWarp", "add", 0.7, { scale: 0.9, octaves: 3 }),
				L("Eroded Ridges", "ridged", "add", 0.85, { scale: 2, octaves: 6, persistence: 0.5, lacunarity: 2, sharpness: 2.2, erosion: 0.55, warp: 0.4 }),
				L("Scree Detail", "fbm", "add", 0.07, { scale: 7, octaves: 3, persistence: 0.5, lacunarity: 2, erosion: 0.2, warp: 0 }, [
					{ type: "slope", min: 0.18, max: 1, falloff: 0.12 },
				]),
			],
			true,
			0,
			1.15,
		),
	},
	graniteSpires: {
		label: "Granite Spires",
		shape: shape({ heightScale: 700, seaLevel: 60, noiseScale: 38, falloff: 0.15, snowLine: 0.5 }),
		stack: stack(
			[
				L("Valley Floor", "fbm", "add", 0.28, { scale: 0.7, octaves: 4, persistence: 0.48, lacunarity: 2, erosion: 0.3, warp: 0.3 }),
				L("Spire Clusters", "ridged", "add", 1.05, { scale: 2.6, octaves: 6, persistence: 0.5, lacunarity: 2, sharpness: 3.4, erosion: 0.3, warp: 0.65 }, [
					{ type: "noise", scale: 0.5, threshold: 0.58, softness: 0.14 },
				]),
				L("Talus", "fbm", "add", 0.09, { scale: 6, octaves: 3, persistence: 0.5, lacunarity: 2, erosion: 0.15, warp: 0 }, [
					{ type: "slope", min: 0.22, max: 1, falloff: 0.1 },
				]),
			],
			true,
			0,
			1.25,
		),
	},
	foothillRanges: {
		label: "Foothill Ranges",
		shape: shape({ heightScale: 400, seaLevel: 70, noiseScale: 48, falloff: 0.22, snowLine: 0.8 }),
		stack: stack(
			[
				L("Rolling Base", "fbm", "add", 0.45, { scale: 1.1, octaves: 5, persistence: 0.47, lacunarity: 2, erosion: 0.35, warp: 0.35 }),
				L("Flow Warp", "domainWarp", "add", 0.5, { scale: 1.1, octaves: 3 }),
				L("Mountain Belts", "ridged", "add", 0.55, { scale: 1.6, octaves: 5, persistence: 0.5, lacunarity: 2, sharpness: 1.9, erosion: 0.5, warp: 0.3 }, [
					{ type: "noise", scale: 0.35, threshold: 0.55, softness: 0.2 },
				]),
				L("Soft Detail", "fbm", "add", 0.05, { scale: 8, octaves: 3, persistence: 0.5, lacunarity: 2, erosion: 0.1, warp: 0 }),
			],
			true,
			0,
			1.05,
		),
	},
};

export const PRESET_KEYS = Object.keys(PRESETS);

export function presetStack(key: string) {
	return cloneStack(PRESETS[key].stack);
}

export function presetShape(key: string): Shape {
	return { ...PRESETS[key].shape };
}
