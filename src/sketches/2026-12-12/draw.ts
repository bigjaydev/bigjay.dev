import { DX, DY, at, type Dir, type Kind, type World } from "./sim";

const VOID = "#0c1214";
const TUNNEL = "#121a1d";
const DIRT = ["#6b4e34", "#745536", "#62462f"];
const DIRT_LIGHT = "#8d6a45";
const STEEL = "#1a2428";
const STEEL_FACE = "#2b3b42";
const RIVET = "#8ea3ab";
const BRICK = "#6e3b32";
const MORTAR = "#2a1614";
const STONE = "#e4d9c8";
const STONE_DARK = "#b7aa96";
const GEM = "#6ecfc4";
const GEM_DEEP = "#1a5c58";
const GEM_LIGHT = "#e7fffb";
const COAT = "#f3e6c8";
const HELMET = "#243038";
const SKIN = "#f6ead4";
const LAMP = "#ffe7a3";
const FLY = "#f0a04a";
const FLY_HOT = "#fff1d0";
const MOTH = "#e56b8a";
const MOTH_DEEP = "#8d3454";
const TIMBER = "#a07848";

function hash(x: number, y: number): number {
	let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return (n ^ (n >>> 16)) >>> 0;
}

function round(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	ctx.beginPath();
	ctx.roundRect(x, y, w, h, r);
}

export function paint(
	ctx: CanvasRenderingContext2D,
	world: World,
	alpha: number,
	width: number,
	height: number,
	reduced: boolean,
	now: number,
) {
	const slide = reduced ? 1 : Math.min(1, Math.max(0, alpha));
	const tile = Math.max(8, Math.floor(Math.min((width - 20) / world.w, (height - 20) / world.h)));
	const ox = Math.floor((width - tile * world.w) / 2);
	const oy = Math.floor((height - tile * world.h) / 2);

	ctx.fillStyle = VOID;
	ctx.fillRect(0, 0, width, height);

	ctx.save();
	if (!reduced && world.shake > 0) {
		const mag = world.shake * Math.max(0.35, tile / 32);
		const jx = ((hash(world.frame, 3) % 1000) / 1000 - 0.5) * 2 * mag;
		const jy = ((hash(world.frame, 9) % 1000) / 1000 - 0.5) * 2 * mag;
		ctx.translate(jx, jy);
	}

	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			const cell = at(world, x, y);
			if (!cell) continue;
			drawTerrain(ctx, world, cell.k, ox + x * tile, oy + y * tile, tile, x, y, now);
		}
	}

	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			const cell = at(world, x, y);
			if (!cell) continue;
			const px = ox + (cell.ox + (x - cell.ox) * slide) * tile;
			const py = oy + (cell.oy + (y - cell.oy) * slide) * tile;
			if (cell.k === "boulder" || cell.k === "diamond") {
				drawItem(ctx, cell.k, px, py, tile, x, y, cell.fall, cell.punch, now);
			} else if (cell.k === "firefly" || cell.k === "butterfly") {
				drawCreature(ctx, cell.k, px, py, tile, now, x + y);
			} else if (cell.k === "player") {
				const moving = cell.ox !== x || cell.oy !== y;
				drawPlayer(ctx, px, py, tile, world.face, moving, now);
			}
		}
	}

	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			const cell = at(world, x, y);
			if (cell?.k === "boom") drawBoom(ctx, ox + x * tile, oy + y * tile, tile, cell.age);
		}
	}

	for (const spark of world.sparks) {
		const t = spark.life / spark.max;
		const n = hash(spark.x * 5 + spark.life, spark.y * 3);
		const jitter = ((n % 100) / 100 - 0.5) * tile * 0.7 * (1 - t);
		const jy = (((n >> 8) % 100) / 100 - 0.5) * tile * 0.7 * (1 - t);
		ctx.globalAlpha = t;
		ctx.fillStyle = spark.kind === "gem" ? GEM_LIGHT : DIRT_LIGHT;
		const size = Math.max(1, tile * 0.08);
		ctx.fillRect(
			ox + spark.x * tile + tile / 2 + jitter,
			oy + spark.y * tile + tile / 2 + jy,
			size,
			size,
		);
		ctx.globalAlpha = 1;
	}

	const player = at(world, world.px, world.py);
	if (player?.k === "player" || world.phase === "dying") {
		const px = player
			? ox + (player.ox + (world.px - player.ox) * slide) * tile + tile / 2
			: ox + world.px * tile + tile / 2;
		const py = player
			? oy + (player.oy + (world.py - player.oy) * slide) * tile + tile / 2
			: oy + world.py * tile + tile / 2;
		const glow = ctx.createRadialGradient(px, py, tile * 0.2, px, py, tile * 3.4);
		glow.addColorStop(0, "rgba(255, 214, 140, 0.18)");
		glow.addColorStop(1, "rgba(255, 214, 140, 0)");
		ctx.fillStyle = glow;
		ctx.fillRect(ox, oy, tile * world.w, tile * world.h);
	}

	const vignette = ctx.createRadialGradient(
		width / 2,
		height / 2,
		Math.min(width, height) * 0.28,
		width / 2,
		height / 2,
		Math.max(width, height) * 0.62,
	);
	vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
	vignette.addColorStop(1, "rgba(0, 0, 0, 0.28)");
	ctx.fillStyle = vignette;
	ctx.fillRect(0, 0, width, height);

	if (world.phase === "dying") {
		ctx.fillStyle = "rgba(120, 24, 16, 0.18)";
		ctx.fillRect(0, 0, width, height);
	}

	ctx.restore();
}

