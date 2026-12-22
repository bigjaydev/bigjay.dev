import * as THREE from "three";
import { FuseAudio } from "./audio";
import {
	comboOf,
	cycleElement,
	elementById,
	LEFT_KEYS,
	RIGHT_KEYS,
	type ComboId,
	type ElementId,
} from "./elements";
import { buildWorldGeometry } from "./mesh";
import {
	aabbHitsWorld,
	AIR,
	BEDROCK,
	generateArena,
	ICE,
	MAGMA,
	raycastVoxels,
	standingOnIce,
	standingOnMagma,
	STONE,
	VoxelWorld,
} from "./world";

export type HudState = {
	hp: number;
	maxHp: number;
	left: ElementId;
	right: ElementId;
	combo: string;
	comboHint: string;
	blocks: number;
	wave: number;
	alive: number;
	score: number;
	mode: "title" | "play" | "pause" | "dead" | "clear";
	locked: boolean;
	mineHint: boolean;
	flash: string | null;
};

type Body = {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	yaw: number;
	hp: number;
	maxHp: number;
	radius: number;
	height: number;
	onGround: boolean;
	slowUntil: number;
	stunUntil: number;
	burnUntil: number;
	poisonUntil: number;
	invulnUntil: number;
};

type Enemy = Body & {
	id: number;
	left: ElementId;
	right: ElementId;
	cool: number;
	think: number;
	mesh: THREE.Group;
	alive: boolean;
};

type Shot = {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	life: number;
	radius: number;
	damage: number;
	owner: "player" | number;
	kind: string;
	gravity: number;
	color: number;
	mesh: THREE.Mesh;
	pierce: boolean;
	hit: Set<number | "player">;
};

type Particle = {
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	life: number;
	max: number;
	mesh: THREE.Mesh;
};

type Beam = {
	life: number;
	mesh: THREE.Object3D;
};

type Cloud = {
	x: number;
	y: number;
	z: number;
	r: number;
	life: number;
	kind: "poison" | "miasma" | "steam" | "mire" | "cryotoxin";
	owner: "player" | number;
	mesh: THREE.Mesh;
	tick: number;
};

const PLAYER_R = 0.32;
const PLAYER_H = 1.72;
const EYE = 1.52;
const GRAVITY = -26;
const JUMP = 9.2;
const SPEED = 7.4;
const REACH = 7.4;
const CAST_RANGE = 28;

const ENEMY_LOADOUTS: [ElementId, ElementId][] = [
	["fire", "earth"],
	["ice", "lightning"],
	["lightning", "fire"],
	["earth", "ice"],
	["fire", "poison"],
	["lightning", "poison"],
	["earth", "poison"],
	["ice", "poison"],
];

function clamp(v: number, a: number, b: number) {
	return Math.max(a, Math.min(b, v));
}

function lerp(a: number, b: number, t: number) {
	return a + (b - a) * t;
}

function makeLimb(
	w: number,
	h: number,
	d: number,
	color: number,
	x: number,
	y: number,
	z: number,
) {
	const mesh = new THREE.Mesh(
		new THREE.BoxGeometry(w, h, d),
		new THREE.MeshLambertMaterial({ color }),
	);
	mesh.position.set(x, y, z);
	mesh.castShadow = false;
	return mesh;
}

function makeFighter(body: number, accent: number) {
	const g = new THREE.Group();
	const torso = makeLimb(0.52, 0.62, 0.3, body, 0, 1.12, 0);
	const head = makeLimb(0.38, 0.38, 0.38, 0xe8c8a0, 0, 1.62, 0);
	const legL = makeLimb(0.2, 0.7, 0.22, 0x2a3340, -0.14, 0.35, 0);
	const legR = makeLimb(0.2, 0.7, 0.22, 0x2a3340, 0.14, 0.35, 0);
	const armL = makeLimb(0.16, 0.55, 0.16, body, -0.36, 1.12, 0);
	const armR = makeLimb(0.16, 0.55, 0.16, body, 0.36, 1.12, 0);
	const gloveL = makeLimb(0.22, 0.2, 0.24, accent, -0.36, 0.78, 0.04);
	const gloveR = makeLimb(0.22, 0.2, 0.24, accent, 0.36, 0.78, 0.04);
	gloveL.name = "gloveL";
	gloveR.name = "gloveR";
	g.add(torso, head, legL, legR, armL, armR, gloveL, gloveR);
	return g;
}

