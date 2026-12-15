export type Placement = { x: number; y: number; w: number; h: number };

export const FULL: Placement = { x: 0, y: 0, w: 1, h: 1 };

/** Each next picture is this fraction of its parent's width and height. */
export const PORTAL = 1 / 24;

const ANALYSIS_SHORT = 360;
const GRID_X = 6;
const GRID_Y = 4;

type Field = {
	w: number;
	h: number;
	L: Float64Array;
	a: Float64Array;
	b: Float64Array;
};

type Signature = {
	grid: Float64Array;
	borderL: number;
	borderA: number;
	borderB: number;
};

let sampleCanvas: HTMLCanvasElement | null = null;

function sampler() {
	if (!sampleCanvas) sampleCanvas = document.createElement("canvas");
	const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) throw new Error("Could not read picture pixels");
	return { canvas: sampleCanvas, ctx };
}

function analysisSize(aspect: number) {
	const safe = Number.isFinite(aspect) && aspect > 0.05 ? aspect : 1;
	if (safe >= 1) return { w: Math.round(ANALYSIS_SHORT * safe), h: ANALYSIS_SHORT };
	return { w: ANALYSIS_SHORT, h: Math.round(ANALYSIS_SHORT / safe) };
}

function srgbToLinear(channel: number) {
	const value = channel / 255;
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function rgbToLab(r: number, g: number, b: number) {
	const R = srgbToLinear(r);
	const G = srgbToLinear(g);
	const B = srgbToLinear(b);
	const x = (R * 0.4124564 + G * 0.3575761 + B * 0.1804375) / 0.95047;
	const y = R * 0.2126729 + G * 0.7151522 + B * 0.072175;
	const z = (R * 0.0193339 + G * 0.119192 + B * 0.9503041) / 1.08883;
	const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787037 * t + 16 / 116);
	const fx = f(x);
	const fy = f(y);
	const fz = f(z);
	return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)] as const;
}

function deltaE(l1: number, a1: number, b1: number, l2: number, a2: number, b2: number) {
	const dL = l1 - l2;
	const da = a1 - a2;
	const db = b1 - b2;
	return Math.sqrt(dL * dL + da * da * 1.7 + db * db * 1.7);
}

function drawCover(
	ctx: CanvasRenderingContext2D,
	bitmap: ImageBitmap,
	dx: number,
	dy: number,
	dw: number,
	dh: number,
) {
	const sourceWidth = bitmap.width;
	const sourceHeight = bitmap.height;
	if (sourceWidth < 1 || sourceHeight < 1 || dw < 1 || dh < 1) return;

	const destAspect = dw / dh;
	const sourceAspect = sourceWidth / sourceHeight;
	let sx = 0;
	let sy = 0;
	let sw = sourceWidth;
	let sh = sourceHeight;
	if (sourceAspect > destAspect) {
		sw = sourceHeight * destAspect;
		sx = (sourceWidth - sw) / 2;
	} else {
		sh = sourceWidth / destAspect;
		sy = (sourceHeight - sh) / 2;
	}
	ctx.drawImage(bitmap, sx, sy, sw, sh, dx, dy, dw, dh);
}

function integrate(values: Float64Array, w: number, h: number) {
	const stride = w + 1;
	const sum = new Float64Array(stride * (h + 1));
	for (let y = 0; y < h; y += 1) {
		let row = 0;
		for (let x = 0; x < w; x += 1) {
			row += values[y * w + x] ?? 0;
			sum[(y + 1) * stride + (x + 1)] = (sum[y * stride + (x + 1)] ?? 0) + row;
		}
	}
	return sum;
}

function rectSum(sum: Float64Array, w: number, x0: number, y0: number, x1: number, y1: number) {
	const stride = w + 1;
	return (
		(sum[y1 * stride + x1] ?? 0) -
		(sum[y0 * stride + x1] ?? 0) -
		(sum[y1 * stride + x0] ?? 0) +
		(sum[y0 * stride + x0] ?? 0)
	);
}

function fieldFrom(bitmap: ImageBitmap, aspect: number): Field {
	const { w, h } = analysisSize(aspect);
	const { canvas, ctx } = sampler();
	canvas.width = w;
	canvas.height = h;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, w, h);
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = "high";
	drawCover(ctx, bitmap, 0, 0, w, h);
	const pixels = ctx.getImageData(0, 0, w, h).data;
	const count = w * h;
	const planeL = new Float64Array(count);
	const planeA = new Float64Array(count);
	const planeB = new Float64Array(count);
	for (let index = 0; index < count; index += 1) {
		const offset = index * 4;
		const [L, a, b] = rgbToLab(pixels[offset] ?? 0, pixels[offset + 1] ?? 0, pixels[offset + 2] ?? 0);
		planeL[index] = L;
		planeA[index] = a;
		planeB[index] = b;
	}
	return { w, h, L: integrate(planeL, w, h), a: integrate(planeA, w, h), b: integrate(planeB, w, h) };
}

