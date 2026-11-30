import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { BY_ID, type GroundKind } from "./catalog";
import {
	openingPose,
	wallLength,
	type Builds,
	type LotState,
	type Opening,
	type PlacedItem,
	type Slab,
	type Wall,
} from "./garden";
import {
	displaceIcosahedron,
	getSharedTextures,
	makeLotTexture,
} from "./textures";

type Props = {
	lot: LotState;
	builds: Builds;
	grid: GroundKind[];
	items: PlacedItem[];
};

function hashStr(s: string) {
	let h = 0;
	for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
	return Math.abs(h);
}

function Orbit() {
	const { camera, gl } = useThree();
	const controls = useRef<OrbitControls | null>(null);
	useEffect(() => {
		const c = new OrbitControls(camera, gl.domElement);
		c.enableDamping = true;
		c.dampingFactor = 0.06;
		c.maxPolarAngle = Math.PI * 0.49;
		c.minDistance = 3.5;
		c.maxDistance = 38;
		c.target.set(0, 0.8, 2);
		controls.current = c;
		return () => c.dispose();
	}, [camera, gl]);
	useFrame(() => controls.current?.update());
	return null;
}

function ToneAndShadows() {
	const { gl, scene } = useThree();
	useEffect(() => {
		gl.toneMapping = THREE.ACESFilmicToneMapping;
		gl.toneMappingExposure = 1.05;
		gl.shadowMap.type = THREE.PCFSoftShadowMap;
		scene.background = new THREE.Color("#a8c4dc");
		scene.fog = null;
	}, [gl, scene]);
	return null;
}

function SkyDome() {
	const geo = useMemo(() => new THREE.SphereGeometry(60, 32, 16), []);
	const mat = useMemo(() => {
		const canvas = document.createElement("canvas");
		canvas.width = 4;
		canvas.height = 256;
		const ctx = canvas.getContext("2d")!;
		const g = ctx.createLinearGradient(0, 0, 0, 256);
		g.addColorStop(0, "#6a9cc8");
		g.addColorStop(0.35, "#a8c8e4");
		g.addColorStop(0.62, "#d4e4f0");
		g.addColorStop(0.78, "#e8dcc8");
		g.addColorStop(1, "#c8b898");
		ctx.fillStyle = g;
		ctx.fillRect(0, 0, 4, 256);
		const tex = new THREE.CanvasTexture(canvas);
		tex.colorSpace = THREE.SRGBColorSpace;
		tex.mapping = THREE.EquirectangularReflectionMapping;
		return new THREE.MeshBasicMaterial({
			map: tex,
			side: THREE.BackSide,
			depthWrite: false,
		});
	}, []);
	return <mesh geometry={geo} material={mat} />;
}

function Surroundings({ lot }: { lot: LotState }) {
	const reach = Math.max(lot.w, lot.d);
	return (
		<group>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
				<circleGeometry args={[reach * 2.2, 64]} />
				<meshStandardMaterial color="#6a8a4e" roughness={0.95} />
			</mesh>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.035, 0]} receiveShadow>
				<ringGeometry args={[reach * 0.55, reach * 1.1, 64]} />
				<meshStandardMaterial color="#5f8244" roughness={1} />
			</mesh>
		</group>
	);
}

function GroundMesh({
	grid,
	lot,
	builds,
}: {
	grid: GroundKind[];
	lot: LotState;
	builds: Builds;
}) {
	const tex = useMemo(() => makeLotTexture(grid, lot, builds), [grid, lot, builds]);
	useEffect(() => () => tex.dispose(), [tex]);

	return (
		<group>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
				<planeGeometry args={[lot.w, lot.d, 1, 1]} />
				<meshStandardMaterial map={tex} roughness={0.92} metalness={0} />
			</mesh>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
				<ringGeometry
					args={[
						Math.hypot(lot.w, lot.d) * 0.48,
						Math.hypot(lot.w, lot.d) * 0.505,
						64,
					]}
				/>
				<meshStandardMaterial color="#8a7a60" roughness={1} transparent opacity={0.35} />
			</mesh>
		</group>
	);
}