function drawTerrain(
	ctx: CanvasRenderingContext2D,
	world: World,
	kind: Kind,
	x: number,
	y: number,
	s: number,
	gx: number,
	gy: number,
	now: number,
) {
	if (kind === "steel") {
		ctx.fillStyle = STEEL;
		ctx.fillRect(x, y, s, s);
		ctx.fillStyle = STEEL_FACE;
		ctx.fillRect(x + 1, y + 1, s - 2, s - 2);
		if (hash(gx, gy) % 2 === 0) {
			ctx.fillStyle = RIVET;
			const r = Math.max(1, s * 0.06);
			ctx.fillRect(x + s * 0.5 - r, y + s * 0.5 - r, r * 2, r * 2);
		}
		return;
	}

	if (kind === "brick") {
		ctx.fillStyle = BRICK;
		ctx.fillRect(x, y, s, s);
		ctx.strokeStyle = MORTAR;
		ctx.lineWidth = Math.max(1, s * 0.06);
		const courses = 3;
		for (let i = 1; i < courses; i++) {
			const yy = y + (s * i) / courses;
			ctx.beginPath();
			ctx.moveTo(x, yy);
			ctx.lineTo(x + s, yy);
			ctx.stroke();
		}
		for (let i = 0; i < courses; i++) {
			const yy = y + (s * i) / courses;
			const off = i % 2 === 0 ? s / 4 : (s * 3) / 4;
			ctx.beginPath();
			ctx.moveTo(x + off, yy);
			ctx.lineTo(x + off, yy + s / courses);
			ctx.stroke();
		}
		return;
	}

	if (kind === "dirt") {
		ctx.fillStyle = DIRT[hash(gx, gy) % DIRT.length] ?? DIRT[0];
		ctx.fillRect(x, y, s, s);
		ctx.fillStyle = "rgba(255, 220, 170, 0.08)";
		ctx.fillRect(x, y, s, Math.max(1, s * 0.12));
		ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
		const specks = 2 + (hash(gx, gy) % 3);
		for (let i = 0; i < specks; i++) {
			const n = hash(gx + i * 3, gy + 5 + i);
			const px = x + 1 + (n % Math.max(1, s - 2));
			const py = y + 1 + ((n >> 8) % Math.max(1, s - 2));
			ctx.fillRect(px, py, Math.max(1, s * 0.07), Math.max(1, s * 0.07));
		}
		ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
		ctx.fillRect(x, y + s - 1, s, 1);
		ctx.fillRect(x + s - 1, y, 1, s);
		return;
	}

	if (kind === "exit") {
		drawExit(ctx, world, x, y, s, now);
		return;
	}

	ctx.fillStyle = TUNNEL;
	ctx.fillRect(x, y, s, s);
	const above = at(world, gx, gy - 1);
	if (above && above.k !== "empty" && above.k !== "boom" && above.k !== "player") {
		ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
		ctx.fillRect(x, y, s, Math.max(1, s * 0.14));
	}
	const n = hash(gx, gy);
	if (n % 5 === 0) {
		ctx.fillStyle = "rgba(255, 255, 255, 0.03)";
		ctx.fillRect(
			x + (n % (s - 2)),
			y + ((n >> 6) % (s - 2)),
			Math.max(1, s * 0.08),
			Math.max(1, s * 0.08),
		);
	}
}

