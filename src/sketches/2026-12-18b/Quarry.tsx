import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Sfx } from "./audio";
import { Game, type Input, type Snapshot } from "./game";
import { AIR, D, SHELL, SITE_A, SITE_B, SMOKE, W, buildMesh, type MeshData } from "./world";
import "./quarry.css";

const KEYS: Record<string, string> = {
	KeyW: "w",
	KeyA: "a",
	KeyS: "s",
	KeyD: "d",
	KeyR: "r",
	KeyE: "e",
	KeyQ: "q",
	KeyC: "c",
	Space: "space",
	ShiftLeft: "shift",
	ShiftRight: "shift",
	ControlLeft: "ctrl",
	ControlRight: "ctrl",
	ArrowLeft: "arrowleft",
	ArrowRight: "arrowright",
	ArrowUp: "arrowup",
	ArrowDown: "arrowdown",
};

function writeGeom(geom: THREE.BufferGeometry, data: MeshData) {
	if (data.positions.length === 0) {
		geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3), 3));
		geom.setAttribute("color", new THREE.BufferAttribute(new Float32Array(3), 3));
		geom.setDrawRange(0, 0);
		return;
	}
	geom.setAttribute("position", new THREE.BufferAttribute(data.positions, 3));
	geom.setAttribute("color", new THREE.BufferAttribute(data.colors, 3));
	geom.setDrawRange(0, data.positions.length / 3);
	geom.computeBoundingSphere();
}

function Blocks({ game }: { game: Game }) {
	const solid = useMemo(() => new THREE.BufferGeometry(), []);
	const smoke = useMemo(() => new THREE.BufferGeometry(), []);
	useFrame(() => {
		if (game.world.dirty) {
			writeGeom(solid, buildMesh(game.world, false));
			game.world.dirty = false;
		}
		if (game.world.smokeDirty) {
			writeGeom(smoke, buildMesh(game.world, true));
			game.world.smokeDirty = false;
		}
	});
	return (
		<>
			<mesh geometry={solid}>
				<meshBasicMaterial vertexColors />
			</mesh>
			<mesh geometry={smoke}>
				<meshBasicMaterial vertexColors transparent opacity={0.4} depthWrite={false} />
			</mesh>
		</>
	);
}

function makeFighter(color: number) {
	const group = new THREE.Group();
	const mat = (hex: number) => new THREE.MeshBasicMaterial({ color: hex });
	const add = (w: number, h: number, d: number, hex: number, x: number, y: number, z: number) => {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(hex));
		mesh.position.set(x, y, z);
		group.add(mesh);
		return mesh;
	};
	const legGeo = new THREE.BoxGeometry(0.2, 0.64, 0.22);
	legGeo.translate(0, -0.32, 0);
	const legL = new THREE.Mesh(legGeo, mat(0x2a2e34));
	const legR = new THREE.Mesh(legGeo.clone(), mat(0x2a2e34));
	legL.position.set(-0.12, 0.64, 0);
	legR.position.set(0.12, 0.64, 0);
	group.add(legL, legR);
	add(0.56, 0.68, 0.3, color, 0, 1.02, 0);
	add(0.32, 0.32, 0.32, 0xf0d3bc, 0, 1.56, 0);
	add(0.14, 0.46, 0.14, color, 0.36, 1.02, 0.02);
	add(0.08, 0.08, 0.52, 0x1b1d21, 0.36, 0.9, 0.28);
	return { group, legL, legR };
}