function WallMesh({ wall }: { wall: Wall }) {
	const { stucco } = getSharedTextures();
	const len = wallLength(wall);
	if (len < 0.05) return null;
	const cx = (wall.x0 + wall.x1) / 2;
	const cz = (wall.z0 + wall.z1) / 2;
	const rotY = Math.atan2(wall.x1 - wall.x0, wall.z1 - wall.z0);
	const h = 2.7;
	const thick = 0.22;
	return (
		<mesh position={[cx, h / 2 + 0.05, cz]} rotation={[0, rotY, 0]} castShadow receiveShadow>
			<boxGeometry args={[thick, h, len]} />
			<meshStandardMaterial map={stucco} roughness={0.88} />
		</mesh>
	);
}

function SlabMesh({ slab }: { slab: Slab }) {
	const { stone } = getSharedTextures();
	const y = slab.kind === "pad" ? 0.09 : 0.04;
	const h = slab.kind === "pad" ? 0.18 : 0.08;
	return (
		<mesh
			position={[slab.x, y, slab.z]}
			rotation={[0, slab.rotation, 0]}
			castShadow
			receiveShadow
		>
			<boxGeometry args={[slab.w, h, slab.d]} />
			<meshStandardMaterial
				map={slab.kind === "pad" ? stone : undefined}
				color={slab.kind === "pad" ? "#b8b0a4" : "#c8bca0"}
				roughness={0.92}
			/>
		</mesh>
	);
}

function OpeningMesh({ walls, opening }: { walls: Wall[]; opening: Opening }) {
	const pose = openingPose(walls, opening);
	const isDoor = opening.kind === "door";
	const w = opening.width;
	const h = opening.height;
	const sill = isDoor ? 0.05 : 0.95;
	const y = sill + h / 2;
	return (
		<group position={[pose.x, 0, pose.z]} rotation={[0, pose.rotY, 0]}>
			{isDoor ? (
				<>
					<mesh position={[0, 0.08, 0.35]} receiveShadow>
						<boxGeometry args={[1.5, 0.12, 0.65]} />
						<meshStandardMaterial color="#a89880" roughness={0.9} />
					</mesh>
					<mesh position={[0, y, 0.06]} castShadow>
						<boxGeometry args={[w, h, 0.1]} />
						<meshStandardMaterial color="#5c4030" roughness={0.75} />
					</mesh>
					<mesh position={[w * 0.28, y, 0.13]}>
						<sphereGeometry args={[0.04, 8, 8]} />
						<meshStandardMaterial color="#c8a848" metalness={0.8} roughness={0.3} />
					</mesh>
				</>
			) : (
				<group position={[0, y, 0.06]}>
					<mesh>
						<boxGeometry args={[w + 0.1, h + 0.1, 0.07]} />
						<meshStandardMaterial color="#ebe4d6" roughness={0.7} />
					</mesh>
					<mesh position={[0, 0, 0.02]}>
						<boxGeometry args={[w, h, 0.04]} />
						<meshStandardMaterial
							color="#7aa0b8"
							roughness={0.15}
							metalness={0.35}
							emissive="#b8d0e0"
							emissiveIntensity={0.08}
						/>
					</mesh>
					<mesh position={[0, 0, 0.04]}>
						<boxGeometry args={[0.04, h, 0.02]} />
						<meshStandardMaterial color="#d8d0c0" />
					</mesh>
					<mesh position={[0, 0, 0.04]}>
						<boxGeometry args={[w, 0.04, 0.02]} />
						<meshStandardMaterial color="#d8d0c0" />
					</mesh>
				</group>
			)}
		</group>
	);
}

function BuildingsMesh({ builds }: { builds: Builds }) {
	return (
		<group>
			{builds.slabs.map((s) => (
				<SlabMesh key={s.uid} slab={s} />
			))}
			{builds.walls.map((w) => (
				<WallMesh key={w.uid} wall={w} />
			))}
			{builds.openings.map((o) => (
				<OpeningMesh key={o.uid} walls={builds.walls} opening={o} />
			))}
		</group>
	);
}

