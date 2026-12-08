import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createFigure, figureLine, loadFigure, writeRest, type FigureAsset, type FigureInput } from "./body";
import { createPoseRecorder, TRACK_LINKS, type PoseRecorder } from "./capture";
import { applyPose, CLIPS, createCustomClip, cycleBounds, loadMotion, type ClipId, type MotionClip, type MotionLibrary } from "./motion";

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
	holdLast,
	timeRef,
	pausedRef,
	placedRef,
	onPhase,
}: {
	geometry: THREE.BufferGeometry;
	rest: Float32Array;
	version: number;
	asset: FigureAsset;
	clip: ClipId;
	motion: MotionLibrary | null;
	holdLast: boolean;
	timeRef: { current: number };
	pausedRef: { current: boolean };
	placedRef: { current: boolean };
	onPhase: (seconds: number) => void;
}) {
	const seen = useRef("");
	const last = useRef<number | null>(null);
	const onPhaseRef = useRef(onPhase);
	onPhaseRef.current = onPhase;
	useFrame(({ clock }) => {
		if (clip === "still" || !motion) {
			const stamp = `${version}:rest`;
			if (seen.current === stamp) return;
			applyPose(geometry, rest, asset.rig, "still", 0, null);
			seen.current = stamp;
			return;
		}
		seen.current = "";
		const now = clock.elapsedTime;
		const current = motion.clips[clip];
		if (!holdLast && !pausedRef.current && last.current !== null) {
			timeRef.current += Math.min(0.05, Math.max(0, now - last.current));
		}
		last.current = now;
		const time = holdLast && current && current.frames > 0 ? (current.frames - 1) / current.fps : timeRef.current;
		const placed = placedRef.current;
		applyPose(geometry, rest, asset.rig, clip, time, motion, placed);
		if (current && current.frames > 0) {
			const loop = cycleBounds(current);
			const frame = (((time * current.fps) % loop.span) + loop.span) % loop.span;
			const shown = placed ? time : loop.start / current.fps + frame / current.fps;
			onPhaseRef.current(shown);
		}
	});
	return null;
}

const INK = [16 / 255, 26 / 255, 27 / 255] as const;
const MARK = [1, 90 / 255, 69 / 255] as const;