function Fighters({ game }: { game: Game }) {
	const pack = useMemo(
		() => [
			makeFighter(0x2f9a78),
			makeFighter(0x3d7ea6),
			makeFighter(0xc45a32),
			makeFighter(0xd08a3c),
			makeFighter(0x8d3b32),
		],
		[],
	);
	const fall = useRef([0, 0, 0, 0, 0]);
	useFrame(({ clock }, dt) => {
		pack.forEach((entry, index) => {
			const bot = game.bots[index];
			if (!bot) return;
			if (!bot.alive) fall.current[index] = Math.min(1.2, (fall.current[index] ?? 0) + dt * 2.6);
			else fall.current[index] = 0;
			entry.group.position.set(bot.x, bot.y - (fall.current[index] ?? 0) * 0.35, bot.z);
			entry.group.rotation.set(fall.current[index] ?? 0, bot.yaw, 0);
			const marching = bot.alive && !bot.see && bot.pathI < bot.path.length;
			const swing = marching ? Math.sin(clock.elapsedTime * 8 + index) * 0.5 : 0;
			entry.legL.rotation.x = swing;
			entry.legR.rotation.x = -swing;
		});
	});
	return (
		<>
			{pack.map((entry, index) => (
				<primitive key={index} object={entry.group} />
			))}
		</>
	);
}

function makeGun() {
	const group = new THREE.Group();
	const add = (w: number, h: number, d: number, color: number, x: number, y: number, z: number) => {
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(w, h, d),
			new THREE.MeshBasicMaterial({ color, fog: false }),
		);
		mesh.position.set(x, y, z);
		group.add(mesh);
		return mesh;
	};
	add(0.07, 0.09, 0.36, 0x2b3036, 0, 0, -0.2);
	add(0.034, 0.034, 0.3, 0x17191c, 0, 0.02, -0.48);
	add(0.046, 0.15, 0.06, 0x23262b, 0, -0.1, -0.14);
	add(0.066, 0.08, 0.18, 0xc6a15c, 0, -0.01, 0.04);
	add(0.02, 0.05, 0.06, 0x3c4148, 0, 0.075, -0.16);
	const flash = add(0.07, 0.07, 0.07, 0xffe2ae, 0, 0.02, -0.68);
	flash.visible = false;
	group.userData.flash = flash;
	return group;
}

function Rig({ game }: { game: Game }) {
	const gun = useMemo(() => makeGun(), []);
	const look = useMemo(() => new THREE.Vector3(), []);
	const offset = useMemo(() => new THREE.Vector3(), []);
	useFrame(({ camera, clock }) => {
		if (!game.started) {
			const t = clock.elapsedTime;
			camera.position.set(20.5 + Math.sin(t * 0.13) * 1.8, 7.4, 1.5);
			camera.lookAt(20.5, 1.5, 16);
			gun.visible = false;
			return;
		}
		const p = game.player;
		const bob = Math.sin(p.bob * 2) * (p.grounded ? 0.02 : 0);
		const shake = game.hurt * 0.035;
		const eyeY = p.y + p.eye + bob;
		camera.position.set(
			p.x + (Math.random() - 0.5) * shake,
			eyeY + (Math.random() - 0.5) * shake,
			p.z + (Math.random() - 0.5) * shake,
		);
		const cp = Math.cos(p.pitch);
		look.set(
			camera.position.x + Math.sin(p.yaw) * cp,
			camera.position.y + Math.sin(p.pitch),
			camera.position.z + Math.cos(p.yaw) * cp,
		);
		camera.up.set(0, 1, 0);
		camera.lookAt(look);
		gun.visible = p.alive && game.phase !== "freeze";
		gun.position.copy(camera.position);
		gun.quaternion.copy(camera.quaternion);
		offset.set(0.2, -0.18 + bob * 0.4, -0.26 + game.gunKick);
		offset.applyQuaternion(gun.quaternion);
		gun.position.add(offset);
		(gun.userData.flash as THREE.Mesh).visible = game.flash > 0;
	});
	return <primitive object={gun} />;
}