function FoliageCluster({
	color,
	radius,
	y,
	seed,
	count = 5,
}: {
	color: string;
	radius: number;
	y: number;
	seed: number;
	count?: number;
}) {
	const parts = useMemo(() => {
		const list: { pos: [number, number, number]; r: number; tint: string }[] = [];
		const base = new THREE.Color(color);
		for (let i = 0; i < count; i++) {
			const a = (i / count) * Math.PI * 2 + seed * 0.1;
			const d = radius * (0.15 + (hashStr(`${seed}-${i}`) % 100) / 280);
			const c = base.clone().offsetHSL(
				((hashStr(`h${seed}${i}`) % 20) - 10) / 400,
				0,
				((hashStr(`l${seed}${i}`) % 20) - 10) / 120,
			);
			list.push({
				pos: [
					Math.cos(a) * d,
					((hashStr(`y${seed}${i}`) % 100) / 100 - 0.3) * radius * 0.45,
					Math.sin(a) * d,
				],
				r: radius * (0.55 + (hashStr(`r${seed}${i}`) % 100) / 220),
				tint: `#${c.getHexString()}`,
			});
		}
		return list;
	}, [color, radius, seed, count]);

	const geos = useMemo(
		() => parts.map((p, i) => displaceIcosahedron(p.r, 2, seed + i * 1.7)),
		[parts, seed],
	);

	useEffect(
		() => () => {
			for (const g of geos) g.dispose();
		},
		[geos],
	);

	const wind = useRef<THREE.Group>(null);
	useFrame(({ clock }) => {
		if (!wind.current) return;
		const t = clock.elapsedTime;
		wind.current.rotation.z = Math.sin(t * 0.7 + seed) * 0.025;
		wind.current.rotation.x = Math.cos(t * 0.55 + seed * 0.5) * 0.015;
	});

	return (
		<group ref={wind} position={[0, y, 0]}>
			{parts.map((p, i) => (
				<mesh key={i} geometry={geos[i]} position={p.pos} castShadow>
					<meshStandardMaterial
						color={p.tint}
						roughness={0.82}
						flatShading
					/>
				</mesh>
			))}
		</group>
	);
}

function TreeMesh({
	id,
	color,
	accent,
	height,
	radius,
}: {
	id: string;
	color: string;
	accent: string;
	height: number;
	radius: number;
}) {
	const { bark } = getSharedTextures();
	const seed = hashStr(id);
	const trunkH = height * 0.38;
	const canopyY = trunkH + height * 0.22;

	return (
		<group>
			{/* Root flare / dirt ring */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} receiveShadow>
				<circleGeometry args={[radius * 0.35, 16]} />
				<meshStandardMaterial color="#6a5038" roughness={1} />
			</mesh>
			<mesh position={[0, trunkH / 2, 0]} castShadow>
				<cylinderGeometry args={[radius * 0.1, radius * 0.16, trunkH, 10]} />
				<meshStandardMaterial map={bark} color={accent} roughness={0.95} />
			</mesh>
			{/* Secondary branch stub */}
			<mesh
				position={[radius * 0.22, trunkH * 0.72, 0]}
				rotation={[0, 0, 0.85]}
				castShadow
			>
				<cylinderGeometry args={[radius * 0.04, radius * 0.06, trunkH * 0.35, 6]} />
				<meshStandardMaterial map={bark} color={accent} roughness={0.95} />
			</mesh>
			<FoliageCluster
				color={color}
				radius={radius * 1.15}
				y={canopyY}
				seed={seed}
				count={6}
			/>
			<FoliageCluster
				color={color}
				radius={radius * 0.75}
				y={canopyY + radius * 0.55}
				seed={seed + 9}
				count={4}
			/>
		</group>
	);
}

