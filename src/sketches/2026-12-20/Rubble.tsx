import { useEffect, useRef } from "react";
import { unlockAudio } from "./audio";
import { canvasCursor, draw } from "./draw";
import {
	createGame,
	pointerDown,
	pointerMove,
	pointerUp,
	resizeGame,
	restart,
	setKey,
	stepGame,
	wheelZoom,
	type Game,
} from "./game";
import "./rubble.css";

export default function Rubble() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const gameRef = useRef<Game | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let raf = 0;
		let last = performance.now();
		let running = true;

		const resize = () => {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			canvas.width = Math.max(1, Math.floor(width * dpr));
			canvas.height = Math.max(1, Math.floor(height * dpr));
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			if (!gameRef.current) gameRef.current = createGame(width, height);
			else resizeGame(gameRef.current, width, height);
		};

		const point = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			return { x: event.clientX - rect.left, y: event.clientY - rect.top };
		};

		const onKey = (event: KeyboardEvent, down: boolean) => {
			if (!gameRef.current) return;
			if (
				event.code.startsWith("Arrow") ||
				["KeyA", "KeyD", "KeyW", "KeyS", "KeyQ", "KeyR", "ShiftLeft", "ShiftRight", "Enter"].includes(
					event.code,
				)
			) {
				event.preventDefault();
				setKey(gameRef.current, event.code, down);
			}
		};

		const onPointerDown = (event: PointerEvent) => {
			if (!gameRef.current) return;
			unlockAudio();
			canvas.setPointerCapture(event.pointerId);
			canvas.focus();
			const p = point(event);
			if (gameRef.current.over) {
				restart(gameRef.current);
				return;
			}
			pointerDown(gameRef.current, p.x, p.y, event.button);
			canvas.style.cursor = canvasCursor(gameRef.current);
		};
		const onPointerMove = (event: PointerEvent) => {
			if (!gameRef.current) return;
			const p = point(event);
			pointerMove(gameRef.current, p.x, p.y);
			canvas.style.cursor = canvasCursor(gameRef.current);
		};
		const onPointerUp = (event: PointerEvent) => {
			if (!gameRef.current) return;
			const p = point(event);
			pointerUp(gameRef.current, p.x, p.y, event.button);
			canvas.style.cursor = canvasCursor(gameRef.current);
		};
		const onWheel = (event: WheelEvent) => {
			if (!gameRef.current) return;
			event.preventDefault();
			const rect = canvas.getBoundingClientRect();
			wheelZoom(gameRef.current, event.clientX - rect.left, event.clientY - rect.top, event.deltaY);
		};
		const onContext = (event: Event) => event.preventDefault();

		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		const onKeyDown = (e: KeyboardEvent) => onKey(e, true);
		const onKeyUp = (e: KeyboardEvent) => onKey(e, false);
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		canvas.addEventListener("pointerdown", onPointerDown);
		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerup", onPointerUp);
		canvas.addEventListener("pointercancel", onPointerUp);
		canvas.addEventListener("wheel", onWheel, { passive: false });
		canvas.addEventListener("contextmenu", onContext);

		const frame = (now: number) => {
			if (!running || !gameRef.current) return;
			const dt = (now - last) / 1000;
			last = now;
			stepGame(gameRef.current, dt);
			draw(ctx, gameRef.current);
			raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);

		return () => {
			running = false;
			cancelAnimationFrame(raf);
			observer.disconnect();
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			canvas.removeEventListener("pointerdown", onPointerDown);
			canvas.removeEventListener("pointermove", onPointerMove);
			canvas.removeEventListener("pointerup", onPointerUp);
			canvas.removeEventListener("pointercancel", onPointerUp);
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("contextmenu", onContext);
		};
	}, []);

	return (
		<div className="rubble-root">
			<canvas ref={canvasRef} tabIndex={0} aria-label="Rubble tank battle" />
		</div>
	);
}
