export type Ring = {
	w: number;
	h: number;
	cx: number;
	head: { x: number; y: number; r: number };
	body: { x: number; y: number; rx: number; ry: number };
	floorY: number;
};

export type Cover = { ox: number; oy: number; dw: number; dh: number };

export function ringOf(w: number, h: number): Ring {
	const m = Math.min(w, h);
	const cx = w * 0.5;
	const r = m * 0.092;
	const head = { x: cx, y: h * 0.34, r };
	const body = {
		x: cx,
		y: head.y + r * 2.45,
		rx: r * 1.65,
		ry: r * 1.95,
	};
	return { w, h, cx, head, body, floorY: body.y + body.ry + r * 1.15 };
}

/** Object-fit: cover, in canvas pixels. */
export function coverBox(vw: number, vh: number, cw: number, ch: number): Cover {
	if (vw <= 0 || vh <= 0) return { ox: 0, oy: 0, dw: cw, dh: ch };
	const va = vw / vh;
	const ca = cw / ch;
	if (ca > va) {
		const dw = cw;
		const dh = cw / va;
		return { ox: 0, oy: (ch - dh) / 2, dw, dh };
	}
	const dh = ch;
	const dw = ch * va;
	return { ox: (cw - dw) / 2, oy: 0, dw, dh };
}

/** Selfie mirror: the viewer's left hand lands on the left of the canvas. */
export function mirrorPoint(nx: number, ny: number, cover: Cover) {
	return {
		x: cover.ox + (1 - nx) * cover.dw,
		y: cover.oy + ny * cover.dh,
	};
}