function drawExit(
	ctx: CanvasRenderingContext2D,
	world: World,
	x: number,
	y: number,
	s: number,
	now: number,
) {
	ctx.fillStyle = "#140e0a";
	ctx.fillRect(x, y, s, s);
	const post = Math.max(2, s * 0.16);
	ctx.fillStyle = TIMBER;
	ctx.fillRect(x + s * 0.16, y + s * 0.12, post, s * 0.76);
	ctx.fillRect(x + s - s * 0.16 - post, y + s * 0.12, post, s * 0.76);
	ctx.fillRect(x + s * 0.16, y + s * 0.12, s * 0.68, post);
	if (!world.exitOpen) {
		ctx.fillStyle = "#2a2118";
		ctx.fillRect(x + s * 0.32, y + s * 0.38, s * 0.36, s * 0.14);
		return;
	}
	const pulse = 0.55 + Math.sin(now / 180) * 0.45;
	ctx.fillStyle = `rgba(255, 214, 140, ${0.45 + pulse * 0.5})`;
	ctx.fillRect(x + s * 0.32, y + s * 0.32, s * 0.36, s * 0.5);
	ctx.fillStyle = "#fff6dd";
	ctx.fillRect(x + s * 0.42, y + s * 0.42, s * 0.16, s * 0.28);
}