function PlantMesh({
	catalogId,
	color,
	accent,
	height,
	radius,
	id,
}: {
	catalogId: string;
	color: string;
	accent: string;
	height: number;
	radius: number;
	id: string;
}) {
	const seed = hashStr(id);
	const wind = useRef<THREE.Group>(null);
	useFrame(({ clock }) => {
		if (wind.current)
			wind.current.rotation.y = Math.sin(clock.elapsedTime * 0.9 + seed) * 0.08;
	});

	const stalks = useMemo(() => {
		const n = 14;
		return Array.from({ length: n }, (_, i) => {
			const a = (i / n) * Math.PI * 2 + seed * 0.01;
			const d = radius * (0.15 + (hashStr(`${id}l${i}`) % 70) / 100);
			return {
				x: Math.cos(a) * d,
				z: Math.sin(a) * d,
				h: height * (0.7 + (hashStr(`${id}h${i}`) % 40) / 100),
			};
		});
	}, [id, radius, height, seed]);

	const blooms = useMemo(
		() =>
			Array.from({ length: 7 }, (_, i) => {
				const a = (i / 7) * Math.PI * 2;
				return {
					x: Math.cos(a) * radius * 0.45,
					z: Math.sin(a) * radius * 0.45,
					y: height * (0.35 + (i % 3) * 0.12),
				};
			}),
		[radius, height],
	);

	const fronds = useMemo(
		() =>
			Array.from({ length: 8 }, (_, i) => ({
				rot: (i / 8) * Math.PI * 2,
				len: radius * (1.1 + (i % 3) * 0.15),
			})),
		[radius],
	);

	if (catalogId === "lavender") {
		return (
			<group ref={wind}>
				{stalks.map((s, i) => (
					<group key={i} position={[s.x, 0, s.z]}>
						<mesh position={[0, s.h * 0.35, 0]}>
							<cylinderGeometry args={[0.015, 0.02, s.h * 0.7, 5]} />
							<meshStandardMaterial color={accent} roughness={0.9} />
						</mesh>
						<mesh position={[0, s.h * 0.78, 0]} castShadow>
							<capsuleGeometry args={[0.04, s.h * 0.28, 4, 6]} />
							<meshStandardMaterial color={color} roughness={0.7} />
						</mesh>
					</group>
				))}
			</group>
		);
	}

	if (catalogId === "rose") {
		return (
			<group ref={wind}>
				<mesh position={[0, height * 0.28, 0]} castShadow>
					<sphereGeometry args={[radius * 0.7, 10, 8]} />
					<meshStandardMaterial color={accent} roughness={0.85} flatShading />
				</mesh>
				{blooms.map((b, i) => (
					<mesh key={i} position={[b.x, b.y, b.z]} castShadow>
						<sphereGeometry args={[0.1, 8, 6]} />
						<meshStandardMaterial color={color} roughness={0.55} />
					</mesh>
				))}
			</group>
		);
	}

	if (catalogId === "fern") {
		return (
			<group ref={wind}>
				{fronds.map((f, i) => (
					<mesh
						key={i}
						position={[
							Math.cos(f.rot) * 0.08,
							height * 0.25,
							Math.sin(f.rot) * 0.08,
						]}
						rotation={[0.55, f.rot, 0.15]}
						castShadow
					>
						<coneGeometry args={[0.12, f.len, 5]} />
						<meshStandardMaterial color={color} roughness={0.8} flatShading />
					</mesh>
				))}
			</group>
		);
	}

	return (
		<group ref={wind}>
			<mesh position={[0, height * 0.2, 0]} castShadow>
				<sphereGeometry args={[radius * 0.55, 10, 8]} />
				<meshStandardMaterial color={accent} roughness={0.9} />
			</mesh>
			<FoliageCluster
				color={color}
				radius={radius * 0.95}
				y={height * 0.45}
				seed={seed}
				count={catalogId === "hydrangea" ? 8 : 5}
			/>
		</group>
	);
}

function HedgeMesh({
	color,
	height,
	radius,
	id,
}: {
	color: string;
	height: number;
	radius: number;
	id: string;
}) {
	const bumps = useMemo(
		() =>
			Array.from({ length: 5 }, (_, i) => ({
				x: (i - 2) * radius * 0.35,
				s: 0.85 + (hashStr(`${id}h${i}`) % 30) / 100,
				tint: `#${new THREE.Color(color)
					.offsetHSL(0.01 * (i % 2), 0, (i % 2 === 0 ? 0 : -0.04))
					.getHexString()}`,
			})),
		[id, radius, color],
	);
	return (
		<group>
			{bumps.map((b, i) => (
				<mesh
					key={i}
					position={[b.x, height * 0.48, 0]}
					scale={[1, b.s, 1]}
					castShadow
				>
					<sphereGeometry args={[radius * 0.72, 10, 8]} />
					<meshStandardMaterial color={b.tint} roughness={0.88} flatShading />
				</mesh>
			))}
		</group>
	);
}

