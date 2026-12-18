import * as THREE from "three";
import { ENEMY_COUNT, type Bolt, type Craft, type Fx, type Rock, type Sim } from "./sim";

export type View = {
	sync: (sim: Sim, dt: number, mode: "ready" | "fly" | "paused" | "dead") => void;
	render: () => void;
	resize: (width: number, height: number) => void;
	dispose: () => void;
	project: (world: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3;
	camera: THREE.PerspectiveCamera;
};

type Particle = {
	pos: THREE.Vector3;
	vel: THREE.Vector3;
	life: number;
	max: number;
	color: THREE.Color;
};

export function createView(canvas: HTMLCanvasElement, still: boolean): View {
	const renderer = new THREE.WebGLRenderer({
		canvas,
		antialias: true,
		alpha: false,
		powerPreference: "high-performance",
	});
	renderer.setClearColor(0x07090b, 1);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.05;

	const scene = new THREE.Scene();
	scene.fog = new THREE.Fog(0x10161b, 78, 250);
	const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 2200);

	scene.add(new THREE.HemisphereLight(0xc5d4dc, 0x2a221c, 0.95));
	const sun = new THREE.DirectionalLight(0xfff2e2, 2.5);
	sun.position.set(70, 36, 48);
	scene.add(sun);
	const fill = new THREE.DirectionalLight(0x7f96b0, 0.7);
	fill.position.set(-48, -18, -24);
	scene.add(fill);

	const sky = new THREE.Mesh(new THREE.SphereGeometry(980, 32, 20), skyMaterial());
	sky.frustumCulled = false;
	scene.add(sky);

	const stars = makeStars(still ? 700 : 1400);
	scene.add(stars);
	const mote = softDot();
	const dust = makeDust(still ? 180 : 420, mote);
	scene.add(dust);

	const rockGeos = [
		new THREE.IcosahedronGeometry(1, 0),
		new THREE.DodecahedronGeometry(1, 0),
		new THREE.IcosahedronGeometry(1, 1),
	];
	const boltGeo = new THREE.CylinderGeometry(0.09, 0.09, 1, 5);
	boltGeo.rotateX(Math.PI / 2);

	const playerShip = makeFighter(0xd7e2e6, 0x8fd6ff, 0x16343c);
	const foeShips = Array.from({ length: ENEMY_COUNT }, () =>
		makeFighter(0xc25a3c, 0xffa04a, 0x3a1a14),
	);
	scene.add(playerShip.group);
	for (const foe of foeShips) scene.add(foe.group);

	const rockMeshes = [0, 1, 2].map((kind) => {
		const mesh = new THREE.InstancedMesh(rockGeos[kind]!, rockMaterial(), 160);
		mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		mesh.frustumCulled = false;
		mesh.count = 0;
		scene.add(mesh);
		return mesh;
	});

	const playerBolts = new THREE.InstancedMesh(boltGeo, boltMaterial(0xe7fbff), 80);
	const foeBolts = new THREE.InstancedMesh(boltGeo, boltMaterial(0xffb15a), 80);
	playerBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	foeBolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
	playerBolts.frustumCulled = false;
	foeBolts.frustumCulled = false;
	playerBolts.count = 0;
	foeBolts.count = 0;
	scene.add(playerBolts, foeBolts);

	const particles = makeParticles(still ? 160 : 420, mote);
	particles.points.frustumCulled = false;
	scene.add(particles.points);

	const rings = Array.from({ length: 6 }, () => {
		const mesh = new THREE.Mesh(
			new THREE.TorusGeometry(1, 0.03, 6, 28),
			new THREE.MeshBasicMaterial({
				color: 0xf2f6f4,
				transparent: true,
				opacity: 0.8,
				depthWrite: false,
			}),
		);
		mesh.visible = false;
		scene.add(mesh);
		return { mesh, life: 0, color: new THREE.Color(0xf2f6f4) };
	});

	const dummy = new THREE.Object3D();
	const offset = new THREE.Vector3();
	const forward = new THREE.Vector3();
	const up = new THREE.Vector3();
	const right = new THREE.Vector3();
	const look = new THREE.Vector3();
	const chase = new THREE.Vector3();
	let chasing = false;
	const matrix = new THREE.Matrix4();
	const quat = new THREE.Quaternion();
	const scale = new THREE.Vector3();
	const color = new THREE.Color();
	let orbit = 0.4;

	function burst(fx: Fx) {
		const count = fx.kind === "boom" ? 26 : fx.kind === "chip" ? 16 : 8;
		const speed = fx.kind === "boom" ? 18 : 9;
		const tint = fx.kind === "boom" ? 0xffb15a : 0xe7d2bc;
		for (let i = 0; i < count; i++) {
			const slot = particles.pool.find((item) => item.life <= 0);
			if (!slot) break;
			slot.life = 0.35 + Math.random() * 0.4;
			slot.max = slot.life;
			slot.pos.copy(fx.pos);
			slot.vel.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5);
			slot.vel.normalize().multiplyScalar(speed * (0.35 + Math.random()));
			slot.color.set(tint);
			if (Math.random() > 0.7) slot.color.set(0xfff6ea);
		}
		if (fx.kind === "chip" || fx.kind === "boom") {
			const ring = rings.find((item) => item.life <= 0);
			if (ring) {
				ring.life = 1;
				ring.mesh.visible = true;
				ring.mesh.position.copy(fx.pos);
				ring.mesh.scale.setScalar(fx.kind === "boom" ? 0.4 : 0.2);
				ring.color.set(fx.kind === "boom" ? 0xffb15a : 0xe7eef0);
				(ring.mesh.material as THREE.MeshBasicMaterial).color.copy(ring.color);
			}
		}
	}

	function placeCraft(ship: ReturnType<typeof makeFighter>, body: Craft) {
		ship.group.position.copy(body.pos);
		ship.group.quaternion.copy(body.quat);
		const hullMat = ship.hull.material as THREE.MeshStandardMaterial;
		if (body.flash > 0) {
			hullMat.emissive.setHex(0xfff1ea);
			hullMat.emissiveIntensity = body.flash * 2.4;
		} else {
			hullMat.emissive.setHex(0x000000);
			hullMat.emissiveIntensity = 0;
		}
	}

	function writeRocks(rocks: Rock[]) {
		const counts = [0, 0, 0];
		for (const rock of rocks) {
			if (!rock.alive) continue;
			const mesh = rockMeshes[rock.kind];
			if (!mesh) continue;
			const i = counts[rock.kind]!++;
			dummy.position.copy(rock.pos);
			dummy.quaternion.copy(rock.quat);
			const squash = rock.kind === 2 ? 0.82 : 0.9 + ((i * 17) % 10) * 0.012;
			dummy.scale.set(rock.radius, rock.radius * squash, rock.radius * (1.08 - squash * 0.08));
			dummy.updateMatrix();
			mesh.setMatrixAt(i, dummy.matrix);
			mesh.setColorAt(i, rock.color);
		}
		rockMeshes.forEach((mesh, kind) => {
			mesh.count = counts[kind] ?? 0;
			mesh.instanceMatrix.needsUpdate = true;
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
		});
	}

	function writeBolts(bolts: Bolt[], mesh: THREE.InstancedMesh, team: Bolt["team"]) {
		let count = 0;
		for (const bolt of bolts) {
			if (!bolt.alive || bolt.team !== team) continue;
			offset.copy(bolt.vel);
			if (offset.lengthSq() < 1e-6) continue;
			offset.normalize();
			quat.setFromUnitVectors(forward.set(0, 0, 1), offset);
			const stretch = THREE.MathUtils.clamp(bolt.vel.length() * 0.012, 0.8, 2.4);
			scale.set(1, 1, stretch);
			matrix.compose(bolt.pos, quat, scale);
			mesh.setMatrixAt(count, matrix);
			count += 1;
		}
		mesh.count = count;
		mesh.instanceMatrix.needsUpdate = true;
	}

	function tickParticles(dt: number) {
		const attr = particles.points.geometry.getAttribute("position") as THREE.BufferAttribute;
		const colors = particles.points.geometry.getAttribute("color") as THREE.BufferAttribute;
		for (let i = 0; i < particles.pool.length; i++) {
			const p = particles.pool[i]!;
			if (p.life <= 0) {
				attr.setXYZ(i, 0, 0, 0);
				colors.setXYZ(i, 0, 0, 0);
				continue;
			}
			p.life -= dt;
			p.pos.addScaledVector(p.vel, dt);
			p.vel.multiplyScalar(0.98);
			const fade = Math.max(0, p.life / p.max);
			attr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
			colors.setXYZ(i, p.color.r * fade, p.color.g * fade, p.color.b * fade);
		}
		attr.needsUpdate = true;
		colors.needsUpdate = true;
	}

	function tickRings(dt: number) {
		for (const ring of rings) {
			if (ring.life <= 0) continue;
			ring.life -= dt * 1.6;
			const grow = 1 - ring.life;
			ring.mesh.scale.setScalar(0.3 + grow * 7);
			(ring.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, ring.life) * 0.75;
			if (ring.life <= 0) ring.mesh.visible = false;
		}
	}

	function recycleDust() {
		const attr = dust.geometry.getAttribute("position") as THREE.BufferAttribute;
		for (let i = 0; i < attr.count; i++) {
			offset.set(attr.getX(i), attr.getY(i), attr.getZ(i));
			const dist = offset.distanceTo(camera.position);
			if (dist < 48 && dist > 6) continue;
			offset.copy(camera.position);
			offset.x += (Math.random() - 0.5) * 70;
			offset.y += (Math.random() - 0.5) * 40;
			offset.z += (Math.random() - 0.5) * 70;
			attr.setXYZ(i, offset.x, offset.y, offset.z);
		}
		attr.needsUpdate = true;
	}

	return {
		camera,
		project(world, out) {
			return out.copy(world).project(camera);
		},
		resize(width, height) {
			renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
			renderer.setSize(width, height, false);
			camera.aspect = width / Math.max(1, height);
			camera.updateProjectionMatrix();
		},
		sync(sim, dt, mode) {
			for (const fx of sim.fx) burst(fx);
			sim.fx.length = 0;

			placeCraft(playerShip, sim.player);
			playerShip.group.visible = sim.player.alive || mode === "dead";
			const thrust = sim.player.alive ? 0.55 + sim.throttle * 1.8 : 0;
			playerShip.engine.scale.set(1, 1, 0.45 + thrust);
			(playerShip.engine.material as THREE.MeshStandardMaterial).emissiveIntensity =
				0.45 + thrust * 1.5;
			playerShip.lamp.intensity = sim.player.alive ? 0.25 + thrust : 0;
			sim.enemies.forEach((foe, index) => {
				const ship = foeShips[index];
				if (!ship) return;
				ship.group.visible = foe.alive;
				placeCraft(ship, foe);
				if (foe.alive) {
					ship.engine.scale.set(1, 1, 1.1);
					(ship.engine.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.3;
					ship.lamp.intensity = 0.55;
				}
			});

			writeRocks(sim.rocks);
			writeBolts(sim.bolts, playerBolts, "player");
			writeBolts(sim.bolts, foeBolts, "enemy");
			tickParticles(dt);
			tickRings(dt);

			if (mode === "ready") {
				chasing = false;
				orbit += dt * (still ? 0 : 0.18);
				camera.position.set(Math.sin(orbit) * 15, 4.2, Math.cos(orbit) * 15);
				camera.up.set(0, 1, 0);
				camera.lookAt(0, 0.2, 0);
				camera.fov = 68;
				camera.updateProjectionMatrix();
			} else {
				forward.set(0, 0, -1).applyQuaternion(sim.player.quat);
				up.set(0, 1, 0).applyQuaternion(sim.player.quat);
				right.set(1, 0, 0).applyQuaternion(sim.player.quat);
				const pull = 6.1 + Math.min(2.4, sim.player.vel.length() * 0.028);
				offset.set(0, 1.7, pull).applyQuaternion(sim.player.quat);
				const wantFov = sim.boosting ? 80 : 67;
				camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-6 * dt));
				camera.updateProjectionMatrix();
				look.copy(sim.player.pos).add(offset);
				if (mode === "dead") {
					look.addScaledVector(up, 1.2).addScaledVector(forward, -3.5);
				}
				if (!chasing || chase.distanceTo(look) > 28) {
					chase.copy(look);
					chasing = true;
				} else if (still) {
					chase.copy(look);
				} else {
					chase.lerp(look, 1 - Math.exp(-4.2 * dt));
				}
				camera.position.copy(chase);
				if (!still && sim.shake > 0.01) {
					const kick = sim.shake * 0.35;
					camera.position.addScaledVector(right, Math.sin(sim.time * 46) * kick);
					camera.position.addScaledVector(up, Math.cos(sim.time * 37) * kick * 0.7);
				}
				camera.quaternion.copy(sim.player.quat);
			}

			sky.position.copy(camera.position);
			stars.position.copy(camera.position);
			recycleDust();
		},
		render() {
			renderer.render(scene, camera);
		},
		dispose() {
			const geometries = new Set<THREE.BufferGeometry>();
			const materials = new Set<THREE.Material>();
			scene.traverse((obj) => {
				const mesh = obj as THREE.Mesh;
				if (mesh.geometry) geometries.add(mesh.geometry);
				const mats = Array.isArray(mesh.material)
					? mesh.material
					: mesh.material
						? [mesh.material]
						: [];
				for (const mat of mats) materials.add(mat);
			});
			for (const geometry of geometries) geometry.dispose();
			for (const material of materials) material.dispose();
			mote.dispose();
			renderer.dispose();
		},
	};
}

