export type Feel = "pencil" | "charcoal" | "wax" | "chalk" | "ink" | "paint";

export type Mark = {
	id: string;
	name: string;
	title: string;
	feel: Feel;
	/** Core radius in CSS pixels at a firm, slow stroke. */
	radius: number;
	/** Pigment laid down per dab, before pressure. */
	flow: number;
	/** How much of the paper tooth the medium can reach. */
	tooth: number;
	/** Alpha ceiling. */
	max: number;
	wobble: number;
	/** Soft halo outside the core. */
	dust: number;
	/** How bright a dust speck must be to catch. */
	dustGate: number;
	/** Chance a spot along the stroke barely catches. */
	skip: number;
	rgb: [number, number, number];
	/** Brightness jitter. Small on flat color, larger on graphite. */
	tint: number;
	/** Dab radius along the stroke, relative to the core. */
	along: number;
	/** Dab radius across the stroke. */
	across: number;
	/** Guaranteed core. 0 is all tooth, above 1 is a wide solid spine. */
	spine: number;
	/** How much speed changes the stroke. 1 follows the hand, 0 stays even. */
	pace: number;
	/** Extra load when the hand slows. Ink pools. */
	pool: number;
	/** How fast a second pass covers. Low builds slowly. */
	cover: number;
	/** Soft edge instead of a squared graphite falloff. */
	soft: boolean;
	/** Strength of streaks dragged along the stroke. */
	streak: number;
	/** Cursor drawing. */
	glyph: "pencil" | "stick" | "crayon" | "chalk" | "pen" | "brush";
	tilt: number;
};

export type MediumId = "pencil" | "charcoal" | "wax" | "chalk" | "ink" | "paint";

export type Medium = {
	id: MediumId;
	name: string;
	hint: string;
	key: string;
	pip: string;
	variant: "text" | "chip";
	marks: string[];
};

const pencilBase = {
	feel: "pencil" as const,
	dustGate: 0.64,
	tint: 14,
	along: 0.58,
	across: 1,
	pace: 1,
	pool: 0,
	cover: 0.28,
	soft: false,
	streak: 0.12,
	glyph: "pencil" as const,
	tilt: 34,
};

const charcoalBase = {
	feel: "charcoal" as const,
	dustGate: 0.46,
	tint: 8,
	along: 0.82,
	across: 1.08,
	pace: 0.72,
	pool: 0.12,
	cover: 0.36,
	soft: true,
	streak: 0.2,
	glyph: "stick" as const,
	tilt: 26,
};

const waxBase = {
	feel: "wax" as const,
	radius: 3.6,
	flow: 0.52,
	tooth: 0.58,
	max: 220,
	wobble: 0.18,
	dust: 0.12,
	dustGate: 0.62,
	skip: 0.04,
	tint: 12,
	along: 0.46,
	across: 1.18,
	spine: 0.9,
	pace: 0.28,
	pool: 0,
	cover: 0.5,
	soft: false,
	streak: 0.28,
	glyph: "crayon" as const,
	tilt: 20,
};

const chalkBase = {
	feel: "chalk" as const,
	radius: 4.6,
	flow: 0.62,
	tooth: 0.72,
	max: 250,
	wobble: 0.5,
	dust: 0.75,
	dustGate: 0.52,
	skip: 0.03,
	tint: 8,
	along: 0.7,
	across: 1.02,
	spine: 0.95,
	pace: 0.5,
	pool: 0,
	cover: 0.6,
	soft: true,
	streak: 0.16,
	glyph: "chalk" as const,
	tilt: 18,
};

const nibBase = {
	feel: "ink" as const,
	radius: 1.35,
	flow: 0.72,
	tooth: 0.98,
	max: 255,
	wobble: 0.04,
	dust: 0,
	dustGate: 0.8,
	skip: 0,
	tint: 3,
	along: 0.7,
	across: 0.78,
	spine: 2.4,
	pace: 1,
	pool: 1.05,
	cover: 0.66,
	soft: false,
	streak: 0.04,
	glyph: "pen" as const,
	tilt: 42,
};

