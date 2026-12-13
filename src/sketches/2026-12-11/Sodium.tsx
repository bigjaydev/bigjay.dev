import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type PointerEvent, type RefObject } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import {
	CAR_SPACING,
	FOG,
	LAMP_SPACING,
	LANES,
	PITCH,
	ROAD,
	carAlong,
	carIndexRange,
	createBeacons,
	createBlocks,
	createLamps,
	createRig,
	fillCity,
	hash2,
	stepRig,
	type Rig,
} from "./city";
import "./night.css";
import {
	beaconFrag,
	beaconVert,
	buildingFrag,
	buildingVert,
	carFrag,
	carVert,
	groundFrag,
	groundVert,
	lampFrag,
	lampVert,
	skyFrag,
	skyVert,
	sparkFrag,
	sparkVert,
	starFrag,
	starVert,
} from "./shaders";

const MAX_BLOCKS = 2800;
const MAX_BEACONS = 480;
const MAX_LAMPS = 1500;
const MAX_CARS = 720;
const CAR_REACH = 230;
const STAR_COUNT = 420;

const FOG_VEC = new THREE.Vector3(FOG[0], FOG[1], FOG[2]);
const dummy = new THREE.Object3D();

type Input = {
	pointerX: number;
	pointerY: number;
	left: boolean;
	right: boolean;
	up: boolean;
	down: boolean;
	boost: boolean;
	speed: number;
};

function writeBox(
	mesh: THREE.InstancedMesh,
	index: number,
	x: number,
	y: number,
	z: number,
	sx: number,
	sy: number,
	sz: number,
) {
	dummy.position.set(x, y, z);
	dummy.rotation.set(0, 0, 0);
	dummy.scale.set(sx, sy, sz);
	dummy.updateMatrix();
	mesh.setMatrixAt(index, dummy.matrix);
}

const BODY: readonly (readonly [number, number, number])[] = [
	[0.06, 0.07, 0.09],
	[0.04, 0.055, 0.09],
	[0.11, 0.045, 0.05],
	[0.09, 0.09, 0.1],
	[0.05, 0.06, 0.065],
];

function Flight({
	input,
	readout,
}: {
	input: RefObject<Input>;
	readout: RefObject<HTMLParagraphElement | null>;
}) {
	const { camera, clock } = useThree();
	const rig = useRef<Rig>(createRig(input.current?.speed ?? 34));
	const smooth = useRef({ x: 0, y: 0 });
	const trail = useRef({ x: Number.NaN, y: 0, z: 0 });
	const stamp = useRef(0);
	const reduce = useRef(false);

	useLayoutEffect(() => {
		reduce.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		camera.rotation.order = "YXZ";
		camera.rotation.set(0.16, -Math.PI / 2, 0);
	}, [camera]);

	useFrame((_, dt) => {
		const step = Math.min(dt, 0.05);
		const pad = input.current;
		if (!pad) return;
		let tx = pad.pointerX;
		let ty = pad.pointerY;
		if (pad.left !== pad.right) tx = pad.left ? -1 : 1;
		if (pad.up !== pad.down) ty = pad.up ? 1 : -1;
		const glide = 1 - Math.exp(-7 * step);
		smooth.current.x += (tx - smooth.current.x) * glide;
		smooth.current.y += (ty - smooth.current.y) * glide;

		const targetSpeed = pad.boost ? Math.min(96, pad.speed + 26) : pad.speed;
		rig.current.speed += (targetSpeed - rig.current.speed) * (1 - Math.exp(-3 * step));
		stepRig(rig.current, step, smooth.current.x, smooth.current.y);

		const time = clock.elapsedTime;
		const here = rig.current;
		if (!Number.isFinite(trail.current.x)) {
			trail.current.x = here.x;
			trail.current.y = here.y;
			trail.current.z = here.z;
		}
		const glidePos = 1 - Math.exp(-5.5 * step);
		trail.current.x += (here.x - trail.current.x) * glidePos;
		trail.current.y += (here.y - trail.current.y) * glidePos;
		trail.current.z += (here.z - trail.current.z) * glidePos;
		const bob = reduce.current ? 0 : Math.sin(time * 0.62) * 0.14 + Math.sin(time * 0.19 + 1.3) * 0.1;
		camera.position.set(trail.current.x, trail.current.y + bob, trail.current.z);
		camera.rotation.order = "YXZ";
		camera.rotation.set(rig.current.pitch, rig.current.yaw, rig.current.roll);
		const targetFov = 72 + Math.max(0, rig.current.speed - 34) * 0.2;
		const persp = camera as THREE.PerspectiveCamera;
		if (Math.abs(persp.fov - targetFov) > 0.05) {
			persp.fov += (targetFov - persp.fov) * (1 - Math.exp(-3 * step));
			persp.updateProjectionMatrix();
		}
		// Negating projection X makes a right turn rotate clockwise. It also
		// reverses triangle winding, so solid materials are BackSide and the
		// sky dome is FrontSide — otherwise you see the far side of every wall.
		if (persp.projectionMatrix.elements[0] > 0) {
			persp.projectionMatrix.elements[0] *= -1;
			persp.projectionMatrixInverse.copy(persp.projectionMatrix).invert();
		}

		if (readout.current && time - stamp.current > 0.12) {
			stamp.current = time;
			const kmh = Math.round(rig.current.speed * 3.6);
			const compass =
				rig.current.axis === "z" ? (rig.current.sign > 0 ? "north" : "south") : rig.current.sign > 0 ? "east" : "west";
			readout.current.textContent = `${kmh} km/h · ${compass}`;
		}
	});

	return null;
}

