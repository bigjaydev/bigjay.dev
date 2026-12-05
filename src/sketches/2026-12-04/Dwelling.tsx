import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ReactNode,
	type RefObject,
} from "react";
import {
	Color,
	DoubleSide,
	EquirectangularReflectionMapping,
	InstancedMesh,
	MeshPhysicalMaterial,
	MeshStandardMaterial,
	NoToneMapping,
	Object3D,
	PMREMGenerator,
	Vector3,
	Vector4,
	ShadowMaterial,
	SpotLight,
	type Material,
} from "three";
import {
	CEIL,
	D,
	FLOOR,
	BACK_SOLID_X,
	GLASS_X,
	L,
	PAPER,
	WINDOWS,
	corrugationRibs,
	createGround,
	createRidge,
	makeRidgeBump,
	makeSandMaps,
	scatterRubble,
	makeSkyMap,
	makeWoodMap,
	smoothstep,
	type Rib,
	type Span,
} from "./build";

/** Gap between the gravel and the chassis. The house sits on piers in this space. */
const LIFT = 0.33;

const GLASS_LOW = 0.4;
const GLASS_HIGH = 3.12;
const GLASS_MID = (GLASS_LOW + GLASS_HIGH) / 2;
const GLASS_H = GLASS_HIGH - GLASS_LOW;
const MID_Y = (FLOOR + CEIL) / 2;
const ROOM_H = CEIL - FLOOR;

type Vec3 = [number, number, number];

function Box({
	position,
	size,
	material,
	rotation,
	shadow = true,
}: {
	position: Vec3;
	size: Vec3;
	material: Material;
	rotation?: Vec3;
	shadow?: boolean;
}) {
	return (
		<mesh
			position={position}
			rotation={rotation}
			material={material}
			castShadow={shadow}
			receiveShadow={shadow}
		>
			<boxGeometry args={size} />
		</mesh>
	);
}

function useStudioMaterials() {
	const created = useMemo(() => {
		const floorWood = makeWoodMap(false, 2);
		floorWood.map.repeat.set(7, 3.2);
		floorWood.bump.repeat.copy(floorWood.map.repeat);
		const wallWood = makeWoodMap(true, 6);
		wallWood.map.repeat.set(3.5, 1.4);
		wallWood.bump.repeat.copy(wallWood.map.repeat);
		const deckWood = makeWoodMap(false, 11);
		deckWood.map.repeat.set(3.5, 2);
		deckWood.bump.repeat.copy(deckWood.map.repeat);
		const ceilWood = makeWoodMap(false, 3);
		ceilWood.map.repeat.set(4, 1.8);
		ceilWood.bump.repeat.copy(ceilWood.map.repeat);
		const sand = makeSandMaps();

		const frame = new MeshStandardMaterial({
			color: "#0d0e10",
			roughness: 0.58,
			metalness: 0.28,
			envMapIntensity: 0.45,
		});
		const metal = new MeshStandardMaterial({
			color: "#d4cfc6",
			roughness: 0.64,
			metalness: 0.16,
			envMapIntensity: 0.32,
		});
		const glass = new MeshPhysicalMaterial({
			color: "#ffffff",
			roughness: 0,
			metalness: 0,
			transmission: 1,
			thickness: 0,
			ior: 1.5,
			transparent: true,
			side: DoubleSide,
			envMapIntensity: 0.65,
			attenuationColor: new Color("#ffffff"),
			attenuationDistance: Infinity,
			specularIntensity: 0.55,
			depthWrite: false,
		});
		const woodFloor = new MeshStandardMaterial({
			map: floorWood.map,
			bumpMap: floorWood.bump,
			bumpScale: 0.032,
			color: "#fff8f1",
			roughness: 0.52,
			metalness: 0.02,
			envMapIntensity: 0.12,
		});
		const woodWall = new MeshStandardMaterial({
			map: wallWood.map,
			bumpMap: wallWood.bump,
			bumpScale: 0.022,
			color: "#fff6ec",
			roughness: 0.58,
			metalness: 0,
			envMapIntensity: 0.1,
		});
		const woodCeil = new MeshStandardMaterial({
			map: ceilWood.map,
			bumpMap: ceilWood.bump,
			bumpScale: 0.02,
			color: "#fff8f2",
			roughness: 0.66,
			metalness: 0,
			envMapIntensity: 0.08,
		});
		const deck = new MeshStandardMaterial({
			map: deckWood.map,
			bumpMap: deckWood.bump,
			bumpScale: 0.02,
			color: "#fff4e6",
			roughness: 0.6,
			metalness: 0,
			envMapIntensity: 0.1,
		});
		const linen = new MeshStandardMaterial({
			color: "#e7dcd0",
			roughness: 0.94,
			metalness: 0,
			envMapIntensity: 0.08,
		});
		const linenDark = new MeshStandardMaterial({
			color: "#cfc3b4",
			roughness: 0.92,
			metalness: 0,
		});
		const counter = new MeshStandardMaterial({
			color: "#f3e6d4",
			roughness: 0.42,
			metalness: 0.04,
			envMapIntensity: 0.3,
		});
		const cabinet = new MeshStandardMaterial({
			map: wallWood.map,
			bumpMap: wallWood.bump,
			bumpScale: 0.03,
			color: "#fff6ec",
			roughness: 0.55,
			metalness: 0,
		});
		const shade = new MeshStandardMaterial({
			color: "#f6f1e8",
			emissive: "#ffb56a",
			emissiveIntensity: 1.8,
			roughness: 0.45,
		});
		const sconceShade = new MeshStandardMaterial({
			color: "#fff6ea",
			emissive: "#ffc48a",
			emissiveIntensity: 1.55,
			roughness: 0.38,
		});
		const pot = new MeshStandardMaterial({ color: "#c4b39a", roughness: 0.8 });
		const leaf = new MeshStandardMaterial({ color: "#6d8a5e", roughness: 0.82 });
		const rug = new MeshStandardMaterial({ color: "#e6d9c8", roughness: 0.96 });
		const ground = new MeshStandardMaterial({
			map: sand.map,
			bumpMap: sand.bump,
			bumpScale: 0.045,
			color: "#f4f2ee",
			roughness: 0.94,
			metalness: 0,
			envMapIntensity: 0,
			transparent: true,
			depthWrite: true,
		});
		const rubble = new MeshStandardMaterial({
			color: "#e0d9ce",
			roughness: 0.94,
			metalness: 0.02,
			flatShading: true,
		});
		const houseX0 = -L / 2;
		const houseX1 = L / 2;
		const houseZ0 = -D / 2;
		const houseZ1 = D / 2;
		const deckX0 = GLASS_X + 0.06;
		const deckX1 = L / 2 - 0.06;
		const deckZ0 = D / 2 + 0.02;
		const deckZ1 = D / 2 + 2.52;
		const deckBox = new Vector4(deckX0, deckX1, deckZ0, deckZ1);
		const wingA = new Vector4(0, -1, 0, 0);
		const wingB = new Vector4(0, -1, 0, 0);
		const wingC = new Vector4(0, -1, 0, 0);
		ground.userData.footprints = { deck: deckBox, wings: [wingA, wingB, wingC] };
		ground.onBeforeCompile = (shader) => {
			shader.uniforms.uDeck = { value: deckBox };
			shader.uniforms.uWingA = { value: wingA };
			shader.uniforms.uWingB = { value: wingB };
			shader.uniforms.uWingC = { value: wingC };
			shader.vertexShader = shader.vertexShader
				.replace(
					"#include <common>",
					"#include <common>\nattribute float aEdge;\nvarying float vEdge;\nvarying vec3 vGroundWorld;",
				)
				.replace(
					"#include <worldpos_vertex>",
					"#include <worldpos_vertex>\nvGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvEdge = aEdge;",
				);
			shader.fragmentShader = shader.fragmentShader
				.replace(
					"#include <common>",
					`#include <common>
uniform vec4 uDeck;
uniform vec4 uWingA;
uniform vec4 uWingB;
uniform vec4 uWingC;
varying vec3 vGroundWorld;
varying float vEdge;
float footprint(float x, float z, float x0, float x1, float z0, float z1) {
	float feather = 0.22;
	float ix = smoothstep(x0 - feather, x0, x) * smoothstep(x1 + feather, x1, x);
	float iz = smoothstep(z0 - feather, z0, z) * smoothstep(z1 + feather, z1, z);
	return ix * iz;
}`,
				)
				.replace(
					"#include <opaque_fragment>",
					`float under = max(
	footprint(vGroundWorld.x, vGroundWorld.z, ${houseX0.toFixed(3)}, ${houseX1.toFixed(3)}, ${houseZ0.toFixed(3)}, ${houseZ1.toFixed(3)}),
	footprint(vGroundWorld.x, vGroundWorld.z, uDeck.x, uDeck.y, uDeck.z, uDeck.w)
);
under = max(under, footprint(vGroundWorld.x, vGroundWorld.z, uWingA.x, uWingA.y, uWingA.z, uWingA.w));
under = max(under, footprint(vGroundWorld.x, vGroundWorld.z, uWingB.x, uWingB.y, uWingB.z, uWingB.w));
under = max(under, footprint(vGroundWorld.x, vGroundWorld.z, uWingC.x, uWingC.y, uWingC.z, uWingC.w));
outgoingLight *= mix(1.0, 0.02, under);
diffuseColor.a *= 1.0 - clamp(vEdge, 0.0, 1.0);
#include <opaque_fragment>`,
				);
		};

		return {
			maps: [
				floorWood.map,
				floorWood.bump,
				wallWood.map,
				wallWood.bump,
				deckWood.map,
				deckWood.bump,
				ceilWood.map,
				ceilWood.bump,
				sand.map,
				sand.bump,
			],
			frame,
			metal,
			glass,
			woodFloor,
			woodWall,
			woodCeil,
			deck,
			linen,
			linenDark,
			counter,
			cabinet,
			shade,
			sconceShade,
			pot,
			leaf,
			rug,
			ground,
			rubble,
		};
	}, []);

	useEffect(() => {
		return () => {
			created.maps.forEach((map) => map.dispose());
			const materials: Material[] = [
				created.frame,
				created.metal,
				created.glass,
				created.woodFloor,
				created.woodWall,
				created.woodCeil,
				created.deck,
				created.linen,
				created.linenDark,
				created.counter,
				created.cabinet,
				created.shade,
				created.sconceShade,
				created.pot,
				created.leaf,
				created.rug,
				created.ground,
				created.rubble,
			];
			materials.forEach((material) => material.dispose());
		};
	}, [created]);

	return created;
}

