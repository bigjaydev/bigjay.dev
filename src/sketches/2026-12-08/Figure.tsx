import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createFigure, figureLine, loadFigure, writeRest, type FigureAsset, type FigureInput } from "./body";
import { applyPose, CLIPS, loadMotion, type ClipId, type MotionLibrary } from "./motion";

const PAPER = "#e4e8ea";

function Studio() {
	const { gl, scene } = useThree();
	useEffect(() => {
		const pmrem = new THREE.PMREMGenerator(gl);
		const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
		scene.environment = env;
		scene.environmentIntensity = 0.32;
		return () => {
			scene.environment = null;
			env.dispose();
			pmrem.dispose();
		};
	}, [gl, scene]);
	return null;
}

function Rig({ spin }: { spin: boolean }) {
	const { camera, gl } = useThree();
	const controls = useRef<OrbitControls | null>(null);

	useEffect(() => {
		const orbit = new OrbitControls(camera, gl.domElement);
		orbit.target.set(0, 0.84, 0);
		orbit.enableDamping = true;
		orbit.dampingFactor = 0.08;
		orbit.autoRotate = spin;
		orbit.autoRotateSpeed = 0.4;
		orbit.minDistance = 1.45;
		orbit.maxDistance = 6.5;
		orbit.minPolarAngle = 0.18;
		orbit.maxPolarAngle = Math.PI / 2 - 0.03;
		controls.current = orbit;
		orbit.update();
		return () => orbit.dispose();
	}, [camera, gl]);

	useEffect(() => {
		if (controls.current) controls.current.autoRotate = spin;
	}, [spin]);

	useFrame(() => controls.current?.update());
	return null;
}

function Lights() {
	const light = useRef<THREE.DirectionalLight>(null);
	const target = useRef<THREE.Object3D>(null);

	useEffect(() => {
		if (light.current && target.current) light.current.target = target.current;
	}, []);

	return (
		<>
			<object3D ref={target} position={[0, 0.9, 0]} />
			<hemisphereLight args={["#f4f1eb", "#b7a898", 0.28]} />
			<directionalLight
				ref={light}
				position={[2.2, 4.8, 2.4]}
				intensity={3.1}
				color="#fff1e4"
				castShadow
				shadow-mapSize-width={1024}
				shadow-mapSize-height={1024}
				shadow-bias={-0.00015}
				shadow-normalBias={0.035}
				shadow-camera-near={0.4}
				shadow-camera-far={16}
				shadow-camera-left={-2}
				shadow-camera-right={2}
				shadow-camera-top={2}
				shadow-camera-bottom={-2}
			/>
			<directionalLight position={[-2.8, 1.8, -1.4]} intensity={0.35} color="#d5e4ee" />
			<directionalLight position={[-0.4, 2.6, -3.4]} intensity={1.15} color="#ffffff" />
		</>
	);
}

function Body({ geometry }: { geometry: THREE.BufferGeometry }) {
	const materials = useMemo(() => {
		const skin = new THREE.MeshStandardMaterial({ color: "#e4cbb8", roughness: 0.58, metalness: 0 });
		const eye = new THREE.MeshStandardMaterial({
			color: "#ffffff",
			roughness: 0.32,
			metalness: 0,
			vertexColors: true,
		});
		const tooth = new THREE.MeshStandardMaterial({ color: "#f3efe6", roughness: 0.4, metalness: 0 });
		const lash = new THREE.MeshStandardMaterial({ color: "#211c19", roughness: 0.74, metalness: 0 });
		return [skin, eye, tooth, lash];
	}, []);

	useEffect(() => {
		return () => {
			for (const material of materials) material.dispose();
		};
	}, [materials]);

	return <mesh geometry={geometry} material={materials} castShadow receiveShadow />;
}

function Stage({ geometry, spin }: { geometry: THREE.BufferGeometry | null; spin: boolean }) {
	return (
		<>
			<color attach="background" args={[PAPER]} />
			<Studio />
			<Rig spin={spin} />
			<Lights />
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} receiveShadow>
				<circleGeometry args={[0.95, 72]} />
				<meshStandardMaterial color="#d5dde2" roughness={1} metalness={0} />
			</mesh>
			{geometry ? <Body geometry={geometry} /> : null}
		</>
	);
}

function Motion({
	geometry,
	rest,
	version,
	asset,
	clip,
	motion,
}: {
	geometry: THREE.BufferGeometry;
	rest: Float32Array;
	version: number;
	asset: FigureAsset;
	clip: ClipId;
	motion: MotionLibrary | null;
}) {
	const seen = useRef("");
	useFrame(({ clock }) => {
		if (clip === "still" || !motion) {
			const stamp = `${version}:rest`;
			if (seen.current === stamp) return;
			applyPose(geometry, rest, asset.rig, "still", 0, null);
			seen.current = stamp;
			return;
		}
		seen.current = "";
		applyPose(geometry, rest, asset.rig, clip, clock.elapsedTime, motion);
	});
	return null;
}