function Glow() {
	const { gl, scene, camera, size } = useThree();
	const composer = useMemo(() => {
		const samples = Math.min(4, gl.capabilities.maxSamples || 0);
		const draw = gl.getDrawingBufferSize(new THREE.Vector2());
		const target = new THREE.WebGLRenderTarget(Math.max(1, draw.x), Math.max(1, draw.y), {
			type: THREE.HalfFloatType,
			samples,
		});
		const effect = new EffectComposer(gl, target);
		effect.addPass(new RenderPass(scene, camera));
		effect.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.38, 0.55, 0.55));
		return effect;
	}, [gl, scene, camera, size.width, size.height]);

	useEffect(() => {
		composer.setPixelRatio(gl.getPixelRatio());
		composer.setSize(size.width, size.height);
	}, [composer, gl, size.height, size.width]);

	useFrame(() => {
		composer.render();
	}, 1);

	return null;
}

function Sky() {
	const group = useRef<THREE.Group>(null);
	const stars = useMemo(() => {
		const position = new Float32Array(STAR_COUNT * 3);
		const phase = new Float32Array(STAR_COUNT);
		const bright = new Float32Array(STAR_COUNT);
		for (let i = 0; i < STAR_COUNT; i++) {
			const theta = hash2(i, 1, 4) * Math.PI * 2;
			const y = 0.04 + Math.pow(hash2(i, 2, 4), 0.65) * 0.96;
			const ring = Math.sqrt(Math.max(0, 1 - y * y));
			const radius = 820;
			position[i * 3] = Math.cos(theta) * ring * radius;
			position[i * 3 + 1] = y * radius;
			position[i * 3 + 2] = Math.sin(theta) * ring * radius;
			phase[i] = hash2(i, 3, 4);
			bright[i] = 0.3 + hash2(i, 5, 4) * 0.7;
		}
		const geom = new THREE.BufferGeometry();
		geom.setAttribute("position", new THREE.BufferAttribute(position, 3));
		geom.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
		geom.setAttribute("aBright", new THREE.BufferAttribute(bright, 1));
		return geom;
	}, []);

	const skyMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				vertexShader: skyVert,
				fragmentShader: skyFrag,
				side: THREE.FrontSide,
				depthWrite: false,
			}),
		[],
	);
	const starMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uTime: { value: 0 }, uDpr: { value: 1 } },
				vertexShader: starVert,
				fragmentShader: starFrag,
				transparent: true,
				depthWrite: false,
			}),
		[],
	);

	useFrame(({ camera, clock, gl }) => {
		group.current?.position.copy(camera.position);
		starMat.uniforms.uTime!.value = clock.elapsedTime;
		starMat.uniforms.uDpr!.value = gl.getPixelRatio();
	});

	return (
		<group ref={group}>
			<mesh renderOrder={-2} material={skyMat} frustumCulled={false}>
				<sphereGeometry args={[940, 28, 18]} />
			</mesh>
			<points geometry={stars} material={starMat} renderOrder={-1} frustumCulled={false} />
		</group>
	);
}

