import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode,
} from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
	DEFAULT_PARAMS,
	barkColor,
	generateTree,
	leafColor,
	leafShapeLabel,
	rootColor,
	type TreeParams,
} from "./tree";
import { createBarkTexture, createGroundTexture, createLeafTexture } from "./textures";

type SliderDef = {
	key: keyof TreeParams;
	label: string;
	min: number;
	max: number;
	step: number;
};

type SectionId = "structure" | "branches" | "roots" | "leaves" | "color";

const SECTIONS: { id: SectionId; label: string; sliders: SliderDef[] }[] = [
	{
		id: "structure",
		label: "Structure",
		sliders: [
			{ key: "levels", label: "Levels", min: 1, max: 4, step: 1 },
			{ key: "sections", label: "Sections", min: 4, max: 16, step: 1 },
			{ key: "segments", label: "Segments", min: 3, max: 10, step: 1 },
			{ key: "length", label: "Length", min: 4, max: 14, step: 0.1 },
			{ key: "radius", label: "Radius", min: 0.15, max: 1, step: 0.01 },
			{ key: "lengthDecay", label: "Length decay", min: 0.45, max: 0.9, step: 0.01 },
			{ key: "radiusDecay", label: "Radius decay", min: 0.35, max: 0.85, step: 0.01 },
		],
	},
	{
		id: "branches",
		label: "Branches",
		sliders: [
			{ key: "children", label: "Children", min: 0, max: 10, step: 1 },
			{ key: "start", label: "Start", min: 0.05, max: 0.8, step: 0.01 },
			{ key: "angle", label: "Angle", min: 15, max: 90, step: 1 },
			{ key: "gnarliness", label: "Gnarliness", min: 0, max: 0.35, step: 0.01 },
			{ key: "force", label: "Force", min: 0, max: 0.12, step: 0.005 },
			{ key: "twist", label: "Twist", min: -0.15, max: 0.15, step: 0.005 },
			{ key: "taper", label: "Taper", min: 0.2, max: 1, step: 0.01 },
		],
	},
	{
		id: "roots",
		label: "Roots",
		sliders: [
			{ key: "rootCount", label: "Count", min: 0, max: 10, step: 1 },
			{ key: "rootLength", label: "Length", min: 0.4, max: 5, step: 0.1 },
			{ key: "rootRadius", label: "Radius", min: 0.05, max: 0.5, step: 0.01 },
			{ key: "rootGnarliness", label: "Gnarliness", min: 0, max: 0.4, step: 0.01 },
			{ key: "rootForce", label: "Force", min: 0, max: 0.15, step: 0.005 },
		],
	},
	{
		id: "leaves",
		label: "Leaves",
		sliders: [
			{ key: "leafShape", label: "Shape", min: 0, max: 2, step: 0.01 },
			{ key: "leafCount", label: "Count", min: 0, max: 40, step: 1 },
			{ key: "leafSize", label: "Size", min: 0.2, max: 1.8, step: 0.01 },
			{ key: "leafVariance", label: "Variance", min: 0, max: 0.8, step: 0.01 },
			{ key: "leafAngle", label: "Angle", min: 0, max: 90, step: 1 },
			{ key: "leafStart", label: "Start", min: 0, max: 0.9, step: 0.01 },
		],
	},
	{
		id: "color",
		label: "Color",
		sliders: [
			{ key: "barkHue", label: "Bark hue", min: 0, max: 50, step: 1 },
			{ key: "barkSat", label: "Bark sat", min: 0, max: 50, step: 1 },
			{ key: "barkLight", label: "Bark light", min: 12, max: 55, step: 1 },
			{ key: "barkScale", label: "Bark scale", min: 0.5, max: 6, step: 0.1 },
			{ key: "leafHue", label: "Leaf hue", min: 50, max: 160, step: 1 },
			{ key: "leafSat", label: "Leaf sat", min: 10, max: 80, step: 1 },
			{ key: "leafLight", label: "Leaf light", min: 18, max: 55, step: 1 },
		],
	},
];