function Debris({ game }: { game: Game }) {
	const ref = useRef<THREE.InstancedMesh>(null);
	const dummy = useMemo(() => new THREE.Object3D(), []);
	const color = useMemo(() => new THREE.Color(), []);
	useFrame(() => {
		const mesh = ref.current;
		if (!mesh) return;
		const parts = game.particles;
		mesh.count = parts.length;
		for (let i = 0; i < parts.length; i++) {
			const p = parts[i]!;
			dummy.position.set(p.x, p.y, p.z);
			dummy.scale.setScalar(0.08 + (p.life / p.max) * 0.12);
			dummy.rotation.set(p.life * 4, p.life * 2, 0);
			dummy.updateMatrix();
			mesh.setMatrixAt(i, dummy.matrix);
			color.setHex(p.color);
			mesh.setColorAt(i, color);
		}
		mesh.instanceMatrix.needsUpdate = true;
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
	});
	return (
		<instancedMesh ref={ref} args={[undefined, undefined, 160]} frustumCulled={false}>
			<boxGeometry args={[1, 1, 1]} />
			<meshBasicMaterial />
		</instancedMesh>
	);
}

function Tracers({ game }: { game: Game }) {
	const geom = useMemo(() => {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(24 * 6), 3));
		return geometry;
	}, []);
	useFrame(() => {
		const attr = geom.getAttribute("position") as THREE.BufferAttribute;
		const arr = attr.array as Float32Array;
		let n = 0;
		for (const tracer of game.tracers) {
			arr[n++] = tracer.x0;
			arr[n++] = tracer.y0;
			arr[n++] = tracer.z0;
			arr[n++] = tracer.x1;
			arr[n++] = tracer.y1;
			arr[n++] = tracer.z1;
		}
		attr.needsUpdate = true;
		geom.setDrawRange(0, n / 3);
	});
	return (
		<lineSegments geometry={geom} frustumCulled={false}>
			<lineBasicMaterial color="#f7f4ee" />
		</lineSegments>
	);
}

function Aim({ game }: { game: Game }) {
	const ref = useRef<THREE.LineSegments>(null);
	const geom = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)), []);
	useFrame(() => {
		const line = ref.current;
		if (!line) return;
		const aim = game.aim;
		line.visible = !!aim && game.started && game.phase !== "freeze";
		if (!aim) return;
		line.position.set(aim.x + 0.5, aim.y + 0.5, aim.z + 0.5);
	});
	return (
		<lineSegments ref={ref} geometry={geom} frustumCulled={false}>
			<lineBasicMaterial color="#f4f1ea" />
		</lineSegments>
	);
}

function Charge({ game }: { game: Game }) {
	const body = useRef<THREE.Mesh>(null);
	const lamp = useRef<THREE.Mesh>(null);
	useFrame(({ clock }) => {
		const spike = game.spike;
		if (!body.current || !lamp.current) return;
		body.current.visible = !!spike;
		lamp.current.visible = !!spike;
		if (!spike) return;
		body.current.position.set(spike.x, 1.2, spike.z);
		lamp.current.position.set(spike.x, 1.42, spike.z);
		const on = Math.sin(clock.elapsedTime * (spike.time < 7 ? 24 : 8)) > 0;
		(lamp.current.material as THREE.MeshBasicMaterial).color.set(on ? "#ffe0b5" : "#5c2c24");
	});
	return (
		<>
			<mesh ref={body} visible={false}>
				<boxGeometry args={[0.46, 0.26, 0.46]} />
				<meshBasicMaterial color="#241e1c" />
			</mesh>
			<mesh ref={lamp} visible={false}>
				<boxGeometry args={[0.16, 0.12, 0.16]} />
				<meshBasicMaterial color="#ffe0b5" />
			</mesh>
		</>
	);
}

function Posts() {
	return (
		<>
			<mesh position={[3.5, 1.85, 20.5]}>
				<boxGeometry args={[0.16, 1.7, 0.16]} />
				<meshBasicMaterial color="#2f9a78" />
			</mesh>
			<mesh position={[36.5, 1.85, 20.5]}>
				<boxGeometry args={[0.16, 1.7, 0.16]} />
				<meshBasicMaterial color="#e09a45" />
			</mesh>
		</>
	);
}