function drawItem(
	ctx: CanvasRenderingContext2D,
	kind: "boulder" | "diamond",
	x: number,
	y: number,
	s: number,
	gx: number,
	gy: number,
	falling: boolean,
	punch: number,
	now: number,
) {
	const cx = x + s / 2;
	const cy = y + s / 2;
	if (kind === "diamond") {
		const r = s * 0.3;
		ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
		ctx.beginPath();
		ctx.ellipse(cx, y + s * 0.78, r * 0.6, r * 0.22, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(cx, cy - r);
		ctx.lineTo(cx + r * 0.78, cy);
		ctx.lineTo(cx, cy + r);
		ctx.lineTo(cx - r * 0.78, cy);
		ctx.closePath();
		ctx.fillStyle = GEM;
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(cx, cy - r);
		ctx.lineTo(cx + r * 0.78, cy);
		ctx.lineTo(cx, cy);
		ctx.closePath();
		ctx.fillStyle = GEM_LIGHT;
		ctx.fill();
		ctx.beginPath();
		ctx.moveTo(cx, cy);
		ctx.lineTo(cx - r * 0.78, cy);
		ctx.lineTo(cx, cy + r);
		ctx.closePath();
		ctx.fillStyle = GEM_DEEP;
		ctx.fill();
		if (Math.floor(now / 180 + hash(gx, gy)) % 7 === 0) {
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(cx - s * 0.04, cy - r * 0.55, Math.max(1, s * 0.07), Math.max(1, s * 0.07));
		}
		return;
	}

	const squash = punch > 0 ? 0.82 : falling ? 1.06 : 1;
	const r = s * 0.32;
	ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
	ctx.beginPath();
	ctx.ellipse(cx, y + s * 0.8, r * 0.85, r * 0.24, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.save();
	ctx.translate(cx, cy + r * 0.15);
	ctx.scale(1 / squash, squash);
	ctx.beginPath();
	ctx.arc(0, 0, r, 0, Math.PI * 2);
	ctx.fillStyle = STONE;
	ctx.fill();
	ctx.beginPath();
	ctx.arc(-r * 0.28, -r * 0.32, r * 0.28, 0, Math.PI * 2);
	ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
	ctx.fill();
	const crack = hash(gx, gy);
	ctx.strokeStyle = STONE_DARK;
	ctx.lineWidth = Math.max(1, s * 0.04);
	ctx.beginPath();
	ctx.moveTo(-r * 0.1, r * 0.05);
	ctx.lineTo(r * 0.15, -r * 0.05 + (crack % 5));
	ctx.stroke();
	ctx.restore();
}

function drawCreature(
	ctx: CanvasRenderingContext2D,
	kind: "firefly" | "butterfly",
	x: number,
	y: number,
	s: number,
	now: number,
	salt: number,
) {
	const cx = x + s / 2;
	const cy = y + s / 2;
	const flap = Math.sin(now / (kind === "firefly" ? 70 : 140) + salt) * 0.35 + 0.65;
	if (kind === "firefly") {
		const glow = ctx.createRadialGradient(cx, cy, s * 0.05, cx, cy, s * 0.48);
		glow.addColorStop(0, "rgba(255, 186, 84, 0.55)");
		glow.addColorStop(1, "rgba(255, 186, 84, 0)");
		ctx.fillStyle = glow;
		ctx.beginPath();
		ctx.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = FLY;
		ctx.beginPath();
		ctx.ellipse(cx - s * 0.16, cy, s * 0.14 * flap, s * 0.08, -0.6, 0, Math.PI * 2);
		ctx.ellipse(cx + s * 0.16, cy, s * 0.14 * flap, s * 0.08, 0.6, 0, Math.PI * 2);
		ctx.fill();
		ctx.fillStyle = FLY_HOT;
		ctx.beginPath();
		ctx.arc(cx, cy, s * 0.1, 0, Math.PI * 2);
		ctx.fill();
		return;
	}
	ctx.fillStyle = MOTH;
	ctx.beginPath();
	ctx.ellipse(cx - s * 0.16, cy, s * 0.2 * flap, s * 0.16, -0.5, 0, Math.PI * 2);
	ctx.ellipse(cx + s * 0.16, cy, s * 0.2 * flap, s * 0.16, 0.5, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = MOTH_DEEP;
	ctx.beginPath();
	ctx.ellipse(cx, cy, s * 0.05, s * 0.16, 0, 0, Math.PI * 2);
	ctx.fill();
}

function drawPlayer(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	s: number,
	face: Dir,
	moving: boolean,
	now: number,
) {
	const cx = x + s / 2;
	const bob = moving ? Math.sin(now / 90) * s * 0.04 : 0;
	const cy = y + s / 2 + bob;
	const r = s * 0.26;
	ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
	ctx.beginPath();
	ctx.ellipse(cx, y + s * 0.82, r * 0.9, r * 0.28, 0, 0, Math.PI * 2);
	ctx.fill();

	const step = moving ? Math.sin(now / 80) * r * 0.18 : 0;
	ctx.fillStyle = "#2c241c";
	ctx.fillRect(cx - r * 0.45, cy + r * 0.55, r * 0.28, r * 0.45 + step);
	ctx.fillRect(cx + r * 0.16, cy + r * 0.55, r * 0.28, r * 0.45 - step);

	round(ctx, cx - r * 0.72, cy - r * 0.15, r * 1.44, r * 0.95, r * 0.2);
	ctx.fillStyle = COAT;
	ctx.fill();

	ctx.fillStyle = SKIN;
	ctx.beginPath();
	ctx.arc(cx, cy - r * 0.55, r * 0.46, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = HELMET;
	ctx.beginPath();
	ctx.arc(cx, cy - r * 0.62, r * 0.48, Math.PI, 0);
	ctx.fill();
	ctx.fillRect(cx - r * 0.48, cy - r * 0.62, r * 0.96, r * 0.14);

	const lx = cx + (DX[face] ?? 0) * r * 0.95;
	const ly = cy - r * 0.05 + (DY[face] ?? 0) * r * 0.7;
	ctx.fillStyle = LAMP;
	ctx.beginPath();
	ctx.arc(lx, ly, Math.max(1.5, r * 0.16), 0, Math.PI * 2);
	ctx.fill();
}

function drawBoom(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, age: number) {
	const t = 1 - age / 6;
	const r = s * (0.18 + t * 0.42);
	ctx.fillStyle = t < 0.45 ? "#fff4dc" : "#e36b32";
	ctx.globalAlpha = 0.95 - t * 0.35;
	ctx.beginPath();
	ctx.arc(x + s / 2, y + s / 2, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.globalAlpha = 1;
}
