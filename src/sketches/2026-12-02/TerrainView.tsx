import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { DRAW_RES, fieldRes, type Field, type SceneEffect } from "./engine";

interface Props {
	field: Field | null;
	/** Detail-level index (0 = Low … 3 = Ultra): drives the surface texture strength. */
	detail: number;
	exaggeration: number;
	wireframe: boolean;
	flat: boolean;
	spin: boolean;
	/** Scene-effect nodes present in the graph (Ocean, Clouds, Fog, Weather, Time, Lighting). */
	effects: SceneEffect[];
	registerCanvas?: (canvas: HTMLCanvasElement | null) => void;
}

/** Small deterministic PRNG so clouds/rain don't reshuffle on every render. */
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

/** Soft white blob used for cloud sprites. */
function makeCloudTexture(): THREE.Texture {
	const c = document.createElement("canvas");
	c.width = 128;
	c.height = 128;
	const g = c.getContext("2d")!;
	const blob = (x: number, y: number, r: number, a: number) => {
		const grad = g.createRadialGradient(x, y, 0, x, y, r);
		grad.addColorStop(0, `rgba(255, 255, 255, ${a})`);
		grad.addColorStop(1, "rgba(255, 255, 255, 0)");
		g.fillStyle = grad;
		g.fillRect(0, 0, 128, 128);
	};
	blob(64, 70, 46, 0.85);
	blob(44, 62, 32, 0.7);
	blob(86, 64, 34, 0.75);
	blob(64, 52, 30, 0.6);
	return new THREE.CanvasTexture(c);
}

/**
 * Photo materials, all CC0: rock = ambientCG Rock048 (grey weathered granite, with normal map),
 * grass = Poly Haven rocky_terrain_02 (aerial alpine grass), snow = Poly Haven snow_02.
 * Low/Medium load the 1K files, High/Ultra the 2K files.
 */
const TEXTURE_DIR = "/textures/terrain-forge";
const texSize = (detail: number) => (detail >= 2 ? "2k" : "1k");

/** Triplanar tiling, in tiles per world unit (the map is 2 units wide). */
const GRASS_SCALE = 1.6;
const ROCK_SCALE = 2.2;
const SNOW_SCALE = 1.4;