function Streets() {
	const ground = useRef<THREE.Mesh>(null);
	const mat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: {
					uFog: { value: FOG_VEC },
					uTime: { value: 0 },
					uPitch: { value: PITCH },
					uRoad: { value: ROAD },
					uLampSpacing: { value: LAMP_SPACING },
					uSpacing: { value: CAR_SPACING },
					uOff: { value: new THREE.Vector4(LANES[0].offset, LANES[1].offset, LANES[2].offset, LANES[3].offset) },
					uDir: { value: new THREE.Vector4(LANES[0].dir, LANES[1].dir, LANES[2].dir, LANES[3].dir) },
					uSpd: { value: new THREE.Vector4(LANES[0].speed, LANES[1].speed, LANES[2].speed, LANES[3].speed) },
				},
				vertexShader: groundVert,
				fragmentShader: groundFrag,
				side: THREE.BackSide,
			}),
		[],
	);

	useFrame(({ camera, clock }) => {
		mat.uniforms.uTime!.value = clock.elapsedTime;
		if (!ground.current) return;
		ground.current.position.x = camera.position.x;
		ground.current.position.z = camera.position.z;
	});

	return (
		<mesh ref={ground} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} material={mat} frustumCulled={false}>
			<planeGeometry args={[4200, 4200]} />
		</mesh>
	);
}

