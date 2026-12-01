import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type MutableRefObject,
} from "react";
import {
	AdditiveBlending,
	CanvasTexture,
	Color,
	Group,
	MathUtils,
	Mesh,
	Points,
	type PerspectiveCamera,
} from "three";
import Hud from "./Hud";
import { buildTerrain, type SurveyMark } from "./mesh";
import { sampleHeight } from "./noise";

const BG = "#09090b";

export default function Ridge() {
	const [seed, setSeed] = useState(42);
	const [progress, setProgress] = useState(0);
	const progressRef = useRef(0);
	const targetRef = useRef(0);
	const rootRef = useRef<HTMLDivElement>(null);

	const terrain = useMemo(() => buildTerrain(seed, 320), [seed]);

	useEffect(() => {
		const el = rootRef.current;
		if (!el) return;

		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			// Longer peninsula → slower progress so the run feels ~4 pages deep.
			const delta = Math.sign(e.deltaY) * Math.min(0.018, Math.abs(e.deltaY) * 0.00022);
			targetRef.current = MathUtils.clamp(targetRef.current + delta, 0, 1);
		};

		let touchY = 0;
		const onTouchStart = (e: TouchEvent) => {
			touchY = e.touches[0]?.clientY ?? 0;
		};
		const onTouchMove = (e: TouchEvent) => {
			const y = e.touches[0]?.clientY ?? touchY;
			const dy = touchY - y;
			touchY = y;
			targetRef.current = MathUtils.clamp(targetRef.current + dy * 0.00085, 0, 1);
			e.preventDefault();
		};

		el.addEventListener("wheel", onWheel, { passive: false });
		el.addEventListener("touchstart", onTouchStart, { passive: true });
		el.addEventListener("touchmove", onTouchMove, { passive: false });
		return () => {
			el.removeEventListener("wheel", onWheel);
			el.removeEventListener("touchstart", onTouchStart);
			el.removeEventListener("touchmove", onTouchMove);
		};
	}, []);

	useEffect(() => {
		let frame = 0;
		const tick = () => {
			progressRef.current += (targetRef.current - progressRef.current) * 0.085;
			setProgress(progressRef.current);
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, []);

	const elev =
		sampleHeight(0, MathUtils.lerp(-terrain.size * 0.42, terrain.size * 0.42, progress), seed) *
		terrain.heightScale;

	const shell: CSSProperties = {
		position: "relative",
		height: "calc(100dvh - 13.5rem)",
		minHeight: 420,
		overflow: "hidden",
		background: BG,
		borderRadius: 2,
		touchAction: "none",
		userSelect: "none",
	};

	return (
		<div ref={rootRef} style={shell}>
			<Canvas
				dpr={[1, 1.75]}
				gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
				camera={{ fov: 42, near: 0.5, far: 1600, position: [0, 40, 80] }}
				style={{ position: "absolute", inset: 0 }}
				onCreated={({ gl }) => {
					gl.setClearColor(new Color(BG), 1);
				}}
			>
				<fog attach="fog" args={[BG, 120, 520]} />
				<ambientLight intensity={0.28} />
				<directionalLight position={[80, 120, 60]} intensity={1.7} color="#e8e8f0" />
				<directionalLight position={[-50, 40, -30]} intensity={0.5} color="#ff4040" />
				<hemisphereLight args={["#3a3a48", "#08080a", 0.45]} />
				<TerrainMesh geometry={terrain.geometry} />
				<Ocean size={terrain.size} />
				<CloudDeck seed={seed} size={terrain.size} heightScale={terrain.heightScale} />
				<SurveyNodes marks={terrain.marks} progress={progress} />
				<ScrollCamera
					progressRef={progressRef}
					size={terrain.size}
					seed={seed}
					heightScale={terrain.heightScale}
				/>
			</Canvas>

			<Hud
				progress={progress}
				marks={terrain.marks}
				elev={elev}
				seed={seed}
				onReseed={() => setSeed((s) => (s * 1103515245 + 12345) >>> 0)}
			/>
		</div>
	);
}

function TerrainMesh({ geometry }: { geometry: ReturnType<typeof buildTerrain>["geometry"] }) {
	return (
		<mesh geometry={geometry}>
			<meshStandardMaterial
				vertexColors
				flatShading
				roughness={0.92}
				metalness={0.08}
			/>
		</mesh>
	);
}

function Ocean({ size }: { size: number }) {
	return (
		<>
			{/* Deep water around the peninsula tip */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, size * 0.32]}>
				<planeGeometry args={[size * 1.5, size * 0.85]} />
				<meshStandardMaterial color="#050508" roughness={0.98} metalness={0.02} />
			</mesh>
			{/* Tight red wash only along the shoreline tip */}
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, size * 0.42]}>
				<circleGeometry args={[size * 0.16, 48]} />
				<meshBasicMaterial
					color="#ff1818"
					transparent
					opacity={0.18}
					blending={AdditiveBlending}
					depthWrite={false}
				/>
			</mesh>
		</>
	);
}

function makeCloudSprite() {
	const size = 64;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d")!;
	const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
	g.addColorStop(0, "rgba(255,255,255,0.95)");
	g.addColorStop(0.35, "rgba(240,240,248,0.45)");
	g.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, size, size);
	const tex = new CanvasTexture(canvas);
	tex.needsUpdate = true;
	return tex;
}