function PondMesh({ color, radius }: { color: string; radius: number }) {
	const { stone } = getSharedTextures();
	const water = useRef<THREE.Mesh>(null);
	const rim = useMemo(() => {
		const pts: [number, number, number][] = [];
		for (let i = 0; i < 14; i++) {
			const a = (i / 14) * Math.PI * 2;
			const rr = radius * (0.92 + (i % 3) * 0.04);
			pts.push([Math.cos(a) * rr, 0.08, Math.sin(a) * rr * 0.78]);
		}
		return pts;
	}, [radius]);

	useFrame(({ clock }) => {
		if (!water.current) return;
		const m = water.current.material as THREE.MeshPhysicalMaterial;
		m.thickness = 0.6 + Math.sin(clock.elapsedTime * 1.2) * 0.08;
		water.current.rotation.z = Math.sin(clock.elapsedTime * 0.25) * 0.01;
	});

	return (
		<group>
			{/* Basin bed */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
				<circleGeometry args={[radius * 1.02, 40]} />
				<meshStandardMaterial color="#4a5a3a" roughness={1} />
			</mesh>
			{rim.map((p, i) => (
				<mesh
					key={i}
					position={p}
					castShadow
					rotation={[0.2, i * 0.4, 0.15]}
					scale={0.7 + (i % 3) * 0.15}
				>
					<dodecahedronGeometry args={[0.22, 0]} />
					<meshStandardMaterial map={stone} color="#8a8880" roughness={0.95} />
				</mesh>
			))}
			<mesh ref={water} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
				<circleGeometry args={[radius * 0.86, 48]} />
				<meshPhysicalMaterial
					color={color}
					transmission={0.55}
					opacity={1}
					transparent
					roughness={0.12}
					metalness={0.05}
					ior={1.33}
					thickness={0.65}
					envMapIntensity={0.8}
					attenuationColor="#2a6080"
					attenuationDistance={2.5}
				/>
			</mesh>
			{/* Specular highlight disc */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[radius * 0.2, 0.14, -radius * 0.15]}>
				<circleGeometry args={[radius * 0.22, 16]} />
				<meshBasicMaterial color="#e8f4ff" transparent opacity={0.22} />
			</mesh>
		</group>
	);
}

function WaterfallMesh({
	color,
	accent,
	radius,
}: {
	color: string;
	accent: string;
	radius: number;
}) {
	const { stone } = getSharedTextures();
	const sheet = useRef<THREE.Mesh>(null);
	const mist = useRef<THREE.Points>(null);
	const mistGeo = useMemo(() => {
		const g = new THREE.BufferGeometry();
		const n = 40;
		const pos = new Float32Array(n * 3);
		for (let i = 0; i < n; i++) {
			pos[i * 3] = (Math.random() - 0.5) * 0.5;
			pos[i * 3 + 1] = Math.random() * 1.4;
			pos[i * 3 + 2] = Math.random() * 0.4;
		}
		g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
		return g;
	}, []);

	useFrame(({ clock }) => {
		const t = clock.elapsedTime;
		if (sheet.current) {
			sheet.current.scale.y = 0.95 + Math.sin(t * 5) * 0.05;
			const m = sheet.current.material as THREE.MeshStandardMaterial;
			m.opacity = 0.45 + Math.sin(t * 4) * 0.08;
		}
		if (mist.current) {
			const arr = mist.current.geometry.attributes.position.array as Float32Array;
			for (let i = 0; i < 40; i++) {
				arr[i * 3 + 1] = (arr[i * 3 + 1] + 0.012) % 1.4;
			}
			mist.current.geometry.attributes.position.needsUpdate = true;
		}
	});

	return (
		<group>
			{[0, 1, 2, 3].map((i) => (
				<mesh
					key={i}
					position={[0.12 * (i - 1.5), 0.2 + i * 0.32, -0.25 + i * 0.08]}
					castShadow
					rotation={[0.15, 0.25 * i, 0.08]}
				>
					<dodecahedronGeometry args={[0.38 - i * 0.04, 0]} />
					<meshStandardMaterial
						map={stone}
						color={accent}
						roughness={0.92}
						flatShading
					/>
				</mesh>
			))}
			<mesh ref={sheet} position={[0, 0.95, 0.12]}>
				<planeGeometry args={[0.42, 1.35]} />
				<meshStandardMaterial
					color={color}
					transparent
					opacity={0.5}
					roughness={0.1}
					metalness={0.2}
					side={THREE.DoubleSide}
				/>
			</mesh>
			<points ref={mist} geometry={mistGeo} position={[0, 0.3, 0.2]}>
				<pointsMaterial
					color="#e8f4ff"
					size={0.06}
					transparent
					opacity={0.45}
					depthWrite={false}
				/>
			</points>
			<PondMesh color={color} radius={radius * 0.72} />
		</group>
	);
}

function FountainMesh({ color, accent }: { color: string; accent: string }) {
	const { stone } = getSharedTextures();
	const jet = useRef<THREE.Mesh>(null);
	const ring = useRef<THREE.Mesh>(null);
	useFrame(({ clock }) => {
		const t = clock.elapsedTime;
		if (jet.current) jet.current.scale.y = 0.8 + Math.sin(t * 5) * 0.2;
		if (ring.current) {
			ring.current.scale.setScalar(0.85 + Math.sin(t * 3) * 0.08);
			const m = ring.current.material as THREE.MeshStandardMaterial;
			m.opacity = 0.35 + Math.sin(t * 3) * 0.1;
		}
	});
	return (
		<group>
			<mesh position={[0, 0.18, 0]} castShadow>
				<cylinderGeometry args={[0.78, 0.85, 0.35, 24]} />
				<meshStandardMaterial map={stone} color={accent} roughness={0.7} />
			</mesh>
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.36, 0]}>
				<ringGeometry args={[0.35, 0.7, 24]} />
				<meshPhysicalMaterial
					color={color}
					transmission={0.4}
					roughness={0.15}
					thickness={0.3}
					transparent
				/>
			</mesh>
			<mesh position={[0, 0.65, 0]} castShadow>
				<cylinderGeometry args={[0.14, 0.2, 0.6, 12]} />
				<meshStandardMaterial map={stone} color={accent} roughness={0.65} />
			</mesh>
			<mesh ref={jet} position={[0, 1.25, 0]}>
				<cylinderGeometry args={[0.03, 0.07, 0.85, 8]} />
				<meshStandardMaterial color="#c8e4f4" transparent opacity={0.55} />
			</mesh>
			<mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.95, 0]}>
				<ringGeometry args={[0.08, 0.28, 16]} />
				<meshStandardMaterial color="#d8eef8" transparent opacity={0.4} />
			</mesh>
		</group>
	);
}