function City() {
	const blocks = useRef<THREE.InstancedMesh>(null);
	const poles = useRef<THREE.InstancedMesh>(null);
	const anchor = useRef({ x: Number.NaN, z: Number.NaN });
	const blockPool = useRef(createBlocks(MAX_BLOCKS));
	const beaconPool = useRef(createBeacons(MAX_BEACONS));
	const lampPool = useRef(createLamps(MAX_LAMPS));

	const blockGeom = useMemo(() => {
		const geom = new THREE.BoxGeometry(1, 1, 1);
		geom.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOCKS), 1));
		geom.setAttribute("aLit", new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOCKS), 1));
		geom.setAttribute("aHue", new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOCKS), 1));
		geom.setAttribute("aKind", new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOCKS), 1));
		geom.setAttribute("aStyle", new THREE.InstancedBufferAttribute(new Float32Array(MAX_BLOCKS), 1));
		return geom;
	}, []);
	const poleGeom = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
	const beaconGeom = useMemo(() => {
		const geom = new THREE.BufferGeometry();
		geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_BEACONS * 3), 3));
		geom.setAttribute("aPhase", new THREE.BufferAttribute(new Float32Array(MAX_BEACONS), 1));
		geom.setDrawRange(0, 0);
		return geom;
	}, []);
	const sparkGeom = useMemo(() => {
		const geom = new THREE.BufferGeometry();
		geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_LAMPS * 3), 3));
		geom.setDrawRange(0, 0);
		return geom;
	}, []);

	const blockMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uTime: { value: 0 }, uFog: { value: FOG_VEC } },
				vertexShader: buildingVert,
				fragmentShader: buildingFrag,
				side: THREE.BackSide,
			}),
		[],
	);
	const poleMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uFog: { value: FOG_VEC }, uColor: { value: new THREE.Vector3(0.02, 0.02, 0.024) } },
				vertexShader: lampVert,
				fragmentShader: lampFrag,
				side: THREE.BackSide,
			}),
		[],
	);
	const beaconMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uFog: { value: FOG_VEC } },
				vertexShader: beaconVert,
				fragmentShader: beaconFrag,
				transparent: true,
				depthWrite: false,
			}),
		[],
	);
	const sparkMat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uDpr: { value: 1 }, uFog: { value: FOG_VEC } },
				vertexShader: sparkVert,
				fragmentShader: sparkFrag,
				transparent: true,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
			}),
		[],
	);

	const rebuild = useCallback(
		(x: number, z: number) => {
			const blockMesh = blocks.current;
			const poleMesh = poles.current;
			if (!blockMesh || !poleMesh) return;
			const counts = fillCity(x, z, blockPool.current, beaconPool.current, lampPool.current);
			const seed = blockGeom.getAttribute("aSeed") as THREE.InstancedBufferAttribute;
			const lit = blockGeom.getAttribute("aLit") as THREE.InstancedBufferAttribute;
			const hue = blockGeom.getAttribute("aHue") as THREE.InstancedBufferAttribute;
			const kind = blockGeom.getAttribute("aKind") as THREE.InstancedBufferAttribute;
			const style = blockGeom.getAttribute("aStyle") as THREE.InstancedBufferAttribute;
			for (let i = 0; i < counts.blocks; i++) {
				const block = blockPool.current[i]!;
				writeBox(blockMesh, i, block.x, block.y, block.z, block.sx, block.sy, block.sz);
				seed.setX(i, block.seed);
				lit.setX(i, block.lit);
				hue.setX(i, block.hue);
				kind.setX(i, block.kind);
				style.setX(i, block.style);
			}
			blockMesh.count = counts.blocks;
			blockMesh.instanceMatrix.needsUpdate = true;
			seed.needsUpdate = true;
			lit.needsUpdate = true;
			hue.needsUpdate = true;
			kind.needsUpdate = true;
			style.needsUpdate = true;

			for (let i = 0; i < counts.lamps; i++) {
				const lamp = lampPool.current[i]!;
				writeBox(poleMesh, i, lamp.x, 3.55, lamp.z, 0.14, 7.1, 0.14);
			}
			poleMesh.count = counts.lamps;
			poleMesh.instanceMatrix.needsUpdate = true;

			const sparkPos = sparkGeom.getAttribute("position") as THREE.BufferAttribute;
			for (let i = 0; i < counts.lamps; i++) {
				const lamp = lampPool.current[i]!;
				sparkPos.setXYZ(i, lamp.x, 7.35, lamp.z);
			}
			sparkPos.needsUpdate = true;
			sparkGeom.setDrawRange(0, counts.lamps);

			const beaconPos = beaconGeom.getAttribute("position") as THREE.BufferAttribute;
			const beaconPhase = beaconGeom.getAttribute("aPhase") as THREE.BufferAttribute;
			for (let i = 0; i < counts.beacons; i++) {
				const beacon = beaconPool.current[i]!;
				beaconPos.setXYZ(i, beacon.x, beacon.y, beacon.z);
				beaconPhase.setX(i, beacon.phase);
			}
			beaconPos.needsUpdate = true;
			beaconPhase.needsUpdate = true;
			beaconGeom.setDrawRange(0, counts.beacons);
		},
		[beaconGeom, blockGeom, sparkGeom],
	);

	useLayoutEffect(() => {
		rebuild(0, PITCH * 0.5);
		anchor.current = { x: 0, z: 0 };
	}, [rebuild]);

	useFrame(({ camera, clock, gl }) => {
		blockMat.uniforms.uTime!.value = clock.elapsedTime;
		beaconMat.uniforms.uTime!.value = clock.elapsedTime;
		beaconMat.uniforms.uDpr!.value = gl.getPixelRatio();
		sparkMat.uniforms.uDpr!.value = gl.getPixelRatio();
		const ix = Math.floor(camera.position.x / (PITCH * 0.5));
		const iz = Math.floor(camera.position.z / (PITCH * 0.5));
		if (ix !== anchor.current.x || iz !== anchor.current.z) {
			anchor.current = { x: ix, z: iz };
			rebuild(camera.position.x, camera.position.z);
		}
	});

	return (
		<>
			<instancedMesh ref={blocks} args={[blockGeom, blockMat, MAX_BLOCKS]} frustumCulled={false} />
			<instancedMesh ref={poles} args={[poleGeom, poleMat, MAX_LAMPS]} frustumCulled={false} />
			<points geometry={sparkGeom} material={sparkMat} frustumCulled={false} />
			<points geometry={beaconGeom} material={beaconMat} frustumCulled={false} />
		</>
	);
}