function Stage({ game, input }: { game: Game; input: Input }) {
	useFrame((_, dt) => {
		game.update(dt, input);
	}, -10);
	return (
		<>
			<color attach="background" args={["#b7c9d6"]} />
			<fog attach="fog" args={["#b7c9d6", 22, 58]} />
			<mesh rotation={[-Math.PI / 2, 0, 0]} position={[20, 0, 15]}>
				<planeGeometry args={[90, 80]} />
				<meshBasicMaterial color="#9aabba" />
			</mesh>
			<Blocks game={game} />
			<Posts />
			<Fighters game={game} />
			<Charge game={game} />
			<Debris game={game} />
			<Tracers game={game} />
			<Aim game={game} />
			<Rig game={game} />
		</>
	);
}

function clock(seconds: number) {
	const safe = Math.max(0, Math.ceil(seconds));
	return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
}

function paintMap(game: Game) {
	const canvas = document.createElement("canvas");
	canvas.width = W * 4;
	canvas.height = D * 4;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;
	for (let z = 0; z < D; z++) {
		for (let x = 0; x < W; x++) {
			const floor = game.world.get(x, 0, z);
			let color = floor === SITE_A ? "#2f9a78" : floor === SITE_B ? "#e09a45" : "#aeb6c0";
			if (game.world.get(x, 1, z) === SHELL) color = "#3e4654";
			else {
				let wall = false;
				let smoke = false;
				for (let y = 1; y <= 3; y++) {
					const type = game.world.get(x, y, z);
					if (type === SMOKE) smoke = true;
					else if (type !== AIR) wall = true;
				}
				if (smoke) color = "#dfe4ea";
				else if (wall) color = "#5e675f";
			}
			ctx.fillStyle = color;
			ctx.fillRect(x * 4, (D - 1 - z) * 4, 4, 4);
		}
	}
	return canvas;
}

function Minimap({ game }: { game: Game }) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const canvas = ref.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx) return;
		let rev = -1;
		let image: HTMLCanvasElement | null = null;
		let frame = 0;
		const draw = () => {
			frame = requestAnimationFrame(draw);
			if (game.world.rev !== rev) {
				rev = game.world.rev;
				image = paintMap(game);
			}
			if (!image) return;
			ctx.imageSmoothingEnabled = false;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
			ctx.drawImage(image, 0, 0);
			if (game.spike) {
				ctx.fillStyle = "#101a1b";
				ctx.fillRect(game.spike.x * 4 - 2, (D - game.spike.z) * 4 - 2, 5, 5);
			}
			for (const bot of game.bots) {
				if (bot.ally) {
					if (!bot.alive) continue;
					ctx.fillStyle = "#1f8f72";
					ctx.fillRect(bot.x * 4 - 2, (D - bot.z) * 4 - 2, 4, 4);
					continue;
				}
				if (bot.spot <= 0) continue;
				ctx.globalAlpha = Math.min(1, bot.spot);
				ctx.fillStyle = "#c4472f";
				ctx.fillRect(bot.markX * 4 - 2, (D - bot.markZ) * 4 - 2, 4, 4);
				ctx.globalAlpha = 1;
			}
			ctx.save();
			ctx.translate(game.player.x * 4, (D - game.player.z) * 4);
			ctx.rotate(game.player.yaw);
			ctx.fillStyle = "#f8f9f9";
			ctx.strokeStyle = "#101a1b";
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.moveTo(0, -5);
			ctx.lineTo(3.2, 4);
			ctx.lineTo(-3.2, 4);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
			ctx.restore();
		};
		frame = requestAnimationFrame(draw);
		return () => cancelAnimationFrame(frame);
	}, [game]);
	return (
		<div className="quarry-map">
			<canvas ref={ref} width={W * 4} height={D * 4} />
		</div>
	);
}

