import type { Duel } from "./duel";

export type View = {
	now: number;
	still: boolean;
	waiting: boolean;
	hold: number;
	youLift: number;
	themLift: number;
	youFlash: number;
	themFlash: number;
	youFlinch: number;
	themFlinch: number;
	wash: number;
};

const SPECKS = Array.from({ length: 22 }, (_, i) => ({
	x: (i * 0.37) % 1,
	t: (i * 0.19) % 1,
	r: 0.7 + (i % 4) * 0.35,
	v: 0.55 + (i % 5) * 0.18,
}));

export function themLiftOf(duel: Duel, now: number): number {
	if (duel.outcome === "foul" || duel.themAt <= 0) return 0;
	if (duel.phase !== "draw" && duel.phase !== "result") return 0;
	const start = duel.themAt - duel.themDelay;
	const span = Math.max(1, duel.themDelay);
	const t = clamp((now - start) / span, 0, 1);
	let lift = ease(t);
	if (duel.outcome === "you" && duel.youAt != null && duel.youAt < duel.themAt) {
		const cap = ease(clamp((duel.youAt - start) / span, 0, 1)) * 0.78;
		lift = Math.min(lift, cap);
	}
	return lift;
}

export function burst(at: number | null, now: number): number {
	if (at == null || now < at) return 0;
	const age = now - at;
	if (age > 150) return 0;
	return 1 - age / 150;
}

export function kick(at: number, now: number): number {
	const age = now - at;
	if (age < 0 || age > 420) return 0;
	return Math.sin((age / 420) * Math.PI);
}

