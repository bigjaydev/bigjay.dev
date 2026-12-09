import { useEffect, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
	bindSkin,
	DEFAULT_WALK,
	deformSkin,
	poseCreature,
	type SkinBinding,
	type Walk,
} from "./motion";
import { buildSkin } from "./skin";
import {
	buildSkeleton,
	createPair,
	creatureLine,
	DEFAULT_PARAMS,
	MAX_PAIRS,
	type CreatureParams,
	type JointKind,
	type LegPair,
	type Skeleton,
} from "./skeleton";
import "./creature.css";

const KIND_COLOR: Record<JointKind, string> = {
	spine: "#e4ddd4",
	tail: "#d2cbc2",
	skull: "#f4f0e8",
	limb: "#d9d2c8",
	foot: "#60828e",
	eye: "#152731",
};

type BodyView = "skeleton" | "muscle" | "skin";

type ViewApi = {
	setSkeleton: (
		skeleton: Skeleton,
		mode: BodyView,
		skinThickness: number,
		skinBlend: number,
		skinTransparent: boolean,
	) => void;
	frame: () => void;
};

export default function Creature() {
	const viewRef = useRef<HTMLDivElement>(null);
	const apiRef = useRef<ViewApi | null>(null);
	const [params, setParams] = useState<CreatureParams>(DEFAULT_PARAMS);
	const [mode, setMode] = useState<BodyView>("skeleton");
	const [motion, setMotion] = useState<Walk>(DEFAULT_WALK);
	const paramsRef = useRef(params);
	const motionRef = useRef(motion);
	paramsRef.current = params;
	motionRef.current = motion;

	useEffect(() => {
		const container = viewRef.current;
		if (!container) return;

		const scene = new THREE.Scene();
		scene.background = new THREE.Color("#e4e8ea");
		scene.fog = new THREE.Fog("#e4e8ea", 7, 16);

		const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
		const renderer = new THREE.WebGLRenderer({ antialias: true });
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		renderer.domElement.style.display = "block";
		renderer.domElement.style.width = "100%";
		renderer.domElement.style.height = "100%";
		renderer.domElement.style.cursor = "grab";
		container.appendChild(renderer.domElement);

		scene.add(new THREE.HemisphereLight("#f8f9f9", "#aeb8bc", 0.95));
		const sun = new THREE.DirectionalLight("#ffffff", 1.45);
		sun.position.set(3.2, 5.2, 2.4);
		scene.add(sun);
		const fill = new THREE.DirectionalLight("#d5e0e6", 0.55);
		fill.position.set(-3.5, 2.2, -2.5);
		scene.add(fill);

		const grid = new THREE.GridHelper(10, 20, "#b7c0c4", "#d0d7da");
		grid.position.y = 0;
		scene.add(grid);

		const controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.maxPolarAngle = Math.PI / 2 - 0.04;
		controls.minDistance = 0.6;
		controls.maxDistance = 16;
		controls.target.set(0.4, 0.45, 0);

		const maxCount = 192;
		const jointGeo = new THREE.SphereGeometry(1, 18, 12);
		const boneGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
		const jointMat = new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0.02 });
		const boneMat = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.02 });
		const hingeMat = new THREE.MeshStandardMaterial({
			color: "#344a58",
			roughness: 0.45,
			metalness: 0.08,
		});
		const muscleMat = new THREE.MeshStandardMaterial({
			color: "#c46558",
			roughness: 0.46,
			metalness: 0.02,
		});
		const skinMat = new THREE.MeshStandardMaterial({
			color: "#d7a27c",
			roughness: 0.78,
			metalness: 0,
			transparent: true,
			opacity: 0.72,
			depthWrite: false,
			side: THREE.FrontSide,
		});
		const joints = new THREE.InstancedMesh(jointGeo, jointMat, maxCount);
		const bones = new THREE.InstancedMesh(boneGeo, boneMat, maxCount);
		const hingeMesh = new THREE.InstancedMesh(boneGeo, hingeMat, 32);
		const muscleMesh = new THREE.InstancedMesh(jointGeo, muscleMat, maxCount);
		joints.frustumCulled = false;
		bones.frustumCulled = false;
		hingeMesh.frustumCulled = false;
		muscleMesh.frustumCulled = false;
		const skinMesh = new THREE.Mesh(new THREE.BufferGeometry(), skinMat);
		joints.renderOrder = 0;
		bones.renderOrder = 0;
		hingeMesh.renderOrder = 1;
		muscleMesh.renderOrder = 2;
		skinMesh.renderOrder = 3;
		joints.count = 0;
		bones.count = 0;
		hingeMesh.count = 0;
		muscleMesh.count = 0;
		skinMesh.frustumCulled = false;
		skinMesh.visible = false;
		scene.add(joints, bones, hingeMesh, muscleMesh, skinMesh);

		const color = new THREE.Color();
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3();
		const quaternion = new THREE.Quaternion();
		const scale = new THREE.Vector3();
		const up = new THREE.Vector3(0, 1, 0);
		const from = new THREE.Vector3();
		const to = new THREE.Vector3();
		const center = new THREE.Vector3();
		let radius = 1;
		let framed = false;

		const measure = (skeleton: Skeleton) => {
			center.set(0, 0, 0);
			if (skeleton.joints.length === 0) {
				radius = 1;
				return;
			}
			for (const joint of skeleton.joints) {
				center.x += joint.position.x;
				center.y += joint.position.y;
				center.z += joint.position.z;
			}
			center.multiplyScalar(1 / skeleton.joints.length);
			radius = 0.4;
			for (const joint of skeleton.joints) {
				const dx = joint.position.x - center.x;
				const dy = joint.position.y - center.y;
				const dz = joint.position.z - center.z;
				radius = Math.max(radius, Math.hypot(dx, dy, dz));
			}
		};

		const look = (distanceScale: number) => {
			const dir = new THREE.Vector3(0.75, 0.42, 1).normalize();
			const dist = radius * distanceScale + 0.55;
			controls.target.copy(center);
			camera.position.copy(center).addScaledVector(dir, dist);
			controls.update();
		};

		const follow = () => {
			const offset = camera.position.clone().sub(controls.target);
			const need = radius * 1.45 + 0.4;
			if (offset.length() < need) offset.setLength(need);
			controls.target.copy(center);
			camera.position.copy(center).add(offset);
			controls.update();
		};

		const showSkin = (built: ReturnType<typeof buildSkin> | null) => {
			const previous = skinMesh.geometry;
			if (!built || built.indices.length === 0) {
				skinMesh.geometry = new THREE.BufferGeometry();
				skinMesh.visible = false;
			} else {
				const geo = new THREE.BufferGeometry();
				geo.setAttribute("position", new THREE.BufferAttribute(built.positions, 3));
				geo.setAttribute("normal", new THREE.BufferAttribute(built.normals, 3));
				geo.setIndex(new THREE.BufferAttribute(built.indices, 1));
				skinMesh.geometry = geo;
				skinMesh.visible = true;
			}
			previous.dispose();
		};

		let restSkeleton: Skeleton | null = null;
		let skinBind: SkinBinding | null = null;
		let cycle = 0;

		const syncMesh = (skeleton: Skeleton) => {
			const jointCount = Math.min(skeleton.joints.length, maxCount);
			joints.count = jointCount;
			for (let i = 0; i < jointCount; i++) {
				const joint = skeleton.joints[i]!;
				position.set(joint.position.x, joint.position.y, joint.position.z);
				const r = joint.radius;
				matrix.compose(position, quaternion.identity(), scale.set(r, r, r));
				joints.setMatrixAt(i, matrix);
			}
			joints.instanceMatrix.needsUpdate = true;

			let boneCount = 0;
			for (const bone of skeleton.bones) {
				if (boneCount >= maxCount) break;
				const a = skeleton.joints[bone.a];
				const b = skeleton.joints[bone.b];
				if (!a || !b) continue;
				from.set(a.position.x, a.position.y, a.position.z);
				to.set(b.position.x, b.position.y, b.position.z);
				const span = from.distanceTo(to);
				if (span < 1e-4) continue;
				position.addVectors(from, to).multiplyScalar(0.5);
				to.sub(from).normalize();
				quaternion.setFromUnitVectors(up, to);
				const thickness = bone.kind === "eye" ? 0.006 : Math.min(a.radius, b.radius) * 0.42;
				matrix.compose(position, quaternion, scale.set(thickness, span, thickness));
				bones.setMatrixAt(boneCount, matrix);
				boneCount += 1;
			}
			bones.count = boneCount;
			bones.instanceMatrix.needsUpdate = true;

			const hingeCount = Math.min(skeleton.hinges.length, 32);
			hingeMesh.count = hingeCount;
			for (let i = 0; i < hingeCount; i++) {
				const hinge = skeleton.hinges[i]!;
				position.set(hinge.position.x, hinge.position.y, hinge.position.z);
				to.set(hinge.axis.x, hinge.axis.y, hinge.axis.z).normalize();
				if (to.lengthSq() < 1e-8) to.set(0, 1, 0);
				quaternion.setFromUnitVectors(up, to);
				matrix.compose(position, quaternion, scale.set(0.01, 0.22, 0.01));
				hingeMesh.setMatrixAt(i, matrix);
			}
			hingeMesh.instanceMatrix.needsUpdate = true;

			const muscleCount = Math.min(skeleton.muscles.length, maxCount);
			muscleMesh.count = muscleCount;
			for (let i = 0; i < muscleCount; i++) {
				const muscle = skeleton.muscles[i]!;
				position.set(muscle.center.x, muscle.center.y, muscle.center.z);
				to.set(muscle.direction.x, muscle.direction.y, muscle.direction.z);
				if (to.lengthSq() < 1e-8) to.set(0, 1, 0);
				else to.normalize();
				quaternion.setFromUnitVectors(up, to);
				matrix.compose(
					position,
					quaternion,
					scale.set(muscle.radius, Math.max(muscle.length / 2, muscle.radius), muscle.radius),
				);
				muscleMesh.setMatrixAt(i, matrix);
			}
			muscleMesh.instanceMatrix.needsUpdate = true;
		};

		const showPosed = () => {
			if (!restSkeleton) return;
			const posed = poseCreature(restSkeleton, paramsRef.current, cycle, motionRef.current.stride);
			syncMesh(posed);
			if (!skinBind || !skinMesh.visible) return;
			const pos = skinMesh.geometry.getAttribute("position");
			const nrm = skinMesh.geometry.getAttribute("normal");
			if (!pos || !nrm) return;
			deformSkin(
				skinBind,
				restSkeleton,
				posed,
				pos.array as Float32Array,
				nrm.array as Float32Array,
			);
			pos.needsUpdate = true;
			nrm.needsUpdate = true;
		};

		const paint = (
			skeleton: Skeleton,
			shown: BodyView,
			skinThickness: number,
			skinBlend: number,
			skinTransparent: boolean,
		) => {
			const jointCount = Math.min(skeleton.joints.length, maxCount);
			joints.count = jointCount;
			for (let i = 0; i < jointCount; i++) {
				const joint = skeleton.joints[i]!;
				position.set(joint.position.x, joint.position.y, joint.position.z);
				const r = joint.radius;
				matrix.compose(position, quaternion.identity(), scale.set(r, r, r));
				joints.setMatrixAt(i, matrix);
				joints.setColorAt(i, color.set(KIND_COLOR[joint.kind]));
			}
			joints.instanceMatrix.needsUpdate = true;
			if (joints.instanceColor) joints.instanceColor.needsUpdate = true;

			let boneCount = 0;
			for (const bone of skeleton.bones) {
				if (boneCount >= maxCount) break;
				const a = skeleton.joints[bone.a];
				const b = skeleton.joints[bone.b];
				if (!a || !b) continue;
				from.set(a.position.x, a.position.y, a.position.z);
				to.set(b.position.x, b.position.y, b.position.z);
				const span = from.distanceTo(to);
				if (span < 1e-4) continue;
				position.addVectors(from, to).multiplyScalar(0.5);
				to.sub(from).normalize();
				quaternion.setFromUnitVectors(up, to);
				const thickness = bone.kind === "eye" ? 0.006 : Math.min(a.radius, b.radius) * 0.42;
				matrix.compose(position, quaternion, scale.set(thickness, span, thickness));
				bones.setMatrixAt(boneCount, matrix);
				bones.setColorAt(boneCount, color.set(KIND_COLOR[bone.kind]));
				boneCount += 1;
			}
			bones.count = boneCount;
			bones.instanceMatrix.needsUpdate = true;
			if (bones.instanceColor) bones.instanceColor.needsUpdate = true;

			const hingeCount = Math.min(skeleton.hinges.length, 32);
			hingeMesh.count = hingeCount;
			for (let i = 0; i < hingeCount; i++) {
				const hinge = skeleton.hinges[i]!;
				position.set(hinge.position.x, hinge.position.y, hinge.position.z);
				to.set(hinge.axis.x, hinge.axis.y, hinge.axis.z).normalize();
				quaternion.setFromUnitVectors(up, to);
				matrix.compose(position, quaternion, scale.set(0.01, 0.22, 0.01));
				hingeMesh.setMatrixAt(i, matrix);
			}
			hingeMesh.instanceMatrix.needsUpdate = true;

			const muscleCount = Math.min(skeleton.muscles.length, maxCount);
			muscleMesh.count = muscleCount;
			for (let i = 0; i < muscleCount; i++) {
				const muscle = skeleton.muscles[i]!;
				position.set(muscle.center.x, muscle.center.y, muscle.center.z);
				to.set(muscle.direction.x, muscle.direction.y, muscle.direction.z).normalize();
				quaternion.setFromUnitVectors(up, to);
				matrix.compose(
					position,
					quaternion,
					scale.set(muscle.radius, Math.max(muscle.length / 2, muscle.radius), muscle.radius),
				);
				muscleMesh.setMatrixAt(i, matrix);
			}
			muscleMesh.instanceMatrix.needsUpdate = true;

			const seeThrough = shown !== "skin" || skinTransparent;
			if (skinMat.transparent !== (shown === "skin" && skinTransparent)) {
				const clear = shown === "skin" && skinTransparent;
				skinMat.transparent = clear;
				skinMat.opacity = clear ? 0.72 : 1;
				skinMat.depthWrite = !clear;
				skinMat.needsUpdate = true;
			}
			joints.visible = seeThrough && jointCount > 0;
			bones.visible = seeThrough && boneCount > 0;
			hingeMesh.visible = seeThrough && hingeCount > 0;
			muscleMesh.visible =
				seeThrough && (shown === "muscle" || shown === "skin") && muscleCount > 0;
			if (shown === "skin") {
				const built = buildSkin(skeleton, skinThickness, skinBlend);
				showSkin(built);
				skinBind = built.indices.length > 0 ? bindSkin(built, skeleton) : null;
			} else {
				skinMesh.visible = false;
				skinBind = null;
			}
		};

		const api: ViewApi = {
			setSkeleton(skeleton, shown, skinThickness, skinBlend, skinTransparent) {
				restSkeleton = skeleton;
				paint(skeleton, shown, skinThickness, skinBlend, skinTransparent);
				showPosed();
				measure(skeleton);
				if (!framed) {
					look(2.35);
					framed = true;
				} else {
					follow();
				}
			},
			frame() {
				look(2.35);
				framed = true;
			},
		};
		apiRef.current = api;

		const resize = () => {
			const width = container.clientWidth || 1;
			const height = container.clientHeight || 1;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			renderer.setSize(width, height, false);
		};
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(container);

		let frameId = 0;
		let lastTime = performance.now();
		const tick = (now: number) => {
			frameId = window.requestAnimationFrame(tick);
			const dt = Math.min(0.05, (now - lastTime) / 1000);
			lastTime = now;
			if (motionRef.current.playing) cycle += dt * motionRef.current.speed;
			showPosed();
			controls.update();
			renderer.render(scene, camera);
		};
		frameId = window.requestAnimationFrame(tick);

		return () => {
			window.cancelAnimationFrame(frameId);
			observer.disconnect();
			controls.dispose();
			jointGeo.dispose();
			boneGeo.dispose();
			jointMat.dispose();
			boneMat.dispose();
			hingeMat.dispose();
			muscleMat.dispose();
			skinMat.dispose();
			skinMesh.geometry.dispose();
			renderer.dispose();
			renderer.domElement.remove();
			apiRef.current = null;
		};
	}, []);

	useEffect(() => {
		apiRef.current?.setSkeleton(
			buildSkeleton(params),
			mode,
			params.skinThickness,
			params.skinBlend,
			params.skinTransparent,
		);
	}, [params, mode]);

	const patch = (partial: Partial<CreatureParams>) =>
		setParams((current) => ({ ...current, ...partial }));

	const patchPair = (index: number, partial: Partial<LegPair>) =>
		setParams((current) => ({
			...current,
			pairs: current.pairs.map((pair, pairIndex) =>
				pairIndex === index ? { ...pair, ...partial } : pair,
			),
		}));

	const addPair = () =>
		setParams((current) => {
			if (current.pairs.length >= MAX_PAIRS) return current;
			const station = openStation(current.pairs);
			return {
				...current,
				pairs: [
					...current.pairs,
					createPair({ station, knee: station < 0.5 ? "forward" : "back" }),
				],
			};
		});

	const removePair = (index: number) =>
		setParams((current) => ({
			...current,
			pairs: current.pairs.filter((_, pairIndex) => pairIndex !== index),
		}));

	return (
		<div className="creature-shell">
			<div ref={viewRef} className="creature-view">
				<button
					type="button"
					onClick={() => apiRef.current?.frame()}
					className="border-border-strong bg-bg-page text-fg-default absolute top-4 left-4 border px-3 py-1.5 text-xs"
				>
					Frame
				</button>
			</div>
			<aside className="creature-panel">
				<p className="text-fg-default text-sm leading-relaxed">{creatureLine(params)}</p>
				<p className="text-fg-muted mt-2 text-sm leading-relaxed">
					{mode === "skeleton"
						? "Orbit to look around. The pin through each ankle is the axis that joint rotates on, and the foot bone shows the bend."
						: mode === "muscle"
							? "Orbit to look around. Muscles are drawn on the skeleton. Each slider is the thickness of that muscle."
							: "Orbit to look around. Skin is drawn over the muscles and the skeleton. Thickness is how far it sits out, and smooth is how much it bridges the gaps. Turn transparency off to leave only the outer surface."}
				</p>

				<Choice
					label="View"
					value={mode}
					options={[
						{ value: "skeleton", label: "Skeleton" },
						{ value: "muscle", label: "Muscle" },
						{ value: "skin", label: "Skin" },
					]}
					onChange={setMode}
				/>

				<Group title="Motion">
					<label className="text-fg-default flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={motion.playing}
							onChange={(event) =>
								setMotion((current) => ({ ...current, playing: event.target.checked }))
							}
							className="accent-neutral-950"
						/>
						Walk
					</label>
					<Field
						label="Speed"
						min={0.2}
						max={2.2}
						step={0.01}
						value={motion.speed}
						display={`${motion.speed.toFixed(1)} /s`}
						onChange={(speed) => setMotion((current) => ({ ...current, speed }))}
					/>
					<Field
						label="Stride"
						min={0}
						max={1}
						step={0.01}
						value={motion.stride}
						display={strideLabel(motion.stride)}
						onChange={(stride) => setMotion((current) => ({ ...current, stride }))}
					/>
				</Group>

				{mode === "skeleton" ? (
					<>
						<Group title="Posture">
							<Choice
								label="Stance"
								value={params.upright ? "upright" : "horizontal"}
								options={[
									{ value: "horizontal", label: "Horizontal" },
									{ value: "upright", label: "Upright" },
								]}
								onChange={(value) => patch({ upright: value === "upright" })}
							/>
						</Group>

						<Group title="Spine">
							<Field
								label="Length"
								min={0.35}
								max={2.4}
								step={0.01}
								value={params.spineLength}
								display={`${params.spineLength.toFixed(2)} m`}
								onChange={(spineLength) => patch({ spineLength })}
							/>
							<Field
								label="Vertebrae"
								min={3}
								max={16}
								step={1}
								value={params.vertebrae}
								display={String(params.vertebrae)}
								onChange={(vertebrae) => patch({ vertebrae })}
							/>
							<Field
								label="Neck"
								min={0.08}
								max={1.15}
								step={0.01}
								value={params.neckLength}
								display={`${params.neckLength.toFixed(2)} m`}
								onChange={(neckLength) => patch({ neckLength })}
							/>
						</Group>

						<Group title="Legs">
							{params.pairs.map((pair, index) => (
								<div key={index} className="border-border-subtle flex flex-col gap-3 border p-3">
									<div className="flex items-center justify-between gap-3">
										<span className="text-fg-default text-sm">{pairName(params.pairs, index)}</span>
										<button
											type="button"
											onClick={() => removePair(index)}
											className="text-fg-muted text-xs"
										>
											Remove
										</button>
									</div>
									<Field
										label="Place"
										min={0}
										max={1}
										step={0.01}
										value={pair.station}
										display={placeLabel(pair.station)}
										onChange={(station) => patchPair(index, { station })}
									/>
									<Field
										label="Length"
										min={0.25}
										max={1.7}
										step={0.01}
										value={pair.length}
										display={`${pair.length.toFixed(2)} m`}
										onChange={(length) => patchPair(index, { length })}
									/>
									<Field
										label="Stance"
										min={0.06}
										max={0.7}
										step={0.01}
										value={pair.stance}
										display={`${pair.stance.toFixed(2)} m`}
										onChange={(stance) => patchPair(index, { stance })}
									/>
									<Choice
										label="Knee"
										value={pair.knee}
										options={[
											{ value: "forward", label: "Forward" },
											{ value: "back", label: "Back" },
										]}
										onChange={(knee) => patchPair(index, { knee })}
									/>
									<Choice
										label="Ankle axis"
										value={pair.ankleAxis}
										options={[
											{ value: "pitch", label: "Forward" },
											{ value: "roll", label: "In / out" },
										]}
										onChange={(ankleAxis) => patchPair(index, { ankleAxis })}
									/>
									<Field
										label="Ankle bend"
										min={-1}
										max={1}
										step={0.01}
										value={pair.ankleBend}
										display={`${Math.round(pair.ankleBend * 70)}°`}
										onChange={(ankleBend) => patchPair(index, { ankleBend })}
									/>
								</div>
							))}
							<button
								type="button"
								onClick={addPair}
								disabled={params.pairs.length >= MAX_PAIRS}
								className="border-border-strong disabled:text-fg-muted border px-3 py-1.5 text-xs disabled:opacity-40"
							>
								Add pair
							</button>
						</Group>

						<Group title="Tail">
							<label className="text-fg-default flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									checked={params.tail}
									onChange={(event) => patch({ tail: event.target.checked })}
									className="accent-neutral-950"
								/>
								Tail
							</label>
							<Field
								label="Length"
								min={0.15}
								max={2.4}
								step={0.01}
								value={params.tailLength}
								display={`${params.tailLength.toFixed(2)} m`}
								disabled={!params.tail}
								onChange={(tailLength) => patch({ tailLength })}
							/>
						</Group>

						<Group title="Skull">
							<Field
								label="Size"
								min={0.55}
								max={1.8}
								step={0.01}
								value={params.skullSize}
								display={params.skullSize.toFixed(2)}
								onChange={(skullSize) => patch({ skullSize })}
							/>
							<Field
								label="Snout"
								min={0}
								max={1.2}
								step={0.01}
								value={params.snoutLength}
								display={`${params.snoutLength.toFixed(2)} m`}
								onChange={(snoutLength) => patch({ snoutLength })}
							/>
							<Field
								label="Eyes"
								min={0}
								max={1}
								step={0.01}
								value={params.eyeDirection}
								display={eyeLabel(params.eyeDirection)}
								onChange={(eyeDirection) => patch({ eyeDirection })}
							/>
						</Group>
					</>
				) : mode === "muscle" ? (
					<>
						<Group title="Body">
							<Field
								label="Torso"
								min={0}
								max={0.24}
								step={0.005}
								value={params.torsoMuscle}
								display={cm(params.torsoMuscle)}
								onChange={(torsoMuscle) => patch({ torsoMuscle })}
							/>
							<Field
								label="Neck"
								min={0}
								max={0.2}
								step={0.005}
								value={params.neckMuscle}
								display={cm(params.neckMuscle)}
								onChange={(neckMuscle) => patch({ neckMuscle })}
							/>
							<Field
								label="Jaw"
								min={0}
								max={0.12}
								step={0.005}
								value={params.jawMuscle}
								display={cm(params.jawMuscle)}
								onChange={(jawMuscle) => patch({ jawMuscle })}
							/>
							{params.tail ? (
								<Field
									label="Tail"
									min={0}
									max={0.16}
									step={0.005}
									value={params.tailMuscle}
									display={cm(params.tailMuscle)}
									onChange={(tailMuscle) => patch({ tailMuscle })}
								/>
							) : null}
						</Group>
						<Group title="Legs">
							{params.pairs.length === 0 ? (
								<p className="text-fg-muted text-sm">Add legs in the skeleton view.</p>
							) : (
								params.pairs.map((pair, index) => (
									<div key={index} className="border-border-subtle flex flex-col gap-3 border p-3">
										<span className="text-fg-default text-sm">{pairName(params.pairs, index)}</span>
										<Field
											label="Upper"
											min={0}
											max={0.22}
											step={0.005}
											value={pair.upperMuscle}
											display={cm(pair.upperMuscle)}
											onChange={(upperMuscle) => patchPair(index, { upperMuscle })}
										/>
										<Field
											label="Lower"
											min={0}
											max={0.18}
											step={0.005}
											value={pair.lowerMuscle}
											display={cm(pair.lowerMuscle)}
											onChange={(lowerMuscle) => patchPair(index, { lowerMuscle })}
										/>
									</div>
								))
							)}
						</Group>
					</>
				) : (
					<Group title="Skin">
						<label className="text-fg-default flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={params.skinTransparent}
								onChange={(event) => patch({ skinTransparent: event.target.checked })}
								className="accent-neutral-950"
							/>
							Transparent
						</label>
						<Field
							label="Thickness"
							min={0}
							max={0.08}
							step={0.001}
							value={params.skinThickness}
							display={cmFine(params.skinThickness)}
							onChange={(skinThickness) => patch({ skinThickness })}
						/>
						<Field
							label="Smooth"
							min={0}
							max={1}
							step={0.01}
							value={params.skinBlend}
							display={smoothLabel(params.skinBlend)}
							onChange={(skinBlend) => patch({ skinBlend })}
						/>
					</Group>
				)}
			</aside>
		</div>
	);
}

