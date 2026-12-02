import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RES, type Field } from "./engine";

interface Props {
	field: Field | null;
	exaggeration: number;
	wireframe: boolean;
	flat: boolean;
	spin: boolean;
	/** Show a body of water covering everything below `seaLevel`. */
	ocean: boolean;
	/** Water surface height in heightmap units (0..1, same scale as the terrain before exaggeration). */
	seaLevel: number;
	registerCanvas?: (canvas: HTMLCanvasElement | null) => void;
}

const RAMP: [number, [number, number, number]][] = [
	[0, [46, 90, 107]],
	[0.22, [217, 201, 163]],
	[0.42, [122, 154, 109]],
	[0.6, [138, 111, 82]],
	[0.78, [107, 111, 114]],
	[1, [242, 244, 244]],
];

function rampColor(t: number, out: [number, number, number]) {
	const x = Math.min(1, Math.max(0, t));
	for (let s = 0; s < RAMP.length - 1; s++) {
		const [t0, c0] = RAMP[s]!;
		const [t1, c1] = RAMP[s + 1]!;
		if (x >= t0 && x <= t1) {
			const f = (x - t0) / Math.max(1e-6, t1 - t0);
			out[0] = c0[0] + (c1[0] - c0[0]) * f;
			out[1] = c0[1] + (c1[1] - c0[1]) * f;
			out[2] = c0[2] + (c1[2] - c0[2]) * f;
			return;
		}
	}
	const last = RAMP[RAMP.length - 1]![1];
	out[0] = last[0];
	out[1] = last[1];
	out[2] = last[2];
}

function TerrainMesh({
	field,
	exaggeration,
	wireframe,
	flat,
}: {
	field: Field | null;
	exaggeration: number;
	wireframe: boolean;
	flat: boolean;
}) {
	const { geometry, positions, colors } = useMemo(() => {
		const vertexCount = RES * RES;
		const positions = new Float32Array(vertexCount * 3);
		const colors = new Float32Array(vertexCount * 3);
		const indices: number[] = [];
		for (let y = 0; y < RES - 1; y++) {
			for (let x = 0; x < RES - 1; x++) {
				const a = y * RES + x;
				const b = a + 1;
				const c = a + RES;
				const d = c + 1;
				indices.push(a, c, b, b, c, d);
			}
		}
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
		geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
		geometry.setIndex(indices);
		return { geometry, positions, colors };
	}, []);

	useEffect(() => () => geometry.dispose(), [geometry]);

	useLayoutEffect(() => {
		const heights = new Float32Array(RES * RES);
		if (field) {
			for (let i = 0; i < RES * RES; i++) heights[i] = field[i] ?? 0;
		}
		const rgb: [number, number, number] = [0, 0, 0];
		for (let y = 0; y < RES; y++) {
			for (let x = 0; x < RES; x++) {
				const i = y * RES + x;
				const h = heights[i]!;
				positions[i * 3] = (x / (RES - 1) - 0.5) * 2;
				positions[i * 3 + 1] = h * exaggeration;
				positions[i * 3 + 2] = (y / (RES - 1) - 0.5) * 2;

				// Slope → mix toward rock grey on steep faces.
				const hx = heights[y * RES + Math.min(RES - 1, x + 1)]! - heights[y * RES + Math.max(0, x - 1)]!;
				const hy = heights[Math.min(RES - 1, y + 1) * RES + x]! - heights[Math.max(0, y - 1) * RES + x]!;
				const slope = Math.min(1, Math.hypot(hx, hy) * 4 * exaggeration);
				rampColor(h, rgb);
				const rockMix = slope * 0.55;
				colors[i * 3] = (rgb[0] * (1 - rockMix) + 107 * rockMix) / 255;
				colors[i * 3 + 1] = (rgb[1] * (1 - rockMix) + 111 * rockMix) / 255;
				colors[i * 3 + 2] = (rgb[2] * (1 - rockMix) + 114 * rockMix) / 255;
			}
		}
		geometry.attributes.position!.needsUpdate = true;
		geometry.attributes.color!.needsUpdate = true;
		geometry.computeVertexNormals();
	}, [field, exaggeration, geometry, positions, colors]);

	const materialRef = useRef<THREE.MeshStandardMaterial>(null);
	useEffect(() => {
		const m = materialRef.current;
		if (!m) return;
		m.wireframe = wireframe;
		m.flatShading = flat;
		m.needsUpdate = true;
	}, [wireframe, flat]);

	return (
		<mesh geometry={geometry}>
			<meshStandardMaterial ref={materialRef} vertexColors roughness={0.95} metalness={0} />
		</mesh>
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
	exaggeration,
	wireframe,
	flat,
	spin,
	ocean,
	seaLevel,
	registerCanvas,
}: Props) {
	const registerRef = useRef(registerCanvas);
	registerRef.current = registerCanvas;

	useEffect(() => () => registerRef.current?.(null), []);

	// The water sits in the same (exaggerated) space as the terrain,
	// so a sea level of 0.3 always cuts the same contour regardless of the Height slider.
	const seaTop = Math.max(0.002, seaLevel * exaggeration);

	return (
		<div className="absolute inset-0" aria-label="3D terrain preview">
			<Canvas
				flat
				camera={{ position: [1.7, 1.55, 1.7], fov: 42, near: 0.05, far: 100 }}
				gl={{ antialias: true, alpha: true, preserveDrawingBuffer: true }}
				onCreated={(state) => {
					state.gl.setClearColor(0x000000, 0);
					state.gl.domElement.style.cursor = "default";
					registerRef.current?.(state.gl.domElement);
				}}
			>
				<fog attach="fog" args={[0xe4e8ea, 4.5, 10]} />
				<hemisphereLight args={[0xffffff, 0x8fb0b9, 1.15]} />
				<directionalLight position={[2.5, 4, 1.5]} intensity={1.6} />
				<directionalLight position={[-2, 1.5, -2]} intensity={0.4} color={0xd5e0e6} />
				<TerrainMesh field={field} exaggeration={exaggeration} wireframe={wireframe} flat={flat} />
				{/* Ocean: a translucent water volume the size of the map, top face at the sea level. */}
				<mesh
					visible={ocean && seaLevel > 0}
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