function Hud({ snap, game, onPlay }: { snap: Snapshot; game: Game; onPlay: () => void }) {
	const gap = 6 + snap.bloom * 9;
	const channel = snap.plant > 0 ? snap.plant / 3 : snap.defuse > 0 ? snap.defuse / 5 : 0;
	const clockClass = snap.spike !== null ? "charge" : snap.role === "atk" ? "atk" : "def";
	return (
		<>
			<div
				className="quarry-vignette"
				style={{
					["--hurt" as string]: String(Math.min(0.85, snap.hurt * 1.4 + (snap.hp < 35 ? 0.22 : 0))),
				}}
			/>
			{snap.inSmoke && snap.playing ? <div className="quarry-smoke" /> : null}
			<div className="quarry-hud">
				{snap.playing ? (
					<>
						<div className="quarry-top">
							<div className="quarry-score">
								<b>{snap.scoreYou}</b>
								<span>you</span>
								<b>{snap.scoreThem}</b>
								<span>them</span>
							</div>
							<div className="quarry-role">
								Round {snap.round} · <i>{snap.role === "atk" ? "Attack" : "Defend"}</i>
							</div>
						</div>
						<div className={`quarry-clock ${clockClass}`}>
							<b>{clock(snap.time)}</b>
							<span>
								{snap.spike !== null
									? `Charge ${snap.site ?? ""}`
									: snap.role === "atk"
										? "Attack"
										: "Defend"}
							</span>
						</div>
						<Minimap game={game} />
						<ul className="quarry-feed">
							{snap.feed.map((line, index) => (
								<li key={`${line.text}-${index}`} style={{ opacity: Math.min(1, line.life) }}>
									{line.text}
								</li>
							))}
						</ul>
						<div className="quarry-health">
							<div className="quarry-pips">
								{Array.from({ length: 10 }, (_, index) => (
									<i key={index} className={index < Math.ceil(snap.hp / 10) ? "on" : ""} />
								))}
							</div>
							<em>{snap.alive ? `${snap.hp} health` : "Down"}</em>
						</div>
						<div className="quarry-kit">
							<span className={snap.wall > 0 ? "wait" : ""}>
								Q Wall{snap.wall > 0 ? ` ${Math.ceil(snap.wall)}` : ""}
							</span>
							<span className={snap.smoke > 0 ? "wait" : ""}>
								C Smoke{snap.smoke > 0 ? ` ${Math.ceil(snap.smoke)}` : ""}
							</span>
						</div>
						<div className="quarry-ammo">
							<b>{snap.reloading ? "…" : snap.ammo}</b>
							<span>{snap.reserve} left</span>
						</div>
						<div className="quarry-prompt">
							{channel > 0 ? (
								<div className="quarry-channel">
									<i style={{ width: `${channel * 100}%` }} />
								</div>
							) : snap.prompt ? (
								<p>{snap.prompt}</p>
							) : !snap.locked ? (
								<p>Click to capture the mouse</p>
							) : null}
						</div>
						{snap.phase === "freeze" || snap.phase === "end" ? (
							<div className="quarry-banner">
								<strong>{snap.phase === "end" ? snap.message : snap.banner}</strong>
								<em>{snap.phase === "end" ? snap.sub : snap.detail}</em>
							</div>
						) : null}
						{snap.alive && snap.phase === "live" ? (
							<div className="quarry-cross" style={{ ["--gap" as string]: `${gap}px` }}>
								<i style={{ top: -gap - 8 }} />
								<i style={{ top: gap }} />
								<i style={{ left: -gap - 8 }} />
								<i style={{ left: gap }} />
							</div>
						) : null}
						<div className={`quarry-mark${snap.hit > 0 ? "on" : ""}${snap.head ? "head" : ""}`}>
							<i />
							<i />
						</div>
					</>
				) : null}
			</div>
			{!snap.playing ? (
				<button type="button" className="quarry-card" onClick={onPlay}>
					{snap.hadLock ? (
						<>
							<h2>Paused</h2>
							<p>Click to get back in. The round waits while the mouse is free.</p>
							<strong>Resume</strong>
						</>
					) : (
						<>
							<h2>Quarry</h2>
							<p>
								A block site. Cover breaks when you shoot it. Flint and Clay fight on your side.
							</p>
							<ul>
								<li>WASD move · mouse aim · click shoot</li>
								<li>Shift walk · Space jump · Ctrl crouch</li>
								<li>R reload · E plant or defuse</li>
								<li>Q short wall · C smoke</li>
							</ul>
							<strong>Click to play</strong>
						</>
					)}
				</button>
			) : null}
		</>
	);
}