function cm(metres: number) {
	return `${Math.round(metres * 100)} cm`;
}

function cmFine(metres: number) {
	return `${(metres * 100).toFixed(1)} cm`;
}

function strideLabel(value: number) {
	if (value < 0.34) return "Short";
	if (value > 0.66) return "Long";
	return "Medium";
}

function smoothLabel(value: number) {
	if (value < 0.34) return "Cling";
	if (value > 0.66) return "Smooth";
	return "Blended";
}

function eyeLabel(direction: number) {
	if (direction < 0.34) return "Sides";
	if (direction > 0.66) return "Forward";
	return "Angled";
}

function placeLabel(station: number) {
	if (station < 0.34) return "Rear";
	if (station > 0.66) return "Front";
	return "Mid";
}

function pairName(pairs: LegPair[], index: number) {
	if (pairs.length <= 1) return "Pair";
	const ordered = pairs
		.map((pair, pairIndex) => ({ pairIndex, station: pair.station }))
		.sort((a, b) => a.station - b.station || a.pairIndex - b.pairIndex);
	const rank = ordered.findIndex((item) => item.pairIndex === index);
	const names =
		pairs.length === 2
			? ["Hind", "Fore"]
			: pairs.length === 3
				? ["Hind", "Mid", "Fore"]
				: ["Hind", "Mid hind", "Mid fore", "Fore"];
	return names[rank] ?? "Pair";
}

