import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { createMixer, type Mixer } from "./audio";
import {
	ENEMY_COUNT,
	FIELD,
	aimingAtEnemy,
	boltIncoming,
	coast,
	createSim,
	step,
	type Input,
	type Sim,
} from "./sim";
import { createView, type View } from "./view";
import "./jink.css";

type Phase = "ready" | "fly" | "paused" | "dead";

type Card = { score: number; kills: number };

const HELD = new Set([
	"Space",
	"KeyC",
	"KeyW",
	"KeyA",
	"KeyS",
	"KeyD",
	"KeyQ",
	"KeyE",
	"ShiftLeft",
	"ShiftRight",
	"ControlLeft",
	"ControlRight",
	"KeyF",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
]);

const CONTROLS: Array<[string, string]> = [
	["Mouse", "Aim"],
	["W A S D", "Thrust"],
	["Space / C", "Rise / drop"],
	["Q / E", "Roll"],
	["Shift", "Boost"],
	["Click", "Fire"],
	["Esc", "Pause"],
	["M", "Mute"],
];

function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(max, value));
}

function stickAxis(value: number) {
	if (Math.abs(value) < 0.08) return 0;
	return clamp(value, -1, 1);
}

export default function Jink() {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const crossRef = useRef<HTMLDivElement>(null);
	const driftRef = useRef<HTMLDivElement>(null);
	const scoreRef = useRef<HTMLSpanElement>(null);
	const streakRef = useRef<HTMLElement>(null);
	const speedRef = useRef<HTMLElement>(null);
	const hullRef = useRef<HTMLSpanElement>(null);
	const hullNumRef = useRef<HTMLElement>(null);
	const edgeRef = useRef<HTMLParagraphElement>(null);
	const hurtRef = useRef<HTMLDivElement>(null);
	const radarRef = useRef<HTMLCanvasElement>(null);
	const chevrons = useRef<Array<HTMLSpanElement | null>>([]);

	const simRef = useRef<Sim | null>(null);
	const phaseRef = useRef<Phase>("ready");
	const mixerRef = useRef<Mixer | null>(null);
	const toggleRef = useRef<() => void>(() => {});
	const keys = useRef(new Set<string>());
	const look = useRef({ x: 0, y: 0 });
	const stick = useRef({ x: 0, y: 0 });
	const stickLive = useRef(false);
	const fire = useRef(false);
	const locked = useRef(false);

	const [phase, setPhase] = useState<Phase>("ready");
	const [muted, setMuted] = useState(false);
	const [card, setCard] = useState<Card>({ score: 0, kills: 0 });
	const [fault, setFault] = useState<string | null>(null);

	if (!simRef.current) simRef.current = createSim();
	if (!mixerRef.current) mixerRef.current = createMixer();

	function rememberCard() {
		const sim = simRef.current;
		if (!sim) return;
		setCard({ score: sim.score, kills: sim.kills });
	}

	function setPhaseNow(next: Phase) {
		phaseRef.current = next;
		if (next !== "fly") {
			keys.current.clear();
			fire.current = false;
			rememberCard();
		}
		setPhase(next);
	}

	function toggleMute() {
		setMuted((current) => {
			const next = !current;
			mixerRef.current?.setMuted(next);
			return next;
		});
	}
	toggleRef.current = toggleMute;

	function launch(reset: boolean) {
		mixerRef.current?.arm();
		if (reset) simRef.current = createSim();
		keys.current.clear();
		look.current.x = 0;
		look.current.y = 0;
		stick.current.x = 0;
		stick.current.y = 0;
		stickLive.current = false;
		fire.current = false;
		phaseRef.current = "fly";
		setPhase("fly");
		const canvas = canvasRef.current;
		canvas?.focus();
		const pending = canvas?.requestPointerLock();
		void pending?.catch(() => {});
	}

	useEffect(() => {
		const canvas = canvasRef.current;
		const root = rootRef.current;
		const sim = simRef.current;
		if (!canvas || !root || !sim) return;

		const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		let view: View;
		try {
			view = createView(canvas, still);
		} catch (error) {
			console.error(error);
			setFault("This sketch needs WebGL.");
			return;
		}

		const radar = radarRef.current;
		const radarCtx = radar?.getContext("2d") ?? null;
		const fwd = new THREE.Vector3();
		const right = new THREE.Vector3();
		const slip = new THREE.Vector3();
		const marker = new THREE.Vector3();
		const ndc = new THREE.Vector3();
		const camFwd = new THREE.Vector3();
		const local = new THREE.Vector3();
		const inv = new THREE.Quaternion();
		const blip = new THREE.Vector3();

		function resize() {
			view.resize(root.clientWidth, root.clientHeight);
		}
		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(root);

		const lookRate = { yaw: 0, pitch: 0, roll: 0 };

		function readInput(dt: number): Input {
			const mouse = locked.current;
			const steer = !mouse && stickLive.current;
			let wantYaw = 0;
			let wantPitch = 0;
			if (mouse) {
				wantYaw = -clamp(look.current.x, -48, 48) * 0.12;
				wantPitch = -clamp(look.current.y, -40, 40) * 0.095;
			} else if (steer) {
				wantYaw = -stickAxis(stick.current.x) * 1.35;
				wantPitch = -stickAxis(stick.current.y) * 1.05;
			}
			if (keys.current.has("ArrowLeft")) wantYaw -= 1.15;
			if (keys.current.has("ArrowRight")) wantYaw += 1.15;
			if (keys.current.has("ArrowUp")) wantPitch -= 0.95;
			if (keys.current.has("ArrowDown")) wantPitch += 0.95;
			look.current.x = 0;
			look.current.y = 0;
			const wantRoll =
				((keys.current.has("KeyQ") ? 1 : 0) - (keys.current.has("KeyE") ? 1 : 0)) * 2.15;
			const follow = 1 - Math.exp(-9 * dt);
			lookRate.yaw += (wantYaw - lookRate.yaw) * follow;
			lookRate.pitch += (wantPitch - lookRate.pitch) * follow;
			lookRate.roll += (wantRoll - lookRate.roll) * follow;
			return {
				forward: (keys.current.has("KeyW") ? 1 : 0) - (keys.current.has("KeyS") ? 1 : 0),
				strafe: (keys.current.has("KeyD") ? 1 : 0) - (keys.current.has("KeyA") ? 1 : 0),
				lift:
					(keys.current.has("Space") ? 1 : 0) -
					(keys.current.has("KeyC") || keys.current.has("ControlLeft") ? 1 : 0),
				yaw: lookRate.yaw * dt,
				pitch: lookRate.pitch * dt,
				roll: lookRate.roll * dt,
				boost: keys.current.has("ShiftLeft") || keys.current.has("ShiftRight"),
				fire: fire.current || keys.current.has("KeyF"),
			};
		}

		function playHeard(state: Sim) {
			const mixer = mixerRef.current;
			if (!mixer) return;
			if (state.heard.shot) mixer.play("shot");
			if (state.heard.foe) mixer.play("foe");
			if (state.heard.hit) mixer.play("hit");
			if (state.heard.hurt) mixer.play("hurt");
			if (state.heard.boom) mixer.play("boom");
		}

		function paint(state: Sim) {
			const mode = phaseRef.current;
			root.dataset.phase = mode;
			root.dataset.stick = mode === "fly" && !locked.current ? "true" : "false";
			const hp = Math.max(0, state.player.hp);
			if (hullRef.current) hullRef.current.style.width = `${hp}%`;
			hullRef.current?.parentElement?.parentElement?.classList.toggle("is-low", hp < 36 && hp > 0);
			if (hullNumRef.current) hullNumRef.current.textContent = String(Math.ceil(hp));
			if (scoreRef.current) scoreRef.current.textContent = state.score.toLocaleString("en-AU");
			if (streakRef.current)
				streakRef.current.textContent = state.streak > 1 ? `×${state.streak}` : "";
			if (speedRef.current) {
				speedRef.current.textContent = String(Math.round(state.player.vel.length()));
				speedRef.current.parentElement?.classList.toggle("is-boost", state.boosting);
			}
			if (edgeRef.current) edgeRef.current.hidden = state.player.pos.length() < FIELD * 0.84;
			if (hurtRef.current) {
				const punch = state.player.flash * 4.2 + (hp > 0 && hp < 36 ? 0.28 : 0);
				hurtRef.current.style.opacity = String(Math.min(0.9, punch));
			}
			crossRef.current?.classList.toggle("is-hot", aimingAtEnemy(state));
			crossRef.current?.classList.toggle("is-in", boltIncoming(state));

			const rect = root.getBoundingClientRect();
			fwd.set(0, 0, -1).applyQuaternion(state.player.quat);
			const along = state.player.vel.dot(fwd);
			slip.copy(state.player.vel).addScaledVector(fwd, -along);
			marker.copy(state.player.pos).addScaledVector(fwd, 18).addScaledVector(slip, 0.3);
			view.project(marker, ndc);
			view.camera.getWorldDirection(camFwd);
			const driftFront = camFwd.dot(local.copy(marker).sub(view.camera.position)) > 0.2;
			if (driftRef.current) {
				if (!driftFront || state.player.vel.length() < 3 || mode === "ready") {
					driftRef.current.style.opacity = "0";
				} else {
					const x = clamp((ndc.x * 0.5 + 0.5) * rect.width, 16, rect.width - 16);
					const y = clamp((-ndc.y * 0.5 + 0.5) * rect.height, 16, rect.height - 16);
					driftRef.current.style.opacity = "1";
					driftRef.current.style.transform = `translate(${x}px, ${y}px) rotate(45deg)`;
				}
			}

			inv.copy(view.camera.quaternion).invert();
			state.enemies.forEach((foe, index) => {
				const el = chevrons.current[index];
				if (!el) return;
				if (!foe.alive || mode === "ready") {
					el.style.opacity = "0";
					return;
				}
				local.copy(foe.pos).sub(view.camera.position).applyQuaternion(inv);
				const behind = local.z > 0;
				let sx = local.x;
				let sy = local.y;
				if (behind) {
					sx = -sx;
					sy = -sy;
				}
				view.project(foe.pos, ndc);
				const onScreen = !behind && Math.abs(ndc.x) < 0.86 && Math.abs(ndc.y) < 0.8;
				if (onScreen || (Math.abs(sx) < 0.001 && Math.abs(sy) < 0.001)) {
					el.style.opacity = "0";
					return;
				}
				const reach = Math.max(Math.abs(sx), Math.abs(sy), 0.001);
				sx /= reach;
				sy /= reach;
				const x = clamp(sx, -1, 1) * 0.9;
				const y = clamp(sy, -1, 1) * 0.84;
				const px = (x * 0.5 + 0.5) * rect.width;
				const py = (-y * 0.5 + 0.5) * rect.height;
				el.style.opacity = "1";
				el.style.transform = `translate(${px}px, ${py}px) rotate(${Math.atan2(x, -y)}rad)`;
			});

			if (!radar || !radarCtx) return;
			const size = radar.width;
			radarCtx.clearRect(0, 0, size, size);
			radarCtx.strokeStyle = "rgba(215, 226, 230, 0.45)";
			radarCtx.lineWidth = 1;
			radarCtx.beginPath();
			radarCtx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
			radarCtx.stroke();
			radarCtx.beginPath();
			radarCtx.arc(size / 2, size / 2, (size / 2 - 2) * 0.5, 0, Math.PI * 2);
			radarCtx.stroke();
			right.set(1, 0, 0).applyQuaternion(state.player.quat);
			fwd.set(0, 0, -1).applyQuaternion(state.player.quat);
			const range = 86;
			const scale = (size / 2 - 12) / range;
			const mark = (pos: THREE.Vector3, radius: number, fill: string) => {
				blip.subVectors(pos, state.player.pos);
				let x = blip.dot(right) * scale;
				let y = blip.dot(fwd) * scale;
				const mag = Math.hypot(x, y);
				const max = size / 2 - 12;
				if (mag > max) {
					x *= max / mag;
					y *= max / mag;
				}
				radarCtx.beginPath();
				radarCtx.fillStyle = fill;
				radarCtx.arc(size / 2 + x, size / 2 - y, radius, 0, Math.PI * 2);
				radarCtx.fill();
			};
			for (const rock of state.rocks) {
				if (!rock.alive) continue;
				if (rock.pos.distanceTo(state.player.pos) > range + rock.radius) continue;
				mark(rock.pos, rock.radius > 7 ? 3.2 : 1.6, "rgba(215, 206, 190, 0.8)");
			}
			for (const foe of state.enemies) {
				if (!foe.alive) continue;
				mark(foe.pos, 3.4, "#ffb15a");
			}
			radarCtx.fillStyle = "#e7eef0";
			radarCtx.fillRect(size / 2 - 1, size / 2 - 5, 2, 10);
			radarCtx.fillRect(size / 2 - 4, size / 2 - 1, 8, 2);
		}

		function onKeyDown(event: KeyboardEvent) {
			if (event.code === "KeyM" && !event.repeat) {
				toggleRef.current();
				return;
			}
			if (phaseRef.current !== "fly") return;
			if (HELD.has(event.code)) event.preventDefault();
			keys.current.add(event.code);
		}
		function onKeyUp(event: KeyboardEvent) {
			if (phaseRef.current === "fly" && HELD.has(event.code)) event.preventDefault();
			keys.current.delete(event.code);
		}
		function onMouseMove(event: MouseEvent) {
			if (document.pointerLockElement === canvas) {
				look.current.x += event.movementX;
				look.current.y += event.movementY;
				locked.current = true;
				return;
			}
			stickLive.current = true;
			const rect = canvas.getBoundingClientRect();
			stick.current.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
			stick.current.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
		}
		function onMouseDown(event: MouseEvent) {
			if (event.button !== 0) return;
			if (phaseRef.current === "fly") fire.current = true;
		}
		function onMouseUp(event: MouseEvent) {
			if (event.button === 0) fire.current = false;
		}
		function onLock() {
			locked.current = document.pointerLockElement === canvas;
			if (!locked.current && phaseRef.current === "fly") setPhaseNow("paused");
		}
		function onLeave() {
			stick.current.x = 0;
			stick.current.y = 0;
		}
		function onBlur() {
			keys.current.clear();
			fire.current = false;
		}
		function onContext(event: Event) {
			event.preventDefault();
		}

		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("mouseup", onMouseUp);
		window.addEventListener("blur", onBlur);
		document.addEventListener("pointerlockchange", onLock);
		canvas.addEventListener("mousemove", onMouseMove);
		canvas.addEventListener("mousedown", onMouseDown);
		canvas.addEventListener("mouseleave", onLeave);
		canvas.addEventListener("contextmenu", onContext);

		let last = performance.now();
		let frameId = 0;
		const frame = (now: number) => {
			frameId = requestAnimationFrame(frame);
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const state = simRef.current;
			if (!state) return;
			locked.current = document.pointerLockElement === canvas;
			if (phaseRef.current === "fly" && !state.dead) {
				step(state, readInput(dt), dt);
				playHeard(state);
				if (state.dead) {
					phaseRef.current = "dead";
					keys.current.clear();
					fire.current = false;
					setCard({ score: state.score, kills: state.kills });
					setPhase("dead");
					if (document.pointerLockElement === canvas) document.exitPointerLock();
				}
			} else {
				lookRate.yaw = 0;
				lookRate.pitch = 0;
				lookRate.roll = 0;
				coast(state, dt);
			}
			const mode = state.dead ? "dead" : phaseRef.current;
			view.sync(state, dt, mode);
			paint(state);
			view.render();
		};
		frameId = requestAnimationFrame(frame);

		return () => {
			cancelAnimationFrame(frameId);
			observer.disconnect();
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("mouseup", onMouseUp);
			window.removeEventListener("blur", onBlur);
			document.removeEventListener("pointerlockchange", onLock);
			canvas.removeEventListener("mousemove", onMouseMove);
			canvas.removeEventListener("mousedown", onMouseDown);
			canvas.removeEventListener("mouseleave", onLeave);
			canvas.removeEventListener("contextmenu", onContext);
			if (document.pointerLockElement === canvas) document.exitPointerLock();
			view.dispose();
		};
		// The loop closes over refs and the first setState identity.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const headline = phase === "dead" ? "Hull lost" : phase === "paused" ? "Paused" : "Jink";
	const action = phase === "dead" ? "Launch again" : phase === "paused" ? "Resume" : "Launch";

	return (
		<div className="jink" ref={rootRef} data-phase={phase}>
			<canvas ref={canvasRef} className="jink-view" aria-hidden="true" />
			<div className="jink-hurt" ref={hurtRef} />
			<div className="jink-hud">
				<div className="jink-cross" ref={crossRef}>
					<i />
					<i />
					<i />
					<i />
				</div>
				<div className="jink-drift" ref={driftRef} />
				{Array.from({ length: ENEMY_COUNT }, (_, index) => (
					<span
						key={index}
						className="jink-chev"
						ref={(node) => {
							chevrons.current[index] = node;
						}}
					/>
				))}
				<p className="jink-score">
					<span ref={scoreRef}>0</span>
					<em ref={streakRef} />
				</p>
				<p className="jink-speed">
					<b ref={speedRef}>0</b>
					<span>spd</span>
				</p>
				<div className="jink-hull">
					<p>
						Hull <b ref={hullNumRef}>100</b>
					</p>
					<div className="jink-hull-track">
						<span ref={hullRef} />
					</div>
				</div>
				<p className="jink-edge" ref={edgeRef} hidden>
					Field edge
				</p>
				<canvas ref={radarRef} className="jink-radar" width={160} height={160} />
				<p className="jink-keys">
					WASD thrust · mouse aim · Q E roll · Space C vertical · Shift boost · click fire
				</p>
				<button type="button" className="jink-mute" onClick={toggleMute}>
					{muted ? "Sound off" : "Sound"}
				</button>
			</div>
			{phase !== "fly" ? (
				<div className="jink-veil">
					<div className="jink-card">
						<p className="jink-kicker">{phase === "ready" ? "Fighter" : "Jink"}</p>
						<h2>{headline}</h2>
						{phase === "dead" ? (
							<p className="jink-result">
								<b>{card.score.toLocaleString("en-AU")}</b>
								<span>
									{card.kills} {card.kills === 1 ? "fighter" : "fighters"}
								</span>
							</p>
						) : (
							<p className="jink-lead">
								Dogfight through the asteroid field. Slide in every direction, break the small
								rocks, and miss the ones that do not break.
							</p>
						)}
						{phase !== "dead" ? (
							<dl className="jink-controls">
								{CONTROLS.map(([key, label]) => (
									<div key={key}>
										<dt>{key}</dt>
										<dd>{label}</dd>
									</div>
								))}
							</dl>
						) : null}
						{phase === "paused" ? (
							<p className="jink-result jink-result-quiet">
								<b>{card.score.toLocaleString("en-AU")}</b>
								<span>score</span>
							</p>
						) : null}
						<button type="button" onClick={() => launch(phase === "dead")}>
							{action}
						</button>
						{fault ? <p className="jink-fault">{fault}</p> : null}
					</div>
				</div>
			) : null}
		</div>
	);
}
