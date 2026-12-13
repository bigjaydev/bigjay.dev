import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CAVES } from "./caves";
import { paint } from "./draw";
import {
	LIVES,
	TICK_MS,
	confirm,
	createGame,
	retry,
	tick,
	type Dir,
	type Phase,
	type World,
} from "./sim";
import { playAll, unlock } from "./tone";
import "./lode.css";

type Hud = {
	name: string;
	hint: string;
	cave: number;
	caves: number;
	got: number;
	need: number;
	score: number;
	lives: number;
	time: string;
	urgent: boolean;
	phase: Phase;
	cause: string;
	bonus: number;
	intro: boolean;
};

const CODES: Record<string, Dir> = {
	ArrowUp: 0,
	ArrowRight: 1,
	ArrowDown: 2,
	ArrowLeft: 3,
	KeyW: 0,
	KeyD: 1,
	KeyS: 2,
	KeyA: 3,
};

function snap(world: World, caves: number): Hud {
	const secs = Math.max(0, Math.ceil(world.timeMs / 1000));
	const m = Math.floor(secs / 60);
	const s = secs % 60;
	return {
		name: world.name,
		hint: world.hint,
		cave: world.cave + 1,
		caves,
		got: world.got,
		need: world.need,
		score: world.score,
		lives: world.lives,
		time: `${m}:${s.toString().padStart(2, "0")}`,
		urgent: secs <= 15 && world.phase === "play",
		phase: world.phase,
		cause: world.cause,
		bonus: world.bonus,
		intro: world.intro > 0 && world.phase === "play",
	};
}

function signature(hud: Hud): string {
	return [
		hud.phase,
		hud.cave,
		hud.got,
		hud.need,
		hud.score,
		hud.lives,
		hud.time,
		hud.cause,
		hud.bonus,
		hud.intro,
		hud.name,
	].join("|");
}

