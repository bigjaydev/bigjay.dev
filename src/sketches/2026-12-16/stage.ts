import * as THREE from "three";
import type { Chart, Cut, Hand, Note } from "./beats";
import type { Pose } from "./hands";

const LANES_X = [-0.78, -0.26, 0.26, 0.78];
const LANES_Y = [1.15, 1.48, 1.82];
const SPEED = 12;
export const LEAD = 2;
const MISS_Z = 0.75;
const HIT_Z0 = -0.7;
const HIT_Z1 = 0.5;
const MIN_SPEED = 1.15;

const CUT_DIR: Record<Exclude<Cut, "any">, [number, number]> = {
	up: [0, 1],
	down: [0, -1],
	left: [-1, 0],
	right: [1, 0],
	upLeft: [-0.707, 0.707],
	upRight: [0.707, 0.707],
	downLeft: [-0.707, -0.707],
	downRight: [0.707, -0.707],
};

export type FrameStats = {
	score: number;
	combo: number;
	hits: number;
	misses: number;
	finished: boolean;
	event: "cut" | "miss" | null;
};

type Slot = {
	group: THREE.Group;
	body: THREE.Mesh;
	arrow: THREE.Mesh;
	dot: THREE.Mesh;
};

type Active = {
	note: Note;
	slot: number;
	resolved: boolean;
};

type Spark = {
	mesh: THREE.Mesh;
	velocity: THREE.Vector3;
	life: number;
};

type Blade = {
	seen: boolean;
	wrist: THREE.Vector3;
	tip: THREE.Vector3;
	prevTip: THREE.Vector3;
};

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function cutRotation(cut: Cut): number {
	switch (cut) {
		case "down":
			return Math.PI;
		case "left":
			return Math.PI / 2;
		case "right":
			return -Math.PI / 2;
		case "upLeft":
			return Math.PI / 4;
		case "upRight":
			return -Math.PI / 4;
		case "downLeft":
			return (3 * Math.PI) / 4;
		case "downRight":
			return (-3 * Math.PI) / 4;
		default:
			return 0;
	}
}

function mapHand(x: number, y: number, target: THREE.Vector3) {
	target.set((x - 0.5) * 3.2, (1 - y) * 2.05 + 0.45, 0.28);
}

export type Stage = {
	resize: () => void;
	idle: () => void;
	begin: (chart: Chart) => void;
	update: (audioTime: number, left: Pose, right: Pose, dt: number, duration: number) => FrameStats;
	stop: () => FrameStats;
	dispose: () => void;
};