function meanLab(field: Field, x0: number, y0: number, x1: number, y1: number) {
	const n = (x1 - x0) * (y1 - y0);
	if (n < 1) return null;
	return {
		n,
		L: rectSum(field.L, field.w, x0, y0, x1, y1) / n,
		a: rectSum(field.a, field.w, x0, y0, x1, y1) / n,
		b: rectSum(field.b, field.w, x0, y0, x1, y1) / n,
	};
}

function childSignature(field: Field): Signature {
	const grid = new Float64Array(GRID_X * GRID_Y * 3);
	for (let row = 0; row < GRID_Y; row += 1) {
		const y0 = Math.floor((row * field.h) / GRID_Y);
		const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * field.h) / GRID_Y));
		for (let col = 0; col < GRID_X; col += 1) {
			const x0 = Math.floor((col * field.w) / GRID_X);
			const x1 = Math.max(x0 + 1, Math.floor(((col + 1) * field.w) / GRID_X));
			const sample = meanLab(field, x0, y0, Math.min(field.w, x1), Math.min(field.h, y1));
			const cell = (row * GRID_X + col) * 3;
			grid[cell] = sample?.L ?? 0;
			grid[cell + 1] = sample?.a ?? 0;
			grid[cell + 2] = sample?.b ?? 0;
		}
	}
	const insetX = Math.max(1, Math.round(field.w * 0.28));
	const insetY = Math.max(1, Math.round(field.h * 0.28));
	const whole = meanLab(field, 0, 0, field.w, field.h);
	const core =
		insetX * 2 < field.w && insetY * 2 < field.h
			? meanLab(field, insetX, insetY, field.w - insetX, field.h - insetY)
			: null;
	const wholeN = whole?.n ?? 0;
	const coreN = core?.n ?? 0;
	const borderN = wholeN - coreN;
	if (!whole || !core || borderN < 8) {
		return { grid, borderL: whole?.L ?? 0, borderA: whole?.a ?? 0, borderB: whole?.b ?? 0 };
	}
	return {
		grid,
		borderL: (whole.L * wholeN - core.L * coreN) / borderN,
		borderA: (whole.a * wholeN - core.a * coreN) / borderN,
		borderB: (whole.b * wholeN - core.b * coreN) / borderN,
	};
}

function scoreOpening(outer: Field, rx: number, ry: number, rw: number, rh: number, signature: Signature) {
	let interior = 0;
	let cells = 0;
	for (let row = 0; row < GRID_Y; row += 1) {
		const y0 = ry + Math.floor((row * rh) / GRID_Y);
		const y1 = Math.max(y0 + 1, ry + Math.floor(((row + 1) * rh) / GRID_Y));
		for (let col = 0; col < GRID_X; col += 1) {
			const x0 = rx + Math.floor((col * rw) / GRID_X);
			const x1 = Math.max(x0 + 1, rx + Math.floor(((col + 1) * rw) / GRID_X));
			const sample = meanLab(outer, x0, y0, Math.min(outer.w, x1), Math.min(outer.h, y1));
			if (!sample) continue;
			const cell = (row * GRID_X + col) * 3;
			interior += deltaE(
				sample.L,
				sample.a,
				sample.b,
				signature.grid[cell] ?? 0,
				signature.grid[cell + 1] ?? 0,
				signature.grid[cell + 2] ?? 0,
			);
			cells += 1;
		}
	}
	if (cells === 0) return Number.POSITIVE_INFINITY;
	let cost = interior / cells;

	const padX = Math.max(1, Math.round(rw * 0.9));
	const padY = Math.max(1, Math.round(rh * 0.9));
	const x0 = Math.max(0, rx - padX);
	const y0 = Math.max(0, ry - padY);
	const x1 = Math.min(outer.w, rx + rw + padX);
	const y1 = Math.min(outer.h, ry + rh + padY);
	const around = meanLab(outer, x0, y0, x1, y1);
	const inside = meanLab(outer, rx, ry, rx + rw, ry + rh);
	const ringN = (around?.n ?? 0) - (inside?.n ?? 0);
	const fullRing = (rw + padX * 2) * (rh + padY * 2) - rw * rh;
	if (around && inside && ringN > 8) {
		const ringL = (around.L * around.n - inside.L * inside.n) / ringN;
		const ringA = (around.a * around.n - inside.a * inside.n) / ringN;
		const ringB = (around.b * around.n - inside.b * inside.n) / ringN;
		cost += 0.7 * deltaE(ringL, ringA, ringB, signature.borderL, signature.borderA, signature.borderB);
		if (fullRing > 0) cost += (1 - ringN / fullRing) * 8;
	}
	return cost;
}

export const CENTERED: Placement = {
	x: (1 - PORTAL) / 2,
	y: (1 - PORTAL) / 2,
	w: PORTAL,
	h: PORTAL,
};

function portalAt(cx: number, cy: number): Placement {
	return {
		x: Math.min(Math.max(0, cx - PORTAL / 2), 1 - PORTAL),
		y: Math.min(Math.max(0, cy - PORTAL / 2), 1 - PORTAL),
		w: PORTAL,
		h: PORTAL,
	};
}