function TrackingCloud({
	show,
	recording,
	recorder,
	clip,
	timeRef,
	placedRef,
}: {
	show: boolean;
	recording: boolean;
	recorder: PoseRecorder;
	clip: MotionClip | null;
	timeRef: { current: number };
	placedRef: { current: boolean };
}) {
	const links = useMemo(() => {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRACK_LINKS.length * 6), 3));
		geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRACK_LINKS.length * 6), 3));
		const material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 });
		const lines = new THREE.LineSegments(geometry, material);
		lines.frustumCulled = false;
		return lines;
	}, []);
	const group = useRef<THREE.Group>(null);
	const joints = useMemo(() => {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
		geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
		const material = new THREE.PointsMaterial({ vertexColors: true, size: 0.032, sizeAttenuation: true });
		const points = new THREE.Points(geometry, material);
		points.frustumCulled = false;
		return points;
	}, []);

	useEffect(() => {
		return () => {
			links.geometry.dispose();
			(links.material as THREE.Material).dispose();
			joints.geometry.dispose();
			(joints.material as THREE.Material).dispose();
		};
	}, [joints, links]);

	useFrame(() => {
		const positions = links.geometry.getAttribute("position") as THREE.BufferAttribute;
		const colors = links.geometry.getAttribute("color") as THREE.BufferAttribute;
		const dots = joints.geometry.getAttribute("position") as THREE.BufferAttribute;
		const dotColors = joints.geometry.getAttribute("color") as THREE.BufferAttribute;
		let source: Float32Array | null = null;
		let seen: Uint8Array | null = null;
		let offset = 0;
		if (recording && recorder.liveStamp.current > 0) {
			source = recorder.live;
			seen = recorder.liveSeen;
		} else if (clip?.landmarks && clip.landmarkSeen && clip.frames > 1) {
			source = clip.landmarks;
			seen = clip.landmarkSeen;
		}
		if (group.current) group.current.visible = show && !!source && !!seen;
		if (!source || !seen) return;
		let blend = 0;
		let nextOffset = 0;
		if (!(recording && recorder.liveStamp.current > 0) && clip && clip.frames > 1) {
			const loop = cycleBounds(clip);
			const time = timeRef.current;
			const cycle = placedRef.current
				? Math.min(clip.frames - 1e-4, Math.max(0, time * clip.fps))
				: loop.start + (((time * clip.fps) % loop.span) + loop.span) % loop.span;
			const i0 = Math.min(clip.frames - 1, Math.floor(cycle));
			const i1 = placedRef.current
				? Math.min(clip.frames - 1, i0 + 1)
				: i0 + 1 < loop.end
					? i0 + 1
					: loop.start;
			offset = i0 * 33;
			nextOffset = i1 * 33;
			blend = cycle - Math.floor(cycle);
		}
		const sample = (joint: number, axis: number) => {
			const a = source![(offset + joint) * 3 + axis];
			const b = source![(nextOffset + joint) * 3 + axis];
			return a + (b - a) * blend;
		};
		for (let i = 0; i < 33; i++) {
			const tone = seen[offset + i] === 1 ? INK : MARK;
			dots.setXYZ(i, sample(i, 0), sample(i, 1), sample(i, 2));
			dotColors.setXYZ(i, tone[0], tone[1], tone[2]);
		}
		for (let i = 0; i < TRACK_LINKS.length; i++) {
			const [a, b] = TRACK_LINKS[i];
			const tone = seen[offset + a] === 1 && seen[offset + b] === 1 ? INK : MARK;
			positions.setXYZ(i * 2, sample(a, 0), sample(a, 1), sample(a, 2));
			positions.setXYZ(i * 2 + 1, sample(b, 0), sample(b, 1), sample(b, 2));
			colors.setXYZ(i * 2, tone[0], tone[1], tone[2]);
			colors.setXYZ(i * 2 + 1, tone[0], tone[1], tone[2]);
		}
		positions.needsUpdate = true;
		colors.needsUpdate = true;
		dots.needsUpdate = true;
		dotColors.needsUpdate = true;
	});

	return (
		<group ref={group} position={[-1.15, 0.92, 0]} visible={false}>
			<primitive object={links} />
			<primitive object={joints} />
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.924, 0]} receiveShadow>
				<circleGeometry args={[0.42, 48]} />
				<meshStandardMaterial color="#d5dde2" roughness={1} metalness={0} />
			</mesh>
		</group>
	);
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
	const [recording, setRecording] = useState(false);
	const [showTracking, setShowTracking] = useState(false);
	const [starting, setStarting] = useState(false);
	const [custom, setCustom] = useState<MotionClip | null>(null);
	const [recordedFrames, setRecordedFrames] = useState(0);
	const [cycleStart, setCycleStart] = useState(0);
	const [cycleEnd, setCycleEnd] = useState(1);
	const [recordNote, setRecordNote] = useState<string | null>(null);
	const live = useRef<THREE.BufferGeometry | null>(null);
	const restRef = useRef<Float32Array | null>(null);
	const bodyRef = useRef<{ rig: FigureAsset["rig"]; rest: Float32Array } | null>(null);
	const recorderRef = useRef<PoseRecorder | null>(null);
	const session = useRef(0);
	const arming = useRef(false);
	const previewRef = useRef<HTMLDivElement | null>(null);
	const timeRef = useRef(0);
	const pausedRef = useRef(false);
	const placedRef = useRef(false);
	const scrubbing = useRef(false);
	const phaseStamp = useRef(0);
	const [paused, setPaused] = useState(false);
	const [playhead, setPlayhead] = useState(0);
	pausedRef.current = paused;
	if (!recorderRef.current) recorderRef.current = createPoseRecorder();
	if (asset && rest) bodyRef.current = { rig: asset.rig, rest };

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
			recorderRef.current?.stop();
		};
	}, []);

	function mountPreview(node: HTMLDivElement | null) {
		previewRef.current = node;
		const recorder = recorderRef.current;
		if (!node || !recorder || node.firstChild === recorder.video) return;
		recorder.video.className = "block w-full scale-x-[-1] bg-black";
		recorder.canvas.className = "pointer-events-none absolute inset-0 h-full w-full scale-x-[-1]";
		node.replaceChildren(recorder.video, recorder.canvas);
	}

	function finish(take: MotionClip) {
		session.current += 1;
		recorderRef.current?.stop();
		setRecording(false);
		setStarting(false);
		const frames = take.frames;
		setRecordedFrames(frames);
		if (frames < 2) {
			setCustom(null);
			setMotion((current) => {
				if (!current) return current;
				const clips = { ...current.clips };
				delete clips.custom;
				return { ...current, clips };
			});
			setRecordNote("The recording was too short.");
			setClip("walk");
			return;
		}
		take.loopStart = 0;
		take.loopEnd = frames;
		setCycleStart(0);
		setCycleEnd(frames);
		setClip("custom");
		setRecordNote(null);
	}

	async function begin() {
		if (arming.current || !motion || !bodyRef.current) return;
		arming.current = true;
		const take = createCustomClip(motion.bones.length);
		const mine = session.current + 1;
		session.current = mine;
		setRecordNote(null);
		setCustom(take);
		setRecordedFrames(0);
		setCycleStart(0);
		setCycleEnd(1);
		setMotion((current) => (current ? { ...current, clips: { ...current.clips, custom: take } } : current));
		setClip("custom");
		setRecording(true);
		setStarting(true);
		try {
			await recorderRef.current?.start(take, motion.bones, bodyRef, (frames, done) => {
				if (session.current !== mine) return;
				setRecordedFrames(frames);
				if (done) finish(take);
			});
			if (session.current !== mine) {
				recorderRef.current?.stop();
				return;
			}
			setStarting(false);
		} catch (caught) {
			if (session.current !== mine) return;
			recorderRef.current?.stop();
			setRecording(false);
			setStarting(false);
			setCustom(null);
			setMotion((current) => {
				if (!current) return current;
				const clips = { ...current.clips };
				delete clips.custom;
				return { ...current, clips };
			});
			const blocked = caught instanceof DOMException;
			setRecordNote(blocked ? "The camera is unavailable." : "The pose model failed to load.");
			setClip("walk");
		} finally {
			arming.current = false;
		}
	}

	function onPhase(seconds: number) {
		if (scrubbing.current) return;
		const now = performance.now();
		if (!pausedRef.current && now - phaseStamp.current < 50) return;
		phaseStamp.current = now;
		setPlayhead((current) => (Math.abs(current - seconds) < 0.0005 ? current : seconds));
	}

	function seek(seconds: number) {
		if (!playing) return;
		const next = Math.max(0, seconds);
		const loop = cycleBounds(playing);
		const start = loop.start / playing.fps;
		const end = loop.end / playing.fps;
		if (next >= start && next < end) {
			placedRef.current = false;
			timeRef.current = next - start;
		} else {
			placedRef.current = true;
			timeRef.current = next;
		}
		setPlayhead(next);
	}

	function changeStart(value: number) {
		if (!custom) return;
		const start = Math.max(0, Math.min(value, custom.frames - 1));
		const end = Math.max(start + 1, Math.min(custom.loopEnd ?? custom.frames, custom.frames));
		custom.loopStart = start;
		custom.loopEnd = end;
		setCycleStart(start);
		setCycleEnd(end);
	}

	function changeEnd(value: number) {
		if (!custom) return;
		const end = Math.max((custom.loopStart ?? 0) + 1, Math.min(value, custom.frames));
		custom.loopEnd = end;
		setCycleEnd(end);
	}

	const clips =
		custom && custom.frames > 1 && !recording ? [...CLIPS, { id: "custom" as const, label: "Custom" }] : CLIPS;
	const clipLabel = clip === "custom" ? "Custom" : (CLIPS.find((item) => item.id === clip)?.label ?? "Still");
	const seconds = (frameIndex: number) => `${(frameIndex / 30).toFixed(1)}s`;
	const playing = clip === "custom" ? custom : motion?.clips[clip];
	const loopSeconds = playing && playing.frames > 1 && !recording ? cycleBounds(playing).seconds : 0;
	const timelineMax = clip === "custom" && custom && custom.frames > 1 ? custom.frames / custom.fps : loopSeconds;
	const line = recording
		? `${figureLine({ build, frame, muscle }, stature)} · recording ${seconds(recordedFrames)}`
		: `${figureLine({ build, frame, muscle }, stature)} · ${clipLabel.toLowerCase()}`;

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
				{recorderRef.current ? (
					<TrackingCloud
						show={showTracking}
						recording={recording}
						recorder={recorderRef.current}
						clip={custom}
						timeRef={timeRef}
						placedRef={placedRef}
					/>
				) : null}
				{geometry && rest && asset ? (
					<Motion
						geometry={geometry}
						rest={rest}
						version={version}
						asset={asset}
						clip={clip}
						motion={motion}
						holdLast={recording}
						timeRef={timeRef}
						pausedRef={pausedRef}
						placedRef={placedRef}
						onPhase={onPhase}
					/>
				) : null}
			</Canvas>

			{(recording || starting) && (
				<div className="absolute top-4 right-4 z-20 w-[min(58vw,36rem)] border border-[#101a1b] bg-[#101a1b]">
					<div ref={mountPreview} className="relative min-h-48" />
					<p className="flex gap-3 px-2 py-1.5 font-mono text-[10px] uppercase tracking-wide text-[#f8f9f9]">
						<span>White applied</span>
						<span className="text-[#ff5a45]">Red at rest</span>
					</p>
				</div>
			)}

			<div className="absolute inset-x-0 bottom-0 border-t border-[#101a1b] bg-[#f8f9f9]">
				<div className="flex flex-col gap-3 px-4 py-3 sm:px-6">
					<div className="flex flex-wrap items-center gap-2">
						{clips.map((item) => (
							<button
								key={item.id}
								type="button"
								aria-pressed={clip === item.id}
								onClick={() => {
									if (item.id === clip) return;
									if ((recording || starting) && custom) finish(custom);
									timeRef.current = 0;
									placedRef.current = false;
									setPlayhead(0);
									setClip(item.id);
								}}
								className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide ${
									clip === item.id
										? "border-[#101a1b] bg-[#101a1b] text-[#f8f9f9]"
										: "border-[#d8dde0] bg-transparent text-[#101a1b]"
								}`}
							>
								{item.label}
							</button>
						))}
						<button
							type="button"
							aria-pressed={recording}
							disabled={!motion}
							onClick={() => {
								if (recording) {
									if (custom) finish(custom);
									return;
								}
								void begin();
							}}
							className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide disabled:cursor-default disabled:opacity-40 ${
								recording
									? "border-[#101a1b] bg-[#101a1b] text-[#f8f9f9]"
									: "border-[#d8dde0] bg-transparent text-[#101a1b]"
							}`}
						>
							{recording ? "Stop" : "Record"}
						</button>
						<button
							type="button"
							aria-pressed={showTracking}
							onClick={() => setShowTracking((value) => !value)}
							className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide ${
								showTracking
									? "border-[#101a1b] bg-[#101a1b] text-[#f8f9f9]"
									: "border-[#d8dde0] bg-transparent text-[#101a1b]"
							}`}
						>
							Tracking
						</button>
					</div>
					{timelineMax > 0 ? (
						<div className="flex items-center gap-3">
							<button
								type="button"
								aria-pressed={paused}
								onClick={() =>
									setPaused((value) => {
										const next = !value;
										if (!next && placedRef.current && playing) {
											const loop = cycleBounds(playing);
											const frame = timeRef.current * playing.fps;
											const inside = frame >= loop.start && frame < loop.end;
											timeRef.current = inside ? (frame - loop.start) / playing.fps : 0;
											placedRef.current = false;
										}
										pausedRef.current = next;
										return next;
									})
								}
								className={`cursor-pointer border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wide ${
									paused
										? "border-[#101a1b] bg-[#101a1b] text-[#f8f9f9]"
										: "border-[#d8dde0] bg-transparent text-[#101a1b]"
								}`}
							>
								{paused ? "Play" : "Pause"}
							</button>
							<label className="flex min-w-0 flex-1 flex-col gap-1">
								<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
									<span>Time</span>
									<span>
										{Math.min(playhead, timelineMax).toFixed(2)}s / {timelineMax.toFixed(2)}s
									</span>
								</span>
								<div className="relative h-4">
									{clip === "custom" && custom && custom.frames > 1 ? (
										<div className="pointer-events-none absolute inset-x-0 top-1/2 h-3 -translate-y-1/2" aria-hidden="true">
											<div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-[#d8dde0]" />
											<div
												className="absolute top-0 h-full"
												style={{
													left: `${(cycleStart / custom.frames) * 100}%`,
													width: `${Math.max(((cycleEnd - cycleStart) / custom.frames) * 100, 0.6)}%`,
												}}
											>
												<div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-[#101a1b]" />
												<div className="absolute top-0 left-0 h-full w-px bg-[#101a1b]" />
												<div className="absolute top-0 right-0 h-full w-px bg-[#101a1b]" />
											</div>
										</div>
									) : null}
									<input
										type="range"
										min={0}
										max={timelineMax}
										step={0.001}
										value={Math.min(playhead, timelineMax)}
										aria-label="Timeline"
										onPointerDown={(event) => {
											event.currentTarget.setPointerCapture(event.pointerId);
											scrubbing.current = true;
											pausedRef.current = true;
											setPaused(true);
										}}
										onPointerUp={() => {
											scrubbing.current = false;
										}}
										onPointerCancel={() => {
											scrubbing.current = false;
										}}
										onChange={(event) => seek(Number(event.target.value))}
										className={`relative z-10 w-full cursor-pointer ${
											clip === "custom"
												? "h-4 appearance-none bg-transparent accent-[#101a1b] [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-[#101a1b] [&::-moz-range-track]:bg-transparent [&::-webkit-slider-runnable-track]:bg-transparent [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#101a1b]"
												: "accent-[#101a1b]"
										}`}
									/>
								</div>
							</label>
						</div>
					) : null}
					{clip === "custom" && custom && custom.frames > 1 && !recording ? (
						<div className="flex flex-wrap items-end gap-x-8 gap-y-3">
							<label className="flex w-full max-w-xs flex-1 flex-col gap-1">
								<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
									<span>Start</span>
									<span>{seconds(cycleStart)}</span>
								</span>
								<input
									type="range"
									min={0}
									max={Math.max(0, custom.frames - 1)}
									step={1}
									value={cycleStart}
									aria-label="Cycle start"
									onChange={(event) => changeStart(Number(event.target.value))}
									className="w-full accent-[#101a1b]"
								/>
							</label>
							<label className="flex w-full max-w-xs flex-1 flex-col gap-1">
								<span className="flex justify-between gap-2 font-mono text-[10px] uppercase tracking-wide text-[#898e92]">
									<span>End</span>
									<span>{seconds(cycleEnd)}</span>
								</span>
								<input
									type="range"
									min={1}
									max={custom.frames}
									step={1}
									value={cycleEnd}
									aria-label="Cycle end"
									onChange={(event) => changeEnd(Number(event.target.value))}
									className="w-full accent-[#101a1b]"
								/>
							</label>
						</div>
					) : null}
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
						{error ?? recordNote ?? line}
						{busy ? " · loading" : ` · ${tris.toLocaleString("en-AU")} tris`}
						<span className="hidden sm:inline"> · drag to orbit</span>
					</p>
					</div>
				</div>
			</div>
		</div>
	);
}