const paintBase = {
	feel: "paint" as const,
	radius: 7.2,
	flow: 0.62,
	tooth: 0.94,
	max: 255,
	wobble: 0.1,
	dust: 0.16,
	dustGate: 0.58,
	skip: 0,
	tint: 6,
	along: 0.86,
	across: 0.92,
	spine: 1.7,
	pace: 0.18,
	pool: 0.15,
	cover: 0.74,
	soft: true,
	streak: 0.28,
	glyph: "brush" as const,
	tilt: 36,
};

function wax(id: string, name: string, rgb: [number, number, number]): Mark {
	return { ...waxBase, id, name, title: `${name} crayon. Waxy, and the paper tooth shows through.`, rgb };
}

function chalk(id: string, name: string, rgb: [number, number, number]): Mark {
	return { ...chalkBase, id, name, title: `${name} chalk. Dry dust that sits on the sheet.`, rgb };
}

function nib(id: string, name: string, rgb: [number, number, number]): Mark {
	return { ...nibBase, id, name, title: `${name} nib. Slows into a wet pool.`, rgb };
}

function paint(id: string, name: string, rgb: [number, number, number]): Mark {
	return { ...paintBase, id, name, title: `${name}. Soft, and it covers.`, rgb };
}

export const MARKS: Record<string, Mark> = {
	"4h": {
		...pencilBase,
		id: "4h",
		name: "4H",
		title: "Hard, pale, scratchy",
		radius: 1.25,
		flow: 0.22,
		tooth: 0.4,
		max: 125,
		wobble: 0.1,
		dust: 0,
		skip: 0.16,
		rgb: [88, 86, 82],
		spine: 0.85,
	},
	hb: {
		...pencilBase,
		id: "hb",
		name: "HB",
		title: "Everyday pencil",
		radius: 2.05,
		flow: 0.34,
		tooth: 0.7,
		max: 200,
		wobble: 0.4,
		dust: 0.18,
		skip: 0.03,
		rgb: [42, 40, 38],
		spine: 1,
	},
	"2b": {
		...pencilBase,
		id: "2b",
		name: "2B",
		title: "Soft and dark",
		radius: 2.85,
		flow: 0.42,
		tooth: 0.84,
		max: 235,
		wobble: 0.32,
		dust: 0.42,
		skip: 0,
		rgb: [26, 24, 22],
		spine: 1.05,
	},
	"6b": {
		...pencilBase,
		id: "6b",
		name: "6B",
		title: "Blunt, black, dusty",
		radius: 4.1,
		flow: 0.5,
		tooth: 0.96,
		max: 255,
		wobble: 0.42,
		dust: 0.68,
		skip: 0,
		rgb: [14, 13, 12],
		spine: 1.15,
	},
	willow: {
		...charcoalBase,
		id: "willow",
		name: "Willow",
		title: "Soft stick. Dusty, and easy to push around.",
		radius: 5.6,
		flow: 0.38,
		tooth: 0.58,
		max: 225,
		wobble: 0.9,
		dust: 1,
		skip: 0.07,
		rgb: [32, 30, 28],
		spine: 0.18,
	},
	compressed: {
		...charcoalBase,
		id: "compressed",
		name: "Dense",
		title: "Compressed charcoal. Blacker, and it packs in.",
		radius: 3.5,
		flow: 0.58,
		tooth: 0.86,
		max: 255,
		wobble: 0.34,
		dust: 0.42,
		dustGate: 0.55,
		skip: 0,
		rgb: [10, 9, 8],
		spine: 0.65,
		soft: false,
		cover: 0.48,
	},
	"wax-red": wax("wax-red", "Red", [196, 48, 42]),
	"wax-orange": wax("wax-orange", "Orange", [214, 106, 32]),
	"wax-gold": wax("wax-gold", "Gold", [206, 164, 36]),
	"wax-leaf": wax("wax-leaf", "Leaf", [52, 132, 70]),
	"wax-blue": wax("wax-blue", "Blue", [36, 78, 176]),
	"wax-violet": wax("wax-violet", "Violet", [118, 64, 164]),
	"chalk-white": chalk("chalk-white", "White", [255, 253, 248]),
	"chalk-rose": chalk("chalk-rose", "Rose", [228, 142, 148]),
	"chalk-lemon": chalk("chalk-lemon", "Lemon", [232, 206, 84]),
	"chalk-sky": chalk("chalk-sky", "Sky", [132, 186, 216]),
	"chalk-moss": chalk("chalk-moss", "Moss", [96, 146, 104]),
	"ink-black": nib("ink-black", "Black", [14, 12, 11]),
	"ink-sepia": nib("ink-sepia", "Sepia", [98, 54, 30]),
	"ink-indigo": nib("ink-indigo", "Indigo", [26, 34, 96]),
	"ink-wash": {
		...nibBase,
		id: "ink-wash",
		name: "Wash",
		title: "Wet brush. A soft edge that deepens if you linger.",
		radius: 5.2,
		flow: 0.42,
		tooth: 0.84,
		max: 200,
		wobble: 0.16,
		dust: 0.3,
		dustGate: 0.6,
		rgb: [16, 14, 12],
		along: 0.9,
		across: 0.96,
		spine: 1.25,
		pool: 0.7,
		cover: 0.38,
		soft: true,
		streak: 0.18,
		glyph: "brush",
		tilt: 34,
	},
	"paint-red": paint("paint-red", "Red", [176, 40, 34]),
	"paint-ochre": paint("paint-ochre", "Ochre", [188, 132, 42]),
	"paint-sap": paint("paint-sap", "Sap", [42, 108, 58]),
	"paint-blue": paint("paint-blue", "Blue", [32, 62, 148]),
	"paint-white": paint("paint-white", "White", [246, 244, 238]),
};

