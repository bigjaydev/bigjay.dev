function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function easeProgress(t: number): number {
	return easeInOut(t);
}

function easeInOut(t: number): number {
	const x = clamp(t, 0, 1);
	return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

function drawLeg(
	ctx: CanvasRenderingContext2D,
	footX: number,
	lift: number,
	u: number,
	color: string,
) {
	ctx.strokeStyle = color;
	ctx.lineWidth = 3.6 * u;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();
	ctx.moveTo(footX * 0.12, -32 * u);
	ctx.quadraticCurveTo(footX * 0.72, -18 * u - lift * 0.45, footX, -4 * u - lift);
	ctx.stroke();
	ctx.fillStyle = "#241c18";
	ctx.beginPath();
	ctx.ellipse(footX - 1.6 * u, -2.2 * u - lift, 5.4 * u, 1.9 * u, -0.2, 0, Math.PI * 2);
	ctx.fill();
}

function drawFigure(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	hgt: number,
	phase: number,
	gait: number,
) {
	const u = hgt / 100;
	const step = Math.sin(phase) * gait;
	const bob = (1 - Math.abs(step)) * -3.4 * u * gait;
	const reach = 20 * u;
	const frontX = -reach * step;
	const backX = reach * step;
	const frontLift = Math.max(0, Math.cos(phase)) * 11 * u * gait;
	const backLift = Math.max(0, -Math.cos(phase)) * 11 * u * gait;
	const sway = step * 3.2 * u;

	ctx.save();
	ctx.translate(x, y + bob);

	ctx.fillStyle = "rgba(92, 68, 40, 0.32)";
	ctx.beginPath();
	ctx.ellipse(hgt * 0.46, u * 1.4, hgt * 0.62, hgt * 0.02, 0.42, 0, Math.PI * 2);
	ctx.fill();

	ctx.rotate(step * -0.08);

	drawLeg(ctx, backX, backLift, u, "#2f5d86");

	ctx.fillStyle = "#2a5476";
	ctx.beginPath();
	ctx.moveTo(1 * u, -76 * u);
	ctx.lineTo(9 * u, -68 * u);
	ctx.quadraticCurveTo(12 * u + sway, -42 * u, 8 * u + sway, -22 * u);
	ctx.lineTo(-2 * u + sway * 0.4, -20 * u);
	ctx.quadraticCurveTo(-9 * u, -40 * u, -5 * u, -66 * u);
	ctx.closePath();
	ctx.fill();

	ctx.fillStyle = "#3f709c";
	ctx.beginPath();
	ctx.moveTo(0, -78 * u);
	ctx.quadraticCurveTo(7 * u, -70 * u, 8 * u + sway * 0.3, -48 * u);
	ctx.quadraticCurveTo(10 * u + sway, -34 * u, 6 * u + sway, -22 * u);
	ctx.lineTo(-3 * u + sway * 0.35, -20 * u);
	ctx.quadraticCurveTo(-8 * u, -36 * u, -5 * u, -64 * u);
	ctx.quadraticCurveTo(-3 * u, -74 * u, 0, -78 * u);
	ctx.closePath();
	ctx.fill();

	ctx.strokeStyle = "#e7d7b0";
	ctx.lineWidth = 1.6 * u;
	ctx.beginPath();
	ctx.moveTo(-4 * u, -50 * u);
	ctx.lineTo(7 * u, -48 * u);
	ctx.stroke();

	ctx.save();
	ctx.translate(1 * u, -62 * u);
	ctx.rotate(-0.9 + step * 0.7);
	ctx.fillStyle = "#2c587f";
	ctx.beginPath();
	ctx.ellipse(0, 8 * u, 2.6 * u, 9 * u, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	drawLeg(ctx, frontX, frontLift, u, "#3f709c");

	ctx.fillStyle = "#f0c9ae";
	ctx.beginPath();
	ctx.ellipse(-0.5 * u, -80 * u, 2.2 * u, 3.2 * u, 0, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = "#f3d0b8";
	ctx.beginPath();
	ctx.ellipse(-1.2 * u, -86 * u, 5 * u, 6.2 * u, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	ctx.moveTo(-5.2 * u, -87 * u);
	ctx.lineTo(-8.4 * u, -84.6 * u);
	ctx.lineTo(-5 * u, -83 * u);
	ctx.closePath();
	ctx.fill();

	ctx.fillStyle = "#2a211c";
	ctx.beginPath();
	ctx.arc(-3.1 * u, -87.4 * u, 0.7 * u, 0, Math.PI * 2);
	ctx.fill();

	ctx.fillStyle = "#16100d";
	ctx.beginPath();
	ctx.ellipse(1.4 * u, -90 * u, 5.8 * u, 4.4 * u, -0.25, 0, Math.PI * 2);
	ctx.fill();
	ctx.beginPath();
	ctx.ellipse(6.2 * u, -91.5 * u, 2.8 * u, 2.7 * u, 0.4, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = "#8d3b3b";
	ctx.beginPath();
	ctx.ellipse(8.2 * u, -90 * u, 1.8 * u, 0.9 * u, 0.8, 0, Math.PI * 2);
	ctx.fill();

	ctx.restore();
}

export function paintWalker(ctx: CanvasRenderingContext2D, w: number, h: number, progress: number) {
	const open = easeInOut(progress);
	const feet = h * 0.86;
	const figureH = Math.max(68, Math.min(h * 0.13, 118));
	const x = w * (0.78 - open * 0.14);
	const phase = progress * Math.PI * 10.5;
	const gait = clamp(progress / 0.025, 0, 1);
	drawFigure(ctx, x, feet, figureH, phase, gait);
}