export function mountStage(canvas: HTMLCanvasElement): Stage {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
	renderer.setClearColor(0x07080d, 1);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(0x07080d);
	scene.fog = new THREE.FogExp2(0x07080d, 0.05);

	const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 80);
	camera.position.set(0, 1.58, 1.72);
	camera.lookAt(0, 1.42, -3);

	const grid = new THREE.GridHelper(9, 18, 0x243044, 0x161c28);
	grid.position.y = 0.55;
	scene.add(grid);

	const gate = new THREE.LineSegments(
		new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.3, 1.15)),
		new THREE.LineBasicMaterial({ color: 0x8ea2c2, transparent: true, opacity: 0.35 }),
	);
	gate.position.set(0, 1.48, 0);
	scene.add(gate);

	for (const x of LANES_X) {
		const geometry = new THREE.BufferGeometry().setFromPoints([
			new THREE.Vector3(x, 0.56, 0.2),
			new THREE.Vector3(x, 0.56, -28),
		]);
		scene.add(new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x2a3548 })));
	}

	const redMat = new THREE.MeshBasicMaterial({ color: 0xff2d55 });
	const blueMat = new THREE.MeshBasicMaterial({ color: 0x2f8cff });
	const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfff4e8 });
	const edgeMat = new THREE.LineBasicMaterial({ color: 0xfff4e8 });
	const bodyGeo = new THREE.BoxGeometry(0.42, 0.42, 0.42);
	const edgeGeo = new THREE.EdgesGeometry(bodyGeo);
	const arrowGeo = new THREE.BufferGeometry();
	arrowGeo.setAttribute(
		"position",
		new THREE.BufferAttribute(new Float32Array([0, 0.14, 0, 0.11, -0.1, 0, -0.11, -0.1, 0]), 3),
	);
	const dotGeo = new THREE.SphereGeometry(0.055, 12, 10);

	const slots: Slot[] = [];
	for (let i = 0; i < 64; i++) {
		const group = new THREE.Group();
		const body = new THREE.Mesh(bodyGeo, redMat);
		const edges = new THREE.LineSegments(edgeGeo, edgeMat);
		const arrow = new THREE.Mesh(arrowGeo, arrowMat);
		arrow.position.z = 0.24;
		const dot = new THREE.Mesh(dotGeo, arrowMat);
		dot.position.z = 0.23;
		body.frustumCulled = false;
		edges.frustumCulled = false;
		arrow.frustumCulled = false;
		dot.frustumCulled = false;
		group.add(body, edges, arrow, dot);
		group.visible = false;
		scene.add(group);
		slots.push({ group, body, arrow, dot });
	}

	const saberGeo = new THREE.BoxGeometry(0.045, 1, 0.045);
	const glowGeo = new THREE.BoxGeometry(0.12, 1, 0.12);
	const makeSaber = (color: number) => {
		const group = new THREE.Group();
		const blade = new THREE.Mesh(saberGeo, new THREE.MeshBasicMaterial({ color }));
		const glow = new THREE.Mesh(
			glowGeo,
			new THREE.MeshBasicMaterial({
				color,
				transparent: true,
				opacity: 0.28,
				depthWrite: false,
				blending: THREE.AdditiveBlending,
			}),
		);
		const hilt = new THREE.Mesh(
			new THREE.SphereGeometry(0.055, 12, 10),
			new THREE.MeshBasicMaterial({ color: 0xfff4e8 }),
		);
		hilt.position.y = -0.5;
		group.add(blade, glow, hilt);
		group.visible = false;
		scene.add(group);
		return group;
	};
	const leftSaber = makeSaber(0xff2d55);
	const rightSaber = makeSaber(0x2f8cff);

	const sparkGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
	const sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff4e8 });
	const sparks: Spark[] = [];
	for (let i = 0; i < 32; i++) {
		const mesh = new THREE.Mesh(sparkGeo, sparkMat);
		mesh.visible = false;
		scene.add(mesh);
		sparks.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
	}

	const wrist = new THREE.Vector3();
	const tip = new THREE.Vector3();
	const dir = new THREE.Vector3();
	const box = new THREE.Vector3();
	const leftBlade: Blade = {
		seen: false,
		wrist: new THREE.Vector3(),
		tip: new THREE.Vector3(),
		prevTip: new THREE.Vector3(),
	};
	const rightBlade: Blade = {
		seen: false,
		wrist: new THREE.Vector3(),
		tip: new THREE.Vector3(),
		prevTip: new THREE.Vector3(),
	};

	let chart: Chart = { bpm: 0, notes: [] };
	let nextNote = 0;
	let active: Active[] = [];
	let score = 0;
	let combo = 0;
	let hits = 0;
	let misses = 0;
	let ended = false;
	const free: number[] = slots.map((_, index) => index);

	const stats = (event: FrameStats["event"]): FrameStats => ({
		score,
		combo,
		hits,
		misses,
		finished: ended,
		event,
	});

	const hideSlot = (index: number) => {
		const slot = slots[index];
		if (!slot) return;
		slot.group.visible = false;
		free.push(index);
	};

	const burst = (x: number, y: number, z: number) => {
		let spawned = 0;
		for (const spark of sparks) {
			if (spark.life > 0) continue;
			spark.life = 0.35;
			spark.mesh.visible = true;
			spark.mesh.position.set(x, y, z);
			spark.velocity.set(
				(Math.random() - 0.5) * 3.2,
				(Math.random() - 0.4) * 2.4,
				(Math.random() - 0.2) * 2,
			);
			spawned++;
			if (spawned === 8) break;
		}
	};

	const placeSaber = (blade: Blade, pose: Pose, mesh: THREE.Group) => {
		if (!pose.seen) {
			blade.seen = false;
			mesh.visible = false;
			return;
		}
		mapHand(pose.wristX, pose.wristY, wrist);
		mapHand(pose.tipX, pose.tipY, tip);
		dir.copy(tip).sub(wrist);
		const finger = dir.length();
		if (finger < 1e-4) {
			blade.seen = false;
			mesh.visible = false;
			return;
		}
		dir.multiplyScalar(1 / finger);
		const reach = Math.max(1.2, finger * 2.4);
		if (!blade.seen) blade.prevTip.copy(wrist).addScaledVector(dir, reach);
		else blade.prevTip.copy(blade.tip);
		blade.wrist.copy(wrist);
		blade.tip.copy(wrist).addScaledVector(dir, reach);
		blade.seen = true;
		mesh.visible = true;
		mesh.position.copy(blade.wrist).addScaledVector(dir, reach / 2);
		mesh.scale.set(1, reach, 1);
		mesh.quaternion.setFromUnitVectors(Y_AXIS, dir);
	};

	const segmentHits = (blade: Blade, box: THREE.Vector3) => {
		const half = 0.3;
		const sample = (origin: THREE.Vector3, end: THREE.Vector3) => {
			for (let i = 0; i <= 7; i++) {
				const t = i / 7;
				const x = origin.x + (end.x - origin.x) * t;
				const y = origin.y + (end.y - origin.y) * t;
				const z = origin.z + (end.z - origin.z) * t;
				if (
					Math.abs(x - box.x) <= half &&
					Math.abs(y - box.y) <= half &&
					Math.abs(z - box.z) <= 0.36
				) {
					return true;
				}
			}
			return false;
		};
		return sample(blade.wrist, blade.tip) || sample(blade.prevTip, blade.tip);
	};

	const swing = (blade: Blade, dt: number) => {
		const vx = (blade.tip.x - blade.prevTip.x) / dt;
		const vy = (blade.tip.y - blade.prevTip.y) / dt;
		return { vx, vy, speed: Math.hypot(vx, vy) };
	};

	const aligned = (cut: Cut, vx: number, vy: number) => {
		if (cut === "any") return 1;
		const vector = CUT_DIR[cut];
		const speed = Math.hypot(vx, vy) || 1;
		return (vx / speed) * vector[0] + (vy / speed) * vector[1];
	};

	const resolve = (dot: number, good: boolean) => {
		if (!good) {
			combo = 0;
			misses++;
			return "miss" as const;
		}
		const mult = 1 + Math.min(7, Math.floor(combo / 10));
		score += Math.round((80 + 50 * Math.max(0, dot)) * mult);
		combo++;
		hits++;
		return "cut" as const;
	};

	return {
		resize() {
			const width = canvas.clientWidth || 1;
			const height = canvas.clientHeight || 1;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			renderer.setSize(width, height, false);
		},
		idle() {
			renderer.render(scene, camera);
		},
		begin(next: Chart) {
			for (const item of active) hideSlot(item.slot);
			active = [];
			chart = next;
			nextNote = 0;
			score = 0;
			combo = 0;
			hits = 0;
			misses = 0;
			ended = false;
			leftBlade.seen = false;
			rightBlade.seen = false;
		},
		update(audioTime, left, right, dt, duration) {
			let event: FrameStats["event"] = null;
			const step = Math.min(Math.max(dt, 0.001), 0.05);
			const hitDt = Math.min(Math.max(dt, 0.001), 0.1);
			placeSaber(leftBlade, left, leftSaber);
			placeSaber(rightBlade, right, rightSaber);

			while (nextNote < chart.notes.length) {
				const note = chart.notes[nextNote];
				if (!note || note.time - LEAD > audioTime) break;
				const slotIndex = free.pop();
				nextNote++;
				if (slotIndex === undefined) continue;
				const slot = slots[slotIndex];
				if (!slot) continue;
				slot.group.visible = true;
				slot.body.material = note.hand === "left" ? redMat : blueMat;
				const any = note.cut === "any";
				slot.arrow.visible = !any;
				slot.dot.visible = any;
				slot.arrow.rotation.z = cutRotation(note.cut);
				active.push({ note, slot: slotIndex, resolved: false });
			}

			for (let i = active.length - 1; i >= 0; i--) {
				const item = active[i];
				if (!item) continue;
				const slot = slots[item.slot];
				if (!slot) continue;
				const z = (audioTime - item.note.time) * SPEED;
				const x = LANES_X[item.note.lane] ?? 0;
				const y = LANES_Y[item.note.row] ?? 1.48;
				slot.group.position.set(x, y, z);
				if (!item.resolved && z >= HIT_Z0 && z <= HIT_Z1 && dt < 0.2) {
					box.set(x, y, z);
					const challengers: { hand: Hand; blade: Blade }[] = [
						{ hand: "left", blade: leftBlade },
						{ hand: "right", blade: rightBlade },
					];
					for (const challenger of challengers) {
						if (!challenger.blade.seen || !segmentHits(challenger.blade, box)) continue;
						const motion = swing(challenger.blade, hitDt);
						if (motion.speed < MIN_SPEED) continue;
						const dot = aligned(item.note.cut, motion.vx, motion.vy);
						const good = challenger.hand === item.note.hand;
						event = resolve(good ? Math.max(0, dot) : 0, good);
						item.resolved = true;
						burst(x, y, z);
						hideSlot(item.slot);
						active.splice(i, 1);
						break;
					}
				}
				if (!item.resolved && z > MISS_Z) {
					combo = 0;
					misses++;
					event = "miss";
					hideSlot(item.slot);
					active.splice(i, 1);
				}
			}

			for (const spark of sparks) {
				if (spark.life <= 0) continue;
				spark.life -= step;
				if (spark.life <= 0) {
					spark.mesh.visible = false;
					continue;
				}
				spark.mesh.position.addScaledVector(spark.velocity, step);
				const scale = Math.max(0.2, spark.life / 0.35);
				spark.mesh.scale.setScalar(scale);
			}

			if (!ended && audioTime > duration + 0.15) ended = true;
			renderer.render(scene, camera);
			return stats(event);
		},
		stop() {
			ended = true;
			return stats(null);
		},
		dispose() {
			const geometries = new Set<THREE.BufferGeometry>();
			const materials = new Set<THREE.Material>();
			scene.traverse((object) => {
				const mesh = object as THREE.Mesh;
				if (mesh.geometry) geometries.add(mesh.geometry);
				const material = mesh.material;
				if (Array.isArray(material)) material.forEach((entry) => materials.add(entry));
				else if (material) materials.add(material);
			});
			geometries.forEach((geometry) => geometry.dispose());
			materials.forEach((material) => material.dispose());
			renderer.dispose();
		},
	};
}