function setGloveColor(group: THREE.Group, side: "gloveL" | "gloveR", hex: string) {
	const glove = group.getObjectByName(side) as THREE.Mesh | undefined;
	if (!glove) return;
	(glove.material as THREE.MeshLambertMaterial).color.set(hex);
	(glove.material as THREE.MeshLambertMaterial).emissive.set(hex);
	(glove.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.45;
}

export class FuseGame {
	renderer: THREE.WebGLRenderer;
	scene = new THREE.Scene();
	camera = new THREE.PerspectiveCamera(68, 1, 0.08, 180);
	world = new VoxelWorld();
	worldMesh: THREE.Mesh;
	playerMesh: THREE.Group;
	highlight: THREE.LineSegments;
	audio = new FuseAudio();
	player: Body;
	enemies: Enemy[] = [];
	shots: Shot[] = [];
	particles: Particle[] = [];
	beams: Beam[] = [];
	clouds: Cloud[] = [];
	flash: string | null = null;
	flashUntil = 0;
	gloveLightL: THREE.PointLight;
	gloveLightR: THREE.PointLight;
	keys = new Set<string>();
	leftHeld = false;
	rightHeld = false;
	comboLatch = false;
	pendingHand: "left" | "right" | null = null;
	pendingAt = 0;
	yaw = 0;
	pitch = -0.18;
	leftEl: ElementId = "fire";
	rightEl: ElementId = "ice";
	leftCool = 0;
	rightCool = 0;
	comboCool = 0;
	blocks = 18;
	wave = 1;
	score = 0;
	mode: HudState["mode"] = "title";
	time = 0;
	raf = 0;
	last = 0;
	canvas: HTMLCanvasElement;
	onHud: (h: HudState) => void;
	hudAcc = 0;
	camPos = new THREE.Vector3();
	look = new THREE.Vector3();
	tmp = new THREE.Vector3();
	nextEnemyId = 1;
	magmaClock = 0;
	disposed = false;
	hadLock = false;
	escAt = 0;

	constructor(canvas: HTMLCanvasElement, onHud: (h: HudState) => void) {
		this.canvas = canvas;
		this.onHud = onHud;
		this.renderer = new THREE.WebGLRenderer({
			canvas,
			antialias: true,
			alpha: false,
		});
		this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		this.renderer.outputColorSpace = THREE.SRGBColorSpace;
		this.scene.background = new THREE.Color("#8fb7d6");
		this.scene.fog = new THREE.Fog("#8fb7d6", 28, 78);

		const hemi = new THREE.HemisphereLight("#eef6ff", "#7a6848", 1.2);
		const sun = new THREE.DirectionalLight("#fff4d8", 1.25);
		sun.position.set(18, 32, 10);
		this.scene.add(hemi, sun);

		generateArena(this.world);
		const geo = buildWorldGeometry(this.world);
		this.worldMesh = new THREE.Mesh(
			geo,
			new THREE.MeshLambertMaterial({ vertexColors: true }),
		);
		this.scene.add(this.worldMesh);

		this.playerMesh = makeFighter(0x3d6b8a, 0xff6a2a);
		this.scene.add(this.playerMesh);
		setGloveColor(this.playerMesh, "gloveL", elementById(this.leftEl).color);
		setGloveColor(this.playerMesh, "gloveR", elementById(this.rightEl).color);

		const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
		this.highlight = new THREE.LineSegments(
			edges,
			new THREE.LineBasicMaterial({ color: 0xfff4c8 }),
		);
		this.highlight.visible = false;
		this.scene.add(this.highlight);

		this.gloveLightL = new THREE.PointLight(0xff6a2a, 1.4, 6);
		this.gloveLightR = new THREE.PointLight(0x6ec8ff, 1.4, 6);
		this.scene.add(this.gloveLightL, this.gloveLightR);

		this.player = this.freshBody(24.5, 6.01, 28.5, 120);
		this.spawnWave();
		this.resize();
		this.bind();
		this.emitHud();
		this.last = performance.now();
		this.loop = this.loop.bind(this);
		this.raf = requestAnimationFrame(this.loop);
	}

	freshBody(x: number, y: number, z: number, hp: number): Body {
		return {
			x,
			y,
			z,
			vx: 0,
			vy: 0,
			vz: 0,
			yaw: 0,
			hp,
			maxHp: hp,
			radius: PLAYER_R,
			height: PLAYER_H,
			onGround: false,
			slowUntil: 0,
			stunUntil: 0,
			burnUntil: 0,
			poisonUntil: 0,
			invulnUntil: 0,
		};
	}

	bind() {
		window.addEventListener("keydown", this.onKeyDown, true);
		window.addEventListener("keyup", this.onKeyUp, true);
		window.addEventListener("resize", this.resize);
		this.canvas.addEventListener("mousedown", this.onMouseDown);
		window.addEventListener("mouseup", this.onMouseUp);
		window.addEventListener("mousemove", this.onMouseMove);
		this.canvas.addEventListener("contextmenu", this.onContext);
		document.addEventListener("pointerlockchange", this.onLock);
	}

	dispose() {
		this.disposed = true;
		cancelAnimationFrame(this.raf);
		window.removeEventListener("keydown", this.onKeyDown, true);
		window.removeEventListener("keyup", this.onKeyUp, true);
		window.removeEventListener("resize", this.resize);
		this.canvas.removeEventListener("mousedown", this.onMouseDown);
		window.removeEventListener("mouseup", this.onMouseUp);
		window.removeEventListener("mousemove", this.onMouseMove);
		this.canvas.removeEventListener("contextmenu", this.onContext);
		document.removeEventListener("pointerlockchange", this.onLock);
		this.audio.stopAmbient();
		this.renderer.dispose();
	}

	onContext = (e: Event) => e.preventDefault();

	onLock = () => {
		const locked = document.pointerLockElement === this.canvas;
		if (this.mode === "play" && this.hadLock && !locked) {
			this.hadLock = false;
			this.escAt = performance.now();
			this.pause();
			return;
		}
		this.hadLock = locked;
		this.emitHud();
	};

	onKeyDown = (e: KeyboardEvent) => {
		if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
			e.preventDefault();
		}
		this.keys.add(e.code);
		if (e.code === "Escape" || e.key === "Escape") {
			e.preventDefault();
			if (e.repeat) return;
			const now = performance.now();
			if (now - this.escAt < 280) return;
			this.escAt = now;
			this.togglePause();
			return;
		}
		if (this.mode === "pause" || this.mode === "title" || this.mode === "dead" || this.mode === "clear") {
			if (LEFT_KEYS[e.code]) this.setLeft(LEFT_KEYS[e.code]);
			if (RIGHT_KEYS[e.code]) this.setRight(RIGHT_KEYS[e.code]);
			return;
		}
		if (this.mode !== "play") return;
		if (LEFT_KEYS[e.code]) this.setLeft(LEFT_KEYS[e.code]);
		if (RIGHT_KEYS[e.code]) this.setRight(RIGHT_KEYS[e.code]);
		if (e.code === "KeyQ") this.setLeft(cycleElement(this.leftEl, -1));
		if (e.code === "KeyE") this.setRight(cycleElement(this.rightEl, 1));
		if (e.code === "KeyF") this.placeBlock();
		if (e.code === "KeyG") this.mineBlock();
	};

	onKeyUp = (e: KeyboardEvent) => {
		this.keys.delete(e.code);
	};

	onMouseDown = (e: MouseEvent) => {
		if (this.mode === "title" || this.mode === "dead" || this.mode === "clear" || this.mode === "pause") {
			return;
		}
		if (document.pointerLockElement !== this.canvas) {
			void this.canvas.requestPointerLock();
		}
		if (e.button === 0) this.leftHeld = true;
		if (e.button === 2) this.rightHeld = true;
		if (e.button === 1) {
			e.preventDefault();
			this.tryCombo();
			return;
		}
		if (this.leftHeld && this.rightHeld) {
			this.pendingHand = null;
			this.tryCombo();
			this.comboLatch = true;
			return;
		}
		if (e.button === 0) {
			this.pendingHand = "left";
			this.pendingAt = this.time;
		}
		if (e.button === 2) {
			this.pendingHand = "right";
			this.pendingAt = this.time;
		}
	};

	onMouseUp = (e: MouseEvent) => {
		if (e.button === 0) this.leftHeld = false;
		if (e.button === 2) this.rightHeld = false;
		if (!this.leftHeld && !this.rightHeld) this.comboLatch = false;
	};

	onMouseMove = (e: MouseEvent) => {
		if (this.mode !== "play") return;
		this.yaw -= e.movementX * 0.0022;
		this.pitch = clamp(this.pitch - e.movementY * 0.0022, -1.15, 0.55);
	};

	resize = () => {
		const w = this.canvas.clientWidth || 1;
		const h = this.canvas.clientHeight || 1;
		this.renderer.setSize(w, h, false);
		this.camera.aspect = w / h;
		this.camera.updateProjectionMatrix();
	};

	setLeft(id: ElementId) {
		this.leftEl = id;
		setGloveColor(this.playerMesh, "gloveL", elementById(id).color);
		this.emitHud();
	}

	setRight(id: ElementId) {
		this.rightEl = id;
		setGloveColor(this.playerMesh, "gloveR", elementById(id).color);
		this.emitHud();
	}

	pause() {
		if (this.mode !== "play") return;
		this.mode = "pause";
		this.audio.pause();
		if (document.pointerLockElement === this.canvas) document.exitPointerLock();
		this.emitHud();
	}

	togglePause() {
		if (this.mode === "play") {
			this.pause();
			return;
		}
		if (this.mode === "pause") this.resume();
	}

	resume() {
		if (this.mode !== "pause") return;
		this.audio.unlock();
		this.mode = "play";
		void this.canvas.requestPointerLock();
		this.emitHud();
	}

	begin() {
		this.audio.unlock();
		this.audio.startAmbient();
		if (this.mode === "clear") {
			this.continueWave();
			return;
		}
		if (this.mode === "pause") {
			this.resume();
			return;
		}
		if (this.mode === "dead") this.resetMatch();
		this.mode = "play";
		this.player.invulnUntil = this.time + 2.4;
		void this.canvas.requestPointerLock();
		this.emitHud();
	}

	resetMatch() {
		this.clearActors();
		generateArena(this.world);
		this.rebuildWorld();
		this.player = this.freshBody(24.5, 6.01, 28.5, 120);
		this.player.invulnUntil = this.time + 2.4;
		this.setLeft(this.leftEl);
		this.setRight(this.rightEl);
		this.blocks = 18;
		this.wave = 1;
		this.score = 0;
		this.leftCool = 0;
		this.rightCool = 0;
		this.comboCool = 0;
		this.spawnWave();
	}

	clearActors() {
		for (const e of this.enemies) this.scene.remove(e.mesh);
		for (const s of this.shots) this.scene.remove(s.mesh);
		for (const p of this.particles) this.scene.remove(p.mesh);
		for (const b of this.beams) this.scene.remove(b.mesh);
		for (const c of this.clouds) this.scene.remove(c.mesh);
		this.enemies = [];
		this.shots = [];
		this.particles = [];
		this.beams = [];
		this.clouds = [];
	}

	spawnWave() {
		const count = Math.min(5, 1 + this.wave);
		for (let i = 0; i < count; i++) {
			const ang = (i / count) * Math.PI * 2 + 0.4;
			const x = 24.5 + Math.cos(ang) * 11;
			const z = 24.5 + Math.sin(ang) * 11;
			const y = this.world.heightAt(Math.floor(x), Math.floor(z)) + 1.01;
			const load = ENEMY_LOADOUTS[(i + this.wave) % ENEMY_LOADOUTS.length];
			const mesh = makeFighter(0x8a3d3d, 0xc4a574);
			setGloveColor(mesh, "gloveL", elementById(load[0]).color);
			setGloveColor(mesh, "gloveR", elementById(load[1]).color);
			this.scene.add(mesh);
			const body = this.freshBody(x, y, z, 48 + this.wave * 8);
			this.enemies.push({
				...body,
				id: this.nextEnemyId++,
				left: load[0],
				right: load[1],
				cool: 2.1 + i * 0.35,
				think: 0,
				mesh,
				alive: true,
			});
		}
	}

	rebuildWorld() {
		this.worldMesh.geometry.dispose();
		this.worldMesh.geometry = buildWorldGeometry(this.world);
		this.world.dirty = false;
	}

	cameraRay() {
		this.camera.getWorldDirection(this.tmp);
		return { x: this.tmp.x, y: this.tmp.y, z: this.tmp.z };
	}

	aimPoint() {
		const ray = this.cameraRay();
		const cam = this.camera.position;
		const ignore = Math.hypot(
			cam.x - this.player.x,
			cam.y - (this.player.y + 1.2),
			cam.z - this.player.z,
		) + 0.35;
		const voxel = raycastVoxels(this.world, cam.x, cam.y, cam.z, ray.x, ray.y, ray.z, 48);
		let best = voxel && voxel.dist > ignore ? voxel.dist : 48;
		let px = cam.x + ray.x * best;
		let py = cam.y + ray.y * best;
		let pz = cam.z + ray.z * best;
		for (const en of this.enemies) {
			if (!en.alive) continue;
			const t = this.rayBody(cam.x, cam.y, cam.z, ray, en, best);
			if (t !== null && t > ignore && t < best) {
				best = t;
				px = cam.x + ray.x * t;
				py = cam.y + ray.y * t;
				pz = cam.z + ray.z * t;
			}
		}
		return { x: px, y: py, z: pz };
	}

	aimDir() {
		const eye = this.eye();
		const p = this.aimPoint();
		return this.norm(p.x - eye.x, p.y - eye.y, p.z - eye.z);
	}

	eye() {
		return { x: this.player.x, y: this.player.y + EYE, z: this.player.z };
	}

	targetBlock() {
		const ray = this.cameraRay();
		const cam = this.camera.position;
		const hit = raycastVoxels(this.world, cam.x, cam.y, cam.z, ray.x, ray.y, ray.z, REACH + 8);
		if (!hit) return null;
		const dx = hit.x + 0.5 - this.player.x;
		const dy = hit.y + 0.5 - (this.player.y + 1);
		const dz = hit.z + 0.5 - this.player.z;
		if (Math.hypot(dx, dy, dz) > REACH) return null;
		return hit;
	}

	placeBlock() {
		if (this.blocks <= 0 || this.mode !== "play") return;
		const hit = this.targetBlock();
		if (!hit) return;
		const x = hit.x + hit.nx;
		const y = hit.y + hit.ny;
		const z = hit.z + hit.nz;
		if (this.world.get(x, y, z) !== AIR) return;
		if (this.overlapsBlock(this.player, x, y, z)) return;
		for (const en of this.enemies) {
			if (en.alive && this.overlapsBlock(en, x, y, z)) return;
		}
		if (this.world.set(x, y, z, STONE)) {
			this.blocks -= 1;
			this.audio.place();
			this.burst(x + 0.5, y + 0.5, z + 0.5, 0xb0b0b4, 6);
		}
	}

	mineBlock() {
		if (this.mode !== "play") return;
		const hit = this.targetBlock();
		if (!hit || hit.block === BEDROCK) return;
		if (this.world.set(hit.x, hit.y, hit.z, AIR)) {
			this.blocks = Math.min(48, this.blocks + 1);
			this.audio.brk();
			this.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, 0xc8b090, 10);
			this.score += 1;
		}
	}

	overlapsBlock(b: Body, x: number, y: number, z: number) {
		return (
			b.x + b.radius > x &&
			b.x - b.radius < x + 1 &&
			b.y + b.height > y &&
			b.y < y + 1 &&
			b.z + b.radius > z &&
			b.z - b.radius < z + 1
		);
	}

	tryCombo() {
		if (this.comboCool > 0 || this.player.stunUntil > this.time) return;
		const combo = comboOf(this.leftEl, this.rightEl);
		this.comboCool = 0.85;
		this.leftCool = Math.max(this.leftCool, 0.35);
		this.rightCool = Math.max(this.rightCool, 0.35);
		this.castCombo(combo.id, this.player, this.aimDir(), "player");
		this.audio.cast(combo.id);
	}

	tryHand(hand: "left" | "right") {
		if (this.player.stunUntil > this.time) return;
		if (hand === "left") {
			if (this.leftCool > 0) return;
			this.leftCool = 0.38;
			this.castElement(this.leftEl, this.player, this.aimDir(), "player", -0.22);
			this.audio.cast(this.leftEl);
		} else {
			if (this.rightCool > 0) return;
			this.rightCool = 0.38;
			this.castElement(this.rightEl, this.player, this.aimDir(), "player", 0.22);
			this.audio.cast(this.rightEl);
		}
	}

	castElement(
		el: ElementId,
		from: Body,
		dir: { x: number; y: number; z: number },
		owner: "player" | number,
		side: number,
	) {
		let ox = from.x + dir.x * 0.85 + Math.cos(from.yaw) * side;
		let oy = from.y + 1.28;
		let oz = from.z + dir.z * 0.85 - Math.sin(from.yaw) * side;
		if (this.world.solid(Math.floor(ox), Math.floor(oy), Math.floor(oz))) {
			ox = from.x + dir.x * 0.35;
			oy = from.y + 1.4;
			oz = from.z + dir.z * 0.35;
		}
		if (el === "fire") {
			this.spawnShot(ox, oy, oz, dir, 24, 0.2, 15, owner, "fire", 5, 0xff6a2a, false, 1.45);
			this.muzzle(ox, oy, oz, 0xff8a3a, 6);
		} else if (el === "ice") {
			this.spawnShot(ox, oy, oz, dir, 30, 0.15, 11, owner, "ice", 1.2, 0x6ec8ff, false, 1.25);
			this.muzzle(ox, oy, oz, 0xb8ecff, 5);
		} else if (el === "lightning") {
			this.hitscan(from, dir, owner, 17, "lightning", 0xc9a6ff, 24, false);
			this.flash = "#dcc8ff";
			this.flashUntil = this.time + 0.08;
		} else if (el === "poison") {
			this.spawnShot(ox, oy, oz, dir, 18, 0.22, 8, owner, "poison", 9, 0x7dce4a, false, 1.7);
			this.muzzle(ox, oy, oz, 0x9ae05a, 5);
		} else {
			this.spawnShot(ox, oy, oz, dir, 15, 0.28, 20, owner, "earth", 15, 0xc4a574, false, 1.7);
			this.muzzle(ox, oy, oz, 0xd8c49a, 7);
		}
	}

	castCombo(
		id: ComboId,
		from: Body,
		dir: { x: number; y: number; z: number },
		owner: "player" | number,
	) {
		const ox = from.x + dir.x * 0.7;
		const oy = from.y + 1.3;
		const oz = from.z + dir.z * 0.7;
		if (id === "inferno") {
			this.spawnShot(ox, oy, oz, dir, 20, 0.34, 28, owner, "inferno", 5, 0xff3b12, false, 1.8);
			this.muzzle(ox, oy, oz, 0xff5522, 12);
		} else if (id === "blizzard") {
			this.cone(from, dir, owner, 16, "ice", 7.5, 0.7);
		} else if (id === "storm") {
			this.chainLightning(from, dir, owner, 22);
			this.flash = "#efe4ff";
			this.flashUntil = this.time + 0.12;
		} else if (id === "quake") {
			this.aoe(from.x, from.y, from.z, 4.2, 18, owner, "quake", true);
			this.burst(from.x, from.y + 0.2, from.z, 0xc4a574, 28, "dust");
		} else if (id === "miasma") {
			const hit = raycastVoxels(this.world, ox, oy, oz, dir.x, dir.y, dir.z, 14);
			const px = hit ? hit.x + 0.5 : ox + dir.x * 8;
			const py = hit ? hit.y + 0.8 : oy + dir.y * 8;
			const pz = hit ? hit.z + 0.5 : oz + dir.z * 8;
			this.spawnCloud(px, py, pz, 3.6, 4.2, "miasma", owner);
		} else if (id === "steam") {
			this.hitscan(from, dir, owner, 10, "steam", 0xdde6ee, 16, true);
			const hit = raycastVoxels(this.world, ox, oy, oz, dir.x, dir.y, dir.z, 16);
			const px = hit ? hit.x + 0.5 : ox + dir.x * 10;
			const py = hit ? hit.y + 0.5 : oy + dir.y * 10;
			const pz = hit ? hit.z + 0.5 : oz + dir.z * 10;
			this.spawnCloud(px, py, pz, 3.2, 2.2, "steam", owner);
			this.aoe(px, py, pz, 3.4, 8, owner, "steam", false);
			this.burst(px, py, pz, 0xe8eef4, 32, "smoke");
		} else if (id === "plasma") {
			this.hitscan(from, dir, owner, 26, "plasma", 0xff9a4a, 30, true);
			this.flash = "#ffd0a0";
			this.flashUntil = this.time + 0.1;
		} else if (id === "magma") {
			this.spawnShot(ox, oy, oz, dir, 15, 0.3, 18, owner, "magma", 12, 0xff4a12, false, 1.7);
		} else if (id === "combustion") {
			this.igniteClouds(from.x + dir.x * 6, from.y + 1, from.z + dir.z * 6, owner);
			this.spawnShot(ox, oy, oz, dir, 18, 0.26, 14, owner, "combustion", 6, 0xff8844, false, 1.4);
		} else if (id === "shock") {
			this.hitscan(from, dir, owner, 14, "shock", 0xb8e4ff, 16, true);
			this.aoe(from.x + dir.x * 6, from.y + 1, from.z + dir.z * 6, 3.2, 10, owner, "shock", false);
		} else if (id === "glacier") {
			this.raiseWall(from, dir, ICE);
			this.burst(from.x + dir.x * 3, from.y + 1, from.z + dir.z * 3, 0xb8ecff, 18, "ice");
		} else if (id === "shatter") {
			const hit = raycastVoxels(this.world, ox, oy, oz, dir.x, dir.y, dir.z, 18);
			const px = hit ? hit.x : Math.floor(ox + dir.x * 8);
			const py = hit ? hit.y : Math.floor(oy + dir.y * 8);
			const pz = hit ? hit.z : Math.floor(oz + dir.z * 8);
			this.explodeBlocks(px, py, pz, 2, owner);
			this.aoe(px + 0.5, py + 0.5, pz + 0.5, 3.2, 20, owner, "shatter", true);
		} else if (id === "mire") {
			const hit = raycastVoxels(this.world, ox, oy, oz, dir.x, dir.y, dir.z, 12);
			const px = hit ? hit.x + 0.5 : ox + dir.x * 7;
			const pz = hit ? hit.z + 0.5 : oz + dir.z * 7;
			const gy = this.world.heightAt(Math.floor(px), Math.floor(pz)) + 0.4;
			this.spawnCloud(px, gy, pz, 3.0, 3.6, "mire", owner);
		} else if (id === "cryotoxin") {
			this.spawnShot(ox, oy, oz, dir, 20, 0.24, 10, owner, "cryotoxin", 4, 0x8ad4a0, false, 1.5);
		} else if (id === "neuroshock") {
			this.hitscan(from, dir, owner, 16, "neuroshock", 0xb6e07a, 22, true);
			this.chainLightning(from, dir, owner, 12);
		}
	}

	spawnShot(
		x: number,
		y: number,
		z: number,
		dir: { x: number; y: number; z: number },
		speed: number,
		radius: number,
		damage: number,
		owner: "player" | number,
		kind: string,
		gravity: number,
		color: number,
		pierce: boolean,
		life: number,
	) {
		const geo =
			kind === "ice" || kind === "cryotoxin"
				? new THREE.OctahedronGeometry(radius * 1.15)
				: kind === "earth" || kind === "magma"
					? new THREE.DodecahedronGeometry(radius)
					: new THREE.SphereGeometry(radius, 10, 10);
		const mesh = new THREE.Mesh(
			geo,
			new THREE.MeshBasicMaterial({
				color,
				transparent: kind === "poison" || kind === "fire" || kind === "inferno",
				opacity: kind === "poison" ? 0.82 : 1,
			}),
		);
		mesh.position.set(x, y, z);
		this.scene.add(mesh);
		this.shots.push({
			x,
			y,
			z,
			vx: dir.x * speed,
			vy: dir.y * speed,
			vz: dir.z * speed,
			life,
			radius,
			damage,
			owner,
			kind,
			gravity,
			color,
			mesh,
			pierce,
			hit: new Set(),
		});
	}

	hitscan(
		from: Body,
		dir: { x: number; y: number; z: number },
		owner: "player" | number,
		damage: number,
		kind: string,
		color: number,
		range: number,
		pierce: boolean,
	) {
		const ox = from.x;
		const oy = from.y + EYE;
		const oz = from.z;
		const voxel = raycastVoxels(this.world, ox, oy, oz, dir.x, dir.y, dir.z, range);
		let maxD = voxel ? voxel.dist : range;
		const victims: { body: Body; id: number | "player"; dist: number }[] = [];
		const consider = (body: Body, id: number | "player") => {
			if (owner === id) return;
			if (id !== "player" && owner !== "player") return;
			const t = this.rayBody(ox, oy, oz, dir, body, maxD);
			if (t !== null) victims.push({ body, id, dist: t });
		};
		if (owner !== "player") consider(this.player, "player");
		for (const en of this.enemies) if (en.alive) consider(en, en.id);
		victims.sort((a, b) => a.dist - b.dist);
		if (!pierce && victims.length) maxD = victims[0].dist;
		this.addBeam(ox, oy, oz, dir, maxD, color, kind === "lightning" || kind === "storm" || kind === "neuroshock");
		if (pierce) {
			for (const v of victims) {
				if (v.dist <= maxD) this.hurt(v.body, v.id, damage, kind, dir, owner);
			}
		} else if (victims.length && victims[0].dist <= maxD + 0.01) {
			this.hurt(victims[0].body, victims[0].id, damage, kind, dir, owner);
		}
		if (voxel && (pierce || victims.length === 0 || voxel.dist < (victims[0]?.dist ?? 999))) {
			this.spellBreak(voxel.x, voxel.y, voxel.z, kind, owner);
		}
	}

	rayBody(
		ox: number,
		oy: number,
		oz: number,
		dir: { x: number; y: number; z: number },
		body: Body,
		maxD: number,
	) {
		const cx = body.x;
		const cy = body.y + body.height * 0.5;
		const cz = body.z;
		const fx = ox - cx;
		const fy = oy - cy;
		const fz = oz - cz;
		const r = body.radius + 0.55;
		const a = dir.x * dir.x + dir.y * dir.y + dir.z * dir.z;
		const b = 2 * (fx * dir.x + fy * dir.y + fz * dir.z);
		const c = fx * fx + fy * fy + fz * fz - r * r;
		const disc = b * b - 4 * a * c;
		if (disc < 0) return null;
		const t = (-b - Math.sqrt(disc)) / (2 * a);
		if (t < 0 || t > maxD) return null;
		return t;
	}

	addBeam(
		ox: number,
		oy: number,
		oz: number,
		dir: { x: number; y: number; z: number },
		dist: number,
		color: number,
		jagged = false,
	) {
		if (jagged && dist > 0.4) {
			const group = new THREE.Group();
			const steps = Math.max(4, Math.floor(dist * 1.6));
			let px = ox;
			let py = oy;
			let pz = oz;
			for (let i = 1; i <= steps; i++) {
				const t = i / steps;
				const nx = ox + dir.x * dist * t + (i === steps ? 0 : (Math.random() - 0.5) * 0.35);
				const ny = oy + dir.y * dist * t + (i === steps ? 0 : (Math.random() - 0.5) * 0.35);
				const nz = oz + dir.z * dist * t + (i === steps ? 0 : (Math.random() - 0.5) * 0.35);
				const seg = Math.hypot(nx - px, ny - py, nz - pz) || 0.01;
				const mesh = new THREE.Mesh(
					new THREE.CylinderGeometry(0.035, 0.02, seg, 5),
					new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 }),
				);
				mesh.position.set((px + nx) * 0.5, (py + ny) * 0.5, (pz + nz) * 0.5);
				mesh.quaternion.setFromUnitVectors(
					new THREE.Vector3(0, 1, 0),
					new THREE.Vector3(nx - px, ny - py, nz - pz).normalize(),
				);
				group.add(mesh);
				px = nx;
				py = ny;
				pz = nz;
			}
			this.scene.add(group);
			this.beams.push({ life: 0.14, mesh: group });
			return;
		}
		const mesh = new THREE.Mesh(
			new THREE.CylinderGeometry(0.06, 0.04, dist, 6),
			new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
		);
		mesh.position.set(ox + dir.x * dist * 0.5, oy + dir.y * dist * 0.5, oz + dir.z * dist * 0.5);
		mesh.quaternion.setFromUnitVectors(
			new THREE.Vector3(0, 1, 0),
			new THREE.Vector3(dir.x, dir.y, dir.z).normalize(),
		);
		this.scene.add(mesh);
		this.beams.push({ life: 0.12, mesh });
	}

	cone(
		from: Body,
		dir: { x: number; y: number; z: number },
		owner: "player" | number,
		damage: number,
		kind: string,
		range: number,
		spread: number,
	) {
		const apply = (body: Body, id: number | "player") => {
			if (owner === id) return;
			if (id !== "player" && owner !== "player") return;
			const dx = body.x - from.x;
			const dy = body.y + 1 - (from.y + 1);
			const dz = body.z - from.z;
			const dist = Math.hypot(dx, dy, dz);
			if (dist > range || dist < 0.01) return;
			const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
			if (dot > 1 - spread) this.hurt(body, id, damage, kind, dir, owner);
		};
		if (owner !== "player") apply(this.player, "player");
		for (const en of this.enemies) if (en.alive) apply(en, en.id);
		for (let i = 0; i < 10; i++) {
			const jx = dir.x + (Math.random() - 0.5) * spread;
			const jy = dir.y + (Math.random() - 0.5) * spread * 0.4;
			const jz = dir.z + (Math.random() - 0.5) * spread;
			this.burst(from.x + jx * 3, from.y + 1.2 + jy * 3, from.z + jz * 3, 0x9ad8ff, 2);
		}
	}

	chainLightning(from: Body, dir: { x: number; y: number; z: number }, owner: "player" | number, damage: number) {
		this.hitscan(from, dir, owner, damage, "lightning", 0xc9a6ff, 26, false);
		let last = { x: from.x, y: from.y + 1.2, z: from.z };
		let left = 3;
		const used = new Set<number>();
		while (left-- > 0) {
			let best: Enemy | null = null;
			let bestD = 8;
			for (const en of owner === "player" ? this.enemies : []) {
				if (!en.alive || used.has(en.id)) continue;
				const d = Math.hypot(en.x - last.x, en.y - last.y, en.z - last.z);
				if (d < bestD) {
					bestD = d;
					best = en;
				}
			}
			if (owner !== "player") {
				const d = Math.hypot(this.player.x - last.x, this.player.y - last.y, this.player.z - last.z);
				if (d < 8) {
					this.hurt(this.player, "player", damage * 0.7, "lightning", dir, owner);
					this.addBeam(last.x, last.y, last.z, this.norm(this.player.x - last.x, this.player.y + 1 - last.y, this.player.z - last.z), d, 0xc9a6ff);
				}
				break;
			}
			if (!best) break;
			used.add(best.id);
			this.hurt(best, best.id, damage * 0.75, "lightning", dir, owner);
			const d = Math.hypot(best.x - last.x, best.y + 1 - last.y, best.z - last.z) || 1;
			this.addBeam(
				last.x,
				last.y,
				last.z,
				{ x: (best.x - last.x) / d, y: (best.y + 1 - last.y) / d, z: (best.z - last.z) / d },
				d,
				0xc9a6ff,
			);
			last = { x: best.x, y: best.y + 1.2, z: best.z };
		}
	}

	norm(x: number, y: number, z: number) {
		const l = Math.hypot(x, y, z) || 1;
		return { x: x / l, y: y / l, z: z / l };
	}

	aoe(
		x: number,
		y: number,
		z: number,
		r: number,
		damage: number,
		owner: "player" | number,
		kind: string,
		destroy: boolean,
	) {
		const dir = { x: 0, y: 0.2, z: 0 };
		const apply = (body: Body, id: number | "player") => {
			if (owner === id) return;
			if (id !== "player" && owner !== "player") return;
			const d = Math.hypot(body.x - x, body.y + 1 - y, body.z - z);
			if (d <= r) {
				dir.x = body.x - x;
				dir.z = body.z - z;
				this.hurt(body, id, damage, kind, dir, owner);
			}
		};
		if (owner !== "player") apply(this.player, "player");
		for (const en of this.enemies) if (en.alive) apply(en, en.id);
		if (destroy) this.explodeBlocks(Math.floor(x), Math.floor(y), Math.floor(z), Math.ceil(r * 0.55), owner);
	}

	raiseWall(from: Body, dir: { x: number; y: number; z: number }, block: number) {
		const fx = from.x + dir.x * 3.2;
		const fz = from.z + dir.z * 3.2;
		const px = -dir.z;
		const pz = dir.x;
		for (let i = -2; i <= 2; i++) {
			const x = Math.floor(fx + px * i);
			const z = Math.floor(fz + pz * i);
			const ground = this.world.heightAt(x, z);
			for (let y = ground + 1; y <= ground + 3; y++) {
				if (this.world.get(x, y, z) === AIR) this.world.set(x, y, z, block);
			}
		}
		this.audio.cast("glacier");
		this.audio.place();
	}

	explodeBlocks(cx: number, cy: number, cz: number, r: number, owner: "player" | number) {
		for (let y = cy - r; y <= cy + r; y++) {
			for (let z = cz - r; z <= cz + r; z++) {
				for (let x = cx - r; x <= cx + r; x++) {
					if (Math.hypot(x - cx, y - cy, z - cz) > r + 0.2) continue;
					const b = this.world.get(x, y, z);
					if (b === AIR || b === BEDROCK) continue;
					this.world.set(x, y, z, AIR);
					this.burst(x + 0.5, y + 0.5, z + 0.5, 0xb8a080, 3);
					if (owner === "player") this.blocks = Math.min(48, this.blocks + (Math.random() < 0.35 ? 1 : 0));
				}
			}
		}
		this.audio.brk();
	}

	spellBreak(x: number, y: number, z: number, kind: string, owner: "player" | number) {
		const b = this.world.get(x, y, z);
		if (b === AIR || b === BEDROCK) return;
		const smash =
			kind === "inferno" ||
			kind === "quake" ||
			kind === "shatter" ||
			kind === "plasma" ||
			kind === "magma" ||
			kind === "earth" ||
			kind === "fire" ||
			kind === "combustion";
		if (!smash && kind !== "lightning") return;
		if (kind === "lightning" && Math.random() > 0.4) return;
		if ((kind === "fire" || kind === "inferno" || kind === "plasma") && b === ICE) {
			this.world.set(x, y, z, AIR);
			this.burst(x + 0.5, y + 0.8, z + 0.5, 0xe8eef4, 10, "smoke");
		} else if (kind === "ice" && b === MAGMA) {
			this.world.set(x, y, z, STONE);
		} else if (kind === "magma" || kind === "combustion") {
			this.world.set(x, y, z, MAGMA);
			window.setTimeout(() => {
				if (this.world.get(x, y, z) === MAGMA) this.world.set(x, y, z, AIR);
			}, 4200);
		} else {
			this.world.set(x, y, z, AIR);
		}
		this.burst(x + 0.5, y + 0.5, z + 0.5, 0xc8b090, 8);
		if (owner === "player" && Math.random() < 0.4) this.blocks = Math.min(48, this.blocks + 1);
	}

	hurt(
		body: Body,
		id: number | "player",
		damage: number,
		kind: string,
		dir: { x: number; y: number; z: number },
		owner: "player" | number,
	) {
		if (body.invulnUntil > this.time || body.hp <= 0) return;
		let scaled = id === "player" ? damage * 0.55 : damage;
		const frozen = body.slowUntil > this.time;
		const poisoned = body.poisonUntil > this.time;
		const burning = body.burnUntil > this.time;
		if ((kind === "lightning" || kind === "shock" || kind === "storm" || kind === "neuroshock") && (frozen || poisoned)) {
			scaled *= 1.45;
		}
		if ((kind === "fire" || kind === "inferno" || kind === "combustion") && poisoned) {
			scaled *= 1.35;
			this.burst(body.x, body.y + 1.1, body.z, 0xffaa44, 14, "fire");
		}
		if ((kind === "ice" || kind === "blizzard" || kind === "cryotoxin") && burning) {
			body.burnUntil = 0;
			scaled *= 0.7;
		}
		body.hp -= scaled;
		body.invulnUntil = this.time + 0.12;
		const kb = kind === "earth" || kind === "steam" || kind === "quake" ? 9 : 4.2;
		const l = Math.hypot(dir.x, dir.z) || 1;
		body.vx += (dir.x / l) * kb;
		body.vz += (dir.z / l) * kb;
		body.vy += kind === "quake" ? 6 : 2.2;
		if (kind === "ice" || kind === "blizzard" || kind === "shock" || kind === "cryotoxin" || kind === "mire") {
			body.slowUntil = this.time + 1.7;
		}
		if (kind === "shock" || kind === "neuroshock") body.stunUntil = this.time + 0.9;
		if (kind === "fire" || kind === "inferno" || kind === "magma" || kind === "plasma" || kind === "combustion") {
			body.burnUntil = this.time + 2.2;
		}
		if (kind === "poison" || kind === "miasma" || kind === "mire" || kind === "cryotoxin" || kind === "neuroshock") {
			body.poisonUntil = this.time + 3.2;
		}
		const hitColor =
			kind === "ice" || kind === "blizzard"
				? 0xb8ecff
				: kind === "poison" || kind === "miasma"
					? 0x9ae05a
					: kind === "lightning" || kind === "shock"
						? 0xe0d0ff
						: 0xffe0c0;
		this.burst(body.x, body.y + 1.1, body.z, hitColor, 10, kind);
		if (id === "player") this.audio.hurt();
		else this.audio.hit();
		if (body.hp <= 0) this.kill(id, owner);
	}

	kill(id: number | "player", owner: "player" | number) {
		if (id === "player") {
			this.player.hp = 0;
			this.mode = "dead";
			this.audio.die();
			document.exitPointerLock();
			this.emitHud();
			return;
		}
		const en = this.enemies.find((e) => e.id === id);
		if (!en || !en.alive) return;
		en.alive = false;
		en.hp = 0;
		this.scene.remove(en.mesh);
		this.burst(en.x, en.y + 1, en.z, 0xff8866, 18);
		if (owner === "player") this.score += 25;
		if (this.enemies.every((e) => !e.alive)) {
			this.mode = "clear";
			this.audio.win();
			document.exitPointerLock();
			this.emitHud();
		}
	}

	muzzle(x: number, y: number, z: number, color: number, n: number) {
		this.burst(x, y, z, color, n, "spark");
	}

	spawnCloud(
		x: number,
		y: number,
		z: number,
		r: number,
		life: number,
		kind: Cloud["kind"],
		owner: "player" | number,
	) {
		const color =
			kind === "steam" ? 0xdde6ee : kind === "mire" ? 0x6a8a3a : kind === "cryotoxin" ? 0x8ad4c8 : 0x7dce4a;
		const mesh = new THREE.Mesh(
			new THREE.SphereGeometry(r, 12, 10),
			new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, depthWrite: false }),
		);
		mesh.position.set(x, y, z);
		this.scene.add(mesh);
		this.clouds.push({ x, y, z, r, life, kind, owner, mesh, tick: 0 });
		this.burst(x, y, z, color, 16, kind === "steam" ? "smoke" : "poison");
	}

	igniteClouds(x: number, y: number, z: number, owner: "player" | number) {
		for (const c of this.clouds) {
			if (c.kind === "steam") continue;
			if (Math.hypot(c.x - x, c.y - y, c.z - z) > c.r + 2.5) continue;
			this.aoe(c.x, c.y, c.z, c.r + 1.2, 22, owner, "combustion", false);
			this.burst(c.x, c.y, c.z, 0xff7733, 22, "fire");
			c.life = 0;
		}
	}

	updateClouds(dt: number) {
		for (let i = this.clouds.length - 1; i >= 0; i--) {
			const c = this.clouds[i];
			c.life -= dt;
			c.tick -= dt;
			c.mesh.scale.setScalar(0.85 + Math.sin(this.time * 3 + i) * 0.08);
			(c.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.42 * (c.life / 3));
			if (c.tick <= 0) {
				c.tick = 0.4;
				const dmg = c.kind === "steam" ? 4 : c.kind === "miasma" ? 7 : 5;
				this.aoe(c.x, c.y, c.z, c.r, dmg, c.owner, c.kind, false);
				if (c.kind !== "steam") this.burst(c.x, c.y + 0.3, c.z, 0x9ae05a, 2, "poison");
			}
			if (c.life <= 0) {
				this.scene.remove(c.mesh);
				this.clouds.splice(i, 1);
			}
		}
	}

	burst(x: number, y: number, z: number, color: number, n: number, style = "chip") {
		for (let i = 0; i < n; i++) {
			const size = style === "smoke" ? 0.18 : style === "spark" ? 0.08 : 0.12;
			const geo =
				style === "ice"
					? new THREE.OctahedronGeometry(size)
					: style === "poison" || style === "smoke"
						? new THREE.SphereGeometry(size, 6, 6)
						: new THREE.BoxGeometry(size, size, size);
			const mesh = new THREE.Mesh(
				geo,
				new THREE.MeshBasicMaterial({
					color,
					transparent: style === "smoke" || style === "poison",
					opacity: style === "smoke" ? 0.55 : 1,
				}),
			);
			mesh.position.set(x, y, z);
			this.scene.add(mesh);
			const rise = style === "fire" || style === "smoke" || style === "poison" ? 3.4 : 1;
			this.particles.push({
				x,
				y,
				z,
				vx: (Math.random() - 0.5) * (style === "spark" ? 4 : 6),
				vy: Math.random() * 5 * rise + (style === "dust" ? 0.4 : 1),
				vz: (Math.random() - 0.5) * (style === "spark" ? 4 : 6),
				life: 0.45 + Math.random() * 0.3,
				max: 0.7,
				mesh,
			});
		}
	}

	moveBody(b: Body, dt: number) {
		const ice = standingOnIce(this.world, b.x, b.y, b.z);
		const slow = (b.slowUntil > this.time ? 0.48 : 1) * (ice ? 1.18 : 1);
		b.vy += GRAVITY * dt;
		this.tryAxis(b, b.vx * slow * dt, 0, 0);
		this.tryAxis(b, 0, 0, b.vz * slow * dt);
		b.onGround = false;
		this.tryAxis(b, 0, b.vy * dt, 0);
		const friction = ice ? 0.08 : 0.0008;
		b.vx *= Math.pow(friction, dt);
		b.vz *= Math.pow(friction, dt);
		if (b.y < -4) {
			b.hp = 0;
		}
		if (standingOnMagma(this.world, b.x, b.y, b.z) && this.magmaClock <= 0) {
			b.hp -= 8;
			b.burnUntil = this.time + 1.2;
		}
	}

	tryAxis(b: Body, dx: number, dy: number, dz: number) {
		const nx = b.x + dx;
		const ny = b.y + dy;
		const nz = b.z + dz;
		if (!aabbHitsWorld(this.world, nx, ny, nz, b.radius, b.height)) {
			b.x = nx;
			b.y = ny;
			b.z = nz;
			return;
		}
		if (dy === 0 && (dx !== 0 || dz !== 0)) {
			if (!aabbHitsWorld(this.world, nx, b.y + 1.05, nz, b.radius, b.height)) {
				b.x = nx;
				b.y += 1.05;
				b.z = nz;
				return;
			}
		}
		if (dx !== 0) b.vx = 0;
		if (dz !== 0) b.vz = 0;
		if (dy < 0) {
			b.vy = 0;
			b.onGround = true;
		}
		if (dy > 0) b.vy = 0;
	}

	updatePlayer(dt: number) {
		const p = this.player;
		if (p.stunUntil > this.time) {
			this.moveBody(p, dt);
			return;
		}
		let ix = 0;
		let iz = 0;
		if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz -= 1;
		if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz += 1;
		if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
		if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
		const len = Math.hypot(ix, iz);
		if (len > 0) {
			ix /= len;
			iz /= len;
			const fx = -Math.sin(this.yaw);
			const fz = -Math.cos(this.yaw);
			const rx = Math.cos(this.yaw);
			const rz = -Math.sin(this.yaw);
			p.vx = (fx * -iz + rx * ix) * SPEED;
			p.vz = (fz * -iz + rz * ix) * SPEED;
			p.yaw = this.yaw;
		}
		if ((this.keys.has("Space") || this.keys.has("KeyJ")) && p.onGround) {
			p.vy = JUMP;
			p.onGround = false;
			this.audio.jump();
		}
		this.moveBody(p, dt);
		p.yaw = this.yaw;
		if (p.burnUntil > this.time) p.hp -= 6 * dt;
		if (p.poisonUntil > this.time) p.hp -= 4.5 * dt;
		if (p.hp <= 0 && this.mode === "play") this.kill("player", 0);
	}

	updateEnemies(dt: number) {
		for (const en of this.enemies) {
			if (!en.alive) continue;
			en.cool -= dt;
			en.think -= dt;
			if (en.stunUntil <= this.time) {
				const dx = this.player.x - en.x;
				const dz = this.player.z - en.z;
				const dist = Math.hypot(dx, dz) || 1;
				en.yaw = Math.atan2(-dx, -dz);
				const want = dist > 9 ? 1 : dist < 5 ? -0.4 : 0.15;
				const strafe = Math.sin(this.time * 1.7 + en.id) * 0.7;
				en.vx = ((dx / dist) * want + (-dz / dist) * strafe) * 4.6;
				en.vz = ((dz / dist) * want + (dx / dist) * strafe) * 4.6;
				if (en.onGround && this.world.solid(Math.floor(en.x + (dx / dist) * 0.8), Math.floor(en.y), Math.floor(en.z + (dz / dist) * 0.8))) {
					en.vy = JUMP * 0.9;
				}
				if (en.cool <= 0 && dist < 22) {
					const dir = this.norm(dx, this.player.y + 1.1 - (en.y + 1.2), dz);
					if (Math.random() < 0.28) {
						this.castCombo(comboOf(en.left, en.right).id, en, dir, en.id);
					} else if (Math.random() < 0.5) {
						this.castElement(en.left, en, dir, en.id, -0.2);
					} else {
						this.castElement(en.right, en, dir, en.id, 0.2);
					}
					en.cool = 1.7 + Math.random() * 0.9;
				}
			}
			this.moveBody(en, dt);
			if (en.burnUntil > this.time) en.hp -= 5 * dt;
			if (en.poisonUntil > this.time) en.hp -= 4 * dt;
			if (en.hp <= 0) this.kill(en.id, "player");
			en.mesh.position.set(en.x, en.y, en.z);
			en.mesh.rotation.y = en.yaw;
		}
	}

	updateShots(dt: number) {
		for (let i = this.shots.length - 1; i >= 0; i--) {
			const s = this.shots[i];
			s.life -= dt;
			s.vy -= s.gravity * dt;
			s.x += s.vx * dt;
			s.y += s.vy * dt;
			s.z += s.vz * dt;
			s.mesh.position.set(s.x, s.y, s.z);
			s.mesh.rotation.x += dt * 6;
			s.mesh.rotation.y += dt * 4;
			if (Math.random() < 0.7) {
				this.burst(s.x, s.y, s.z, s.color, 1, s.kind === "ice" ? "ice" : s.kind === "poison" ? "poison" : s.kind === "earth" ? "dust" : "spark");
			}
			let dead = s.life <= 0;
			const bx = Math.floor(s.x);
			const by = Math.floor(s.y);
			const bz = Math.floor(s.z);
			if (this.world.solid(bx, by, bz)) {
				this.impactShot(s, bx, by, bz);
				dead = true;
			}
			const hitBody = (body: Body, id: number | "player") => {
				if (s.owner === id || s.hit.has(id)) return false;
				if (id !== "player" && s.owner !== "player") return false;
				const dx = body.x - s.x;
				const dy = body.y + body.height * 0.5 - s.y;
				const dz = body.z - s.z;
				if (Math.hypot(dx, dy, dz) < body.radius + s.radius + 0.42) {
					this.hurt(body, id, s.damage, s.kind, { x: s.vx, y: s.vy, z: s.vz }, s.owner);
					s.hit.add(id);
					return !s.pierce;
				}
				return false;
			};
			if (!dead && s.owner !== "player" && hitBody(this.player, "player")) dead = true;
			if (!dead && s.owner === "player") {
				for (const en of this.enemies) {
					if (en.alive && hitBody(en, en.id)) {
						dead = true;
						break;
					}
				}
			}
			if (dead) {
				if (s.kind === "magma") {
					const gx = Math.floor(s.x);
					const gz = Math.floor(s.z);
					const gy = this.world.heightAt(gx, gz);
					if (this.world.get(gx, gy, gz) !== BEDROCK) this.world.set(gx, gy, gz, MAGMA);
					window.setTimeout(() => {
						if (this.world.get(gx, gy, gz) === MAGMA) this.world.set(gx, gy + 0, gz, STONE);
					}, 3800);
				}
				if (s.kind === "inferno" || s.kind === "earth") {
					this.explodeBlocks(Math.floor(s.x), Math.floor(s.y), Math.floor(s.z), s.kind === "inferno" ? 1 : 0, s.owner);
				}
				if (s.kind === "poison" || s.kind === "cryotoxin") {
					this.spawnCloud(s.x, s.y, s.z, s.kind === "cryotoxin" ? 2.4 : 2.1, 2.8, s.kind === "cryotoxin" ? "cryotoxin" : "poison", s.owner);
				}
				if (s.kind === "combustion") {
					this.igniteClouds(s.x, s.y, s.z, s.owner);
					this.aoe(s.x, s.y, s.z, 2.6, 16, s.owner, "combustion", false);
				}
				this.burst(s.x, s.y, s.z, s.color, 12, s.kind);
				this.scene.remove(s.mesh);
				this.shots.splice(i, 1);
			}
		}
	}

	impactShot(s: Shot, x: number, y: number, z: number) {
		this.spellBreak(x, y, z, s.kind, s.owner);
		if (s.kind === "ice" || s.kind === "cryotoxin") {
			const hx = x;
			const hy = y + 1;
			const hz = z;
			if (this.world.get(hx, hy, hz) === AIR) this.world.set(hx, hy, hz, ICE);
		}
	}

	updateFx(dt: number) {
		for (let i = this.particles.length - 1; i >= 0; i--) {
			const p = this.particles[i];
			p.life -= dt;
			p.vy -= 12 * dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.z += p.vz * dt;
			p.mesh.position.set(p.x, p.y, p.z);
			p.mesh.scale.setScalar(Math.max(0.05, p.life / p.max));
			if (p.life <= 0) {
				this.scene.remove(p.mesh);
				this.particles.splice(i, 1);
			}
		}
		for (let i = this.beams.length - 1; i >= 0; i--) {
			this.beams[i].life -= dt;
			if (this.beams[i].life <= 0) {
				this.scene.remove(this.beams[i].mesh);
				this.beams.splice(i, 1);
			}
		}
	}

	updateCamera() {
		const p = this.player;
		const dist = 5.5;
		const cp = Math.cos(this.pitch);
		let cx = p.x + Math.sin(this.yaw) * dist * cp;
		let cy = p.y + 1.7 - Math.sin(this.pitch) * dist;
		let cz = p.z + Math.cos(this.yaw) * dist * cp;
		const shoulder = 0.55;
		cx += Math.cos(this.yaw) * shoulder;
		cz += -Math.sin(this.yaw) * shoulder;
		const camSpan = Math.hypot(cx - p.x, cy - (p.y + 1.5), cz - p.z) || dist;
		const hit = raycastVoxels(
			this.world,
			p.x,
			p.y + 1.5,
			p.z,
			cx - p.x,
			cy - (p.y + 1.5),
			cz - p.z,
			camSpan,
		);
		if (hit && hit.dist < camSpan) {
			const t = Math.max(1.2, hit.dist - 0.4);
			cx = p.x + ((cx - p.x) / camSpan) * t;
			cy = p.y + 1.5 + ((cy - (p.y + 1.5)) / camSpan) * t;
			cz = p.z + ((cz - p.z) / camSpan) * t;
		}
		this.camPos.set(cx, cy, cz);
		this.camera.position.copy(this.camPos);
		this.look.set(
			p.x - Math.sin(this.yaw) * 3.1 + Math.cos(this.yaw) * shoulder,
			p.y + 1.48,
			p.z - Math.cos(this.yaw) * 3.1 - Math.sin(this.yaw) * shoulder,
		);
		this.camera.lookAt(this.look);
		this.playerMesh.position.set(p.x, p.y, p.z);
		this.playerMesh.rotation.y = p.yaw;
		const bob = Math.sin(this.time * 10) * (Math.hypot(p.vx, p.vz) > 0.4 ? 0.04 : 0);
		this.playerMesh.position.y += bob;
	}

	updateHighlight() {
		const hit = this.mode === "play" ? this.targetBlock() : null;
		if (!hit) {
			this.highlight.visible = false;
			return;
		}
		this.highlight.visible = true;
		this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
	}

	emitHud() {
		const combo = comboOf(this.leftEl, this.rightEl);
		this.onHud({
			hp: Math.max(0, this.player.hp),
			maxHp: this.player.maxHp,
			left: this.leftEl,
			right: this.rightEl,
			combo: combo.name,
			comboHint: combo.hint,
			blocks: this.blocks,
			wave: this.wave,
			alive: this.enemies.filter((e) => e.alive).length,
			score: this.score,
			mode: this.mode,
			locked: document.pointerLockElement === this.canvas,
			mineHint: !!this.targetBlock(),
			flash: this.time < this.flashUntil ? this.flash : null,
		});
	}

	loop(now: number) {
		if (this.disposed) return;
		const dt = clamp((now - this.last) / 1000, 0, 0.05);
		this.last = now;
		if (this.mode !== "pause") this.time += dt;
		this.magmaClock -= dt;
		if (this.magmaClock <= 0) this.magmaClock = 0.45;

		if (this.mode === "play") {
			this.leftCool = Math.max(0, this.leftCool - dt);
			this.rightCool = Math.max(0, this.rightCool - dt);
			this.comboCool = Math.max(0, this.comboCool - dt);
			if (this.pendingHand && this.time - this.pendingAt > 0.09) {
				if (!this.comboLatch) this.tryHand(this.pendingHand);
				this.pendingHand = null;
			}
			this.updatePlayer(dt);
			this.updateEnemies(dt);
			this.updateShots(dt);
			this.updateClouds(dt);
			this.updateFx(dt);
			if (this.world.dirty) this.rebuildWorld();
		} else if (this.mode !== "pause") {
			this.updateFx(dt);
			this.playerMesh.position.set(this.player.x, this.player.y, this.player.z);
		}

		const leftGlow = elementById(this.leftEl);
		const rightGlow = elementById(this.rightEl);
		this.gloveLightL.color.set(leftGlow.color);
		this.gloveLightR.color.set(rightGlow.color);
		this.gloveLightL.position.set(
			this.player.x - Math.cos(this.player.yaw) * 0.36,
			this.player.y + 0.82,
			this.player.z + Math.sin(this.player.yaw) * 0.36,
		);
		this.gloveLightR.position.set(
			this.player.x + Math.cos(this.player.yaw) * 0.36,
			this.player.y + 0.82,
			this.player.z - Math.sin(this.player.yaw) * 0.36,
		);

		this.updateCamera();
		this.updateHighlight();
		this.renderer.render(this.scene, this.camera);
		this.hudAcc += dt;
		if (this.hudAcc > 0.08) {
			this.hudAcc = 0;
			this.emitHud();
		}
		this.raf = requestAnimationFrame(this.loop);
	}

	continueWave() {
		this.wave += 1;
		this.player.hp = Math.min(this.player.maxHp, this.player.hp + 36);
		this.player.invulnUntil = this.time + 1.8;
		this.blocks += 8;
		this.spawnWave();
		this.mode = "play";
		this.canvas.requestPointerLock();
		this.emitHud();
	}
}