export function paintScene(ctx: CanvasRenderingContext2D, view: View) {
	const { canvas } = ctx;
	const w = canvas.width;
	const h = canvas.height;
	const horizon = h * 0.58;
	const groundY = h * 0.84;
	const figureH = Math.min(h * 0.46, w * 0.34);
	const u = figureH / 112;

	const sky = ctx.createLinearGradient(0, 0, 0, horizon);
	sky.addColorStop(0, "#1a3038");
	sky.addColorStop(0.5, "#6e8e99");
	sky.addColorStop(1, "#d5e0e4");
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, w, horizon);

	const sunX = w * 0.5;
	const sunY = h * 0.24;
	const sunR = Math.min(w, h) * 0.048;
	ctx.fillStyle = "rgba(247, 243, 234, 0.28)";
	ctx.beginPath();
	ctx.arc(sunX, sunY, sunR * 2.1, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "#f7f3ea";
	ctx.beginPath();
	ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = "#3e5964";
	mesa(ctx, w * 0.02, horizon, w * 0.24, h * 0.09);
	mesa(ctx, w * 0.7, horizon, w * 0.28, h * 0.12);
	ctx.fillStyle = "#314852";
	mesa(ctx, w * 0.2, horizon, w * 0.16, h * 0.05);

	const ground = ctx.createLinearGradient(0, horizon, 0, h);
	ground.addColorStop(0, "#d9cbb4");
	ground.addColorStop(1, "#a89478");
	ctx.fillStyle = ground;
	ctx.fillRect(0, horizon, w, h - horizon);

	ctx.strokeStyle = "rgba(20, 28, 30, 0.28)";
	ctx.lineWidth = Math.max(1, h * 0.002);
	ctx.beginPath();
	ctx.moveTo(w * 0.12, h);
	ctx.lineTo(w * 0.44, horizon);
	ctx.moveTo(w * 0.88, h);
	ctx.lineTo(w * 0.56, horizon);
	ctx.stroke();

	falseFront(ctx, w * 0.015, horizon, w * 0.13, h * 0.2);
	falseFront(ctx, w * 0.855, horizon, w * 0.13, h * 0.18);

	if (!view.still) {
		ctx.fillStyle = "rgba(247, 243, 234, 0.32)";
		for (const speck of SPECKS) {
			const x = (speck.x + view.now * 0.000015 * speck.v) % 1;
			const y = horizon + speck.t * (h - horizon) * 0.92;
			ctx.beginPath();
			ctx.arc(x * w, y, speck.r * (h / 800), 0, Math.PI * 2);
			ctx.fill();
		}
	}

	drawCowboy(ctx, {
		x: w * 0.3,
		ground: groundY,
		face: 1,
		lift: view.themLift,
		flash: view.themFlash,
		flinch: view.themFlinch,
		u,
		player: false,
	});
	drawCowboy(ctx, {
		x: w * 0.7,
		ground: groundY,
		face: -1,
		lift: view.youLift,
		flash: view.youFlash,
		flinch: view.youFlinch,
		u,
		player: true,
	});

	ctx.fillStyle = "rgba(247, 243, 234, 0.78)";
	ctx.font = `600 ${Math.max(13, u * 3.1)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
	ctx.textAlign = "center";
	ctx.textBaseline = "bottom";
	ctx.fillText("THEM", w * 0.3, groundY - 116 * u);
	ctx.fillText("YOU", w * 0.7, groundY - 116 * u);

	if (view.waiting) {
		const alpha = view.still ? 0.7 : 0.4 + 0.28 * Math.sin(view.now / 420);
		ctx.save();
		ctx.translate(w / 2, h * 0.4);
		ctx.rotate(Math.PI / 4);
		ctx.fillStyle = `rgba(247, 243, 234, ${alpha})`;
		const s = Math.max(4, u * 1.1);
		ctx.fillRect(-s, -s, s * 2, s * 2);
		ctx.restore();
	}

	if (view.hold > 0 && view.hold < 1) {
		const mw = Math.min(w * 0.18, 220);
		const y = groundY + u * 8;
		ctx.fillStyle = "rgba(20, 28, 30, 0.28)";
		ctx.fillRect((w - mw) / 2, y, mw, Math.max(3, u * 0.6));
		ctx.fillStyle = "#f7f3ea";
		ctx.fillRect((w - mw) / 2, y, mw * view.hold, Math.max(3, u * 0.6));
	}

	if (view.wash > 0) {
		ctx.fillStyle = `rgba(247, 243, 234, ${view.wash * 0.55})`;
		ctx.fillRect(0, 0, w, h);
	}
}

function mesa(ctx: CanvasRenderingContext2D, x: number, horizon: number, bw: number, bh: number) {
	ctx.beginPath();
	ctx.moveTo(x, horizon);
	ctx.lineTo(x + bw * 0.18, horizon - bh);
	ctx.lineTo(x + bw * 0.78, horizon - bh);
	ctx.lineTo(x + bw, horizon);
	ctx.closePath();
	ctx.fill();
}

function falseFront(
	ctx: CanvasRenderingContext2D,
	x: number,
	horizon: number,
	bw: number,
	bh: number,
) {
	ctx.fillStyle = "#24343b";
	ctx.fillRect(x, horizon - bh, bw, bh);
	ctx.fillStyle = "#1a282e";
	ctx.fillRect(x - bw * 0.04, horizon - bh - bh * 0.07, bw * 1.08, bh * 0.07);
	ctx.fillStyle = "#cbb99a";
	const win = bw * 0.14;
	ctx.fillRect(x + bw * 0.18, horizon - bh * 0.72, win, win * 1.15);
	ctx.fillRect(x + bw * 0.62, horizon - bh * 0.58, win, win * 1.35);
	ctx.fillRect(x + bw * 0.4, horizon - bh * 0.28, win * 0.9, bh * 0.28);
}

type Figure = {
	x: number;
	ground: number;
	face: 1 | -1;
	lift: number;
	flash: number;
	flinch: number;
	u: number;
	player: boolean;
};

function drawCowboy(ctx: CanvasRenderingContext2D, f: Figure) {
	const { face, u } = f;
	const lift = clamp(f.lift, 0, 1);
	ctx.save();
	ctx.translate(f.x - face * f.flinch * 10 * u, f.ground);

	ctx.fillStyle = "rgba(20, 28, 30, 0.2)";
	ctx.beginPath();
	ctx.ellipse(0, -u, 18 * u, 3.4 * u, 0, 0, Math.PI * 2);
	ctx.fill();

	const ink = "#141c1e";
	ctx.fillStyle = ink;
	ctx.strokeStyle = ink;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";

	ctx.fillRect(-7.5 * u, -30 * u, 5.2 * u, 30 * u);
	ctx.fillRect(2.2 * u, -30 * u, 5.2 * u, 30 * u);
	ctx.fillRect(-9 * u, -6 * u, 8.5 * u, 5 * u);
	ctx.fillRect(1.4 * u, -6 * u, 8.5 * u, 5 * u);

	ctx.beginPath();
	ctx.moveTo(-13 * u, -78 * u);
	ctx.lineTo(13 * u, -78 * u);
	ctx.lineTo(17 * u, -28 * u);
	ctx.lineTo(-17 * u, -28 * u);
	ctx.closePath();
	ctx.fill();

	const ease = 1 - (1 - lift) * (1 - lift);
	const shoulderX = -2 * u * face;
	const shoulderY = -72 * u;
	const hangX = 22;
	const aimX = 56;
	const hangY = -32;
	const aimY = -76;
	const hx = (hangX + (aimX - hangX) * ease) * u * face;
	const hy = (hangY + (aimY - hangY) * ease) * u;

	ctx.lineWidth = 6 * u;
	ctx.beginPath();
	ctx.moveTo(shoulderX, shoulderY);
	ctx.quadraticCurveTo(
		(shoulderX + hx) / 2 + 8 * u * face * (1 - ease),
		(shoulderY + hy) / 2 + 10 * u * (1 - ease),
		hx,
		hy,
	);
	ctx.stroke();

	ctx.beginPath();
	ctx.arc(0, -88 * u, 7.4 * u, 0, Math.PI * 2);
	ctx.fill();

	ctx.beginPath();
	ctx.ellipse(0, -94 * u, 20 * u, 2.3 * u, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillRect(-6.4 * u, -104 * u, 12.8 * u, 10 * u);
	ctx.beginPath();
	ctx.ellipse(0, -104 * u, 6.4 * u, 2 * u, 0, Math.PI, 0);
	ctx.fill();

	ctx.fillStyle = f.player ? "#e6d7b0" : "#8f8268";
	ctx.fillRect(-6.4 * u, -96.2 * u, 12.8 * u, 1.8 * u);
	if (f.player) {
		ctx.beginPath();
		ctx.moveTo(-3.2 * u, -80 * u);
		ctx.lineTo(3.2 * u, -80 * u);
		ctx.lineTo(0, -71 * u);
		ctx.closePath();
		ctx.fill();
	}

	const ang = Math.atan2(hy - shoulderY, hx - shoulderX);
	revolver(ctx, hx, hy, ang, u, f.flash);

	ctx.restore();
}

function revolver(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	angle: number,
	u: number,
	flash: number,
) {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.lineWidth = Math.max(1, u * 0.55);
	ctx.strokeStyle = "#2a2118";
	ctx.fillStyle = "#f3e6c4";
	ctx.beginPath();
	ctx.rect(0, -1.6 * u, 20 * u, 3.2 * u);
	ctx.fill();
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(2.2 * u, 0.8 * u, 3 * u, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = "#141c1e";
	ctx.fillRect(-1.2 * u, 0.6 * u, 4.4 * u, 7.4 * u);
	if (flash > 0) {
		ctx.fillStyle = `rgba(247, 243, 234, ${0.35 + flash * 0.65})`;
		ctx.beginPath();
		ctx.arc(20 * u, 0, (3 + flash * 7) * u, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = `rgba(230, 215, 176, ${flash})`;
		ctx.lineWidth = 1.4 * u;
		for (let i = 0; i < 6; i++) {
			const a = (i / 6) * Math.PI * 2;
			ctx.beginPath();
			ctx.moveTo(20 * u + Math.cos(a) * 5 * u, Math.sin(a) * 5 * u);
			ctx.lineTo(20 * u + Math.cos(a) * (10 + flash * 6) * u, Math.sin(a) * (10 + flash * 6) * u);
			ctx.stroke();
		}
	}
	ctx.restore();
}

function ease(t: number): number {
	return 1 - (1 - t) * (1 - t);
}

function clamp(n: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, n));
}