function TerrainMesh({
	field,
	exaggeration,
	wireframe,
	flat,
	detail,
}: {
	field: Field | null;
	exaggeration: number;
	wireframe: boolean;
	flat: boolean;
	/** Detail-level index (0 = Low … 3 = Ultra). */
	detail: number;
}) {
	// The mesh follows the resolution the graph was evaluated at.
	const res = field ? fieldRes(field) : DRAW_RES;
	const gl = useThree((s) => s.gl);
	const maxAniso = useMemo(() => Math.min(8, gl.capabilities.getMaxAnisotropy() || 1), [gl]);

	const { geometry, positions } = useMemo(() => {
		const vertexCount = res * res;
		const positions = new Float32Array(vertexCount * 3);
		// 256² and 512² grids exceed 65k vertices, so indices must be 32-bit.
		const indices = new Uint32Array((res - 1) * (res - 1) * 6);
		let k = 0;
		for (let y = 0; y < res - 1; y++) {
			for (let x = 0; x < res - 1; x++) {
				const a = y * res + x;
				const b = a + 1;
				const c = a + res;
				const d = c + 1;
				indices[k++] = a;
				indices[k++] = c;
				indices[k++] = b;
				indices[k++] = b;
				indices[k++] = c;
				indices[k++] = d;
			}
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
		geometry.setIndex(new THREE.BufferAttribute(indices, 1));
		return { geometry, positions };
	}, [res]);

	useEffect(() => () => geometry.dispose(), [geometry]);

	useLayoutEffect(() => {
		const heights = new Float32Array(res * res);
		if (field && field.length === res * res) heights.set(field);
		// The Height setting is the height of the tallest point: scale the whole field so its peak
		// lands exactly on it (a flat field is left alone rather than blown up).
		let peak = 0;
		for (let i = 0; i < heights.length; i++) if (heights[i]! > peak) peak = heights[i]!;
		const scale = peak > 0.01 ? exaggeration / peak : exaggeration;
		for (let y = 0; y < res; y++) {
			for (let x = 0; x < res; x++) {
				const i = y * res + x;
				positions[i * 3] = (x / (res - 1) - 0.5) * 2;
				positions[i * 3 + 1] = heights[i]! * scale;
				positions[i * 3 + 2] = (y / (res - 1) - 0.5) * 2;
			}
		}
		geometry.attributes.position!.needsUpdate = true;
		geometry.computeVertexNormals();
	}, [field, exaggeration, geometry, positions, res]);

	// Photo textures only — blended triplanar by height and slope so they never stretch on cliffs.
	// 1×1 placeholders keep the samplers valid until each JPG has loaded.
	const uniforms = useMemo(() => {
		const solid = (r: number, g: number, b: number, srgb = true): THREE.Texture => {
			const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
			if (srgb) t.colorSpace = THREE.SRGBColorSpace;
			t.needsUpdate = true;
			return t;
		};
		return {
			uGrass: { value: solid(92, 112, 60) },
			uRock: { value: solid(120, 118, 112) },
			uRockN: { value: solid(128, 128, 255, false) },
			uSnow: { value: solid(236, 240, 244) },
			uExaggeration: { value: exaggeration },
		};
	}, []);

	const size = texSize(detail);
	useEffect(() => {
		let cancelled = false;
		const loader = new THREE.TextureLoader();
		const loaded: THREE.Texture[] = [];
		const load = (file: string, target: { value: THREE.Texture }, srgb: boolean) => {
			loader.load(`${TEXTURE_DIR}/${file}_${size}.jpg`, (t) => {
				t.wrapS = t.wrapT = THREE.RepeatWrapping;
				if (srgb) t.colorSpace = THREE.SRGBColorSpace;
				t.anisotropy = maxAniso;
				if (cancelled) {
					t.dispose();
					return;
				}
				loaded.push(t);
				target.value = t;
			});
		};
		load("grass", uniforms.uGrass, true);
		load("rock", uniforms.uRock, true);
		load("rock_normal", uniforms.uRockN, false);
		load("snow", uniforms.uSnow, true);
		return () => {
			cancelled = true;
			for (const t of loaded) t.dispose();
		};
	}, [uniforms, size, maxAniso]);

	const material = useMemo(() => {
		const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
		m.onBeforeCompile = (shader) => {
			Object.assign(shader.uniforms, uniforms);
			shader.vertexShader = shader.vertexShader
				.replace("#include <common>", "#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;")
				.replace(
					"#include <begin_vertex>",
					"#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);",
				);
			shader.fragmentShader = shader.fragmentShader
				.replace(
					"#include <common>",
					`#include <common>
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
uniform sampler2D uGrass;
uniform sampler2D uRock;
uniform sampler2D uRockN;
uniform sampler2D uSnow;
uniform float uExaggeration;
vec3 tfWeights(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
vec3 tfTri(sampler2D t, vec3 p, vec3 w, float s) {
	return texture2D(t, p.zy * s).rgb * w.x + texture2D(t, p.xz * s).rgb * w.y + texture2D(t, p.xy * s).rgb * w.z;
}
vec3 tfTriNormal(vec3 p, vec3 n, vec3 w, float s) {
	vec3 tx = texture2D(uRockN, p.zy * s).xyz * 2.0 - 1.0;
	vec3 ty = texture2D(uRockN, p.xz * s).xyz * 2.0 - 1.0;
	vec3 tz = texture2D(uRockN, p.xy * s).xyz * 2.0 - 1.0;
	tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
	ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
	tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
	return normalize(tx.zyx * w.x + ty.xzy * w.y + tz.xyz * w.z);
}`,
				)
				.replace(
					"#include <map_fragment>",
					`#include <map_fragment>
vec3 tfN = normalize(vWorldNormal);
vec3 tfW = tfWeights(tfN);
float tfHgt = clamp(vWorldPos.y / max(uExaggeration, 0.001), 0.0, 1.0);
float tfSlope = 1.0 - tfN.y;
vec3 tfGrass = tfTri(uGrass, vWorldPos, tfW, ${GRASS_SCALE.toFixed(2)});
vec3 tfRock = tfTri(uRock, vWorldPos, tfW, ${ROCK_SCALE.toFixed(2)});
vec3 tfSnow = tfTri(uSnow, vWorldPos, tfW, ${SNOW_SCALE.toFixed(2)});
float tfRockLum = dot(tfRock, vec3(0.299, 0.587, 0.114));
float tfRockM = smoothstep(0.3, 0.45, tfSlope + (tfRockLum - 0.4) * 0.3);
tfRockM = max(tfRockM, smoothstep(0.62, 0.8, tfHgt));
float tfSnowM = smoothstep(0.7, 0.78, tfHgt + (tfRockLum - 0.4) * 0.15) * (1.0 - smoothstep(0.4, 0.6, tfSlope));
vec3 tfCol = mix(tfGrass, tfRock, tfRockM);
tfCol = mix(tfCol, tfSnow, tfSnowM);
diffuseColor.rgb *= tfCol;`,
				)
				.replace(
					"#include <roughnessmap_fragment>",
					"#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.75, tfSnowM);",
				)
				.replace(
					"#include <normal_fragment_maps>",
					`#include <normal_fragment_maps>
#ifndef FLAT_SHADED
vec3 tfRockNormal = tfTriNormal(vWorldPos, tfN, tfW, ${ROCK_SCALE.toFixed(2)});
vec3 tfWorldN = normalize(mix(tfN, tfRockNormal, tfRockM * (1.0 - tfSnowM)));
normal = normalize((viewMatrix * vec4(tfWorldN, 0.0)).xyz);
#endif`,
				);
		};
		m.customProgramCacheKey = () => "terrain-photo-v2";
		return m;
	}, [uniforms]);

	useEffect(() => () => material.dispose(), [material]);

	useEffect(() => {
		uniforms.uExaggeration.value = exaggeration;
	}, [exaggeration, uniforms]);

	useEffect(() => {
		material.wireframe = wireframe;
		material.flatShading = flat;
		material.needsUpdate = true;
	}, [material, wireframe, flat]);

	return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}

/** Drifting cloud sprites above the terrain. */
function Clouds({
	coverage,
	height,
	size,
	opacity,
	wind,
}: {
	coverage: number;
	height: number;
	size: number;
	opacity: number;
	wind: number;
}) {
	const count = Math.round(6 + coverage * 84);
	const group = useRef<THREE.Group>(null);
	const texture = useMemo(makeCloudTexture, []);
	useEffect(() => () => texture.dispose(), [texture]);

	const sprites = useMemo(() => {
		const rnd = mulberry32(1234);
		return Array.from({ length: count }, () => ({
			x: (rnd() * 2 - 1) * 1.5,
			z: (rnd() * 2 - 1) * 1.5,
			s: size * (0.5 + rnd() * 0.7),
			o: opacity * (0.6 + rnd() * 0.4),
			v: 0.02 + rnd() * 0.05,
		}));
	}, [count, size, opacity]);

	useFrame((_, delta) => {
		const g = group.current;
		if (!g) return;
		g.children.forEach((child, i) => {
			const sp = sprites[i];
			if (!sp) return;
			child.position.x += (sp.v + wind * 0.25) * delta;
			if (child.position.x > 1.9) child.position.x = -1.9;
		});
	});

	const y = 0.9 + height * 0.5;
	return (
		<group ref={group}>
			{sprites.map((sp, i) => (
				<sprite key={i} position={[sp.x, y, sp.z]} scale={[sp.s * 1.1, sp.s * 0.55, 1]} renderOrder={2}>
					<spriteMaterial map={texture} transparent opacity={sp.o} depthWrite={false} color={0xcfdce6} />
				</sprite>
			))}
		</group>
	);
}

/** Falling rain streaks (points), slanted and pushed along by the wind. */
function Rain({ amount, wind }: { amount: number; wind: number }) {
	const count = Math.round(amount * 1600);
	const ref = useRef<THREE.Points>(null);

	const { geometry, speeds } = useMemo(() => {
		const rnd = mulberry32(5678);
		const positions = new Float32Array(Math.max(1, count) * 3);
		const speeds = new Float32Array(count);
		for (let i = 0; i < count; i++) {
			positions[i * 3] = (rnd() * 2 - 1) * 1.35;
			positions[i * 3 + 1] = rnd() * 2.6;
			positions[i * 3 + 2] = (rnd() * 2 - 1) * 1.35;
			speeds[i] = 0.8 + rnd() * 1.2;
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
		return { geometry, speeds };
	}, [count]);

	useEffect(() => () => geometry.dispose(), [geometry]);

	useFrame((_, delta) => {
		const p = ref.current;
		if (!p || count === 0) return;
		const pos = geometry.attributes.position as THREE.BufferAttribute;
		const arr = pos.array as Float32Array;
		for (let i = 0; i < count; i++) {
			arr[i * 3 + 1] -= speeds[i]! * delta;
			arr[i * 3] += wind * 0.9 * delta;
			if (arr[i * 3 + 1] < 0) {
				arr[i * 3 + 1] = 2.4 + Math.random() * 0.4;
				arr[i * 3] = (Math.random() * 2 - 1) * 1.35;
			}
			if (arr[i * 3] > 1.5) arr[i * 3] = -1.5;
		}
		pos.needsUpdate = true;
	});

	if (count === 0) return null;
	return (
		<points ref={ref} geometry={geometry} renderOrder={3}>
			<pointsMaterial
				color={0x7fb2cc}
				size={0.02}
				transparent
				opacity={0.7}
				sizeAttenuation
				depthWrite={false}
			/>
		</points>
	);
}

/** OrbitControls kept imperative (three's example control) but driven from React props. */
function Controls({ spin, targetY }: { spin: boolean; targetY: number }) {
	const camera = useThree((s) => s.camera);
	const gl = useThree((s) => s.gl);
	const controls = useMemo(() => new OrbitControls(camera, gl.domElement), [camera, gl]);

	useEffect(() => {
		controls.enableDamping = true;
		controls.dampingFactor = 0.08;
		controls.maxPolarAngle = Math.PI * 0.49;
		controls.minDistance = 0.7;
		controls.maxDistance = 7;
		controls.autoRotateSpeed = 0.5;
		return () => controls.dispose();
	}, [controls]);

	useEffect(() => {
		controls.autoRotate = spin;
	}, [controls, spin]);

	// Orbit around the centre of the terrain mesh, not the ground plane:
	// the mesh rises 0..exaggeration, so its vertical centre is exaggeration/2.
	useEffect(() => {
		controls.target.set(0, targetY, 0);
	}, [controls, targetY]);

	useFrame(() => controls.update());
	return null;
}

export default function TerrainView({
	field,
	detail,
	exaggeration,
	wireframe,
	flat,
	spin,
	effects,
	registerCanvas,
}: Props) {
	const registerRef = useRef(registerCanvas);
	registerRef.current = registerCanvas;

	useEffect(() => () => registerRef.current?.(null), []);

	const fx = (kind: SceneEffect["kind"]) => effects.find((e) => e.kind === kind)?.params;
	const oceanLevel = fx("ocean")?.level;
	const cloudsParams = fx("clouds");
	const fogParams = fx("fog");
	const weatherParams = fx("weather");
	const timeParams = fx("time");
	const lightingParams = fx("lighting");

	// The water sits in the same (exaggerated) space as the terrain,
	// so a level of 0.3 always cuts the same contour regardless of the Height slider.
	const seaTop = Math.max(0.002, (oceanLevel ?? 0) * exaggeration);

	const density = fogParams?.density ?? 0.45;
	const fogNear = fogParams ? 6 - 4 * density : 4.5;
	const fogFar = fogParams ? 14 - 9 * density : 10;

	// Sun travel: 0 = low east, 0.5 = overhead, 1 = low west.
	const t = timeParams?.time ?? 0.35;
	const ang = t * Math.PI;
	const sunElev = Math.sin(ang);
	const sunWarm = 1 - sunElev;
	const sunColor = new THREE.Color(0xffffff).lerp(new THREE.Color(0xffb27a), sunWarm * 0.85);
	const sunScale = lightingParams?.sun ?? 1;
	const ambScale = lightingParams?.ambient ?? 1;
	const sunIntensity = (0.55 + 0.55 * sunElev) * 1.6 * sunScale;
	const hemiIntensity = (0.55 + 0.5 * sunElev) * 1.15 * ambScale;
	const fogColor = new THREE.Color(0xe4e8ea).lerp(new THREE.Color(0xe8d3c0), sunWarm * 0.6);
	const wind = weatherParams?.wind ?? 0.3;

	return (
		<div className="absolute inset-0" aria-label="3D terrain preview">
			<Canvas
				shadows
				flat
				camera={{ position: [1.7, 1.55, 1.7], fov: 42, near: 0.05, far: 100 }}
				gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
				onCreated={(state) => {
					state.gl.setClearColor(0x000000, 0);
					state.gl.domElement.style.cursor = "default";
					registerRef.current?.(state.gl.domElement);
				}}
			>
				<fog attach="fog" args={[fogColor, fogNear, fogFar]} />
				<hemisphereLight args={[0xffffff, 0x8fb0b9, hemiIntensity]} />
				<directionalLight
					position={[Math.cos(ang) * 3.2, sunElev * 3.6 + 0.5, 1.6]}
					intensity={sunIntensity}
					color={sunColor}
					castShadow
					shadow-mapSize={[2048, 2048]}
					shadow-camera-left={-1.8}
					shadow-camera-right={1.8}
					shadow-camera-top={1.8}
					shadow-camera-bottom={-1.8}
					shadow-camera-near={0.5}
					shadow-camera-far={12}
					shadow-bias={-0.0004}
					shadow-normalBias={0.03}
				/>
				<directionalLight position={[-2, 1.5, -2]} intensity={0.4 * ambScale} color={0xd5e0e6} />
				<TerrainMesh
					field={field}
					exaggeration={exaggeration}
					wireframe={wireframe}
					flat={flat}
					detail={detail}
				/>
				{/* Ocean: a translucent water volume the size of the map, top face at the sea level. */}
				<mesh
					visible={oceanLevel !== undefined && oceanLevel > 0}
					scale={[1, seaTop, 1]}
					position={[0, seaTop / 2, 0]}
					renderOrder={1}
				>
					<boxGeometry args={[2, 1, 2]} />
					<meshStandardMaterial
						color={0x2f86a8}
						transparent
						opacity={0.58}
						roughness={0.12}
						metalness={0.05}
						depthWrite={false}
					/>
				</mesh>
				{cloudsParams ? (
					<Clouds
						coverage={cloudsParams.coverage ?? 0.5}
						height={cloudsParams.height ?? 0.6}
						size={cloudsParams.size ?? 1}
						opacity={cloudsParams.opacity ?? 0.75}
						wind={wind}
					/>
				) : null}
				{weatherParams && (weatherParams.rain ?? 0) > 0 ? (
					<Rain amount={weatherParams.rain ?? 0.4} wind={wind} />
				) : null}
				<gridHelper
					args={[2.6, 26, 0x8fb0b9, 0xb1c2c9]}
					position={[0, -0.015, 0]}
					material-transparent
					material-opacity={0.55}
				/>
				<Controls spin={spin} targetY={exaggeration / 2} />
			</Canvas>
		</div>
	);
}
