import { useEffect, useRef, useState } from "react";
import type { Paint } from "./draw";
import { MAP, accumulate, accumulateLine, paintDab, paintLine } from "./draw";

const HOLD_MS = 80;

export default function DrawPad({
	paintRef,
	landRef,
	layer,
	landTool,
	brushId,
	size,
	strength,
	colors,
	revision,
	onChange,
}: {
	paintRef: React.RefObject<Paint>;
	landRef: React.RefObject<Float32Array>;
	layer: "land" | "terrain";
	landTool: "raise" | "lower";
	brushId: string;
	size: number;
	strength: number;
	colors: Record<string, [number, number, number]>;
	revision: number;
	onChange: () => void;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const lastRef = useRef<{ x: number; y: number; radius: number } | null>(null);
	const movedRef = useRef(false);
	const holdRef = useRef<number | null>(null);
	const [cursor, setCursor] = useState({ x: 0, y: 0, show: false });
	const sizeRef = useRef(size);
	const strengthRef = useRef(strength);
	const brushRef = useRef(brushId);
	const layerRef = useRef(layer);
	const toolRef = useRef(landTool);
	sizeRef.current = size;
	strengthRef.current = strength;
	brushRef.current = brushId;
	layerRef.current = layer;
	toolRef.current = landTool;

	const redraw = () => {
		const canvas = canvasRef.current;
		const paint = paintRef.current;
		const land = landRef.current;
		if (!canvas || !paint || !land) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;
		const image = ctx.createImageData(MAP, MAP);
		const data = image.data;
		const showTerrain = layerRef.current === "terrain";
		for (let y = 0; y < MAP; y++) {
			for (let x = 0; x < MAP; x++) {
				const i = y * MAP + x;
				const ground = land[i];
				const presence = ground < 0 ? 0 : ground > 1 ? 1 : ground;
				const peak = ground > 1 ? Math.min(1, ground - 1) : 0;
				let red = 14 + (168 - 14) * presence + (236 - 168) * peak;
				let green = 36 + (154 - 36) * presence + (228 - 154) * peak;
				let blue = 48 + (112 - 48) * presence + (206 - 112) * peak;
				if (showTerrain && presence > 0) {
					let sum = 0;
					for (let k = 0; k < paint.ids.length; k++) sum += paint.weights[k][i];
					const scale = sum > 1 ? 1 / sum : 1;
					const bare = sum > 1 ? 0 : 1 - sum;
					red *= bare;
					green *= bare;
					blue *= bare;
					for (let k = 0; k < paint.ids.length; k++) {
						const w = paint.weights[k][i] * scale * presence;
						const color = colors[paint.ids[k]] ?? [214, 176, 122];
						red += color[0] * w;
						green += color[1] * w;
						blue += color[2] * w;
					}
				}
				const p = i * 4;
				data[p] = red;
				data[p + 1] = green;
				data[p + 2] = blue;
				data[p + 3] = 255;
			}
		}
		ctx.putImageData(image, 0, 0);
	};

	useEffect(() => {
		redraw();
	}, [colors, brushId, revision, layer]);

	useEffect(() => {
		return () => {
			if (holdRef.current != null) window.clearInterval(holdRef.current);
		};
	}, []);

	const cell = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = event.currentTarget.getBoundingClientRect();
		return {
			x: ((event.clientX - rect.left) / rect.width) * MAP,
			y: ((event.clientY - rect.top) / rect.height) * MAP,
			radius: (sizeRef.current / 2) * (MAP / rect.width),
		};
	};

	const stopHold = () => {
		if (holdRef.current == null) return;
		window.clearInterval(holdRef.current);
		holdRef.current = null;
	};

	const stamp = (x0: number, y0: number, x1: number, y1: number, radius: number, first: boolean) => {
		const amount = strengthRef.current;
		if (layerRef.current === "land") {
			const land = landRef.current;
			if (!land) return;
			const delta = (toolRef.current === "raise" ? 1 : -1) * amount;
			if (first) accumulate(land, x1, y1, radius, delta);
			else accumulateLine(land, x0, y0, x1, y1, radius, delta);
			return;
		}
		const paint = paintRef.current;
		if (!paint) return;
		if (first) paintDab(paint, brushRef.current, x1, y1, radius, amount);
		else paintLine(paint, brushRef.current, x0, y0, x1, y1, radius, amount);
	};

	const publish = () => {
		redraw();
		onChange();
	};

	return (
		<div className="relief-stage">
			<div
				className="relief-pad-map"
				onPointerLeave={() => setCursor((c) => ({ ...c, show: false }))}
				onPointerMove={(event) => {
					const rect = event.currentTarget.getBoundingClientRect();
					setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top, show: true });
				}}
			>
				<canvas
					ref={canvasRef}
					width={MAP}
					height={MAP}
					aria-label={layer === "land" ? "Draw where the land is" : "Paint the terrain onto the land"}
					onPointerDown={(event) => {
						try {
							event.currentTarget.setPointerCapture(event.pointerId);
						} catch {
							/* The stroke still applies if the pointer is already gone. */
						}
						const point = cell(event);
						lastRef.current = point;
						movedRef.current = false;
						stamp(point.x, point.y, point.x, point.y, point.radius, true);
						publish();
						stopHold();
						holdRef.current = window.setInterval(() => {
							const last = lastRef.current;
							if (!last || movedRef.current) {
								movedRef.current = false;
								return;
							}
							stamp(last.x, last.y, last.x, last.y, last.radius, true);
							publish();
						}, HOLD_MS);
					}}
					onPointerMove={(event) => {
						const last = lastRef.current;
						if (!last) return;
						const point = cell(event);
						movedRef.current = true;
						stamp(last.x, last.y, point.x, point.y, point.radius, false);
						lastRef.current = point;
						publish();
					}}
					onPointerUp={() => {
						stopHold();
						lastRef.current = null;
					}}
					onPointerCancel={() => {
						stopHold();
						lastRef.current = null;
					}}
				/>
				{cursor.show ? (
					<span className="relief-brush" style={{ width: size, height: size, left: cursor.x, top: cursor.y }} />
				) : null}
			</div>
		</div>
	);
}