function openStation(pairs: LegPair[]) {
	const taken = pairs.map((pair) => pair.station).sort((a, b) => a - b);
	const points = [0, ...taken, 1];
	let at = 0.5;
	let gap = -1;
	for (let i = 0; i < points.length - 1; i++) {
		const span = points[i + 1]! - points[i]!;
		if (span > gap) {
			gap = span;
			at = (points[i]! + points[i + 1]!) / 2;
		}
	}
	return Math.min(0.98, Math.max(0.02, at));
}

function Group({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="border-border-subtle mt-5 border-t pt-4">
			<h2 className="font-meta text-fg-muted text-[10px]">{title}</h2>
			<div className="mt-3 flex flex-col gap-3">{children}</div>
		</section>
	);
}

function Field({
	label,
	value,
	min,
	max,
	step,
	display,
	disabled,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	display: string;
	disabled?: boolean;
	onChange: (value: number) => void;
}) {
	return (
		<label className={`flex flex-col gap-1 ${disabled ? "opacity-40" : ""}`}>
			<span className="text-fg-muted flex items-baseline justify-between text-xs">
				<span>{label}</span>
				<span className="text-fg-default tabular-nums">{display}</span>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				disabled={disabled}
				aria-valuetext={display}
				onChange={(event) => onChange(Number(event.target.value))}
				className="w-full accent-neutral-950"
			/>
		</label>
	);
}

function Choice<T extends string>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: T;
	options: { value: T; label: string }[];
	onChange: (value: T) => void;
}) {
	return (
		<div>
			<span className="text-fg-muted text-xs">{label}</span>
			<div className="border-border-strong mt-1 flex border">
				{options.map((option) => {
					const selected = option.value === value;
					return (
						<button
							key={option.value}
							type="button"
							aria-pressed={selected}
							onClick={() => onChange(option.value)}
							className={`flex-1 px-1 py-1.5 text-xs ${selected ? "bg-neutral-950 text-neutral-50" : "bg-bg-page text-fg-default"}`}
						>
							{option.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}