export default function Tree() {
	const [params, setParams] = useState<TreeParams>(DEFAULT_PARAMS);
	const [open, setOpen] = useState(true);
	const [expanded, setExpanded] = useState<Record<SectionId, boolean>>({
		structure: true,
		branches: true,
		roots: false,
		leaves: false,
		color: false,
	});

	const meshes = useMemo(() => generateTree(params), [params]);

	const barkMap = useMemo(() => createBarkTexture(params.seed), [params.seed]);
	const leafMap = useMemo(() => createLeafTexture(params.leafShape), [params.leafShape]);
	const groundMap = useMemo(() => createGroundTexture(), []);

	useEffect(() => {
		return () => {
			meshes.branches.dispose();
			meshes.roots.dispose();
			meshes.leaves.dispose();
		};
	}, [meshes]);

	useEffect(() => {
		return () => {
			barkMap.dispose();
			leafMap.dispose();
		};
	}, [barkMap, leafMap]);

	useEffect(() => () => groundMap.dispose(), [groundMap]);

	function setNum<K extends keyof TreeParams>(key: K, value: number) {
		setParams((prev) => ({ ...prev, [key]: value }));
	}

	return (
		<div style={styles.root}>
			<div style={styles.viewport}>
				<Canvas
					camera={{ position: [10, 7, 12], fov: 36, near: 0.1, far: 200 }}
					gl={{ antialias: true }}
					dpr={[1, 1.75]}
					style={{ width: "100%", height: "100%" }}
				>
					<color attach="background" args={["#c5d2bc"]} />
					<fog attach="fog" args={["#c5d2bc", 24, 55]} />
					<hemisphereLight args={["#eef3ea", "#6d7c58", 0.9]} />
					<directionalLight position={[7, 14, 5]} intensity={1.1} />
					<directionalLight position={[-5, 3, -7]} intensity={0.25} />

					<mesh geometry={meshes.branches}>
						<meshStandardMaterial
							map={barkMap}
							color={barkColor(params)}
							roughness={0.92}
							metalness={0}
						/>
					</mesh>
					<mesh geometry={meshes.roots}>
						<meshStandardMaterial
							map={barkMap}
							color={rootColor(params)}
							roughness={1}
							metalness={0}
						/>
					</mesh>
					<mesh geometry={meshes.leaves}>
						<meshStandardMaterial
							map={leafMap}
							color={leafColor(params)}
							roughness={0.78}
							metalness={0}
							transparent
							alphaTest={0.35}
							side={THREE.DoubleSide}
							depthWrite
						/>
					</mesh>

					<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
						<circleGeometry args={[20, 48]} />
						<meshStandardMaterial map={groundMap} color="#9aab78" roughness={1} />
					</mesh>

					<CameraOrbit target={[0, params.length * 0.35, 0]} />
				</Canvas>
			</div>

			<div style={styles.chrome}>
				<button type="button" style={styles.toggle} onClick={() => setOpen((v) => !v)}>
					{open ? "Hide controls" : "Show controls"}
				</button>

				{open && (
					<aside style={styles.panel}>
						<div style={styles.panelHead}>
							<span style={styles.title}>Grove</span>
							<span style={styles.seed}>seed {params.seed}</span>
						</div>

						<div style={styles.actions}>
							<button
								type="button"
								style={styles.btn}
								onClick={() =>
									setParams((p) => ({
										...p,
										seed: (Math.random() * 0xffffffff) >>> 0,
									}))
								}
							>
								New seed
							</button>
							<button
								type="button"
								style={styles.btnGhost}
								onClick={() => setParams({ ...DEFAULT_PARAMS })}
							>
								Reset
							</button>
						</div>

						<p style={styles.hint}>Drag to orbit · scroll to zoom</p>

						{SECTIONS.map((section) => (
							<Accordion
								key={section.id}
								label={section.label}
								open={expanded[section.id]}
								onToggle={() =>
									setExpanded((prev) => ({ ...prev, [section.id]: !prev[section.id] }))
								}
							>
								{section.sliders.map((s) => (
									<SliderRow
										key={s.key}
										label={s.label}
										min={s.min}
										max={s.max}
										step={s.step}
										value={params[s.key]}
										display={
											s.key === "leafShape" ? leafShapeLabel(params.leafShape) : undefined
										}
										onChange={(v) => setNum(s.key, v)}
									/>
								))}
							</Accordion>
						))}
					</aside>
				)}
			</div>
		</div>
	);
}

function CameraOrbit({ target }: { target: [number, number, number] }) {
	const { camera, gl } = useThree();
	const controls = useRef<OrbitControls | null>(null);

	useEffect(() => {
		const c = new OrbitControls(camera, gl.domElement);
		c.enableDamping = true;
		c.dampingFactor = 0.06;
		c.minDistance = 4;
		c.maxDistance = 40;
		c.maxPolarAngle = Math.PI * 0.56;
		c.target.set(...target);
		controls.current = c;
		return () => c.dispose();
	}, [camera, gl]);

	useEffect(() => {
		controls.current?.target.set(...target);
	}, [target]);

	useFrame(() => controls.current?.update());
	return null;
}