function BenchMesh({ color }: { color: string }) {
	const { bark } = getSharedTextures();
	return (
		<group>
			{[ -0.52, 0.52 ].map((x) => (
				<mesh key={x} position={[x, 0.2, 0]} castShadow>
					<boxGeometry args={[0.08, 0.4, 0.42]} />
					<meshStandardMaterial map={bark} color={color} roughness={0.9} />
				</mesh>
			))}
			{[ -0.12, 0.02, 0.12 ].map((z, i) => (
				<mesh key={i} position={[0, 0.42, z]} castShadow>
					<boxGeometry args={[1.35, 0.05, 0.12]} />
					<meshStandardMaterial map={bark} color={color} roughness={0.85} />
				</mesh>
			))}
			<mesh position={[0, 0.62, -0.18]} castShadow>
				<boxGeometry args={[1.35, 0.4, 0.06]} />
				<meshStandardMaterial map={bark} color={color} roughness={0.85} />
			</mesh>
		</group>
	);
}

function PergolaMesh({ color }: { color: string }) {
	const { bark } = getSharedTextures();
	const posts: [number, number][] = [
		[-1.4, -1],
		[1.4, -1],
		[-1.4, 1],
		[1.4, 1],
	];
	return (
		<group>
			{posts.map(([x, z], i) => (
				<mesh key={i} position={[x, 1.25, z]} castShadow>
					<boxGeometry args={[0.14, 2.5, 0.14]} />
					<meshStandardMaterial map={bark} color={color} roughness={0.9} />
				</mesh>
			))}
			{[-0.9, -0.3, 0.3, 0.9].map((z, i) => (
				<mesh key={`b${i}`} position={[0, 2.52, z]} castShadow>
					<boxGeometry args={[3.1, 0.1, 0.1]} />
					<meshStandardMaterial map={bark} color={color} roughness={0.85} />
				</mesh>
			))}
			{[-1.2, -0.4, 0.4, 1.2].map((x, i) => (
				<mesh key={`c${i}`} position={[x, 2.6, 0]} castShadow>
					<boxGeometry args={[0.08, 0.08, 2.3]} />
					<meshStandardMaterial map={bark} color={color} roughness={0.85} />
				</mesh>
			))}
			{/* Climbing vine hint */}
			{[0, 1, 2].map((i) => (
				<mesh
					key={`v${i}`}
					position={[-1.4 + i * 0.05, 1.4 + i * 0.3, -1 + i * 0.08]}
					castShadow
				>
					<sphereGeometry args={[0.18, 8, 6]} />
					<meshStandardMaterial color="#4a7a3a" roughness={0.85} />
				</mesh>
			))}
		</group>
	);
}