/** Where the next picture sits inside this one: a small opening the zoom travels into. */
export function placeMatch(outerBitmap: ImageBitmap, innerBitmap: ImageBitmap, aspect: number): Placement {
	const outer = fieldFrom(outerBitmap, aspect);
	const inner = fieldFrom(innerBitmap, aspect);
	const signature = childSignature(inner);
	const rw = Math.max(2, Math.round(outer.w * PORTAL));
	const rh = Math.max(2, Math.round(outer.h * PORTAL));
	const maxX = Math.max(0, outer.w - rw);
	const maxY = Math.max(0, outer.h - rh);
	const stepX = Math.max(1, Math.round(rw / 3));
	const stepY = Math.max(1, Math.round(rh / 3));

	const hits: { x: number; y: number; cost: number }[] = [];
	const consider = (rx: number, ry: number) => {
		const x = Math.min(Math.max(0, Math.round(rx)), maxX);
		const y = Math.min(Math.max(0, Math.round(ry)), maxY);
		hits.push({ x, y, cost: scoreOpening(outer, x, y, rw, rh, signature) });
	};

	for (let ry = 0; ; ry += stepY) {
		const y = Math.min(ry, maxY);
		for (let rx = 0; ; rx += stepX) {
			consider(Math.min(rx, maxX), y);
			if (rx >= maxX) break;
		}
		if (ry >= maxY) break;
	}

	const focus = (samples: { x: number; y: number; cost: number }[], strideX: number, strideY: number) => {
		let bestCost = Number.POSITIVE_INFINITY;
		for (const sample of samples) if (sample.cost < bestCost) bestCost = sample.cost;
		const slack = Math.max(1.5, bestCost * 0.04);
		const byKey = new Map<string, { x: number; y: number; cost: number }>();
		for (const sample of samples) byKey.set(`${sample.x},${sample.y}`, sample);
		const seen = new Set<string>();
		let chosen: { x: number; y: number; cost: number }[] = [];
		let chosenBest = Number.POSITIVE_INFINITY;
		for (const start of byKey.values()) {
			const key = `${start.x},${start.y}`;
			if (start.cost > bestCost + slack || seen.has(key)) continue;
			const group: { x: number; y: number; cost: number }[] = [];
			const stack = [start];
			seen.add(key);
			let groupBest = start.cost;
			while (stack.length > 0) {
				const current = stack.pop();
				if (!current) break;
				group.push(current);
				if (current.cost < groupBest) groupBest = current.cost;
				for (let oy = -strideY; oy <= strideY; oy += strideY || 1) {
					for (let ox = -strideX; ox <= strideX; ox += strideX || 1) {
						if (ox === 0 && oy === 0) continue;
						const nextKey = `${current.x + ox},${current.y + oy}`;
						const next = byKey.get(nextKey);
						if (!next || seen.has(nextKey) || next.cost > bestCost + slack) continue;
						seen.add(nextKey);
						stack.push(next);
					}
				}
			}
			if (groupBest < chosenBest - 0.05 || (Math.abs(groupBest - chosenBest) <= 0.05 && group.length > chosen.length)) {
				chosen = group;
				chosenBest = groupBest;
			}
		}
		if (chosen.length === 0) return { x: maxX / 2, y: maxY / 2 };
		let sx = 0;
		let sy = 0;
		for (const sample of chosen) {
			sx += sample.x;
			sy += sample.y;
		}
		return { x: sx / chosen.length, y: sy / chosen.length };
	};

	const coarse = focus(hits, stepX, stepY);
	hits.length = 0;
	for (let ry = coarse.y - stepY; ry <= coarse.y + stepY; ry += 1) {
		for (let rx = coarse.x - stepX; rx <= coarse.x + stepX; rx += 1) consider(rx, ry);
	}
	const best = focus(hits, 1, 1);
	const cx = (best.x + rw / 2) / outer.w;
	const cy = (best.y + rh / 2) / outer.h;
	return portalAt(cx, cy);
}

/** Shrink the view onto `target`. `t` is 0 at the whole picture and 1 when `target` fills the screen. */
export function viewCamera(target: Placement, t: number): Placement {
	const u = Math.min(1, Math.max(0, t));
	const size = target.w ** u;
	const span = 1 - target.w;
	const along = span < 1e-6 ? u : (1 - size) / span;
	return {
		x: target.x * along,
		y: target.y * along,
		w: 1 + (target.w - 1) * along,
		h: 1 + (target.h - 1) * along,
	};
}

export function nestPlacement(parent: Placement, child: Placement): Placement {
	return {
		x: parent.x + child.x * parent.w,
		y: parent.y + child.y * parent.h,
		w: parent.w * child.w,
		h: parent.h * child.h,
	};
}

export function mapPlacement(rect: Placement, camera: Placement, width: number, height: number) {
	const cw = Math.max(0.0001, camera.w);
	const ch = Math.max(0.0001, camera.h);
	return {
		x: ((rect.x - camera.x) / cw) * width,
		y: ((rect.y - camera.y) / ch) * height,
		w: (rect.w / cw) * width,
		h: (rect.h / ch) * height,
	};
}

export { drawCover };