function Traffic() {
	const mesh = useRef<THREE.InstancedMesh>(null);
	const geom = useMemo(() => {
		const box = new THREE.BoxGeometry(1, 1, 1);
		box.setAttribute("aColor", new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARS * 3), 3));
		box.setAttribute("aAxis", new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARS), 1));
		box.setAttribute("aDir", new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARS), 1));
		box.setAttribute("aTaxi", new THREE.InstancedBufferAttribute(new Float32Array(MAX_CARS), 1));
		return box;
	}, []);
	const mat = useMemo(
		() =>
			new THREE.ShaderMaterial({
				uniforms: { uFog: { value: FOG_VEC } },
				vertexShader: carVert,
				fragmentShader: carFrag,
				side: THREE.BackSide,
			}),
		[],
	);

	useLayoutEffect(() => {
		if (mesh.current) mesh.current.count = 0;
	}, []);

	useFrame(({ camera, clock }) => {
		const cars = mesh.current;
		if (!cars) return;
		const color = geom.getAttribute("aColor") as THREE.InstancedBufferAttribute;
		const axis = geom.getAttribute("aAxis") as THREE.InstancedBufferAttribute;
		const dirAttr = geom.getAttribute("aDir") as THREE.InstancedBufferAttribute;
		const taxiAttr = geom.getAttribute("aTaxi") as THREE.InstancedBufferAttribute;
		const time = clock.elapsedTime;
		const roads = Math.ceil(CAR_REACH / PITCH) + 1;
		const camI = Math.round(camera.position.x / PITCH);
		const camJ = Math.round(camera.position.z / PITCH);
		let n = 0;

		const place = (x: number, z: number, alongX: boolean, dir: number, lane: number, index: number, road: number) => {
			if (n >= MAX_CARS) return;
			const roll = hash2(index, road, lane + 4);
			const taxi = roll > 0.9 ? 1 : 0;
			const paint = taxi ? [0.72, 0.55, 0.18] : BODY[Math.floor(hash2(index, lane, road) * BODY.length) % BODY.length]!;
			const length = 4.3 + hash2(index, 8, lane) * 0.8;
			writeBox(cars, n, x, 0.68, z, alongX ? length : 1.65, 1.22, alongX ? 1.65 : length);
			color.setXYZ(n, paint[0]!, paint[1]!, paint[2]!);
			axis.setX(n, alongX ? 1 : 0);
			dirAttr.setX(n, dir);
			taxiAttr.setX(n, taxi);
			n += 1;
		};

		for (let di = -roads; di <= roads; di++) {
			const roadX = (camI + di) * PITCH;
			if (Math.abs(roadX - camera.position.x) <= CAR_REACH + 12) {
				for (let lane = 0; lane < LANES.length; lane++) {
					const spec = LANES[lane]!;
					const [i0, i1] = carIndexRange(camera.position.z, time, spec.dir, spec.speed, CAR_REACH);
					for (let k = i0; k <= i1; k++) {
						const z = carAlong(time, spec.dir, spec.speed, k);
						if (Math.abs(z - camera.position.z) > CAR_REACH) continue;
						place(roadX + spec.offset, z, false, spec.dir, lane, k, roadX);
					}
				}
			}
			const roadZ = (camJ + di) * PITCH;
			if (Math.abs(roadZ - camera.position.z) <= CAR_REACH + 12) {
				for (let lane = 0; lane < LANES.length; lane++) {
					const spec = LANES[lane]!;
					const [i0, i1] = carIndexRange(camera.position.x, time, spec.dir, spec.speed, CAR_REACH);
					for (let k = i0; k <= i1; k++) {
						const x = carAlong(time, spec.dir, spec.speed, k);
						if (Math.abs(x - camera.position.x) > CAR_REACH) continue;
						place(x, roadZ + spec.offset, true, spec.dir, lane, k, roadZ + 19);
					}
				}
			}
		}

		cars.count = n;
		cars.instanceMatrix.needsUpdate = true;
		color.needsUpdate = true;
		axis.needsUpdate = true;
		dirAttr.needsUpdate = true;
		taxiAttr.needsUpdate = true;
	});

	return <instancedMesh ref={mesh} args={[geom, mat, MAX_CARS]} frustumCulled={false} />;
}