function Accordion({
	label,
	open,
	onToggle,
	children,
}: {
	label: string;
	open: boolean;
	onToggle: () => void;
	children: ReactNode;
}) {
	return (
		<div style={styles.accordion}>
			<button type="button" style={styles.accordionBtn} aria-expanded={open} onClick={onToggle}>
				<span>{label}</span>
				<span style={styles.chevron}>{open ? "−" : "+"}</span>
			</button>
			{open && <div style={styles.accordionBody}>{children}</div>}
		</div>
	);
}

function SliderRow({
	label,
	min,
	max,
	step,
	value,
	display: displayOverride,
	onChange,
}: {
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
	display?: string;
	onChange: (v: number) => void;
}) {
	const display =
		displayOverride ??
		(step < 1 ? Number(value).toFixed(step < 0.01 ? 3 : 2) : String(Math.round(Number(value))));
	return (
		<label style={styles.row}>
			<span style={styles.label}>
				{label} <em style={styles.val}>{display}</em>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				onChange={(e) => onChange(Number(e.target.value))}
				style={styles.range}
			/>
		</label>
	);
}

const styles: Record<string, CSSProperties> = {
	root: {
		position: "relative",
		height: "calc(100dvh - 13.5rem)",
		minHeight: 420,
		overflow: "hidden",
		borderRadius: 4,
		background: "#c5d2bc",
		isolation: "isolate",
	},
	viewport: { position: "absolute", inset: 0 },
	chrome: {
		position: "absolute",
		inset: "0 auto 0 0",
		display: "flex",
		flexDirection: "column",
		alignItems: "flex-start",
		gap: 8,
		padding: 12,
		pointerEvents: "none",
		maxWidth: "min(100%, 320px)",
		zIndex: 2,
	},
	toggle: {
		pointerEvents: "auto",
		border: "1px solid rgba(40, 48, 32, 0.25)",
		background: "rgba(248, 244, 232, 0.9)",
		color: "#2a3224",
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		fontSize: 12,
		letterSpacing: "0.04em",
		padding: "6px 10px",
		cursor: "pointer",
		backdropFilter: "blur(6px)",
	},
	panel: {
		pointerEvents: "auto",
		width: "min(100%, 280px)",
		maxHeight: "calc(100% - 48px)",
		overflow: "auto",
		padding: "14px 14px 12px",
		background: "rgba(248, 244, 232, 0.94)",
		border: "1px solid rgba(40, 48, 32, 0.2)",
		backdropFilter: "blur(8px)",
		color: "#2a3224",
		fontFamily: '"IBM Plex Sans", "Segoe UI", sans-serif',
		boxShadow: "0 10px 30px rgba(30, 36, 24, 0.12)",
	},
	panelHead: {
		display: "flex",
		alignItems: "baseline",
		justifyContent: "space-between",
		gap: 8,
		marginBottom: 10,
	},
	title: {
		fontFamily: '"Fraunces", "Iowan Old Style", Georgia, serif',
		fontSize: 22,
		fontWeight: 560,
		letterSpacing: "-0.02em",
		lineHeight: 1,
	},
	seed: {
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		fontSize: 11,
		opacity: 0.65,
	},
	actions: { display: "flex", gap: 8, marginBottom: 6 },
	hint: {
		margin: "0 0 8px",
		fontSize: 11,
		opacity: 0.55,
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
	},
	btn: {
		border: "1px solid #2a3224",
		background: "#2a3224",
		color: "#f4efdf",
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		fontSize: 11,
		letterSpacing: "0.04em",
		padding: "7px 10px",
		cursor: "pointer",
	},
	btnGhost: {
		border: "1px solid rgba(42, 50, 36, 0.35)",
		background: "transparent",
		color: "#2a3224",
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		fontSize: 11,
		letterSpacing: "0.04em",
		padding: "7px 10px",
		cursor: "pointer",
	},
	accordion: { borderTop: "1px solid rgba(42, 50, 36, 0.14)" },
	accordionBtn: {
		display: "flex",
		width: "100%",
		alignItems: "center",
		justifyContent: "space-between",
		gap: 8,
		padding: "10px 0",
		border: "none",
		background: "transparent",
		color: "inherit",
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		fontSize: 11,
		letterSpacing: "0.08em",
		textTransform: "uppercase",
		cursor: "pointer",
	},
	chevron: { fontSize: 14, lineHeight: 1, opacity: 0.7 },
	accordionBody: { paddingBottom: 6 },
	row: { display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 },
	label: {
		display: "flex",
		justifyContent: "space-between",
		fontSize: 12,
		letterSpacing: "0.02em",
	},
	val: {
		fontStyle: "normal",
		fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
		opacity: 0.7,
	},
	range: { width: "100%", accentColor: "#3f5a32", cursor: "pointer" },
};