export default function Figure() {
	const [build, setBuild] = useState(0.5);
	const [frame, setFrame] = useState(0.5);
	const [muscle, setMuscle] = useState(0.5);
	const [clip, setClip] = useState<ClipId>(() =>
		window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "walk",
	);
	const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);
	const [asset, setAsset] = useState<FigureAsset | null>(null);
	const [rest, setRest] = useState<Float32Array | null>(null);
	const [version, setVersion] = useState(0);
	const [tris, setTris] = useState(0);
	const [stature, setStature] = useState(0);
	const [busy, setBusy] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [motion, setMotion] = useState<MotionLibrary | null>(null);
	const live = useRef<THREE.BufferGeometry | null>(null);
	const restRef = useRef<Float32Array | null>(null);

	useEffect(() => {
		let cancel = false;
		const input: FigureInput = { build, frame, muscle };
		loadFigure()
			.then((loaded) => {
				if (cancel) return;
				if (!live.current) {
					const made = createFigure(loaded, input);
					const positions = made.geometry.getAttribute("position").array as Float32Array;
					const copy = new Float32Array(positions);
					restRef.current = copy;
					live.current = made.geometry;
					setGeometry(made.geometry);
					setAsset(loaded);
					setRest(copy);
					setVersion(1);
					setTris(Math.round((made.geometry.getIndex()?.count ?? 0) / 3));
					setStature(made.stature);
					setBusy(false);
					return;
				}
				const buffer = restRef.current;
				if (!buffer) return;
				const colors = live.current.getAttribute("color").array as Float32Array;
				setStature(writeRest(buffer, colors, loaded, input));
				live.current.getAttribute("color").needsUpdate = true;
				setVersion((value) => value + 1);
			})
			.catch(() => {
				if (!cancel) {
					setError("The figure failed to load.");
					setBusy(false);
				}
			});
		return () => {
			cancel = true;
		};
	}, [build, frame, muscle]);

	useEffect(() => {
		let cancel = false;
		loadMotion()
			.then((loaded) => {
				if (!cancel) setMotion(loaded);
			})
			.catch(() => {
				if (!cancel) setError("The motion capture failed to load.");
			});
		return () => {
			cancel = true;
		};
	}, []);

	useEffect(() => {
		return () => {
			live.current?.dispose();
			live.current = null;
		};
	}, []);

	const clipLabel = CLIPS.find((item) => item.id === clip)?.label ?? "Still";
	const line = `${figureLine({ build, frame, muscle }, stature)} · ${clipLabel.toLowerCase()}`;

	return (
		<div className="relative h-dvh w-full bg-[#e4e8ea] text-[#101a1b]">
			<Canvas
				className="absolute inset-0"
				shadows
				dpr={[1, 1.75]}
				gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
				camera={{ position: [0.55, 0.96, 4.6], fov: 27, near: 0.05, far: 40 }}
				onCreated={({ gl }) => {
					gl.toneMappingExposure = 1.05;
					gl.shadowMap.type = THREE.PCFSoftShadowMap;
				}}
			>
				<Stage geometry={geometry} spin={clip === "still"} />
				{geometry && rest && asset ? (
					<Motion
						geometry={geometry}
						rest={rest}
						version={version}
						asset={asset}
						clip={clip}
						motion={motion}
					/>
				) : null}
			</Canvas>

			<div className="absolute inset-x-0 bottom-0 border-t border-[#101a1b] bg-[#f8f9f9]">
				<div className="flex flex-col gap-3 px-4 py-3 sm:px-6">
					<div className="flex flex-wrap items-center gap-2">
						{CLIPS.map((item) => (
							<button
								key={item.id}
								type="button"
								aria-pressed={clip === item.id}
								onClick={() => setClip(item.id)}
								className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide ${
									clip === item.id
										? "border-[#101a1b] bg-[#101a1b] text-[#f8f9f9]"
										: "border-[#d8dde0] bg-transparent text-[#101a1b]"
								}`}
							>
								{item.label}
							</button>
						))}
					</div>
					<div className="flex flex-wrap items-end gap-x-8 gap-y-3">
					<label className="flex w-full max-w-xs flex-1 flex-col gap-1">
						<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
							<span>Build</span>
							<span>{build < 0.34 ? "Light" : build > 0.66 ? "Heavy" : "Medium"}</span>
						</span>
						<input
							type="range"
							min={0}
							max={1}
							step={0.01}
							value={build}
							aria-label="Build"
							onChange={(event) => setBuild(Number(event.target.value))}
							className="w-full accent-[#101a1b]"
						/>
					</label>
					<label className="flex w-full max-w-xs flex-1 flex-col gap-1">
						<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
							<span>Frame</span>
							<span>{frame < 0.34 ? "Hips" : frame > 0.66 ? "Shoulders" : "Even"}</span>
						</span>
						<input
							type="range"
							min={0}
							max={1}
							step={0.01}
							value={frame}
							aria-label="Frame"
							onChange={(event) => setFrame(Number(event.target.value))}
							className="w-full accent-[#101a1b]"
						/>
					</label>
					<label className="flex w-full max-w-xs flex-1 flex-col gap-1">
						<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
							<span>Muscle</span>
							<span>{muscle < 0.34 ? "Soft" : muscle > 0.66 ? "Defined" : "Medium"}</span>
						</span>
						<input
							type="range"
							min={0}
							max={1}
							step={0.01}
							value={muscle}
							aria-label="Muscle"
							onChange={(event) => setMuscle(Number(event.target.value))}
							className="w-full accent-[#101a1b]"
						/>
					</label>
					<p className="pb-1 font-mono text-[11px] text-[#898e92]">
						{error ?? line}
						{busy ? " · loading" : ` · ${tris.toLocaleString("en-AU")} tris`}
						<span className="hidden sm:inline"> · drag to orbit</span>
					</p>
					</div>
				</div>
			</div>
		</div>
	);
}