function skyMaterial() {
	return new THREE.ShaderMaterial({
		side: THREE.BackSide,
		depthWrite: false,
		fog: false,
		glslVersion: THREE.GLSL3,
		vertexShader: /* glsl */ `
			out vec3 vDir;
			void main() {
				vDir = position;
				gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
			}
		`,
		fragmentShader: /* glsl */ `
			in vec3 vDir;
			out vec4 fragColor;
			void main() {
				vec3 dir = normalize(vDir);
				float h = dir.y * 0.5 + 0.5;
				vec3 nadir = vec3(0.03, 0.035, 0.04);
				vec3 zenith = vec3(0.075, 0.105, 0.135);
				vec3 col = mix(nadir, zenith, smoothstep(0.05, 0.85, h));
				float band = exp(-pow((dir.y + 0.06) * 8.0, 2.0));
				float sun = smoothstep(-0.2, 0.85, dir.x * 0.65 + dir.z * 0.35);
				col += vec3(0.55, 0.64, 0.68) * band * 0.16;
				col += vec3(0.95, 0.78, 0.58) * band * sun * 0.2;
				fragColor = vec4(col, 1.0);
			}
		`,
	});
}

function makeStars(count: number) {
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const color = new THREE.Color();
	for (let i = 0; i < count; i++) {
		const dir = new THREE.Vector3(
			Math.random() * 2 - 1,
			Math.random() * 2 - 1,
			Math.random() * 2 - 1,
		);
		if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0);
		dir.normalize().multiplyScalar(760);
		positions[i * 3] = dir.x;
		positions[i * 3 + 1] = dir.y;
		positions[i * 3 + 2] = dir.z;
		if (Math.random() > 0.9) color.set("#e7c39a");
		else color.set("#d5e4ea");
		colors[i * 3] = color.r;
		colors[i * 3 + 1] = color.g;
		colors[i * 3 + 2] = color.b;
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
	const mat = new THREE.PointsMaterial({
		size: 1.5,
		sizeAttenuation: false,
		vertexColors: true,
		transparent: true,
		opacity: 0.85,
		depthWrite: false,
		fog: false,
	});
	return new THREE.Points(geo, mat);
}

