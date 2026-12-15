import { useEffect, useRef, useState } from "react";
import "./quilt.css";
import {
	FULL,
	type Placement,
	CENTERED,
	drawCover,
	mapPlacement,
	nestPlacement,
	placeMatch,
	viewCamera,
} from "./place";

const IMAGES_PER_SECOND = 0.16;
const FALLBACK: Placement = CENTERED;
const MAX_EDGE = 2048;
const IMAGE_EXT = /\.(avif|bmp|gif|jpe?g|png|webp|heic|heif|tiff?)$/i;

type Frame = {
	id: number;
	name: string;
	bitmap: ImageBitmap;
	url: string;
};

type View = {
	ctx: CanvasRenderingContext2D;
	w: number;
	h: number;
};

let nextId = 1;

function mod(value: number, length: number) {
	return ((value % length) + length) % length;
}

function release(frame: Frame) {
	frame.bitmap.close();
	URL.revokeObjectURL(frame.url);
}

function isImage(file: File) {
	return file.type.startsWith("image/") || IMAGE_EXT.test(file.name);
}

async function decodeImage(file: File) {
	const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	const edge = Math.max(bitmap.width, bitmap.height);
	if (edge <= MAX_EDGE) return bitmap;
	const scale = MAX_EDGE / edge;
	const resized = await createImageBitmap(bitmap, {
		resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
		resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
		resizeQuality: "high",
	});
	bitmap.close();
	return resized;
}

let blendCanvas: HTMLCanvasElement | null = null;

function edgeFade(dw: number, dh: number, viewW: number, viewH: number) {
	const cover = Math.min(dw / Math.max(1, viewW), dh / Math.max(1, viewH));
	if (cover >= 0.8) return 0;
	const t = cover / 0.8;
	return 0.22 * (1 - t) * (1 - t);
}

function smooth(value: number) {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
}

/** Draw a picture. Inset pictures fade at the edge so they melt into the one behind them. */
function drawPlaced(
	ctx: CanvasRenderingContext2D,
	bitmap: ImageBitmap,
	dx: number,
	dy: number,
	dw: number,
	dh: number,
	viewW: number,
	viewH: number,
) {
	if (dw < 1.5 || dh < 1.5) return;
	const fade = edgeFade(dw, dh, viewW, viewH);
	if (fade < 0.008) {
		drawCover(ctx, bitmap, dx, dy, dw, dh);
		return;
	}

	const scale = ctx.getTransform().a || 1;
	const w = Math.max(1, Math.ceil(dw * scale));
	const h = Math.max(1, Math.ceil(dh * scale));
	if (!blendCanvas) blendCanvas = document.createElement("canvas");
	if (blendCanvas.width !== w || blendCanvas.height !== h) {
		blendCanvas.width = w;
		blendCanvas.height = h;
	}
	const scratch = blendCanvas.getContext("2d");
	if (!scratch) {
		drawCover(ctx, bitmap, dx, dy, dw, dh);
		return;
	}
	scratch.setTransform(1, 0, 0, 1, 0, 0);
	scratch.globalCompositeOperation = "source-over";
	scratch.clearRect(0, 0, w, h);
	scratch.imageSmoothingEnabled = true;
	scratch.imageSmoothingQuality = "high";
	drawCover(scratch, bitmap, 0, 0, w, h);

	const fadeX = fade * w;
	const fadeY = fade * h;
	const bandX = Math.min(w, Math.ceil(fadeX));
	const bandY = Math.min(h, Math.ceil(fadeY));
	const regions: Array<[number, number, number, number]> = [
		[0, 0, w, bandY],
		[0, Math.max(bandY, h - bandY), w, Math.min(bandY, h - bandY)],
		[0, bandY, bandX, Math.max(0, h - bandY * 2)],
		[Math.max(bandX, w - bandX), bandY, Math.min(bandX, w - bandX), Math.max(0, h - bandY * 2)],
	];
	for (const [sx, sy, sw, sh] of regions) {
		if (sw < 1 || sh < 1) continue;
		const image = scratch.getImageData(sx, sy, sw, sh);
		const pixels = image.data;
		for (let y = 0; y < sh; y += 1) {
			const py = sy + y;
			const ay = smooth(Math.min(py + 0.5, h - py - 0.5) / fadeY);
			for (let x = 0; x < sw; x += 1) {
				const px = sx + x;
				const alpha = Math.min(ay, smooth(Math.min(px + 0.5, w - px - 0.5) / fadeX));
				if (alpha >= 0.999) continue;
				const offset = (y * sw + x) * 4 + 3;
				pixels[offset] = Math.round((pixels[offset] ?? 0) * alpha);
			}
		}
		scratch.putImageData(image, sx, sy);
	}
	ctx.drawImage(blendCanvas, dx, dy, dw, dh);
}

