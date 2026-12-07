import { useEffect, useRef } from "react";
import temple2 from "./temple2.png";
import { createCloudLayer, defaultCloudSettings, type CloudLayer } from "./cloudLayer";
import { easeProgress, paintWalker } from "./paint";

const templeFile = temple2 as string | { src: string };
const TEMPLE = typeof templeFile === "string" ? templeFile : templeFile.src;

function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error(src));
		image.src = src;
	});
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export default function Serendipity() {
	const rootRef = useRef<HTMLDivElement>(null);
	const stageRef = useRef<HTMLDivElement>(null);
	const glRef = useRef<HTMLCanvasElement>(null);
	const figRef = useRef<HTMLCanvasElement>(null);
	const hintRef = useRef<HTMLParagraphElement>(null);

	useEffect(() => {
		const root = rootRef.current;
		const stage = stageRef.current;
		const glCanvas = glRef.current;
		const figCanvas = figRef.current;
		const hint = hintRef.current;
		if (!root || !stage || !glCanvas || !figCanvas || !hint) return;

		const figCtx = figCanvas.getContext("2d");
		const layer: CloudLayer | null = createCloudLayer(glCanvas);
		if (!figCtx || !layer) return;

		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		let frame = 0;
		let running = true;
		let current = 0;
		let width = 0;
		let height = 0;
		let dpr = 1;

		const resize = () => {
			const rect = stage.getBoundingClientRect();
			const nextW = Math.max(1, rect.width);
			const nextH = Math.max(1, rect.height);
			dpr = Math.min(window.devicePixelRatio || 1, 2);
			layer.resize(nextW, nextH, dpr);
			const pixelW = Math.round(nextW * dpr);
			const pixelH = Math.round(nextH * dpr);
			if (figCanvas.width !== pixelW || figCanvas.height !== pixelH) {
				figCanvas.width = pixelW;
				figCanvas.height = pixelH;
			}
			figCanvas.style.width = `${nextW}px`;
			figCanvas.style.height = `${nextH}px`;
			width = nextW;
			height = nextH;
		};

		void loadImage(TEMPLE).then((image) => {
			if (running) layer.setTemples([image]);
		});

		const draw = (time: number) => {
			if (width < 2 || height < 2) return;
			const rect = root.getBoundingClientRect();
			const total = root.offsetHeight - window.innerHeight;
			const target = total <= 0 ? 0 : clamp(-rect.top / total, 0, 1);
			current = reduced ? target : current + (target - current) * 0.14;
			if (Math.abs(target - current) < 0.0005) current = target;
			layer.draw(easeProgress(current), reduced ? 0 : time, defaultCloudSettings);
			figCtx.setTransform(1, 0, 0, 1, 0, 0);
			figCtx.clearRect(0, 0, figCanvas.width, figCanvas.height);
			figCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
			paintWalker(figCtx, width, height, current);
			hint.style.opacity = String(clamp(1 - current * 3.4, 0, 1));
		};

		const loop = (time: number) => {
			if (!document.hidden) draw(time);
			if (running) frame = requestAnimationFrame(loop);
		};

		resize();
		frame = requestAnimationFrame(loop);
		const observer = new ResizeObserver(() => resize());
		observer.observe(stage);
		window.addEventListener("resize", resize);

		return () => {
			running = false;
			cancelAnimationFrame(frame);
			observer.disconnect();
			window.removeEventListener("resize", resize);
		};
	}, []);

	return (
		<div ref={rootRef} style={{ position: "relative", height: "320vh" }}>
			<div
				ref={stageRef}
				style={{
					position: "sticky",
					top: 0,
					height: "100dvh",
					overflow: "hidden",
					background: "#e6d5b4",
					userSelect: "none",
				}}
			>
				<canvas
					ref={glRef}
					role="img"
					aria-label="A robed figure walks as the linen canvas breaks into clouds and reveals a temple."
					style={{ display: "block", width: "100%", height: "100%" }}
				/>
				<canvas
					ref={figRef}
					aria-hidden="true"
					style={{
						position: "absolute",
						inset: 0,
						display: "block",
						width: "100%",
						height: "100%",
						pointerEvents: "none",
					}}
				/>
				<p
					ref={hintRef}
					style={{
						position: "absolute",
						left: "1.25rem",
						bottom: "1.15rem",
						margin: 0,
						fontFamily: '"IBM Plex Mono", ui-monospace, monospace',
						fontSize: "11px",
						letterSpacing: "0.22em",
						textTransform: "uppercase",
						color: "#5c4632",
						pointerEvents: "none",
					}}
				>
					Scroll
				</p>
			</div>
		</div>
	);
}