type Mats = ReturnType<typeof useStudioMaterials>;

function Instances({
	items,
	material,
	castShadow,
	receiveShadow,
	children,
}: {
	items: Rib[];
	material: Material;
	castShadow?: boolean;
	receiveShadow?: boolean;
	children: ReactNode;
}) {
	const ref = useRef<InstancedMesh>(null);
	useLayoutEffect(() => {
		const mesh = ref.current;
		if (!mesh) return;
		const dummy = new Object3D();
		items.forEach((item, index) => {
			dummy.position.set(item.position[0], item.position[1], item.position[2]);
			dummy.rotation.set(0, 0, 0);
			dummy.scale.set(item.scale[0], item.scale[1], item.scale[2]);
			dummy.updateMatrix();
			mesh.setMatrixAt(index, dummy.matrix);
		});
		mesh.count = items.length;
		mesh.instanceMatrix.needsUpdate = true;
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
	}, [items]);

	return (
		<instancedMesh
			ref={ref}
			args={[undefined, undefined, Math.max(items.length, 1)]}
			material={material}
			castShadow={castShadow}
			receiveShadow={receiveShadow}
			frustumCulled={false}
		>
			{children}
		</instancedMesh>
	);
}

function Studio() {
	const { gl, scene } = useThree();
	useEffect(() => {
		const sky = makeSkyMap();
		sky.mapping = EquirectangularReflectionMapping;
		const pmrem = new PMREMGenerator(gl);
		const env = pmrem.fromEquirectangular(sky).texture;
		scene.environment = env;
		scene.environmentIntensity = 0.22;
		sky.dispose();
		pmrem.dispose();
		return () => {
			env.dispose();
			scene.environment = null;
		};
	}, [gl, scene]);
	return null;
}

const RADIUS = 12.8;
const ANGLE_START = -1.18;
const ANGLE_END = 1.02;
const FADE_TIME = 0.3;
const TEXT_SCENE_GAP = 0.04;
const PAGE_GAP = 0;
const FADE_SPAN = FADE_TIME * 2 + TEXT_SCENE_GAP;
const MAX_PX_PER_SEC = 500;
const PLATE_PX = 1800;
const MAX_CARRY = 200;
const TURN_DONE = 0.95;

const PLATES = [
	{
		side: 1,
		eyeY: 2.12,
		rise: 2.5,
		title: "Dwelling",
		body: "A glass room lifted over a patch of sand, with a low ridge fading out behind it.",
	},
	{
		side: -1,
		eyeY: 2.35,
		rise: 2.2,
		title: "Elbow",
		body: "Two containers joined into an L, with the deck held in the inner corner.",
	},
	{
		side: 1,
		eyeY: 2.7,
		rise: 1.9,
		title: "Crossing",
		body: "A glazed stem set across the long room, so the plan reads as a T.",
	},
	{
		side: -1,
		eyeY: 4.6,
		rise: 0.55,
		title: "Loft",
		body: "A second container set on the roof and cantilevered past the glass end.",
	},
];

function scrollTurn(progress: number) {
	return Math.min(1, Math.max(0, progress));
}

function scrollLines(progress: number, anchor: number) {
	if (anchor < 0) return 0;
	return progress;
}

type Note = {
	label: string;
	at: Vector3;
	start: number;
	end: number;
	rise: number;
	plates?: number[];
};

const NOTES: Note[] = [
	{
		label: "Verandah",
		at: new Vector3((GLASS_X + L / 2) / 2, FLOOR + LIFT, D / 2 + 2.52),
		start: 0.02,
		end: 0.24,
		rise: 248,
		plates: [0, 1, 3],
	},
	{
		label: "Glazed wall",
		at: new Vector3(2.1, GLASS_MID + LIFT, D / 2),
		start: 0.16,
		end: 0.4,
		rise: 268,
	},
	{
		label: "Bedroom",
		at: new Vector3(WINDOWS.bed.x, WINDOWS.bed.y + LIFT, D / 2 + 0.06),
		start: 0.34,
		end: 0.58,
		rise: 176,
	},
	{
		label: "Glass end",
		at: new Vector3(L / 2, GLASS_MID + LIFT, 0.15),
		start: 0.52,
		end: 0.76,
		rise: 312,
	},
	{
		label: "Roof",
		at: new Vector3(0.6, 3.4 + LIFT, D / 2),
		start: 0.7,
		end: 0.94,
		rise: 224,
	},
];