function softDot() {
	const canvas = document.createElement("canvas");
	canvas.width = 32;
	canvas.height = 32;
	const ctx = canvas.getContext("2d");
	const tex = new THREE.CanvasTexture(canvas);
	if (!ctx) return tex;
	const grd = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
	grd.addColorStop(0, "rgba(255,255,255,1)");
	grd.addColorStop(0.4, "rgba(255,255,255,0.45)");
	grd.addColorStop(1, "rgba(255,255,255,0)");
	ctx.fillStyle = grd;
	ctx.fillRect(0, 0, 32, 32);
	tex.needsUpdate = true;
	return tex;
}

function makeDust(count: number, map: THREE.Texture) {
	const positions = new Float32Array(count * 3);
	for (let i = 0; i < count; i++) {
		positions[i * 3] = (Math.random() - 0.5) * 80;
		positions[i * 3 + 1] = (Math.random() - 0.5) * 50;
		positions[i * 3 + 2] = (Math.random() - 0.5) * 80;
	}
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	const mat = new THREE.PointsMaterial({
		color: 0xd5e0e4,
		size: 0.055,
		map,
		transparent: true,
		opacity: 0.55,
		depthWrite: false,
		alphaTest: 0.05,
	});
	const points = new THREE.Points(geo, mat);
	points.frustumCulled = false;
	return points;
}