export const MEDIA: Medium[] = [
	{
		id: "pencil",
		name: "Pencil",
		hint: "Grainy lead. A faster stroke stays light.",
		key: "p",
		pip: "#3a3834",
		variant: "text",
		marks: ["4h", "hb", "2b", "6b"],
	},
	{
		id: "charcoal",
		name: "Charcoal",
		hint: "Soft dust that packs to black.",
		key: "c",
		pip: "#1c1b19",
		variant: "text",
		marks: ["willow", "compressed"],
	},
	{
		id: "wax",
		name: "Wax",
		hint: "Crayon. The tooth of the paper shows through.",
		key: "w",
		pip: "#c4302a",
		variant: "chip",
		marks: ["wax-red", "wax-orange", "wax-gold", "wax-leaf", "wax-blue", "wax-violet"],
	},
	{
		id: "chalk",
		name: "Chalk",
		hint: "Dry pastel. It sits on top of darker marks.",
		key: "k",
		pip: "#84b6d4",
		variant: "chip",
		marks: ["chalk-white", "chalk-rose", "chalk-lemon", "chalk-sky", "chalk-moss"],
	},
	{
		id: "ink",
		name: "Ink",
		hint: "A nib that pools when you slow down.",
		key: "i",
		pip: "#141210",
		variant: "text",
		marks: ["ink-black", "ink-sepia", "ink-indigo", "ink-wash"],
	},
	{
		id: "paint",
		name: "Paint",
		hint: "Soft brush. It covers the sheet.",
		key: "a",
		pip: "#243e94",
		variant: "chip",
		marks: ["paint-red", "paint-ochre", "paint-sap", "paint-blue", "paint-white"],
	},
];

export function getMark(id: string): Mark {
	return MARKS[id] ?? MARKS.hb;
}

export function mediumByMark(id: string): Medium {
	return MEDIA.find((medium) => medium.marks.includes(id)) ?? MEDIA[0];
}

const ERASER_RADIUS = 9;

type Mode = "mark" | "erase";

type Dab = { x: number; y: number; p: number; dist: number };

type Stroke = {
	mode: Mode;
	mark: string;
	size: number;
	phase: number;
	points: Dab[];
};