function CameraRig({
	progress,
	side,
	eyeY,
	rise,
}: {
	progress: RefObject<number>;
	side: RefObject<number>;
	eyeY: RefObject<number>;
	rise: RefObject<number>;
}) {
	const { camera } = useThree();
	const look = useRef(new Vector3());
	const right = useRef(new Vector3());
	const up = useRef(new Vector3());

	useFrame(() => {
		const orbit = ANGLE_START + (ANGLE_END - ANGLE_START) * scrollTurn(progress.current);
		camera.position.set(Math.sin(orbit) * RADIUS, eyeY.current, Math.cos(orbit) * RADIUS);
		look.current.set(0.1, 1.2, 0.15);
		camera.lookAt(look.current);
		right.current.set(1, 0, 0).applyQuaternion(camera.quaternion);
		up.current.set(0, 1, 0).applyQuaternion(camera.quaternion);
		look.current.addScaledVector(right.current, -4.8 * side.current);
		look.current.addScaledVector(up.current, rise.current);
		camera.lookAt(look.current);
		camera.updateMatrixWorld();
	});

	return null;
}

function NoteRig({
	progress,
	paths,
	labels,
	lineAnchor,
	plateIndex,
}: {
	progress: RefObject<number>;
	paths: RefObject<(SVGPathElement | null)[]>;
	labels: RefObject<(SVGTextElement | null)[]>;
	lineAnchor: RefObject<number>;
	plateIndex: RefObject<number>;
}) {
	const { camera, gl } = useThree();
	const point = useRef(new Vector3());

	useFrame(() => {
		const width = gl.domElement.clientWidth;
		const height = gl.domElement.clientHeight;
		const amount = progress.current;
		NOTES.forEach((note, index) => {
			const path = paths.current[index];
			const label = labels.current[index];
			if (!path || !label) return;
			point.current.copy(note.at).project(camera);
			const hidden = point.current.z > 1;
			const turn = scrollLines(amount, lineAnchor.current);
			const skipped = note.plates != null && !note.plates.includes(plateIndex.current);
			const t = hidden || skipped ? 0 : smoothstep(note.start, note.end, turn);
			if (t <= 0.001) {
				path.style.visibility = "hidden";
				label.style.visibility = "hidden";
				return;
			}
			const x = (point.current.x * 0.5 + 0.5) * width;
			const y = (-point.current.y * 0.5 + 0.5) * height;
			const room = Math.max(56, y - 24);
			const rise = Math.min(note.rise, room);
			const dir = x > width * 0.58 ? -1 : 1;
			const x2 = x + dir * 46;
			const y2 = y - rise;
			path.setAttribute(
				"d",
				`M ${x.toFixed(1)} ${y.toFixed(1)} L ${x.toFixed(1)} ${y2.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
			);
			const length = path.getTotalLength();
			path.style.strokeDasharray = `${length}`;
			path.style.strokeDashoffset = `${length * (1 - t)}`;
			path.style.visibility = "visible";
			label.setAttribute("x", (x2 + dir * 8).toFixed(1));
			label.setAttribute("y", (y2 - 7).toFixed(1));
			label.setAttribute("text-anchor", dir < 0 ? "end" : "start");
			label.style.opacity = String(smoothstep(0.76, 0.96, t));
			label.style.visibility = t > 0.74 ? "visible" : "hidden";
		});
	});

	return null;
}

function bayCenters(panes: number, width: number, bar: number) {
	const pane = (width - bar * (panes + 1)) / panes;
	const glass: number[] = [];
	const bars: number[] = [];
	let cursor = -width / 2;
	bars.push(cursor + bar / 2);
	cursor += bar;
	for (let i = 0; i < panes; i++) {
		glass.push(cursor + pane / 2);
		cursor += pane;
		bars.push(cursor + bar / 2);
		cursor += bar;
	}
	return { pane, glass, bars };
}

function Curtain({
	panes,
	width,
	position,
	rotation,
	mats,
}: {
	panes: number;
	width: number;
	position: Vec3;
	rotation?: Vec3;
	mats: Mats;
}) {
	const bar = 0.064;
	const depth = 0.078;
	const { pane, glass, bars } = bayCenters(panes, width, bar);
	return (
		<group position={position} rotation={rotation}>
			{glass.map((x, index) => (
				<mesh key={`g${index}`} position={[x, 0, -0.055]} material={mats.glass} castShadow={false}>
					<planeGeometry args={[pane - 0.012, GLASS_H - 0.14]} />
				</mesh>
			))}
			{bars.map((x, index) => (
				<mesh key={`b${index}`} position={[x, 0, 0.02]} material={mats.frame} castShadow>
					<boxGeometry args={[bar, GLASS_H, depth]} />
				</mesh>
			))}
			<mesh position={[0, GLASS_H / 2 - 0.028, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[width, 0.058, depth]} />
			</mesh>
			<mesh position={[0, -GLASS_H / 2 + 0.03, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[width, 0.062, depth]} />
			</mesh>
		</group>
	);
}

function Opening({
	position,
	rotation,
	width,
	height,
	mats,
}: {
	position: Vec3;
	rotation?: Vec3;
	width: number;
	height: number;
	mats: Mats;
}) {
	const bar = 0.07;
	const depth = 0.08;
	return (
		<group position={position} rotation={rotation}>
			<mesh position={[0, 0, -0.055]} material={mats.glass} castShadow={false}>
				<planeGeometry args={[width - bar - 0.02, height - bar - 0.02]} />
			</mesh>
			<mesh position={[0, height / 2 - bar / 2, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[width, bar, depth]} />
			</mesh>
			<mesh position={[0, -height / 2 + bar / 2, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[width, bar, depth]} />
			</mesh>
			<mesh position={[-width / 2 + bar / 2, 0, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[bar, height, depth]} />
			</mesh>
			<mesh position={[width / 2 - bar / 2, 0, 0.02]} material={mats.frame} castShadow>
				<boxGeometry args={[bar, height, depth]} />
			</mesh>
		</group>
	);
}

function Shell({ mats }: { mats: Mats }) {
	const postH = 3.32;
	const postY = 1.68;
	const corners: Vec3[] = [
		[-1, -1],
		[-1, 1],
		[1, -1],
		[1, 1],
	].map(([sx, sz]) => [(L / 2 - 0.07) * sx!, postY, (D / 2 - 0.07) * sz!]);

	const frontX0 = GLASS_X;
	const frontX1 = L / 2 - 0.12;
	const frontW = frontX1 - frontX0;
	const endW = D - 0.24;

	const bed = WINDOWS.bed;
	const end = WINDOWS.end;
	const metalX0 = -L / 2 + 0.14;
	const metalX1 = GLASS_X - 0.04;
	const bedX0 = bed.x - bed.w / 2;
	const bedX1 = bed.x + bed.w / 2;
	const bedY0 = bed.y - bed.h / 2;
	const bedY1 = bed.y + bed.h / 2;
	const skinZ = D / 2 + 0.012;
	const skinT = 0.04;

	const endZ0 = -D / 2 + 0.16;
	const endZ1 = D / 2 - 0.16;
	const endWinZ0 = end.z - end.w / 2;
	const endWinZ1 = end.z + end.w / 2;
	const endY0 = end.y - end.h / 2;
	const endY1 = end.y + end.h / 2;
	const endX = -L / 2 - 0.012;

	return (
		<group>
			{corners.map((position, index) => (
				<Box key={index} position={position} size={[0.14, postH, 0.14]} material={mats.frame} />
			))}
			<Box
				position={[GLASS_X - 0.02, postY, D / 2 - 0.02]}
				size={[0.1, postH, 0.16]}
				material={mats.frame}
			/>

			<Box
				position={[0, 0.175, D / 2 + 0.04]}
				size={[L + 0.08, 0.29, 0.12]}
				material={mats.frame}
			/>
			<Box
				position={[0, 0.175, -D / 2 - 0.04]}
				size={[L + 0.08, 0.29, 0.12]}
				material={mats.frame}
			/>
			<Box position={[-L / 2 - 0.04, 0.175, 0]} size={[0.12, 0.29, D]} material={mats.frame} />
			<Box position={[L / 2 + 0.04, 0.175, 0]} size={[0.12, 0.29, D]} material={mats.frame} />

			<Box position={[0, 3.24, D / 2 + 0.14]} size={[L + 0.16, 0.1, 0.08]} material={mats.frame} />
			<Box position={[0, 3.24, -D / 2 - 0.14]} size={[L + 0.16, 0.1, 0.08]} material={mats.frame} />
			<Box position={[-L / 2 - 0.14, 3.24, 0]} size={[0.08, 0.1, D + 0.12]} material={mats.frame} />
			<Box position={[L / 2 + 0.14, 3.24, 0]} size={[0.08, 0.1, D + 0.12]} material={mats.frame} />
			<Box position={[0, 3.36, 0]} size={[L + 0.22, 0.07, D + 0.26]} material={mats.frame} />

			<Box
				position={[(-L / 2 + 0.14 + BACK_SOLID_X) / 2, 1.73, -D / 2 - 0.01]}
				size={[BACK_SOLID_X - (-L / 2 + 0.14), 2.78, skinT]}
				material={mats.metal}
			/>
			<Box
				position={[BACK_SOLID_X, postY, -D / 2 + 0.02]}
				size={[0.1, postH, 0.16]}
				material={mats.frame}
			/>
			<Box
				position={[(metalX0 + bedX0) / 2, 1.73, skinZ]}
				size={[bedX0 - metalX0, 2.78, skinT]}
				material={mats.metal}
			/>
			<Box
				position={[(bedX1 + metalX1) / 2, 1.73, skinZ]}
				size={[metalX1 - bedX1, 2.78, skinT]}
				material={mats.metal}
			/>
			<Box
				position={[bed.x, (0.34 + bedY0) / 2, skinZ]}
				size={[bed.w, bedY0 - 0.34, skinT]}
				material={mats.metal}
			/>
			<Box
				position={[bed.x, (bedY1 + 3.12) / 2, skinZ]}
				size={[bed.w, 3.12 - bedY1, skinT]}
				material={mats.metal}
			/>

			<Box
				position={[endX, 1.73, (endZ0 + endWinZ0) / 2]}
				size={[skinT, 2.78, endWinZ0 - endZ0]}
				material={mats.metal}
			/>
			<Box
				position={[endX, 1.73, (endWinZ1 + endZ1) / 2]}
				size={[skinT, 2.78, endZ1 - endWinZ1]}
				material={mats.metal}
			/>
			<Box
				position={[endX, (0.34 + endY0) / 2, end.z]}
				size={[skinT, endY0 - 0.34, end.w]}
				material={mats.metal}
			/>
			<Box
				position={[endX, (endY1 + 3.12) / 2, end.z]}
				size={[skinT, 3.12 - endY1, end.w]}
				material={mats.metal}
			/>

			<Curtain
				panes={6}
				width={frontW}
				position={[(frontX0 + frontX1) / 2, GLASS_MID, D / 2 + 0.02]}
				mats={mats}
			/>
			<Curtain
				panes={4}
				width={frontX1 - BACK_SOLID_X}
				position={[(BACK_SOLID_X + frontX1) / 2, GLASS_MID, -D / 2 - 0.02]}
				rotation={[0, Math.PI, 0]}
				mats={mats}
			/>
			<Curtain
				panes={3}
				width={endW}
				position={[L / 2 + 0.02, GLASS_MID, 0]}
				rotation={[0, Math.PI / 2, 0]}
				mats={mats}
			/>
			<Opening
				position={[bed.x, bed.y, D / 2 + 0.045]}
				width={bed.w + 0.08}
				height={bed.h + 0.08}
				mats={mats}
			/>
			<Opening
				position={[endX - 0.02, end.y, end.z]}
				rotation={[0, -Math.PI / 2, 0]}
				width={end.w + 0.08}
				height={end.h + 0.08}
				mats={mats}
			/>
		</group>
	);
}

function Pendant({ position, phase, mats }: { position: Vec3; phase: number; mats: Mats }) {
	const spot = useRef<SpotLight>(null);
	const target = useRef<Object3D>(null);
	useLayoutEffect(() => {
		const light = spot.current;
		const aim = target.current;
		if (!light || !aim) return;
		light.target = aim;
	}, []);
	useFrame(({ clock }) => {
		const light = spot.current;
		const aim = target.current;
		if (!light || !aim) return;
		const t = clock.elapsedTime;
		light.intensity = 26 + Math.sin(t * 0.8 + phase) * 6;
		aim.position.x = Math.sin(t * 0.42 + phase) * 0.55;
		aim.position.z = Math.cos(t * 0.33 + phase) * 0.32;
		aim.updateMatrixWorld();
	});
	return (
		<group position={position}>
			<mesh position={[0, CEIL - 0.22, 0]} material={mats.frame}>
				<cylinderGeometry args={[0.008, 0.008, 0.44, 6]} />
			</mesh>
			<mesh position={[0, CEIL - 0.52, 0]} material={mats.shade}>
				<cylinderGeometry args={[0.13, 0.17, 0.16, 16]} />
			</mesh>
			<mesh position={[0, CEIL - 0.6, 0]} rotation={[-Math.PI / 2, 0, 0]} material={mats.shade}>
				<circleGeometry args={[0.11, 16]} />
			</mesh>
			<object3D ref={target} position={[0, FLOOR, 0]} />
			<spotLight
				ref={spot}
				position={[0, CEIL - 0.6, 0]}
				angle={0.72}
				penumbra={0.45}
				intensity={28}
				distance={5.5}
				decay={2}
				color="#ffc48a"
			/>
		</group>
	);
}

function Sconce({
	position,
	rotation = 0,
	mats,
}: {
	position: Vec3;
	rotation?: number;
	mats: Mats;
}) {
	const spot = useRef<SpotLight>(null);
	const aim = useRef<Object3D>(null);
	useLayoutEffect(() => {
		if (spot.current && aim.current) spot.current.target = aim.current;
	}, []);
	return (
		<group position={position} rotation={[0, rotation, 0]}>
			<mesh position={[0, 0, 0.015]} material={mats.frame}>
				<boxGeometry args={[0.06, 0.48, 0.02]} />
			</mesh>
			<mesh position={[0, 0, 0.05]} material={mats.sconceShade}>
				<boxGeometry args={[0.07, 0.34, 0.04]} />
			</mesh>
			<object3D ref={aim} position={[0, 0, -0.31]} />
			<spotLight
				ref={spot}
				position={[0, 0, 0.26]}
				angle={1.57}
				penumbra={0.88}
				intensity={1.5}
				distance={2.35}
				decay={1.7}
				color="#ffd7a8"
				castShadow
				shadow-mapSize={[256, 256]}
				shadow-bias={-0.001}
				shadow-normalBias={0.04}
				shadow-camera-near={0.04}
				shadow-camera-far={2.35}
			/>
		</group>
	);
}

function WallLights({ mats }: { mats: Mats }) {
	const y = 1.7;
	const z = -D / 2 + 0.18;
	const bedX = (-L / 2 + 0.16 - 1.78) / 2;
	const liveX = (-1.78 + BACK_SOLID_X - 0.08) / 2;
	return (
		<group>
			<Sconce position={[bedX, y, z]} mats={mats} />
			<Sconce position={[liveX, y, z]} mats={mats} />
		</group>
	);
}

function Interior({ mats }: { mats: Mats }) {
	return (
		<group>
			<WallLights mats={mats} />
			<Box
				position={[0, FLOOR - 0.055, 0.01]}
				size={[L - 0.32, 0.11, D - 0.24]}
				material={mats.woodFloor}
			/>
			<Box
				position={[0, CEIL + 0.03, 0]}
				size={[L - 0.4, 0.05, D - 0.32]}
				material={mats.woodCeil}
			/>
			<Box
				position={[(-L / 2 + 0.16 + BACK_SOLID_X - 0.08) / 2, MID_Y, -D / 2 + 0.12]}
				size={[BACK_SOLID_X - 0.08 - (-L / 2 + 0.16), ROOM_H, 0.05]}
				material={mats.woodWall}
			/>
			<Box
				position={[-L / 2 + 0.12, MID_Y, -0.98]}
				size={[0.05, ROOM_H, 1.4]}
				material={mats.woodWall}
			/>
			<Box
				position={[-L / 2 + 0.12, MID_Y, 1.38]}
				size={[0.05, ROOM_H, 0.6]}
				material={mats.woodWall}
			/>
			<Box position={[-1.78, MID_Y, -0.62]} size={[0.07, ROOM_H, 2.15]} material={mats.woodWall} />

			<mesh
				rotation={[-Math.PI / 2, 0, 0]}
				position={[-0.15, FLOOR + 0.008, 0.55]}
				material={mats.rug}
				receiveShadow
			>
				<planeGeometry args={[3.15, 2.15]} />
			</mesh>

			<group position={[-0.2, FLOOR, 0.42]}>
				<Box position={[0, 0.2, 0]} size={[2.4, 0.28, 0.88]} material={mats.linen} />
				<Box position={[0, 0.46, -0.34]} size={[2.4, 0.38, 0.16]} material={mats.linen} />
				<Box position={[-1.14, 0.38, 0.02]} size={[0.12, 0.32, 0.84]} material={mats.linenDark} />
				<Box position={[1.14, 0.38, 0.02]} size={[0.12, 0.32, 0.84]} material={mats.linenDark} />
				<Box position={[-0.55, 0.38, 0.04]} size={[0.72, 0.08, 0.55]} material={mats.linen} />
				<Box position={[0.52, 0.38, 0.04]} size={[0.72, 0.08, 0.55]} material={mats.linen} />
			</group>
			<Box
				position={[-0.2, FLOOR + 0.2, 1.18]}
				size={[1.05, 0.06, 0.48]}
				material={mats.woodFloor}
			/>
			<Box position={[-0.2, FLOOR + 0.1, 1.18]} size={[0.72, 0.16, 0.32]} material={mats.cabinet} />

			<Box
				position={[3.45, FLOOR + 0.43, -1.34]}
				size={[4.7, 0.86, 0.58]}
				material={mats.cabinet}
			/>
			<Box position={[3.45, FLOOR + 0.89, -1.3]} size={[4.9, 0.06, 0.68]} material={mats.counter} />
			<Box position={[2.65, FLOOR + 0.4, 0.02]} size={[1.9, 0.78, 0.66]} material={mats.cabinet} />
			<Box
				position={[2.65, FLOOR + 0.82, 0.02]}
				size={[2.05, 0.07, 0.78]}
				material={mats.counter}
			/>

			{[2.1, 3.2].map((x) => (
				<group key={x} position={[x, FLOOR, 0.58]}>
					<mesh position={[0, 0.34, 0]} castShadow material={mats.frame}>
						<cylinderGeometry args={[0.035, 0.04, 0.68, 10]} />
					</mesh>
					<mesh position={[0, 0.7, 0]} castShadow material={mats.woodFloor}>
						<cylinderGeometry args={[0.16, 0.16, 0.06, 16]} />
					</mesh>
				</group>
			))}

			{[1.9, 3.35, 4.85].map((x, index) => (
				<Pendant key={x} position={[x, 0, -0.45]} phase={index * 1.7} mats={mats} />
			))}
			<Pendant position={[-4.15, 0, 0.15]} phase={0.4} mats={mats} />

			<group position={[5.35, FLOOR, 1.15]}>
				<mesh position={[0, 0.14, 0]} castShadow material={mats.pot}>
					<cylinderGeometry args={[0.16, 0.13, 0.28, 12]} />
				</mesh>
				<mesh position={[0, 0.48, 0]} castShadow material={mats.leaf}>
					<sphereGeometry args={[0.26, 14, 10]} />
				</mesh>
				<mesh position={[0.12, 0.72, 0.04]} scale={[0.75, 1.05, 0.75]} material={mats.leaf}>
					<sphereGeometry args={[0.18, 12, 8]} />
				</mesh>
			</group>

			<group position={[-4.25, FLOOR, 0.05]}>
				<Box position={[0, 0.16, 0]} size={[2.05, 0.28, 1.35]} material={mats.cabinet} />
				<Box position={[0, 0.34, 0.04]} size={[1.95, 0.1, 1.22]} material={mats.linen} />
				<Box position={[0, 0.44, -0.42]} size={[1.15, 0.1, 0.32]} material={mats.linenDark} />
			</group>
		</group>
	);
}

function Deck({ mats, x1 = L / 2 - 0.06 }: { mats: Mats; x1?: number }) {
	const x0 = GLASS_X + 0.06;
	const z0 = D / 2 + 0.1;
	const z1 = D / 2 + 2.52;
	const cx = (x0 + x1) / 2;
	const cz = (z0 + z1) / 2;
	const w = x1 - x0;
	const d = z1 - z0;
	const skirtY = 0.18;
	const skirtH = 0.22;
	const wide = x1 > 4;
	return (
		<group>
			<Box position={[cx, FLOOR - 0.01, cz]} size={[w, 0.08, d]} material={mats.deck} />
			<Box
				position={[cx, skirtY, z1 + 0.045]}
				size={[w + 0.1, skirtH, 0.05]}
				material={mats.frame}
			/>
			<Box position={[x0 - 0.045, skirtY, cz]} size={[0.05, skirtH, d]} material={mats.frame} />
			<Box position={[x1 + 0.045, skirtY, cz]} size={[0.05, skirtH, d]} material={mats.frame} />

			<Lounge position={[0.15, FLOOR, 3.2]} rotation={0.55} mats={mats} />
			{wide && <Lounge position={[2.55, FLOOR, 3.45]} rotation={-0.7} mats={mats} />}
			<mesh position={[wide ? 1.35 : 0.55, FLOOR + 0.16, 3.85]} castShadow material={mats.linen}>
				<cylinderGeometry args={[0.28, 0.3, 0.32, 16]} />
			</mesh>
		</group>
	);
}

function Lounge({ position, rotation, mats }: { position: Vec3; rotation: number; mats: Mats }) {
	return (
		<group position={position} rotation={[0, rotation, 0]}>
			<Box position={[0, 0.16, 0.02]} size={[0.72, 0.08, 0.72]} material={mats.deck} />
			<Box
				position={[0, 0.4, -0.28]}
				rotation={[-0.55, 0, 0]}
				size={[0.72, 0.46, 0.07]}
				material={mats.deck}
			/>
			<Box
				position={[0, 0.22, 0.04]}
				size={[0.62, 0.05, 0.58]}
				material={mats.linen}
				shadow={false}
			/>
		</group>
	);
}

function Rubble({ material, variant }: { material: Material; variant: number }) {
	const ref = useRef<InstancedMesh>(null);
	const stones = useMemo(() => scatterRubble(spansFor(variant), deckFor(variant)), [variant]);
	useLayoutEffect(() => {
		const mesh = ref.current;
		if (!mesh) return;
		const dummy = new Object3D();
		stones.forEach((stone, index) => {
			dummy.position.set(stone.position[0], stone.position[1], stone.position[2]);
			dummy.rotation.set(stone.rotation[0], stone.rotation[1], stone.rotation[2]);
			dummy.scale.set(stone.scale[0], stone.scale[1], stone.scale[2]);
			dummy.updateMatrix();
			mesh.setMatrixAt(index, dummy.matrix);
		});
		mesh.instanceMatrix.needsUpdate = true;
	}, [stones]);
	return (
		<instancedMesh
			ref={ref}
			args={[undefined, undefined, Math.max(stones.length, 1)]}
			material={material}
			castShadow
			receiveShadow
			frustumCulled={false}
		>
			<icosahedronGeometry args={[1, 1]} />
		</instancedMesh>
	);
}

function Footprints({ mats, variant }: { mats: Mats; variant: number }) {
	useLayoutEffect(() => {
		const slots = mats.ground.userData.footprints as
			| { deck: Vector4; wings: Vector4[] }
			| undefined;
		if (!slots) return;
		const deck = deckFor(variant);
		if (deck) slots.deck.set(deck.x0, deck.x1, deck.z0, deck.z1);
		else slots.deck.set(0, -1, 0, 0);
		const spans = spansFor(variant);
		slots.wings.forEach((wing, index) => {
			const span = spans[index];
			if (span) wing.set(span.x0, span.x1, span.z0, span.z1);
			else wing.set(0, -1, 0, 0);
		});
	}, [mats, variant]);
	return null;
}

function Clearing({ mats, variant }: { mats: Mats; variant: number }) {
	const ground = useMemo(() => createGround(spansFor(variant), deckFor(variant)), [variant]);
	const paperShadow = useMemo(() => {
		const material = new ShadowMaterial({ color: "#1a1814", opacity: 0.52, depthWrite: false });
		material.onBeforeCompile = (shader) => {
			shader.fragmentShader = shader.fragmentShader.replace(
				"gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );",
				`float sunShadow = 1.0;
#if NUM_DIR_LIGHT_SHADOWS > 0
	sunShadow = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
#endif
	gl_FragColor = vec4( color, opacity * ( 1.0 - sunShadow ) );`,
			);
		};
		return material;
	}, []);

	useEffect(() => {
		return () => {
			ground.dispose();
			paperShadow.dispose();
		};
	}, [ground, paperShadow]);

	return (
		<group>
			<mesh
				rotation={[-Math.PI / 2, 0, 0]}
				position={[0, -0.006, 0]}
				material={paperShadow}
				receiveShadow
				renderOrder={1}
			>
				<planeGeometry args={[80, 80]} />
			</mesh>
			<mesh geometry={ground} material={mats.ground} receiveShadow renderOrder={2} />
			<Rubble key={variant} material={mats.rubble} variant={variant} />
		</group>
	);
}

function Ridge() {
	const geometry = useMemo(() => createRidge(), []);
	const material = useMemo(() => {
		const bump = makeRidgeBump();
		const mat = new MeshStandardMaterial({
			color: "#d5c7b4",
			roughness: 0.96,
			metalness: 0,
			bumpMap: bump,
			bumpScale: 0.42,
		});
		mat.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader
				.replace("#include <common>", "#include <common>\nvarying vec3 vRidgeWorld;")
				.replace(
					"#include <worldpos_vertex>",
					"#include <worldpos_vertex>\nvRidgeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;",
				);
			shader.fragmentShader = shader.fragmentShader
				.replace("#include <common>", "#include <common>\nvarying vec3 vRidgeWorld;")
				.replace(
					"#include <opaque_fragment>",
					`float foot = 1.0 - smoothstep(0.04, 2.8, vRidgeWorld.y);
					float crest = smoothstep(6.4, 10.5, vRidgeWorld.y);
					float wing = smoothstep(16.0, 30.0, abs(vRidgeWorld.x));
					float away = smoothstep(-38.0, -52.0, vRidgeWorld.z);
					float fade = clamp(max(foot, max(crest * 0.85, max(wing, away))), 0.0, 1.0);
					outgoingLight = mix(outgoingLight, vec3(0.957, 0.953, 0.941), fade);
					#include <opaque_fragment>`,
				);
		};
		mat.userData.bump = bump;
		return mat;
	}, []);

	useEffect(() => {
		return () => {
			geometry.dispose();
			const bump = material.userData.bump as { dispose: () => void } | undefined;
			bump?.dispose();
			material.dispose();
		};
	}, [geometry, material]);

	return <mesh geometry={geometry} material={material} receiveShadow />;
}

const ELBOW: Span = { x0: L / 2 - D, x1: L / 2, z0: D / 2 + 0.14, z1: D / 2 + 6.7 };
const ELBOW_DECK: Span = { x0: GLASS_X + 0.06, x1: 2.4, z0: D / 2 + 0.02, z1: D / 2 + 2.52 };
const NOSE_X0 = 0.4;
const NOSE_X1 = 0.4 + D;
const NOSE_BACK: Span = { x0: NOSE_X0, x1: NOSE_X1, z0: -D / 2 - 5.5, z1: -D / 2 - 0.14 };
const NOSE_FRONT: Span = { x0: NOSE_X0, x1: NOSE_X1, z0: D / 2 + 0.14, z1: D / 2 + 5.4 };
const LOFT: Span = { x0: -0.35, x1: L / 2 + 2.1, z0: -D / 2, z1: D / 2 };
const LOFT_Y = 3.42;

function spansFor(variant: number): Span[] {
	if (variant === 1) return [ELBOW];
	if (variant === 2) return [NOSE_BACK, NOSE_FRONT];
	if (variant === 3) return [{ x0: L / 2, x1: LOFT.x1, z0: LOFT.z0, z1: LOFT.z1 }];
	return [];
}

function deckFor(variant: number): Span | null {
	if (variant === 2) return null;
	if (variant === 1) return ELBOW_DECK;
	return { x0: GLASS_X + 0.06, x1: L / 2 - 0.06, z0: D / 2 + 0.02, z1: D / 2 + 2.52 };
}

function panesFor(width: number) {
	return Math.max(2, Math.round(width / 1.28));
}

function Room({
	span,
	mats,
	open,
	lift = 0,
	metal,
}: {
	span: Span;
	mats: Mats;
	open?: "x0" | "x1" | "z0" | "z1";
	lift?: number;
	metal?: "x0" | "x1" | "z0" | "z1";
}) {
	const { x0, x1, z0, z1 } = span;
	const w = x1 - x0;
	const d = z1 - z0;
	const cx = (x0 + x1) / 2;
	const cz = (z0 + z1) / 2;
	const y = (n: number) => n + lift;
	const wall = (
		side: "x0" | "x1" | "z0" | "z1",
		along: number,
		position: Vec3,
		rotation?: Vec3,
	) => {
		if (side === open) return null;
		if (side === metal) {
			return (
				<Box
					position={position}
					rotation={rotation}
					size={[along - 0.16, 2.78, 0.04]}
					material={mats.metal}
				/>
			);
		}
		return (
			<Curtain
				panes={panesFor(along)}
				width={along - 0.16}
				position={position}
				rotation={rotation}
				mats={mats}
			/>
		);
	};

	return (
		<group>
			<Box
				position={[cx, y(FLOOR - 0.02), cz]}
				size={[w - 0.22, 0.08, d - 0.22]}
				material={mats.woodFloor}
			/>
			<Box
				position={[cx, y(CEIL + 0.02), cz]}
				size={[w - 0.16, 0.06, d - 0.16]}
				material={mats.woodCeil}
			/>
			<Box position={[cx, y(3.36), cz]} size={[w + 0.2, 0.07, d + 0.2]} material={mats.frame} />
			<Box
				position={[cx, y(0.175), z1 + 0.04]}
				size={[w + 0.08, 0.29, 0.1]}
				material={mats.frame}
			/>
			<Box
				position={[cx, y(0.175), z0 - 0.04]}
				size={[w + 0.08, 0.29, 0.1]}
				material={mats.frame}
			/>
			<Box position={[x1 + 0.04, y(0.175), cz]} size={[0.1, 0.29, d]} material={mats.frame} />
			<Box position={[x0 - 0.04, y(0.175), cz]} size={[0.1, 0.29, d]} material={mats.frame} />
			<Box
				position={[cx, y(3.24), z1 + 0.08]}
				size={[w + 0.12, 0.08, 0.06]}
				material={mats.frame}
			/>
			<Box
				position={[cx, y(3.24), z0 - 0.08]}
				size={[w + 0.12, 0.08, 0.06]}
				material={mats.frame}
			/>
			{[
				[x0, z0],
				[x0, z1],
				[x1, z0],
				[x1, z1],
			].map(([px, pz]) => (
				<Box
					key={`${px}-${pz}`}
					position={[px!, y(1.68), pz!]}
					size={[0.12, 3.28, 0.12]}
					material={mats.frame}
				/>
			))}
			{wall("z1", w, [cx, y(GLASS_MID), z1 + 0.02])}
			{wall("z0", w, [cx, y(GLASS_MID), z0 - 0.02], [0, Math.PI, 0])}
			{wall("x1", d, [x1 + 0.02, y(GLASS_MID), cz], [0, Math.PI / 2, 0])}
			{wall("x0", d, [x0 - 0.02, y(GLASS_MID), cz], [0, -Math.PI / 2, 0])}
			<Box
				position={[cx, y(FLOOR + 0.24), cz]}
				size={[Math.min(1.7, w * 0.4), 0.08, 0.52]}
				material={mats.deck}
			/>
			<mesh position={[x0 + 0.7, y(FLOOR + 0.16), z1 - 0.7]} material={mats.leaf} castShadow>
				<sphereGeometry args={[0.22, 10, 8]} />
			</mesh>
			<mesh position={[x0 + 0.7, y(FLOOR + 0.05), z1 - 0.7]} material={mats.pot} castShadow>
				<cylinderGeometry args={[0.1, 0.12, 0.1, 8]} />
			</mesh>
			<Pendant position={[cx, lift, cz - 0.2]} phase={1.2} mats={mats} />
		</group>
	);
}

function House({ mats, variant }: { mats: Mats; variant: number }) {
	const ribs = useMemo(() => corrugationRibs(), []);
	return (
		<group position={[0, LIFT, 0]}>
			<Instances items={ribs} material={mats.metal} castShadow receiveShadow>
				<boxGeometry args={[1, 1, 1]} />
			</Instances>
			<Shell mats={mats} />
			<Interior mats={mats} />
			{variant !== 2 && <Deck mats={mats} x1={variant === 1 ? ELBOW_DECK.x1 : undefined} />}
			{variant === 1 && <Room span={ELBOW} mats={mats} open="z0" />}
			{variant === 2 && <Room span={NOSE_BACK} mats={mats} open="z1" />}
			{variant === 2 && <Room span={NOSE_FRONT} mats={mats} open="z0" />}
			{variant === 3 && <Room span={LOFT} mats={mats} metal="x0" lift={LOFT_Y} />}
		</group>
	);
}

export default function Dwelling() {
	const mats = useStudioMaterials();
	const progress = useRef(0);
	const copy = useRef<HTMLDivElement>(null);
	const hint = useRef<HTMLDivElement>(null);
	const scene = useRef<HTMLDivElement>(null);
	const paths = useRef<(SVGPathElement | null)[]>([]);
	const labels = useRef<(SVGTextElement | null)[]>([]);
	const lineAnchor = useRef(-1);
	const side = useRef(1);
	const eyeY = useRef(PLATES[0].eyeY);
	const rise = useRef(PLATES[0].rise);
	const plateIndex = useRef(0);
	const lineProgress = useRef(0);
	const [plate, setPlate] = useState(0);
	const frame = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let sequence = 0;
		let last = performance.now();
		let frameId = 0;
		let want = 0;
		let pageWait = 0;
		let shown = -1;
		let fromBlank = true;
		let scrollPx = 0;
		let carry = 0;
		const lastPx = PLATE_PX * TURN_DONE;
		const span = PLATE_PX * (PLATES.length - 1) + lastPx;

		const applySide = (index: number) => {
			const next = PLATES[index];
			side.current = next.side;
			eyeY.current = next.eyeY;
			rise.current = next.rise;
		};

		const readPlace = () => {
			const px = Math.min(span - 0.001, Math.max(0, scrollPx));
			const beforeLast = span - lastPx;
			if (px >= beforeLast) {
				return { index: PLATES.length - 1, turn: Math.min(1, (px - beforeLast) / lastPx) };
			}
			const index = Math.floor(px / PLATE_PX);
			const local = (px - index * PLATE_PX) / PLATE_PX;
			return { index, turn: Math.min(1, local / TURN_DONE) };
		};

		const showTurn = (index: number, turn: number) => {
			progress.current = (index + turn) / PLATES.length;
			lineProgress.current = turn;
		};

		const paint = () => {
			const leaving = want === 0;
			const t = leaving ? FADE_SPAN - sequence : sequence;
			const faded =
				FADE_TIME <= 0 ? (t > 0 ? 1 : 0) : smoothstep(0, FADE_TIME, t);
			const sceneStart = FADE_TIME + TEXT_SCENE_GAP;
			const sceneFaded =
				FADE_TIME <= 0
					? t >= sceneStart
						? 1
						: 0
					: smoothstep(sceneStart, sceneStart + FADE_TIME, t);
			const text = leaving ? 1 - faded : faded;
			const sceneFade = leaving ? 1 - sceneFaded : sceneFaded;
			copy.current?.style.setProperty("--dwell-opacity", String(text));
			scene.current?.style.setProperty("--dwell-opacity", String(sceneFade));
			return text;
		};

		const commit = (index: number) => {
			shown = index;
			plateIndex.current = index;
			applySide(index);
			setPlate(index);
		};

		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const maxStep = MAX_PX_PER_SEC * dt;
			const move = Math.max(-maxStep, Math.min(maxStep, carry));
			carry -= move;
			scrollPx = Math.max(0, Math.min(span, scrollPx + move));
			if (scrollPx <= 0) carry = Math.max(0, carry);
			if (scrollPx >= span) carry = Math.min(0, carry);

			const place = readPlace();
			const atStart = scrollPx < 28;
			if (shown >= 0 && place.index === shown) showTurn(shown, place.turn);
			else if (shown >= 0) showTurn(shown, place.index > shown ? 1 : 0);

			if (atStart) want = 0;
			else if (shown < 0) {
				commit(place.index);
				showTurn(place.index, place.turn);
				want = 1;
			} else if (place.index !== shown) want = 0;
			else want = 1;

			const target = want ? FADE_SPAN : 0;
			sequence =
				sequence < target ? Math.min(target, sequence + dt) : Math.max(target, sequence - dt);
			const text = paint();
			lineAnchor.current = sequence >= FADE_SPAN - 0.001 ? 0 : -1;

			if (sequence <= 0.001 && want === 0) {
				sequence = 0;
				if (atStart) {
					shown = -1;
					pageWait = 0;
					fromBlank = true;
				} else if (place.index !== shown) {
					pageWait += dt;
					if (pageWait >= PAGE_GAP) {
						pageWait = 0;
						fromBlank = false;
						commit(place.index);
						showTurn(place.index, place.turn);
						want = 1;
					}
				} else pageWait = 0;
			} else pageWait = 0;

			const opening =
				shown < 0 || (atStart && want === 0) || (fromBlank && shown === 0 && want === 1);
			hint.current?.style.setProperty("--dwell-opacity", opening ? String(1 - text) : "0");

			frameId = requestAnimationFrame(tick);
		};

		const wheelPixels = (event: WheelEvent) => {
			const delta = event.deltaY === 0 ? event.deltaX : event.deltaY;
			if (event.deltaMode === 1) return delta * 16;
			if (event.deltaMode === 2) return delta * window.innerHeight;
			return delta;
		};

		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			carry = Math.max(-MAX_CARRY, Math.min(MAX_CARRY, carry + wheelPixels(event)));
		};

		let touchY = 0;
		const onTouchStart = (event: TouchEvent) => {
			touchY = event.touches[0]?.clientY ?? 0;
		};
		const onTouchMove = (event: TouchEvent) => {
			event.preventDefault();
			const y = event.touches[0]?.clientY ?? touchY;
			carry = Math.max(-MAX_CARRY, Math.min(MAX_CARRY, carry + (touchY - y)));
			touchY = y;
		};

		const node = frame.current;
		node?.addEventListener("wheel", onWheel, { passive: false });
		node?.addEventListener("touchstart", onTouchStart, { passive: true });
		node?.addEventListener("touchmove", onTouchMove, { passive: false });
		frameId = requestAnimationFrame(tick);
		return () => {
			cancelAnimationFrame(frameId);
			node?.removeEventListener("wheel", onWheel);
			node?.removeEventListener("touchstart", onTouchStart);
			node?.removeEventListener("touchmove", onTouchMove);
		};
	}, []);

	return (
		<>
			<style>{`@keyframes dwell-scroll { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(8px); } }`}</style>
			<div
				ref={frame}
				role="application"
				aria-label="Container houses. Scroll to reveal the next one."
				style={{
					position: "fixed",
					inset: 0,
					overflow: "hidden",
					background: PAPER,
					userSelect: "none",
				}}
			>
				<div
					ref={copy}
					style={{
						position: "absolute",
						top: 108,
						left: PLATES[plate].side > 0 ? 168 : "auto",
						right: PLATES[plate].side > 0 ? "auto" : 168,
						width: 280,
						zIndex: 4,
						pointerEvents: "none",
						color: "#101a1b",
						textAlign: PLATES[plate].side > 0 ? "left" : "right",
						opacity: "var(--dwell-opacity, 0)",
					}}
				>
					<p
						style={{
							margin: 0,
							fontFamily: "var(--font-mono), ui-monospace, monospace",
							fontSize: 11,
							letterSpacing: "0.14em",
							textTransform: "uppercase",
							color: "#5c6568",
						}}
					>
						4 December 2026
					</p>
					<h1
						style={{
							margin: "10px 0 0",
							fontFamily: "var(--font-display), Georgia, serif",
							fontWeight: 400,
							fontSize: 44,
							lineHeight: 1.02,
							letterSpacing: "-0.02em",
						}}
					>
						{PLATES[plate].title}
					</h1>
					<p
						style={{
							margin: PLATES[plate].side > 0 ? "12px 0 0" : "12px 0 0 auto",
							maxWidth: 250,
							fontFamily: "var(--font-body), sans-serif",
							fontSize: 14,
							lineHeight: 1.5,
							color: "#3a454b",
						}}
					>
						{PLATES[plate].body}
					</p>
				</div>
				<div
					ref={hint}
					aria-hidden="true"
					style={{
						position: "absolute",
						left: "50%",
						top: "50%",
						zIndex: 4,
						pointerEvents: "none",
						opacity: "var(--dwell-opacity, 1)",
						transform: "translate(-50%, -50%)",
						display: "flex",
						flexDirection: "column",
						alignItems: "center",
						gap: 12,
					}}
				>
					<span
						style={{
							fontFamily: "var(--font-mono), ui-monospace, monospace",
							fontSize: 11,
							letterSpacing: "0.14em",
							textTransform: "uppercase",
							color: "#5c6568",
						}}
					>
						Scroll
					</span>
					<svg
						width="12"
						height="34"
						viewBox="0 0 12 34"
						style={{ animation: "dwell-scroll 1.8s ease-in-out infinite" }}
					>
						<path d="M6 0 V20" fill="none" stroke="#101a1b" strokeWidth="1.25" />
						<path d="M1.5 16.5 L6 24 L10.5 16.5" fill="none" stroke="#101a1b" strokeWidth="1.25" />
					</svg>
				</div>
				<svg
					aria-hidden="true"
					style={{
						position: "absolute",
						inset: 0,
						zIndex: 3,
						width: "100%",
						height: "100%",
						overflow: "visible",
						pointerEvents: "none",
					}}
				>
					{NOTES.map((note, index) => (
						<g key={note.label}>
							<path
								ref={(node) => {
									paths.current[index] = node;
								}}
								fill="none"
								stroke="#101a1b"
								strokeWidth={1.25}
								style={{ visibility: "hidden" }}
							/>
							<text
								ref={(node) => {
									labels.current[index] = node;
								}}
								fill="#101a1b"
								style={{
									visibility: "hidden",
									fontFamily: "var(--font-mono), ui-monospace, monospace",
									fontSize: 11,
									letterSpacing: "0.14em",
									textTransform: "uppercase",
								}}
							>
								{note.label}
							</text>
						</g>
					))}
				</svg>
				<div
					ref={scene}
					style={{ position: "absolute", inset: 0, opacity: "var(--dwell-opacity, 0)" }}
				>
					<Canvas
						dpr={[1, 1.6]}
						shadows="soft"
						gl={{
							antialias: true,
							alpha: false,
							powerPreference: "high-performance",
							toneMapping: NoToneMapping,
						}}
						camera={{ fov: 82, near: 0.05, far: 90, position: [6, 1.7, 6] }}
						style={{ position: "absolute", inset: 0 }}
						onCreated={({ gl }) => {
							gl.setClearColor(PAPER, 1);
						}}
					>
						<Studio />
						<hemisphereLight args={["#f7f6f3", "#8d8274", 0.36]} />
						<ambientLight intensity={0.09} color="#fff8f2" />
						<directionalLight
							position={[-4.2, 5.2, 8.4]}
							intensity={3.2}
							color="#fff4e8"
							castShadow
							shadow-mapSize={[2048, 2048]}
							shadow-camera-near={0.5}
							shadow-camera-far={42}
							shadow-camera-left={-22}
							shadow-camera-right={22}
							shadow-camera-top={22}
							shadow-camera-bottom={-22}
							shadow-bias={-0.00015}
							shadow-normalBias={0.004}
							shadow-radius={2.6}
							shadow-intensity={0.48}
						/>
						<Footprints mats={mats} variant={plate} />
						<Clearing mats={mats} variant={plate} />
						<Ridge />
						<House mats={mats} variant={plate} />
						<CameraRig progress={progress} side={side} eyeY={eyeY} rise={rise} />
						<NoteRig
							progress={lineProgress}
							paths={paths}
							labels={labels}
							lineAnchor={lineAnchor}
							plateIndex={plateIndex}
						/>
					</Canvas>
				</div>
			</div>
		</>
	);
}