function RocksMesh({ color }: { color: string }) {
	const { stone } = getSharedTextures();
	const rocks = useMemo(
		() => [
			{ p: [0, 0.28, 0] as const, r: 0.42, rot: [0.3, 0.5, 0.1] as const, s: 1 },
			{ p: [0.48, 0.2, 0.22] as const, r: 0.3, rot: [0.6, -0.4, 0.2] as const, s: 0.9 },
			{ p: [-0.4, 0.16, 0.28] as const, r: 0.24, rot: [0.2, 1.1, 0] as const, s: 1.1 },
			{ p: [0.15, 0.14, -0.35] as const, r: 0.2, rot: [0.4, 0.2, 0.5] as const, s: 0.85 },
		],
		[],
	);
	return (
		<group>
			{rocks.map((r, i) => (
				<mesh
					key={i}
					position={r.p}
					rotation={r.rot}
					scale={r.s}
					castShadow
					receiveShadow
				>
					<dodecahedronGeometry args={[r.r, 1]} />
					<meshStandardMaterial
						map={stone}
						color={i === 2 ? "#7a7870" : color}
						roughness={0.95}
						flatShading
					/>
				</mesh>
			))}
		</group>
	);
}

function PlacedMeshes({ items }: { items: PlacedItem[] }) {
	return (
		<>
			{items.map((it) => {
				const cat = BY_ID[it.catalogId];
				if (!cat) return null;
				return (
					<group key={it.uid} position={[it.x, 0, it.z]} rotation={[0, it.rotation, 0]}>
						{cat.kind === "tree" ? (
							<TreeMesh
								id={it.uid}
								color={cat.color}
								accent={cat.accent}
								height={cat.height}
								radius={cat.radius}
							/>
						) : cat.id === "hedge" ? (
							<HedgeMesh
								id={it.uid}
								color={cat.color}
								height={cat.height}
								radius={cat.radius}
							/>
						) : cat.kind === "plant" ? (
							<PlantMesh
								id={it.uid}
								catalogId={cat.id}
								color={cat.color}
								accent={cat.accent}
								height={cat.height}
								radius={cat.radius}
							/>
						) : cat.id === "pond" ? (
							<PondMesh color={cat.color} radius={cat.radius} />
						) : cat.id === "waterfall" ? (
							<WaterfallMesh
								color={cat.color}
								accent={cat.accent}
								radius={cat.radius}
							/>
						) : cat.id === "fountain" ? (
							<FountainMesh color={cat.color} accent={cat.accent} />
						) : cat.id === "bench" ? (
							<BenchMesh color={cat.color} />
						) : cat.id === "pergola" ? (
							<PergolaMesh color={cat.color} />
						) : cat.id === "rocks" ? (
							<RocksMesh color={cat.color} />
						) : null}
					</group>
				);
			})}
		</>
	);
}

function Scene({ lot, builds, grid, items }: Props) {
	const span = Math.max(lot.w, lot.d);
	return (
		<>
			<ToneAndShadows />
			<SkyDome />
			<ambientLight intensity={0.32} />
			<hemisphereLight args={["#d8e8f8", "#5a7040", 0.55]} />
			<directionalLight
				castShadow
				position={[14, 20, 10]}
				intensity={1.45}
				color="#fff2dc"
				shadow-mapSize={[2048, 2048]}
				shadow-bias={-0.00025}
				shadow-normalBias={0.03}
				shadow-camera-far={span * 3}
				shadow-camera-left={-span}
				shadow-camera-right={span}
				shadow-camera-top={span * 0.9}
				shadow-camera-bottom={-span * 0.9}
			/>
			<directionalLight position={[-8, 6, -6]} intensity={0.25} color="#a8c0e0" />
			<Orbit />
			<Surroundings lot={lot} />
			<GroundMesh grid={grid} lot={lot} builds={builds} />
			<BuildingsMesh builds={builds} />
			<PlacedMeshes items={items} />
		</>
	);
}

export default function View3D({ lot, builds, grid, items }: Props) {
	return (
		<Canvas
			shadows
			camera={{ position: [12, 9, 14], fov: 40, near: 0.1, far: 120 }}
			gl={{ antialias: true, powerPreference: "high-performance" }}
			dpr={[1, 1.75]}
			style={{ width: "100%", height: "100%", display: "block" }}
		>
			<Scene lot={lot} builds={builds} grid={grid} items={items} />
		</Canvas>
	);
}