export type HistoryState = {
	canUndo: boolean;
	canRedo: boolean;
	drawn: boolean;
};

type Snap = { w: number; h: number; data: Uint8ClampedArray };

const SNAP_LIMIT = 4;

function clamp(n: number, min: number, max: number) {
	return Math.max(min, Math.min(max, n));
}

function hash(ix: number, iy: number) {
	let n = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t: number) {
	return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number) {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const tx = fade(x - x0);
	const ty = fade(y - y0);
	const a = hash(x0, y0);
	const b = hash(x0 + 1, y0);
	const c = hash(x0, y0 + 1);
	const d = hash(x0 + 1, y0 + 1);
	return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** 1 when the hand is creeping, near 0.45 when it flicks. */
function paceFromSpeed(pxPerMs: number) {
	const t = Math.log(Math.max(0.015, pxPerMs));
	const u = clamp((t - Math.log(0.07)) / (Math.log(2.4) - Math.log(0.07)), 0, 1);
	return 1 - u * 0.55;
}

/** How loaded this dab is. Ink swells when the hand slows. Paint stays even. */
function strokeWeight(mark: Mark, pressure: number) {
	if (mark.pool > 0) {
		return clamp(pressure * (1 + mark.pool * Math.max(0, pressure - 0.32)), 0.18, 1.5);
	}
	if (mark.pace < 1) {
		return mark.pace * pressure + (1 - mark.pace) * (0.62 + 0.38 * pressure);
	}
	return pressure;
}

function paintPaper(ctx: CanvasRenderingContext2D, w: number, h: number) {
	const step = 2;
	const pw = Math.max(1, Math.ceil(w / step));
	const ph = Math.max(1, Math.ceil(h / step));
	const image = ctx.createImageData(pw, ph);
	const data = image.data;
	for (let y = 0; y < ph; y++) {
		const gy = y * step;
		const row = y * pw;
		for (let x = 0; x < pw; x++) {
			const gx = x * step;
			const n = hash(gx >> 1, gy >> 1);
			const pulp = hash(gx >> 5, gy >> 2) > 0.9 ? (hash(gx + 3, gy) > 0.5 ? -10 : 7) : 0;
			const speck = n > 0.94 ? 9 : 0;
			const wash = Math.sin(gx * 0.004) * Math.cos(gy * 0.0035) * 4;
			const g = (n - 0.5) * 11 + pulp + speck + wash;
			const i = (row + x) * 4;
			data[i] = clamp(246 + g, 0, 255);
			data[i + 1] = clamp(241 + g * 0.94, 0, 255);
			data[i + 2] = clamp(230 + g * 0.8, 0, 255);
			data[i + 3] = 255;
		}
	}
	const tile = document.createElement("canvas");
	tile.width = pw;
	tile.height = ph;
	const tileCtx = tile.getContext("2d");
	if (!tileCtx) return;
	tileCtx.putImageData(image, 0, 0);
	ctx.imageSmoothingEnabled = true;
	ctx.drawImage(tile, 0, 0, w, h);
	const vignette = ctx.createRadialGradient(
		w * 0.5,
		h * 0.42,
		Math.min(w, h) * 0.15,
		w * 0.5,
		h * 0.5,
		Math.max(w, h) * 0.72,
	);
	vignette.addColorStop(0, "rgba(90, 68, 40, 0)");
	vignette.addColorStop(1, "rgba(90, 68, 40, 0.05)");
	ctx.fillStyle = vignette;
	ctx.fillRect(0, 0, w, h);
}

export class Sheet {
	mark = "hb";
	erasing = false;
	size = 1.1;

	private readonly paper: HTMLCanvasElement;
	private readonly lead: HTMLCanvasElement;
	private readonly onHistory: (state: HistoryState) => void;

	private ctx: CanvasRenderingContext2D | null = null;
	private image: ImageData | null = null;
	private dpr = 1;
	private cssW = 0;
	private cssH = 0;
	private pendingW = 0;
	private pendingH = 0;
	private resizeFrame = 0;
	private needsSize = false;
	private dead = false;

	private docs: Stroke[][] = [[]];
	private index = 0;
	private bitmaps = new Map<number, Snap>();

	private drawing = false;
	private live: Stroke | null = null;
	private lastX = 0;
	private lastY = 0;
	private lastP = 0;
	private remain = 0;
	private traveled = 0;
	private pace = 0.78;
	private lastRawX = 0;
	private lastRawY = 0;
	private lastTime = 0;
	private recording = true;

	private frame = 0;
	private dirty = { x: 0, y: 0, x2: 0, y2: 0, on: false };

	constructor(
		paper: HTMLCanvasElement,
		lead: HTMLCanvasElement,
		onHistory: (state: HistoryState) => void,
	) {
		this.paper = paper;
		this.lead = lead;
		this.onHistory = onHistory;
	}

	resize(cssW: number, cssH: number) {
		this.pendingW = cssW;
		this.pendingH = cssH;
		if (this.drawing) {
			this.needsSize = true;
			return;
		}
		if (!this.image) {
			this.applySize();
			return;
		}
		if (this.resizeFrame) return;
		this.resizeFrame = requestAnimationFrame(() => {
			this.resizeFrame = 0;
			if (this.dead) return;
			if (this.drawing) {
				this.needsSize = true;
				return;
			}
			this.applySize();
		});
	}

	destroy() {
		this.dead = true;
		if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
		if (this.frame) cancelAnimationFrame(this.frame);
	}

	down(x: number, y: number, time: number, rawPressure: number, pen: boolean, forceErase: boolean) {
		if (!this.image || this.drawing) return;
		this.remember();
		this.pace = 0.78;
		this.lastRawX = x;
		this.lastRawY = y;
		this.lastTime = time;
		const p = this.pressure(pen, rawPressure, x, y, time, true);
		this.live = {
			mode: forceErase || this.erasing ? "erase" : "mark",
			mark: this.mark,
			size: this.size,
			phase: Math.random() * 40,
			points: [],
		};
		this.drawing = true;
		this.traveled = 0;
		this.lastX = x;
		this.lastY = y;
		this.lastP = p;
		this.remain = this.spacingFor(this.live, p);
		this.place(x, y, p, 0);
		this.emit();
	}

	move(x: number, y: number, time: number, rawPressure: number, pen: boolean) {
		const stroke = this.live;
		if (!this.drawing || !stroke) return;
		const p = this.pressure(pen, rawPressure, x, y, time, false);
		const sx = this.lastX;
		const sy = this.lastY;
		const sp = this.lastP;
		const dx = x - sx;
		const dy = y - sy;
		const seg = Math.hypot(dx, dy);
		if (seg < 0.0001) {
			this.lastP = p;
			return;
		}
		const ux = dx / seg;
		const uy = dy / seg;
		let left = seg;
		let consumed = 0;
		while (this.remain <= left) {
			consumed += this.remain;
			const t = consumed / seg;
			this.traveled += this.remain;
			this.place(sx + ux * consumed, sy + uy * consumed, sp + (p - sp) * t, this.traveled);
			left -= this.remain;
			this.remain = this.spacingFor(stroke, sp + (p - sp) * t);
		}
		this.remain -= left;
		this.lastX = x;
		this.lastY = y;
		this.lastP = p;
	}

	up() {
		const stroke = this.live;
		if (!this.drawing || !stroke) return;
		const last = stroke.points[stroke.points.length - 1];
		if (last) {
			const gap = Math.hypot(this.lastX - last.x, this.lastY - last.y);
			if (gap > 0.2) this.place(this.lastX, this.lastY, this.lastP, this.traveled + gap);
		}
		this.drawing = false;
		if (stroke.points.length) this.commit(stroke);
		this.live = null;
		this.flush();
		this.emit();
		if (this.needsSize) {
			this.needsSize = false;
			this.applySize();
		}
	}

	undo() {
		if (this.drawing || this.index === 0) return;
		this.index -= 1;
		this.restore();
		this.emit();
	}

	redo() {
		if (this.drawing || this.index >= this.docs.length - 1) return;
		this.index += 1;
		this.restore();
		this.emit();
	}

	clear() {
		if (this.drawing || this.docs[this.index].length === 0) return;
		this.push([]);
		this.restore();
		this.emit();
	}

	private applySize() {
		const cssW = Math.max(1, Math.round(this.pendingW));
		const cssH = Math.max(1, Math.round(this.pendingH));
		const dpr = Math.min(2, window.devicePixelRatio || 1);
		if (cssW === this.cssW && cssH === this.cssH && dpr === this.dpr && this.image) return;
		this.cssW = cssW;
		this.cssH = cssH;
		this.dpr = dpr;
		const w = Math.max(1, Math.round(cssW * dpr));
		const h = Math.max(1, Math.round(cssH * dpr));
		this.paper.width = w;
		this.paper.height = h;
		this.lead.width = w;
		this.lead.height = h;
		const paperCtx = this.paper.getContext("2d");
		const leadCtx = this.lead.getContext("2d");
		if (!paperCtx || !leadCtx) return;
		this.ctx = leadCtx;
		this.image = leadCtx.createImageData(w, h);
		this.bitmaps.clear();
		paintPaper(paperCtx, w, h);
		this.replay();
	}

	private pressure(pen: boolean, raw: number, x: number, y: number, time: number, first: boolean) {
		if (!first) {
			const dt = Math.max(8, time - this.lastTime);
			const speed = Math.hypot(x - this.lastRawX, y - this.lastRawY) / dt;
			const next = paceFromSpeed(speed);
			this.pace += (next - this.pace) * 0.45;
		}
		this.lastRawX = x;
		this.lastRawY = y;
		this.lastTime = time;
		if (pen && raw > 0) return clamp(0.06 + raw * 0.94 * (0.6 + 0.4 * this.pace), 0.05, 1);
		return clamp(this.pace, 0.4, 1);
	}

	private spacingFor(stroke: Stroke, p: number) {
		const base = stroke.mode === "erase" ? ERASER_RADIUS : getMark(stroke.mark).radius;
		return Math.max(0.35, base * stroke.size * (0.48 + 0.52 * p) * 0.38);
	}

	private place(x: number, y: number, p: number, dist: number) {
		if (!this.live) return;
		const prev = this.live.points.length ? this.live.points[this.live.points.length - 1] : null;
		const dab: Dab = { x, y, p, dist };
		this.stamp(this.live, dab, prev);
		this.live.points.push(dab);
		this.schedule();
	}

	private stamp(stroke: Stroke, dab: Dab, prev: Dab | null) {
		const image = this.image;
		if (!image) return;
		const mark = getMark(stroke.mark);
		const erase = stroke.mode === "erase";
		const scale = image.width / this.cssW;
		const angle = prev ? Math.atan2(dab.y - prev.y, dab.x - prev.x) : -0.4;
		const taper = erase
			? 1
			: clamp(
					dab.dist / Math.max(6, mark.radius * stroke.size * (mark.feel === "ink" ? 4.2 : 2.6)),
					mark.feel === "ink" ? 0.18 : 0.4,
					1,
				);
		const pressure = clamp(dab.p * taper, 0.05, 1);
		const weight = strokeWeight(mark, pressure);
		const base = erase ? ERASER_RADIUS : mark.radius;
		const radius = Math.max(0.65, base * stroke.size * (0.58 + 0.42 * Math.min(weight, 1.35)) * scale);
		const along = radius * (erase ? 0.86 : mark.along);
		const across = radius * (erase ? 0.86 : mark.across);
		const outer = erase || mark.dust <= 0 ? 1 : 1.12 + mark.dust * 0.85;
		const wobble = erase ? 0.12 : mark.wobble;
		const side =
			Math.sin(dab.dist * 0.24 + stroke.phase) * wobble +
			Math.sin(dab.dist * 0.07 + stroke.phase * 1.7) * wobble * 0.45;
		const cos = Math.cos(angle);
		const sin = Math.sin(angle);
		const cx = (dab.x - sin * side) * scale;
		const cy = (dab.y + cos * side) * scale;
		const pad = Math.ceil(Math.max(along, across) * outer + 2);
		const x0 = Math.max(0, Math.floor(cx - pad));
		const y0 = Math.max(0, Math.floor(cy - pad));
		const x1 = Math.min(image.width - 1, Math.ceil(cx + pad));
		const y1 = Math.min(image.height - 1, Math.ceil(cy + pad));
		if (x1 < x0 || y1 < y0) return;

		const invAlong = 1 / (along * along);
		const invAcross = 1 / (across * across);
		const invAlongOuter = invAlong / (outer * outer);
		const invAcrossOuter = invAcross / (outer * outer);
		const data = image.data;
		const width = image.width;

		let thin = 1;
		if (!erase && mark.skip > 0) {
			const n = valueNoise(dab.dist * 0.3 + stroke.phase, 8.2);
			if (n < mark.skip) thin = mark.feel === "wax" ? 0.22 : 0.18;
		}

		const [cr, cg, cb] = mark.rgb;

		for (let iy = y0; iy <= y1; iy++) {
			const row = iy * width;
			for (let ix = x0; ix <= x1; ix++) {
				const dx = ix + 0.5 - cx;
				const dy = iy + 0.5 - cy;
				const lx = dx * cos + dy * sin;
				const ly = -dx * sin + dy * cos;
				const core = lx * lx * invAlong + ly * ly * invAcross;
				const outerD = lx * lx * invAlongOuter + ly * ly * invAcrossOuter;
				if (outerD >= 1) continue;

				const dusty = core >= 1;
				let falloff = dusty ? (1 - outerD) * 0.65 : 1 - core;
				falloff = mark.soft || erase ? Math.sqrt(Math.max(falloff, 0)) : falloff * falloff;

				const sx = ix * cos + iy * sin;
				const sy = -ix * sin + iy * cos;
				const broad = valueNoise(sx * 0.09 + stroke.phase, sy * 0.24);
				const grit = valueNoise(sx * 0.22 + 17, sy * 0.58 + stroke.phase);
				const peak = broad * 0.62 + grit * 0.38;

				const i = (row + ix) * 4;
				if (erase) {
					const alpha = data[i + 3];
					if (alpha < 1) continue;
					const reach = (0.5 + 0.5 * pressure) * Math.pow(falloff, 0.35);
					if (peak < 1 - reach && falloff < 0.45) continue;
					const lift = Math.min(0.97, (0.55 + 0.45 * pressure) * (0.28 + 0.72 * falloff));
					data[i + 3] = alpha * (1 - lift);
					continue;
				}

				const spine = lx * lx * invAlong * 6.5 + ly * ly * invAcross * 8;
				const inSpine = !dusty && mark.spine > 0 && spine < mark.spine && falloff > 0.18;
				if (dusty) {
					if (peak < mark.dustGate) continue;
				} else if (!inSpine) {
					const reach = mark.tooth * (0.42 + 0.58 * Math.min(weight, 1)) * Math.pow(falloff, 0.7);
					if (peak < 1 - Math.min(0.98, reach)) continue;
				}

				const alpha = data[i + 3];
				if (alpha >= mark.max) continue;
				const room = 1 - alpha / mark.max;
				const streak = 1 - mark.streak * 0.55 + mark.streak * valueNoise(sx * 0.07 + stroke.phase, 3.5);
				const grain = dusty ? 0.35 : inSpine ? 0.72 + 0.28 * peak : 0.48 + 0.52 * peak;
				const deposit = falloff * Math.min(weight, 1.4) * mark.flow * thin * streak * grain;
				const add = deposit * (mark.cover + (1 - mark.cover) * room) * 255;
				if (add < 0.35) continue;
				const tint = (peak - 0.5) * mark.tint;
				data[i] = clamp(cr + tint, 0, 255);
				data[i + 1] = clamp(cg + tint * 0.92, 0, 255);
				data[i + 2] = clamp(cb + tint * 0.84, 0, 255);
				data[i + 3] = Math.min(mark.max, alpha + add);
			}
		}

		if (this.recording) this.markDirty(cx - pad, cy - pad, cx + pad, cy + pad);
	}

	private markDirty(x: number, y: number, x2: number, y2: number) {
		if (!this.dirty.on) {
			this.dirty.x = x;
			this.dirty.y = y;
			this.dirty.x2 = x2;
			this.dirty.y2 = y2;
			this.dirty.on = true;
			return;
		}
		this.dirty.x = Math.min(this.dirty.x, x);
		this.dirty.y = Math.min(this.dirty.y, y);
		this.dirty.x2 = Math.max(this.dirty.x2, x2);
		this.dirty.y2 = Math.max(this.dirty.y2, y2);
	}

	private schedule() {
		if (this.frame || this.dead) return;
		this.frame = requestAnimationFrame(() => {
			this.frame = 0;
			this.flush();
		});
	}

	private flush() {
		const image = this.image;
		const ctx = this.ctx;
		if (!image || !ctx || !this.dirty.on) return;
		const x = Math.max(0, Math.floor(this.dirty.x));
		const y = Math.max(0, Math.floor(this.dirty.y));
		const x2 = Math.min(image.width, Math.ceil(this.dirty.x2));
		const y2 = Math.min(image.height, Math.ceil(this.dirty.y2));
		this.dirty.on = false;
		if (x2 <= x || y2 <= y) return;
		ctx.putImageData(image, 0, 0, x, y, x2 - x, y2 - y);
	}

	private commit(stroke: Stroke) {
		this.push(this.docs[this.index].concat(stroke));
		this.remember();
	}

	private push(strokes: Stroke[]) {
		for (const key of this.bitmaps.keys()) {
			if (key > this.index) this.bitmaps.delete(key);
		}
		this.docs = this.docs.slice(0, this.index + 1);
		this.docs.push(strokes);
		this.index = this.docs.length - 1;
		while (this.docs.length > 80) {
			this.docs.shift();
			this.index -= 1;
			this.bitmaps.clear();
		}
	}

	private remember() {
		const image = this.image;
		if (!image || this.docs[this.index].length === 0) return;
		if (this.bitmaps.has(this.index)) return;
		this.bitmaps.set(this.index, { w: image.width, h: image.height, data: image.data.slice() });
		if (this.bitmaps.size <= SNAP_LIMIT) return;
		const keys = [...this.bitmaps.keys()].sort((a, b) => a - b);
		while (keys.length > SNAP_LIMIT) {
			const drop = keys.shift();
			if (drop !== undefined && drop !== this.index) this.bitmaps.delete(drop);
			else break;
		}
	}

	private restore() {
		const image = this.image;
		const strokes = this.docs[this.index];
		if (image && this.ctx && strokes.length === 0) {
			image.data.fill(0);
			this.ctx.putImageData(image, 0, 0);
			this.dirty.on = false;
			return;
		}
		const snap = this.bitmaps.get(this.index);
		if (image && snap && snap.w === image.width && snap.h === image.height) {
			image.data.set(snap.data);
			this.ctx?.putImageData(image, 0, 0);
			this.dirty.on = false;
			return;
		}
		this.replay();
		this.remember();
	}

	private replay() {
		const image = this.image;
		const ctx = this.ctx;
		if (!image || !ctx) return;
		image.data.fill(0);
		this.recording = false;
		for (const stroke of this.docs[this.index]) {
			let prev: Dab | null = null;
			for (const dab of stroke.points) {
				this.stamp(stroke, dab, prev);
				prev = dab;
			}
		}
		this.recording = true;
		this.dirty.on = false;
		ctx.putImageData(image, 0, 0);
	}

	private emit() {
		const strokes = this.docs[this.index];
		this.onHistory({
			canUndo: this.index > 0,
			canRedo: this.index < this.docs.length - 1,
			drawn: this.drawing || strokes.length > 0,
		});
	}
}