export default function Quarry() {
	const sfx = useRef<Sfx | null>(null);
	const gameRef = useRef<Game | null>(null);
	const input = useRef<Input>({ keys: new Set(), dx: 0, dy: 0, shoot: false, locked: false });
	const canvas = useRef<HTMLCanvasElement | null>(null);
	if (!sfx.current) sfx.current = new Sfx();
	if (!gameRef.current) gameRef.current = new Game(sfx.current);
	const game = gameRef.current;
	const [snap, setSnap] = useState(() => game.snapshot(false));

	useEffect(() => {
		const board = input.current;
		const onKey = (event: KeyboardEvent, down: boolean) => {
			const key = KEYS[event.code];
			if (!key) return;
			event.preventDefault();
			if (down) board.keys.add(key);
			else board.keys.delete(key);
		};
		const down = (event: KeyboardEvent) => onKey(event, true);
		const up = (event: KeyboardEvent) => onKey(event, false);
		const mouseDown = (event: MouseEvent) => {
			if (event.button !== 0) return;
			if (document.pointerLockElement === canvas.current || game.keyboard) board.shoot = true;
		};
		const mouseUp = () => {
			board.shoot = false;
		};
		const move = (event: MouseEvent) => {
			if (document.pointerLockElement !== canvas.current) return;
			board.dx += event.movementX;
			board.dy += event.movementY;
		};
		const lock = () => {
			board.locked = document.pointerLockElement === canvas.current;
			if (board.locked) game.started = true;
			else board.shoot = false;
			setSnap(game.snapshot(board.locked));
		};
		const blur = () => {
			board.keys.clear();
			board.shoot = false;
		};
		window.addEventListener("keydown", down);
		window.addEventListener("keyup", up);
		window.addEventListener("mousedown", mouseDown);
		window.addEventListener("mouseup", mouseUp);
		window.addEventListener("mousemove", move);
		window.addEventListener("blur", blur);
		document.addEventListener("pointerlockchange", lock);
		const timer = window.setInterval(() => setSnap(game.snapshot(board.locked)), 80);
		return () => {
			window.removeEventListener("keydown", down);
			window.removeEventListener("keyup", up);
			window.removeEventListener("mousedown", mouseDown);
			window.removeEventListener("mouseup", mouseUp);
			window.removeEventListener("mousemove", move);
			window.removeEventListener("blur", blur);
			document.removeEventListener("pointerlockchange", lock);
			window.clearInterval(timer);
		};
	}, [game]);

	const play = () => {
		sfx.current?.unlock();
		const node = canvas.current;
		if (!node) return;
		try {
			node.requestPointerLock();
		} catch {
			/* some browsers throw instead of rejecting the pointer-lock promise */
		}
		window.setTimeout(() => {
			if (document.pointerLockElement === node) return;
			game.started = true;
			game.keyboard = true;
			setSnap(game.snapshot(input.current.locked));
		}, 280);
	};

	return (
		<div className="quarry" onContextMenu={(event) => event.preventDefault()}>
			<Canvas
				camera={{ fov: 74, near: 0.08, far: 90, position: [20.5, 7.4, 1.5] }}
				dpr={[1, 1.5]}
				gl={{ antialias: true, alpha: false }}
				onCreated={({ gl }) => {
					canvas.current = gl.domElement;
				}}
				onContextMenu={(event) => event.preventDefault()}
			>
				<Stage game={game} input={input.current} />
			</Canvas>
			<Hud snap={snap} game={game} onPlay={play} />
		</div>
	);
}