function clampSpeed(value: number) {
	return Math.max(14, Math.min(88, value));
}

export default function Sodium() {
	const root = useRef<HTMLDivElement>(null);
	const readout = useRef<HTMLParagraphElement>(null);
	const input = useRef<Input>({
		pointerX: 0,
		pointerY: 0,
		left: false,
		right: false,
		up: false,
		down: false,
		boost: false,
		speed: 34,
	});

	useEffect(() => {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) input.current.speed = 14;
		const el = root.current;
		if (!el) return;

		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 40 : 1;
			const delta = Math.max(-90, Math.min(90, event.deltaY * scale));
			input.current.speed = clampSpeed(input.current.speed - delta * 0.055);
		};
		const onKey = (event: KeyboardEvent, down: boolean) => {
			if (event.metaKey || event.ctrlKey || event.altKey) return;
			const key = event.key.toLowerCase();
			if (key === "arrowleft" || key === "a") input.current.left = down;
			else if (key === "arrowright" || key === "d") input.current.right = down;
			else if (key === "arrowup" || key === "w") input.current.up = down;
			else if (key === "arrowdown" || key === "s") input.current.down = down;
			else if (key === " " || key === "shift") input.current.boost = down;
			else if (down && (key === "=" || key === "+")) input.current.speed = clampSpeed(input.current.speed + 4);
			else if (down && (key === "-" || key === "_")) input.current.speed = clampSpeed(input.current.speed - 4);
			else return;
			event.preventDefault();
		};
		const down = (event: KeyboardEvent) => onKey(event, true);
		const up = (event: KeyboardEvent) => onKey(event, false);
		el.addEventListener("wheel", onWheel, { passive: false });
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		return () => {
			el.removeEventListener("wheel", onWheel);
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
		};
	}, []);

	const onPointer = (event: PointerEvent<HTMLDivElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		input.current.pointerX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
		input.current.pointerY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
	};

	return (
		<div
			ref={root}
			className="sodium"
			onPointerMove={onPointer}
			onPointerDown={onPointer}
			onPointerLeave={() => {
				input.current.pointerX = 0;
				input.current.pointerY = 0;
			}}
			onPointerUp={(event) => {
				if (event.pointerType !== "mouse") {
					input.current.pointerX = 0;
					input.current.pointerY = 0;
				}
			}}
		>
			<Canvas
				style={{ position: "absolute", inset: 0 }}
				dpr={[1, 1.5]}
				camera={{ fov: 72, near: 0.2, far: 2800, position: [-PITCH * 3 + 24, 14, PITCH * 3] }}
				gl={{ antialias: false, powerPreference: "high-performance" }}
				onCreated={({ gl }) => {
					gl.outputColorSpace = THREE.LinearSRGBColorSpace;
					gl.toneMapping = THREE.NoToneMapping;
					gl.setClearColor(0x120c12, 1);
				}}
			>
				<Flight input={input} readout={readout} />
				<Sky />
				<Streets />
				<City />
				<Traffic />
				<Glow />
			</Canvas>
			<div className="sodium-vignette" />
			<div className="sodium-hud">
				<p>It circles downtown · pointer takes a corner · scroll sets speed</p>
				<p className="sodium-readout" ref={readout}>
					122 km/h · east
				</p>
			</div>
		</div>
	);
}