export default function Lode() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const worldRef = useRef<World | null>(null);
	const held = useRef<Dir[]>([]);
	const nudge = useRef<Dir | null>(null);
	const edge = useRef<"retry" | "confirm" | null>(null);
	const swipe = useRef<{ x: number; y: number } | null>(null);
	const [hud, setHud] = useState<Hud | null>(null);

	useEffect(() => {
		const world = createGame();
		worldRef.current = world;
		const caves = CAVES.length;
		let sig = "";
		const publish = () => {
			const next = snap(world, caves);
			const mark = signature(next);
			if (mark === sig) return;
			sig = mark;
			setHud(next);
		};
		publish();

		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		let acc = 0;
		let last = performance.now();
		let raf = 0;

		const frame = (now: number) => {
			const dt = Math.min(80, now - last);
			last = now;
			if (!document.hidden) {
				acc += dt;
				while (acc >= TICK_MS) {
					const action = edge.current;
					edge.current = null;
					if (action === "retry") retry(world);
					if (action === "confirm") confirm(world);
					const dir = nudge.current ?? held.current.at(-1) ?? null;
					nudge.current = null;
					tick(world, dir);
					playAll(world.sfx);
					acc -= TICK_MS;
				}
			} else {
				acc = 0;
			}

			const canvas = canvasRef.current;
			const ctx = canvas?.getContext("2d");
			if (canvas && ctx) {
				const rect = canvas.getBoundingClientRect();
				const dpr = Math.min(2, window.devicePixelRatio || 1);
				const bw = Math.max(1, Math.floor(rect.width * dpr));
				const bh = Math.max(1, Math.floor(rect.height * dpr));
				if (canvas.width !== bw || canvas.height !== bh) {
					canvas.width = bw;
					canvas.height = bh;
				}
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				paint(ctx, world, acc / TICK_MS, rect.width, rect.height, reduced, now);
			}
			publish();
			raf = requestAnimationFrame(frame);
		};

		const onKeyDown = (event: KeyboardEvent) => {
			const onButton = (event.target as HTMLElement | null)?.closest?.("button");
			const dir = CODES[event.code];
			if (dir !== undefined) {
				event.preventDefault();
				press(dir);
				return;
			}
			if (event.code === "KeyR") {
				event.preventDefault();
				if (!event.repeat) edge.current = "retry";
				return;
			}
			if (event.code === "Enter" || event.code === "Space") {
				if (onButton) return;
				event.preventDefault();
				if (!event.repeat) {
					unlock();
					edge.current = "confirm";
				}
			}
		};
		const onKeyUp = (event: KeyboardEvent) => {
			const dir = CODES[event.code];
			if (dir !== undefined) release(dir);
		};
		const blur = () => {
			held.current = [];
		};

		raf = requestAnimationFrame(frame);
		rootRef.current?.focus();
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", blur);
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", blur);
		};
	}, []);

	function press(dir: Dir) {
		unlock();
		nudge.current = dir;
		const stack = held.current;
		const index = stack.indexOf(dir);
		if (index >= 0) stack.splice(index, 1);
		stack.push(dir);
	}

	function release(dir: Dir) {
		held.current = held.current.filter((item) => item !== dir);
	}

	function hold(dir: Dir) {
		return {
			onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
				event.currentTarget.setPointerCapture(event.pointerId);
				press(dir);
			},
			onPointerUp: () => release(dir),
			onPointerCancel: () => release(dir),
		};
	}

	function act() {
		unlock();
		edge.current = "confirm";
		rootRef.current?.focus();
	}

	const phase = hud?.phase;
	const status =
		phase === "title"
			? `${hud?.name ?? "Lode"}. ${hud?.hint ?? ""}`
			: phase === "clear"
				? `${hud?.name ?? ""} cleared.`
				: phase === "over"
					? "The seam is lost."
					: phase === "done"
						? "The claim is worked."
						: phase === "dying"
							? (hud?.cause ?? "")
							: "";

	return (
		<div
			ref={rootRef}
			className="lode"
			tabIndex={0}
			role="application"
			aria-label="Lode, a cave digging game"
			onPointerDown={() => rootRef.current?.focus()}
		>
			<header className="hud">
				<div className="brand">
					<p className="kicker">Lode</p>
					<h2 className="cave-name">{hud?.name ?? "Drift"}</h2>
					<p className="cave-index">
						Cave {hud?.cave ?? 1} of {hud?.caves ?? 4}
					</p>
				</div>
				<dl className="stats">
					<div>
						<dt>Diamonds</dt>
						<dd className="gems">
							<svg viewBox="0 0 12 12" aria-hidden="true">
								<path d="M6 1 L11 6 L6 11 L1 6 Z" />
							</svg>
							{hud ? `${hud.got}/${hud.need}` : "0/0"}
						</dd>
					</div>
					<div>
						<dt>Time</dt>
						<dd className={hud?.urgent ? "urgent" : undefined}>{hud?.time ?? "0:00"}</dd>
					</div>
					<div>
						<dt>Lives</dt>
						<dd>
							<span className="lives" aria-label={`${hud?.lives ?? LIVES} lives`}>
								{Array.from({ length: LIVES }, (_, index) => (
									<i key={index} data-on={index < (hud?.lives ?? 0)} />
								))}
							</span>
						</dd>
					</div>
					<div>
						<dt>Score</dt>
						<dd>{hud?.score ?? 0}</dd>
					</div>
				</dl>
			</header>

			<div
				className="stage"
				onPointerDown={(event) => {
					if (event.pointerType !== "touch") return;
					swipe.current = { x: event.clientX, y: event.clientY };
				}}
				onPointerUp={(event) => {
					const start = swipe.current;
					swipe.current = null;
					if (!start || event.pointerType !== "touch") return;
					const dx = event.clientX - start.x;
					const dy = event.clientY - start.y;
					if (Math.hypot(dx, dy) < 28) return;
					unlock();
					nudge.current = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
				}}
			>
				<canvas ref={canvasRef} aria-hidden="true" />
				{hud?.intro && hud.phase === "play" ? (
					<p key={hud.cave} className="intro">
						{hud.name}
					</p>
				) : null}
				{hud?.phase === "title" ? (
					<div className="overlay bottom">
						<div className="card">
							<p className="kicker">Cave {hud.cave}</p>
							<h2>{hud.name}</h2>
							<p>{hud.hint}</p>
							<button type="button" className="go" onClick={act}>
								Enter
							</button>
						</div>
					</div>
				) : null}
				{hud?.phase === "clear" ? (
					<div className="overlay center">
						<div className="card">
							<p className="kicker">Cleared</p>
							<h2>{hud.name}</h2>
							<p>
								Time bonus {hud.bonus}. Score {hud.score}.
							</p>
							<button type="button" className="go" onClick={act}>
								{hud.cave === hud.caves ? "Finish" : "Next cave"}
							</button>
						</div>
					</div>
				) : null}
				{hud?.phase === "over" ? (
					<div className="overlay center">
						<div className="card">
							<p className="kicker">Lost</p>
							<h2>The seam is lost</h2>
							<p>Score {hud.score}. Four lives, then the claim closes.</p>
							<button type="button" className="go" onClick={act}>
								Try again
							</button>
						</div>
					</div>
				) : null}
				{hud?.phase === "done" ? (
					<div className="overlay center">
						<div className="card">
							<p className="kicker">Worked</p>
							<h2>The claim is worked</h2>
							<p>Score {hud.score}.</p>
							<button type="button" className="go" onClick={act}>
								Play again
							</button>
						</div>
					</div>
				) : null}
				{hud?.phase === "dying" ? (
					<div className="overlay center">
						<p className="float">{hud.cause}</p>
					</div>
				) : null}
			</div>

			<footer className="foot">
				<div>
					<p className="hint">{hud?.hint ?? ""}</p>
					<p className="keys">Arrows or WASD · R retry</p>
				</div>
				<div className="pad">
					<button type="button" className="up" aria-label="Up" {...hold(0)}>
						↑
					</button>
					<button type="button" className="left" aria-label="Left" {...hold(3)}>
						←
					</button>
					<button type="button" className="down" aria-label="Down" {...hold(2)}>
						↓
					</button>
					<button type="button" className="right" aria-label="Right" {...hold(1)}>
						→
					</button>
				</div>
			</footer>
			<p className="sr" aria-live="polite">
				{status}
			</p>
		</div>
	);
}