/** The picture drawn on `portal` is the next frame. The camera shrinks exactly onto that same rect. */
function drawQuilt(
	ctx: CanvasRenderingContext2D,
	frames: Frame[],
	placements: Placement[],
	depth: number,
	width: number,
	height: number,
) {
	ctx.clearRect(0, 0, width, height);
	if (frames.length === 0 || width < 2 || height < 2) return;

	const index = Math.floor(depth);
	const frac = depth - index;
	const length = frames.length;
	const portal = placements[mod(index, length)] ?? FALLBACK;
	const camera = viewCamera(portal, frac);
	let rect = FULL;

	for (let layer = 0; layer < 8; layer += 1) {
		const frame = frames[mod(index + layer, length)];
		const screen = mapPlacement(rect, camera, width, height);
		if (screen.w < 2 || screen.h < 2) break;
		if (screen.x > width || screen.y > height || screen.x + screen.w < 0 || screen.y + screen.h < 0) break;
		if (frame) drawPlaced(ctx, frame.bitmap, screen.x, screen.y, screen.w, screen.h, width, height);
		rect = nestPlacement(rect, placements[mod(index + layer, length)] ?? FALLBACK);
	}
}

export default function Quilt() {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const framesRef = useRef<Frame[]>([]);
	const placementsRef = useRef<Placement[]>([]);
	const aspectBucketRef = useRef(0);
	const depthRef = useRef(0);
	const playingRef = useRef(true);
	const viewRef = useRef<View | null>(null);
	const scrubRef = useRef<{ y: number; depth: number } | null>(null);
	const dragFrom = useRef(-1);
	const draggedAt = useRef(0);
	const dragDepth = useRef(0);
	const overDock = useRef(false);
	const generation = useRef(0);
	const alive = useRef(true);

	const [frames, setFrames] = useState<Frame[]>([]);
	const [cursor, setCursor] = useState(-1);
	const [playing, setPlaying] = useState(true);
	const [pending, setPending] = useState(0);
	const [note, setNote] = useState("");
	const [dragOver, setDragOver] = useState(false);
	const [idle, setIdle] = useState(false);
	const [scrubbing, setScrubbing] = useState(false);

	function recomputePlacements() {
		const current = framesRef.current;
		const view = viewRef.current;
		if (current.length === 0 || !view || view.h < 2) {
			placementsRef.current = [];
			return;
		}
		const aspect = view.w / view.h;
		placementsRef.current = current.map((frame, index) => {
			const next = current[(index + 1) % current.length];
			if (!next) return FALLBACK;
			try {
				return placeMatch(frame.bitmap, next.bitmap, aspect);
			} catch {
				return FALLBACK;
			}
		});
	}

	function commit(next: Frame[]) {
		framesRef.current = next;
		setFrames(next);
		setCursor(next.length ? mod(Math.floor(depthRef.current), next.length) : -1);
		recomputePlacements();
	}

	function togglePlay() {
		if (framesRef.current.length === 0) return;
		playingRef.current = !playingRef.current;
		setPlaying(playingRef.current);
		setIdle(false);
	}

	function jump(index: number) {
		depthRef.current = index;
		setCursor(framesRef.current.length ? mod(index, framesRef.current.length) : -1);
		setIdle(false);
	}

	function step(direction: number) {
		if (framesRef.current.length === 0) return;
		jump(Math.floor(depthRef.current) + direction);
	}

	function moveFrame(from: number, to: number) {
		if (from < 0 || from === to) return;
		const next = framesRef.current.slice();
		const [item] = next.splice(from, 1);
		if (!item) return;
		next.splice(to, 0, item);
		commit(next);
	}

	function removeFrame(id: number) {
		const frame = framesRef.current.find((item) => item.id === id);
		if (!frame) return;
		release(frame);
		commit(framesRef.current.filter((item) => item.id !== id));
	}

	function clearAll() {
		generation.current += 1;
		for (const frame of framesRef.current) release(frame);
		depthRef.current = 0;
		commit([]);
		setNote("");
		setPending(0);
		setIdle(false);
	}

	async function addFiles(list: FileList | File[]) {
		const all = [...list];
		const images = all.filter(isImage);
		const skippedType = all.length - images.length;
		if (images.length === 0) {
			setNote(all.length ? "Skipped files that aren’t pictures." : "");
			return;
		}

		const gen = generation.current;
		setPending(images.length);
		setNote("");
		const loaded: Frame[] = [];
		let failed = 0;

		for (const file of images) {
			if (!alive.current || gen !== generation.current) {
				for (const frame of loaded) release(frame);
				return;
			}
			try {
				const bitmap = await decodeImage(file);
				loaded.push({
					id: nextId,
					name: file.name,
					bitmap,
					url: URL.createObjectURL(file),
				});
				nextId += 1;
			} catch {
				failed += 1;
			}
		}

		if (!alive.current || gen !== generation.current) {
			for (const frame of loaded) release(frame);
			return;
		}

		setPending(0);
		const wasEmpty = framesRef.current.length === 0;
		if (loaded.length > 0) {
			commit([...framesRef.current, ...loaded]);
			if (wasEmpty) {
				depthRef.current = 0;
				setCursor(0);
				playingRef.current = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
				setPlaying(playingRef.current);
			}
		}
		const bad = failed + skippedType;
		setNote(bad > 0 ? `Skipped ${bad} ${bad === 1 ? "file" : "files"}.` : "");
	}

	useEffect(() => {
		alive.current = true;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			playingRef.current = false;
			setPlaying(false);
		}
		return () => {
			alive.current = false;
			for (const frame of framesRef.current) release(frame);
		};
	}, []);

	useEffect(() => {
		const root = rootRef.current;
		const canvas = canvasRef.current;
		if (!root || !canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const resize = () => {
			const rect = root.getBoundingClientRect();
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			const w = Math.max(1, rect.width);
			const h = Math.max(1, rect.height);
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.imageSmoothingEnabled = true;
			ctx.imageSmoothingQuality = "high";
			viewRef.current = { ctx, w, h };
			const bucket = Math.round((w / h) * 40) / 40;
			if (bucket !== aspectBucketRef.current) {
				aspectBucketRef.current = bucket;
				recomputePlacements();
			}
			drawQuilt(ctx, framesRef.current, placementsRef.current, depthRef.current, w, h);
		};

		resize();
		const observer = new ResizeObserver(resize);
		observer.observe(root);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		let last = performance.now();
		let lastIndex = -1;
		let frameId = 0;

		const tick = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const current = framesRef.current;
			if (playingRef.current && current.length > 0 && !scrubRef.current) {
				depthRef.current += IMAGES_PER_SECOND * dt;
			}
			const view = viewRef.current;
			if (view) {
				try {
					drawQuilt(view.ctx, current, placementsRef.current, depthRef.current, view.w, view.h);
				} catch {
					// A bitmap can close between frames. The next tick draws whatever is still loaded.
				}
			}
			const depthIndex = Math.floor(depthRef.current);
			const frac = depthRef.current - depthIndex;
			const portal = current.length ? placementsRef.current[mod(depthIndex, current.length)] : undefined;
			const nextShare = (portal?.w ?? FALLBACK.w) ** (1 - frac);
			const index = current.length ? mod(depthIndex + (nextShare >= 0.5 ? 1 : 0), current.length) : -1;
			if (index !== lastIndex) {
				lastIndex = index;
				setCursor(index);
			}
			frameId = requestAnimationFrame(tick);
		};

		frameId = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frameId);
	}, []);

	useEffect(() => {
		const root = rootRef.current;
		if (!root) return;

		const onWheel = (event: WheelEvent) => {
			if (framesRef.current.length === 0) return;
			event.preventDefault();
			const line = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1;
			depthRef.current += event.deltaY * line * 0.0012;
			setIdle(false);
		};

		const onKey = (event: KeyboardEvent) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest("input, textarea, select, a, button") || target?.isContentEditable) return;
			if (event.key === " ") {
				event.preventDefault();
				togglePlay();
			} else if (event.key === "ArrowRight" || event.key === "ArrowDown") {
				event.preventDefault();
				step(1);
			} else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
				event.preventDefault();
				step(-1);
			}
		};

		root.addEventListener("wheel", onWheel, { passive: false });
		window.addEventListener("keydown", onKey);
		return () => {
			root.removeEventListener("wheel", onWheel);
			window.removeEventListener("keydown", onKey);
		};
	}, []);

	useEffect(() => {
		if (frames.length === 0) return;
		let timer = 0;
		const arm = () => {
			window.clearTimeout(timer);
			setIdle(false);
			timer = window.setTimeout(() => {
				if (!overDock.current && !scrubRef.current) setIdle(true);
			}, 2400);
		};
		const root = rootRef.current;
		root?.addEventListener("pointermove", arm);
		arm();
		return () => {
			root?.removeEventListener("pointermove", arm);
			window.clearTimeout(timer);
		};
	}, [frames.length]);

	const empty = frames.length === 0;
	const current = cursor >= 0 ? frames[cursor] : undefined;
	const status = pending > 0 ? `Reading ${pending} ${pending === 1 ? "picture" : "pictures"}` : note;

	return (
		<div
			ref={rootRef}
			className={dragOver ? "quilt is-dropping" : "quilt"}
			data-empty={empty ? "true" : "false"}
			data-idle={idle ? "true" : "false"}
			data-scrubbing={scrubbing ? "true" : "false"}
			onDragEnter={(event) => {
				event.preventDefault();
				dragDepth.current += 1;
				if ([...event.dataTransfer.types].includes("Files")) setDragOver(true);
			}}
			onDragLeave={() => {
				dragDepth.current -= 1;
				if (dragDepth.current <= 0) {
					dragDepth.current = 0;
					setDragOver(false);
				}
			}}
			onDragOver={(event) => {
				event.preventDefault();
				event.dataTransfer.dropEffect = "copy";
			}}
			onDrop={(event) => {
				event.preventDefault();
				dragDepth.current = 0;
				setDragOver(false);
				if (event.dataTransfer.files.length > 0) void addFiles(event.dataTransfer.files);
			}}
			onPointerDown={(event) => {
				if (framesRef.current.length === 0) return;
				if ((event.target as HTMLElement).closest("button, a, .quilt-dock")) return;
				rootRef.current?.setPointerCapture(event.pointerId);
				scrubRef.current = { y: event.clientY, depth: depthRef.current };
				setScrubbing(true);
			}}
			onPointerMove={(event) => {
				const scrub = scrubRef.current;
				if (!scrub) return;
				depthRef.current = scrub.depth - (event.clientY - scrub.y) / 260;
			}}
			onPointerUp={() => {
				if (!scrubRef.current) return;
				scrubRef.current = null;
				setScrubbing(false);
			}}
			onPointerCancel={() => {
				scrubRef.current = null;
				setScrubbing(false);
			}}
		>
			<canvas ref={canvasRef} className="quilt-canvas" aria-hidden="true" />
			<input
				ref={inputRef}
				className="quilt-sr"
				type="file"
				accept="image/*"
				multiple
				tabIndex={-1}
				onChange={(event) => {
					if (event.target.files) void addFiles(event.target.files);
					event.target.value = "";
				}}
			/>

			{empty ? (
				<div className="quilt-gate">
					<p className="quilt-kicker">Pictures stay on this computer</p>
					<h2>Quilt</h2>
					<p className="quilt-lead">
						Choose a stack of pictures. Each one settles where its colors and shapes continue the last, and the zoom falls through that opening.
					</p>
					<div className="quilt-actions">
						<button type="button" className="quilt-choose" onClick={() => inputRef.current?.click()}>
							Choose pictures
						</button>
						<p className="quilt-hint">or drop them here</p>
					</div>
					{status ? (
						<p className="quilt-note" aria-live="polite">
							{status}
						</p>
					) : null}
				</div>
			) : (
				<div
					className="quilt-dock"
					onPointerEnter={() => {
						overDock.current = true;
						setIdle(false);
					}}
					onPointerLeave={() => {
						overDock.current = false;
					}}
				>
					<div className="quilt-strip" role="list">
						{frames.map((frame, index) => (
							<div
								key={frame.id}
								role="listitem"
								className={index === cursor ? "quilt-thumb is-current" : "quilt-thumb"}
								onDragOver={(event) => {
									if (dragFrom.current < 0) return;
									event.preventDefault();
									event.stopPropagation();
									event.dataTransfer.dropEffect = "move";
								}}
								onDrop={(event) => {
									if (event.dataTransfer.files.length > 0) return;
									event.preventDefault();
									event.stopPropagation();
									moveFrame(dragFrom.current, index);
									dragFrom.current = -1;
								}}
							>
								<button
									type="button"
									className="quilt-thumb-hit"
									draggable
									aria-label={`Show ${frame.name}`}
									aria-current={index === cursor ? "true" : undefined}
									onClick={() => {
										if (performance.now() - draggedAt.current < 250) return;
										jump(index);
									}}
									onDragStart={(event) => {
										draggedAt.current = performance.now();
										dragFrom.current = index;
										event.dataTransfer.effectAllowed = "move";
										event.dataTransfer.setData("text/plain", String(frame.id));
									}}
									onDragEnd={() => {
										dragFrom.current = -1;
									}}
								>
									<img src={frame.url} alt="" draggable={false} />
								</button>
								<button
									type="button"
									className="quilt-x"
									aria-label={`Remove ${frame.name}`}
									onClick={() => removeFrame(frame.id)}
								>
									×
								</button>
							</div>
						))}
					</div>
					<div className="quilt-bar">
						<button type="button" onClick={togglePlay} aria-pressed={playing}>
							{playing ? "Pause" : "Play"}
						</button>
						<p className="quilt-count">
							{cursor + 1} / {frames.length}
						</p>
						{current ? <p className="quilt-name">{current.name}</p> : null}
						<p className="quilt-help">Scroll or drag to move</p>
						<button type="button" onClick={() => inputRef.current?.click()}>
							Add
						</button>
						<button type="button" onClick={clearAll}>
							Clear
						</button>
					</div>
					{status ? (
						<p className="quilt-note is-on-quilt" aria-live="polite">
							{status}
						</p>
					) : null}
				</div>
			)}

			{dragOver ? (
				<div className="quilt-veil">
					<p>{empty ? "Drop pictures" : "Add to the quilt"}</p>
				</div>
			) : null}
		</div>
	);
}
