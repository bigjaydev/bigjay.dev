import { useEffect, useRef } from "react";
import { draw, hitPad } from "./draw";
import { createGame, resizeGame, setKey, setLimb, stepGame, type Game } from "./game";

export default function Randori() {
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
		let padLimb: "leftHand" | "rightHand" | "leftFoot" | "rightFoot" | null = null;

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

		const onKey = (event: KeyboardEvent, down: boolean) => {
			if (!gameRef.current) return;
			if (
				event.code.startsWith("Arrow") ||
				["KeyA", "KeyD", "KeyW", "KeyS", "KeyJ", "KeyK", "KeyN", "KeyM"].includes(event.code)
			) {
				event.preventDefault();
				setKey(gameRef.current, event.code || event.key, down);
			}
		};
		const onKeyDown = (event: KeyboardEvent) => onKey(event, true);
		const onKeyUp = (event: KeyboardEvent) => onKey(event, false);

		const point = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			return { x: event.clientX - rect.left, y: event.clientY - rect.top };
		};
		const onPointerDown = (event: PointerEvent) => {
			if (!gameRef.current) return;
			canvas.setPointerCapture(event.pointerId);
			canvas.focus();
			const p = point(event);
			padLimb = hitPad(gameRef.current, p.x, p.y);
			if (padLimb) setLimb(gameRef.current, padLimb, true);
		};
		const onPointerUp = () => {
			if (!gameRef.current || !padLimb) return;
			setLimb(gameRef.current, padLimb, false);
			padLimb = null;
		};

		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(canvas);
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		canvas.addEventListener("pointerdown", onPointerDown);
		canvas.addEventListener("pointerup", onPointerUp);
		canvas.addEventListener("pointercancel", onPointerUp);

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
			canvas.removeEventListener("pointerup", onPointerUp);
			canvas.removeEventListener("pointercancel", onPointerUp);
		};
	}, []);

	return (
		<div
			style={{
				height: "100dvh",
				width: "100%",
				background: "#e7d3b0",
				overflow: "hidden",
			}}
		>
			<canvas
				ref={canvasRef}
				tabIndex={0}
				aria-label="Randori mat"
				style={{
					display: "block",
					width: "100%",
					height: "100%",
					touchAction: "none",
					cursor: "pointer",
					outline: "none",
				}}
			/>
		</div>
	);
}