function rockMaterial() {
	return new THREE.MeshStandardMaterial({
		color: 0xffffff,
		roughness: 0.94,
		metalness: 0.05,
		flatShading: true,
	});
}

function boltMaterial(color: number) {
	return new THREE.MeshBasicMaterial({ color });
}

function makeParticles(count: number, map: THREE.Texture) {
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
	const mat = new THREE.PointsMaterial({
		size: 0.22,
		map,
		vertexColors: true,
		transparent: true,
		depthWrite: false,
		alphaTest: 0.04,
		blending: THREE.AdditiveBlending,
	});
	const pool: Particle[] = Array.from({ length: count }, () => ({
		pos: new THREE.Vector3(),
		vel: new THREE.Vector3(),
		life: 0,
		max: 1,
		color: new THREE.Color(),
	}));
	return { points: new THREE.Points(geo, mat), pool };
}

function makeFighter(hullHex: number, engineHex: number, glassHex: number) {
	const group = new THREE.Group();
	const hullMat = new THREE.MeshStandardMaterial({
		color: hullHex,
		roughness: 0.42,
		metalness: 0.38,
		flatShading: true,
	});
	const darkMat = new THREE.MeshStandardMaterial({
		color: 0x1a242b,
		roughness: 0.55,
		metalness: 0.3,
		flatShading: true,
	});
	const engineMat = new THREE.MeshStandardMaterial({
		color: 0x071014,
		emissive: engineHex,
		emissiveIntensity: 1.2,
		roughness: 0.35,
		metalness: 0.1,
	});

	const noseGeo = new THREE.ConeGeometry(0.38, 2.15, 4);
	noseGeo.rotateX(-Math.PI / 2);
	noseGeo.rotateZ(Math.PI / 4);
	const hull = new THREE.Mesh(noseGeo, hullMat);
	group.add(hull);

	const wing = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.05, 0.72), hullMat);
	wing.position.set(0, 0, 0.28);
	group.add(wing);

	const strakeL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.35), darkMat);
	strakeL.position.set(-0.55, 0.02, -0.35);
	strakeL.rotation.y = 0.5;
	group.add(strakeL);
	const strakeR = strakeL.clone();
	strakeR.position.x = 0.55;
	strakeR.rotation.y = -0.5;
	group.add(strakeR);

	const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.42), hullMat);
	fin.position.set(0, 0.22, 0.62);
	group.add(fin);

	const glass = new THREE.Mesh(
		new THREE.SphereGeometry(0.2, 10, 8),
		new THREE.MeshStandardMaterial({
			color: glassHex,
			emissive: glassHex,
			emissiveIntensity: 0.35,
			roughness: 0.18,
			metalness: 0.05,
		}),
	);
	glass.scale.set(0.85, 0.62, 1.25);
	glass.position.set(0, 0.16, -0.22);
	group.add(glass);

	const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.42, 8), engineMat);
	engine.geometry.rotateX(Math.PI / 2);
	engine.position.set(0, 0, 1.02);
	group.add(engine);

	const lamp = new THREE.PointLight(engineHex, 0.6, 7, 2);
	lamp.position.set(0, 0, 1.3);
	group.add(lamp);

	group.scale.setScalar(0.78);
	return { group, hull, engine, lamp };
}