function CloudDeck({
	seed,
	size,
	heightScale,
}: {
	seed: number;
	size: number;
	heightScale: number;
}) {
	const ref = useRef<Points>(null);
	const map = useMemo(() => makeCloudSprite(), []);
	const positions = useMemo(() => {
		const count = 70;
		const pos = new Float32Array(count * 3);
		let wrote = 0;
		for (let i = 0; i < count * 2 && wrote < count; i++) {
			// Clouds gather on the high peak end (−Z), not over the ocean tip.
			const t = (i % count) / count;
			const ang = t * Math.PI * 5.4 + seed * 0.01 + i * 0.17;
			const r = 3 + (i % 9) * 1.1;
			const x = Math.cos(ang) * r * (0.3 + (i % 4) * 0.08);
			const z = -size * 0.4 + t * size * 0.35 + Math.sin(ang * 0.6) * 6;
			const h = sampleHeight(x, z, seed) * heightScale;
			if (h < heightScale * 0.18) continue;
			pos[wrote * 3] = x;
			pos[wrote * 3 + 1] = h + 2.8 + (i % 5) * 0.35;
			pos[wrote * 3 + 2] = z;
			wrote++;
		}
		return pos;
	}, [seed, size, heightScale]);

	useFrame(({ clock }) => {
		const p = ref.current;
		if (!p) return;
		p.position.x = Math.sin(clock.elapsedTime * 0.07) * 1.2;
	});

	return (
		<points ref={ref}>
			<bufferGeometry>
				<bufferAttribute attach="attributes-position" args={[positions, 3]} />
			</bufferGeometry>
			<pointsMaterial
				map={map}
				color="#f4f4fa"
				size={3.2}
				sizeAttenuation
				transparent
				opacity={0.45}
				depthWrite={false}
				blending={AdditiveBlending}
			/>
		</points>
	);
}

function SurveyNodes({ marks, progress }: { marks: SurveyMark[]; progress: number }) {
	const group = useRef<Group>(null);
	const links = useMemo(() => {
		const pts: number[] = [];
		const sorted = [...marks].sort((a, b) => a.z - b.z);
		for (let i = 0; i < sorted.length - 1; i++) {
			const a = sorted[i]!;
			const b = sorted[i + 1]!;
			if (Math.hypot(a.x - b.x, a.z - b.z) > 48) continue;
			pts.push(a.x, a.y + 0.15, a.z, b.x, b.y + 0.15, b.z);
		}
		return new Float32Array(pts);
	}, [marks]);

	useFrame(() => {
		if (!group.current) return;
		const pulse = 0.7 + Math.sin(performance.now() * 0.004) * 0.25;
		group.current.children.forEach((child, i) => {
			if (!(child instanceof Mesh)) return;
			const mat = child.material as { emissiveIntensity?: number };
			const on = Math.abs(i / Math.max(1, marks.length - 1) - progress) < 0.07;
			if (mat.emissiveIntensity != null) mat.emissiveIntensity = on ? pulse * 2.4 : 0.85;
		});
	});

	return (
		<group ref={group}>
			{marks.map((m) => (
				<mesh key={m.id} position={[m.x, m.y, m.z]}>
					<sphereGeometry args={[0.32, 12, 12]} />
					<meshStandardMaterial color="#ff2a2a" emissive="#ff1212" emissiveIntensity={0.95} />
				</mesh>
			))}
			{links.length > 0 && (
				<lineSegments>
					<bufferGeometry>
						<bufferAttribute attach="attributes-position" args={[links, 3]} />
					</bufferGeometry>
					<lineBasicMaterial color="#ffffff" transparent opacity={0.4} />
				</lineSegments>
			)}
		</group>
	);
}

function ScrollCamera({
	progressRef,
	size,
	seed,
	heightScale,
}: {
	progressRef: MutableRefObject<number>;
	size: number;
	seed: number;
	heightScale: number;
}) {
	const { camera } = useThree();
	const look = useRef({ x: 0, y: 14, z: 0 });

	useFrame((_, dt) => {
		const p = progressRef.current;
		// Travel peak (−Z) → ocean tip (+Z) across the long peninsula.
		const focusZ = MathUtils.lerp(-size * 0.42, size * 0.42, p);
		const ground = sampleHeight(0, focusZ, seed) * heightScale;

		// p=0: look past the mountain toward the horizon.
		// p=1: nearly full bird's-eye over the coastal V.
		const camX = MathUtils.lerp(6, 2, p);
		const camY = MathUtils.lerp(ground + 22, 280, p);
		const camZ = MathUtils.lerp(focusZ + 62, focusZ + 18, p);

		const lx = 0;
		const ly = MathUtils.lerp(ground + 10, 2, p);
		const lz = MathUtils.lerp(focusZ - 95, focusZ - 6, p);

		const damp = Math.min(1, dt * 3.6);
		camera.position.x += (camX - camera.position.x) * damp;
		camera.position.y += (camY - camera.position.y) * damp;
		camera.position.z += (camZ - camera.position.z) * damp;
		look.current.x += (lx - look.current.x) * damp;
		look.current.y += (ly - look.current.y) * damp;
		look.current.z += (lz - look.current.z) * damp;

		const persp = camera as PerspectiveCamera;
		persp.fov = MathUtils.lerp(46, 38, p);
		persp.updateProjectionMatrix();
		persp.lookAt(look.current.x, look.current.y, look.current.z);
	});

	return null;
}
