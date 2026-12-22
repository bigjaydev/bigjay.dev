import { useEffect, useRef, useState } from "react";
import { HydraulicRam, type RamState } from "./sim";
import "./ram.css";

const FPS = 60;
const DT = 1 / FPS;

export default function RamSketch() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const simRef = useRef<HydraulicRam | null>(null);
	const rafRef = useRef<number>(0);
	const lastTimeRef = useRef<number>(0);
	const pausedRef = useRef(false);
	const [ramState, setRamState] = useState<RamState | null>(null);
	const [paused, setPaused] = useState(false);

	const togglePause = () => {
		setPaused((p) => {
			const next = !p;
			pausedRef.current = next;
			return next;
		});
	};

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const dpr = window.devicePixelRatio || 1;
		const rect = canvas.getBoundingClientRect();
		canvas.width = rect.width * dpr;
		canvas.height = rect.height * dpr;
		ctx.scale(dpr, dpr);

		const sim = new HydraulicRam(rect.width, rect.height);
		simRef.current = sim;
		setRamState(sim.getState());

		let accumulator = 0;

		function loop(timestamp: number) {
			if (!lastTimeRef.current) lastTimeRef.current = timestamp;
			const elapsed = Math.min((timestamp - lastTimeRef.current) / 1000, 0.1);
			lastTimeRef.current = timestamp;

			if (!pausedRef.current) {
				accumulator += elapsed;
				while (accumulator >= DT) {
					sim.tick(DT);
					accumulator -= DT;
				}
			}

			const state = sim.getState();
			setRamState(state);
			if (ctx) {
				draw(ctx, rect.width, rect.height, sim, state);
			}

			rafRef.current = requestAnimationFrame(loop);
		}

		rafRef.current = requestAnimationFrame(loop);

		const handleResize = () => {
			if (!ctx) return;
			const r = canvas.getBoundingClientRect();
			canvas.width = r.width * dpr;
			canvas.height = r.height * dpr;
			ctx.scale(dpr, dpr);
			sim.resize(r.width, r.height);
		};
		window.addEventListener("resize", handleResize);

		return () => {
			cancelAnimationFrame(rafRef.current);
			window.removeEventListener("resize", handleResize);
		};
	}, []);

	return (
		<div className="ram-root">
			<canvas ref={canvasRef} className="ram-canvas" />
			{ramState && (
				<div className="ram-hud">
					<div className="ram-stat">
						<span className="ram-label">Cycle</span>
						<span className="ram-value">{ramState.cycleCount}</span>
					</div>
					<div className="ram-stat">
						<span className="ram-label">Waste Valve</span>
						<span
							className={`ram-value ${ramState.wasteValveOpen ? "open" : "closed"}`}
						>
							{ramState.wasteValveOpen ? "OPEN" : "SHUT"}
						</span>
					</div>
					<div className="ram-stat">
						<span className="ram-label">Delivery Valve</span>
						<span
							className={`ram-value ${ramState.deliveryValveOpen ? "open" : "closed"}`}
						>
							{ramState.deliveryValveOpen ? "OPEN" : "SHUT"}
						</span>
					</div>
					<div className="ram-stat">
						<span className="ram-label">Air Chamber</span>
						<span className="ram-value">
							{ramState.airPressure.toFixed(1)} kPa
						</span>
					</div>
					<div className="ram-stat">
						<span className="ram-label">Water Delivered</span>
						<span className="ram-value">
							{ramState.waterDelivered.toFixed(1)} L
						</span>
					</div>
					<div className="ram-stat">
						<span className="ram-label">Flow Velocity</span>
						<span className="ram-value">
							{ramState.flowVelocity.toFixed(2)} m/s
						</span>
					</div>
					<button className="ram-pause-btn" onClick={togglePause}>
						{paused ? "▶ Resume" : "⏸ Pause"}
					</button>
				</div>
			)}
		</div>
	);
}

// ─── Drawing ─────────────────────────────────────────────────────────────────

function draw(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	sim: HydraulicRam,
	state: RamState,
) {
	const { layout } = state;
	const W = w;
	const H = h;

	// ── Sky / background ──
	const sky = ctx.createLinearGradient(0, 0, 0, H);
	sky.addColorStop(0, "#0a1628");
	sky.addColorStop(0.4, "#0f2035");
	sky.addColorStop(0.7, "#152a3d");
	sky.addColorStop(1, "#1a3040");
	ctx.fillStyle = sky;
	ctx.fillRect(0, 0, W, H);

	// ── Hillside terrain ──
	drawTerrain(ctx, W, H, layout);

	// ── Water source (spring / stream) ──
	drawWaterSource(ctx, layout, state);

	// ── Pipes ──
	drawPipe(ctx, layout.source, layout.drivePipeEnd, "#6a8aaa", 8);
	drawPipe(ctx, layout.drivePipeEnd, layout.wasteValvePos, "#6a8aaa", 8);
	drawPipe(
		ctx,
		layout.drivePipeEnd,
		layout.airChamberBottom,
		"#6a8aaa",
		8,
	);
	drawPipe(ctx, layout.airChamberTop, layout.deliveryTop, "#6a8aaa", 8);

	// ── Animated water flow through pipes ──
	drawAnimatedFlow(ctx, layout, state);

	// ── Air chamber ──
	drawAirChamber(ctx, layout, state);

	// ── Water particles (flowing through pipes) ──
	for (const p of state.particles) {
		const x = layout.originX + p.x;
		const y = layout.originY + p.y;
		const alpha = 0.5 + 0.5 * p.speed;
		ctx.beginPath();
		ctx.arc(x, y, 2 + p.size * 1.5, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(64, 200, 255, ${Math.min(alpha, 0.9)})`;
		ctx.fill();
	}

	// ── Waste valve ──
	drawWasteValve(ctx, layout, state);

	// ── Delivery valve ──
	drawDeliveryValve(ctx, layout, state);

	// ── Waste water pool ──
	drawWasteWater(ctx, layout, state);

	// ── Pressure wave ──
	drawPressureWave(ctx, layout, state);

	// ── Delivery output (water spraying out at top) ──
	drawDeliveryOutput(ctx, layout, state);

	// ── Elevation indicators ──
	drawElevationLines(ctx, layout, W);

	// ── Labels ──
	drawLabels(ctx, W, H, layout, state);
}

// ─── Terrain ─────────────────────────────────────────────────────────────────

function drawTerrain(
	ctx: CanvasRenderingContext2D,
	W: number,
	H: number,
	layout: RamState["layout"],
) {
	// Ground surface — a gentle slope downward from source to waste
	ctx.beginPath();
	ctx.moveTo(0, H);
	ctx.lineTo(0, layout.source.y + 30);
	ctx.lineTo(
		layout.wasteValvePos.x + 20,
		layout.wasteValvePos.y + 10,
	);
	ctx.lineTo(W, layout.wasteValvePos.y + 20);
	ctx.lineTo(W, H);
	ctx.closePath();

	const groundGrad = ctx.createLinearGradient(0, H * 0.3, 0, H);
	groundGrad.addColorStop(0, "#2a4a3a");
	groundGrad.addColorStop(0.5, "#1e3a2a");
	groundGrad.addColorStop(1, "#0f1f1a");
	ctx.fillStyle = groundGrad;
	ctx.fill();

	// Ground line
	ctx.strokeStyle = "rgba(60, 140, 80, 0.3)";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(0, layout.source.y + 30);
	ctx.lineTo(
		layout.wasteValvePos.x + 20,
		layout.wasteValvePos.y + 10,
	);
	ctx.lineTo(W, layout.wasteValvePos.y + 20);
	ctx.stroke();
}

// ─── Animated water flow in pipes ────────────────────────────────────────────

function drawAnimatedFlow(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	const flow = state.flowVelocity;
	if (flow < 0.05) return;
	const t = Date.now() / 1000;

	const segments: { from: { x: number; y: number }; to: { x: number; y: number }; active: boolean }[] = [
		{
			from: layout.source,
			to: layout.drivePipeEnd,
			active: true,
		},
		{
			from: layout.drivePipeEnd,
			to: layout.wasteValvePos,
			active: state.wasteValveAngle > 0.3,
		},
		{
			from: layout.drivePipeEnd,
			to: layout.airChamberBottom,
			active: state.deliveryValveLift > 0.3,
		},
		{
			from: layout.airChamberTop,
			to: layout.deliveryTop,
			active: state.deliveryValveLift > 0.3,
		},
	];

	for (const seg of segments) {
		if (!seg.active) continue;
		const dx = seg.to.x - seg.from.x;
		const dy = seg.to.y - seg.from.y;
		const len = Math.sqrt(dx * dx + dy * dy);
		if (len < 1) continue;

		const nx = -dy / len;
		const ny = dx / len;
		const speed = 80 + flow * 60;
		const spacing = 14;
		const count = Math.floor(len / spacing);

		for (let i = 0; i < count; i++) {
			const phase = ((t * speed + i * spacing) % (len + spacing)) - spacing;
			if (phase < 0 || phase > len) continue;

			const px = seg.from.x + (dx / len) * phase;
			const py = seg.from.y + (dy / len) * phase;
			const alpha = 0.4 + 0.4 * Math.sin(phase / len * Math.PI);

			ctx.beginPath();
			ctx.arc(px + nx * 2, py + ny * 2, 3.5, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(64, 200, 255, ${alpha})`;
			ctx.fill();

			// Glow
			ctx.beginPath();
			ctx.arc(px + nx * 2, py + ny * 2, 7, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(64, 200, 255, ${alpha * 0.2})`;
			ctx.fill();
		}
	}
}

// ─── Pipe ────────────────────────────────────────────────────────────────────

function drawPipe(
	ctx: CanvasRenderingContext2D,
	from: { x: number; y: number },
	to: { x: number; y: number },
	color: string,
	width: number,
) {
	// Shadow
	ctx.strokeStyle = "rgba(0,0,0,0.3)";
	ctx.lineWidth = width + 3;
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(from.x + 1, from.y + 1);
	ctx.lineTo(to.x + 1, to.y + 1);
	ctx.stroke();

	// Main pipe
	ctx.strokeStyle = color;
	ctx.lineWidth = width;
	ctx.beginPath();
	ctx.moveTo(from.x, from.y);
	ctx.lineTo(to.x, to.y);
	ctx.stroke();

	// Highlight
	ctx.strokeStyle = "rgba(255,255,255,0.12)";
	ctx.lineWidth = width - 3;
	ctx.beginPath();
	ctx.moveTo(from.x, from.y - 1);
	ctx.lineTo(to.x, to.y - 1);
	ctx.stroke();

	// Pipe joints
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const len = Math.sqrt(dx * dx + dy * dy);
	if (len > 20) {
		const jx = from.x + dx * 0.5;
		const jy = from.y + dy * 0.5;
		ctx.fillStyle = "rgba(100,140,180,0.5)";
		ctx.beginPath();
		ctx.arc(jx, jy, width / 2 + 1, 0, Math.PI * 2);
		ctx.fill();
	}
}

// ─── Water Source ────────────────────────────────────────────────────────────

function drawWaterSource(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	const { source } = layout;
	const t = Date.now() / 1000;

	// Spring pool
	const poolGrad = ctx.createRadialGradient(
		source.x,
		source.y,
		2,
		source.x,
		source.y,
		40,
	);
	poolGrad.addColorStop(0, "rgba(40, 180, 255, 0.5)");
	poolGrad.addColorStop(0.6, "rgba(30, 140, 220, 0.25)");
	poolGrad.addColorStop(1, "rgba(20, 100, 180, 0)");
	ctx.fillStyle = poolGrad;
	ctx.beginPath();
	ctx.arc(source.x, source.y, 40, 0, Math.PI * 2);
	ctx.fill();

	// Pool ellipse
	ctx.fillStyle = "rgba(40, 180, 255, 0.3)";
	ctx.beginPath();
	ctx.ellipse(source.x, source.y, 28, 10, 0, 0, Math.PI * 2);
	ctx.fill();

	// Ripples
	for (let i = 0; i < 4; i++) {
		const r = 10 + i * 8 + Math.sin(t * 0.8 + i * 1.2) * 2;
		ctx.strokeStyle = `rgba(64, 200, 255, ${0.2 - i * 0.04})`;
		ctx.lineWidth = 1;
		ctx.beginPath();
		ctx.ellipse(source.x, source.y, r, r * 0.3, 0, 0, Math.PI * 2);
		ctx.stroke();
	}

	// Inflow trickle from hillside
	ctx.strokeStyle = "rgba(40, 180, 255, 0.3)";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.moveTo(source.x - 20, source.y - 16);
	for (let i = 0; i < 8; i++) {
		const wx = source.x - 20 + i * 4 + Math.sin(t + i * 0.5) * 1.5;
		const wy = source.y - 16 + i * 2.5;
		ctx.lineTo(wx, wy);
	}
	ctx.stroke();

	// Another trickle
	ctx.strokeStyle = "rgba(40, 180, 255, 0.2)";
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(source.x - 10, source.y - 20);
	for (let i = 0; i < 6; i++) {
		const wx = source.x - 10 + i * 3 + Math.sin(t * 1.2 + i * 0.7) * 1;
		const wy = source.y - 20 + i * 3;
		ctx.lineTo(wx, wy);
	}
	ctx.stroke();
}

// ─── Air Chamber ─────────────────────────────────────────────────────────────

function drawAirChamber(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	const { airChamberCenter: c, airChamberRadius: r } = layout;

	// Chamber body
	const grad = ctx.createRadialGradient(
		c.x,
		c.y - r * 0.2,
		r * 0.1,
		c.x,
		c.y,
		r,
	);
	grad.addColorStop(0, "#7a9aba");
	grad.addColorStop(0.7, "#4a6a8a");
	grad.addColorStop(1, "#2a4a6a");
	ctx.strokeStyle = grad;
	ctx.lineWidth = 5;
	ctx.beginPath();
	ctx.ellipse(c.x, c.y, r, r * 1.3, 0, 0, Math.PI * 2);
	ctx.stroke();

	// Air volume (top portion) — shows compression
	const airRatio = state.airVolume / state.maxAirVolume;
	const airH = r * 2.6 * airRatio;
	const airTop = c.y - r * 1.3;

	// Air bubble fill
	const airGrad = ctx.createLinearGradient(c.x, airTop, c.x, airTop + airH);
	airGrad.addColorStop(0, "rgba(220, 240, 255, 0.2)");
	airGrad.addColorStop(1, "rgba(180, 220, 255, 0.08)");
	ctx.fillStyle = airGrad;
	ctx.beginPath();
	ctx.ellipse(c.x, airTop + airH / 2, r * 0.8, airH / 2, 0, 0, Math.PI * 2);
	ctx.fill();

	// Water level line
	const waterY = airTop + airH;
	ctx.strokeStyle = "rgba(64, 200, 255, 0.4)";
	ctx.setLineDash([5, 5]);
	ctx.lineWidth = 1.5;
	ctx.beginPath();
	ctx.moveTo(c.x - r * 0.75, waterY);
	ctx.lineTo(c.x + r * 0.75, waterY);
	ctx.stroke();
	ctx.setLineDash([]);

	// Water fill below level
	const waterH = r * 2.6 - airH;
	if (waterH > 2) {
		const waterGrad = ctx.createLinearGradient(
			c.x,
			waterY,
			c.x,
			waterY + waterH,
		);
		waterGrad.addColorStop(0, "rgba(40, 180, 255, 0.2)");
		waterGrad.addColorStop(1, "rgba(20, 120, 200, 0.08)");
		ctx.fillStyle = waterGrad;
		ctx.beginPath();
		ctx.ellipse(
			c.x,
			waterY + waterH / 2,
			r * 0.8,
			waterH / 2,
			0,
			0,
			Math.PI * 2,
		);
		ctx.fill();
	}
}

// ─── Waste Valve ─────────────────────────────────────────────────────────────

function drawWasteValve(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	const pos = layout.wasteValvePos;
	const angle = state.wasteValveAngle;
	const x = pos.x;
	const y = pos.y;

	// Valve body (rectangular housing)
	ctx.fillStyle = "#7a6a5a";
	ctx.fillRect(x - 10, y - 8, 20, 16);

	// Flange bolts
	ctx.fillStyle = "#5a4a3a";
	for (const bx of [-7, 7]) {
		ctx.beginPath();
		ctx.arc(x + bx, y - 5, 2, 0, Math.PI * 2);
		ctx.fill();
		ctx.beginPath();
		ctx.arc(x + bx, y + 5, 2, 0, Math.PI * 2);
		ctx.fill();
	}

	// Flapper plate — animated swing
	const swingAngle = angle * (Math.PI / 4); // 0° when closed, 45° when open
	const flapperLen = 16;

	// Pivot point at the top of the valve
	const pivotX = x;
	const pivotY = y - 6;

	// Flapper end
	const endX = pivotX + Math.sin(swingAngle) * flapperLen;
	const endY = pivotY + Math.cos(swingAngle) * flapperLen;

	// Flapper plate (trapezoid shape)
	ctx.save();
	ctx.translate(pivotX, pivotY);
	ctx.rotate(swingAngle);

	ctx.fillStyle = "#c8a060";
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.lineTo(0, 12);
	ctx.lineTo(14, 10);
	ctx.lineTo(14, 2);
	ctx.closePath();
	ctx.fill();

	ctx.strokeStyle = "#a08040";
	ctx.lineWidth = 1;
	ctx.stroke();

	ctx.restore();

	// Hinge pin
	ctx.fillStyle = "#a09070";
	ctx.beginPath();
	ctx.arc(pivotX, pivotY, 2.5, 0, Math.PI * 2);
	ctx.fill();

	// Water gushing out when open
	if (angle > 0.3) {
		const t = Date.now() / 1000;
		for (let i = 0; i < 5; i++) {
			const dropX =
				x + 3 + i * 4 + Math.sin(t * 4 + i * 0.7) * 2;
			const dropY = y + 14 + i * 5 + Math.sin(t * 3 + i * 0.9) * 2;
			ctx.beginPath();
			ctx.arc(dropX, dropY, 2.5, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(64, 200, 255, ${0.3 + 0.2 * Math.sin(t * 5 + i)})`;
			ctx.fill();

			// Glow
			ctx.beginPath();
			ctx.arc(dropX, dropY, 5, 0, Math.PI * 2);
			ctx.fillStyle = `rgba(64, 200, 255, ${0.08 + 0.05 * Math.sin(t * 4 + i)})`;
			ctx.fill();
		}
	}

	// Impact spark when slamming shut
	if (state.wasteImpactFlash > 0) {
		const flash = state.wasteImpactFlash;
		const sparkGrad = ctx.createRadialGradient(x, y, 0, x, y, 16 + flash * 8);
		sparkGrad.addColorStop(0, `rgba(255, 220, 100, ${flash})`);
		sparkGrad.addColorStop(0.4, `rgba(255, 160, 40, ${flash * 0.6})`);
		sparkGrad.addColorStop(1, "rgba(255, 100, 20, 0)");
		ctx.fillStyle = sparkGrad;
		ctx.beginPath();
		ctx.arc(x, y, 16 + flash * 8, 0, Math.PI * 2);
		ctx.fill();

		// Star burst lines
		ctx.strokeStyle = `rgba(255, 220, 100, ${flash * 0.5})`;
		ctx.lineWidth = 1.5;
		for (let i = 0; i < 6; i++) {
			const a = (Math.PI * 2 * i) / 6;
			const inner = 8;
			const outer = 12 + flash * 10;
			ctx.beginPath();
			ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
			ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
			ctx.stroke();
		}
	}
}

// ─── Delivery Valve ──────────────────────────────────────────────────────────

function drawDeliveryValve(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	const pos = layout.airChamberBottom;
	const lift = state.deliveryValveLift;
	const x = pos.x;
	const y = pos.y;

	// Valve housing
	ctx.fillStyle = "#7a6a5a";
	ctx.fillRect(x - 9, y - 7, 18, 14);

	// Seat ring
	ctx.strokeStyle = "#5a4a3a";
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(x, y + 1, 6, 0, Math.PI * 2);
	ctx.stroke();

	// Ball — animated lift
	const ballY = y + 2 - lift * 12;
	const ballRadius = 5;

	ctx.beginPath();
	ctx.arc(x, ballY, ballRadius, 0, Math.PI * 2);

	if (lift > 0.5) {
		// Bright when lifted (flowing)
		const ballGrad = ctx.createRadialGradient(
			x - 1.5,
			ballY - 1.5,
			1,
			x,
			ballY,
			ballRadius,
		);
		ballGrad.addColorStop(0, "#e8c878");
		ballGrad.addColorStop(0.7, "#c8a860");
		ballGrad.addColorStop(1, "#a88840");
		ctx.fillStyle = ballGrad;
	} else {
		// Dull when seated
		ctx.fillStyle = "#a09070";
	}
	ctx.fill();

	// Ball highlight
	ctx.beginPath();
	ctx.arc(x - 1.5, ballY - 1.5, ballRadius * 0.35, 0, Math.PI * 2);
	ctx.fillStyle = "rgba(255,255,255,0.3)";
	ctx.fill();

	// Water jet indicator when open
	if (lift > 0.3) {
		ctx.strokeStyle = "rgba(64, 200, 255, 0.5)";
		ctx.lineWidth = 3;
		ctx.setLineDash([4, 4]);
		ctx.beginPath();
		ctx.moveTo(x, y - 6);
		ctx.lineTo(x, y - 18);
		ctx.stroke();
		ctx.setLineDash([]);
	}
}

// ─── Waste Water Pool ────────────────────────────────────────────────────────

function drawWasteWater(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	if (state.wasteWaterLevel <= 0) return;

	const x = layout.wasteValvePos.x;
	const y = layout.wasteValvePos.y + 22;
	const t = Date.now() / 1000;

	// Pool
	const poolR = 25 + state.wasteWaterLevel * 20;
	const poolGrad = ctx.createRadialGradient(x, y + poolR * 0.3, 2, x, y + poolR * 0.3, poolR);
	poolGrad.addColorStop(0, "rgba(40, 180, 255, 0.25)");
	poolGrad.addColorStop(0.6, "rgba(30, 140, 220, 0.12)");
	poolGrad.addColorStop(1, "rgba(20, 100, 180, 0)");
	ctx.fillStyle = poolGrad;
	ctx.beginPath();
	ctx.ellipse(x, y + poolR * 0.3, poolR, poolR * 0.25, 0, 0, Math.PI * 2);
	ctx.fill();

	// Pool surface
	ctx.fillStyle = "rgba(40, 180, 255, 0.15)";
	ctx.beginPath();
	ctx.ellipse(x, y + poolR * 0.3, poolR * 0.8, poolR * 0.15, 0, 0, Math.PI * 2);
	ctx.fill();

	// Splash particles
	for (let i = 0; i < 10; i++) {
		const angle = (Math.PI * 2 * i) / 10 + t * 0.5;
		const dist = 8 + Math.sin(t * 1.5 + i * 0.8) * 6;
		const sx = x + Math.cos(angle) * dist;
		const sy = y + Math.abs(Math.sin(angle)) * dist + 2;
		ctx.beginPath();
		ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(64, 200, 255, ${0.2 + 0.12 * Math.sin(t * 2 + i)})`;
		ctx.fill();
	}
}

// ─── Pressure Wave ───────────────────────────────────────────────────────────

function drawPressureWave(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	if (state.pressureWave === 0) return;

	const start = layout.source;
	const end = layout.drivePipeEnd;
	const progress = state.pressureWavePos;

	const px = start.x + (end.x - start.x) * progress;
	const py = start.y + (end.y - start.y) * progress;

	const intensity = state.pressureWave;
	const radius = 5 + intensity * 25;

	// Glow
	const grad = ctx.createRadialGradient(px, py, 0, px, py, radius);
	grad.addColorStop(0, `rgba(255, 200, 80, ${intensity * 0.7})`);
	grad.addColorStop(0.3, `rgba(255, 140, 40, ${intensity * 0.4})`);
	grad.addColorStop(0.7, `rgba(255, 80, 20, ${intensity * 0.15})`);
	grad.addColorStop(1, "rgba(255, 50, 10, 0)");
	ctx.fillStyle = grad;
	ctx.beginPath();
	ctx.arc(px, py, radius, 0, Math.PI * 2);
	ctx.fill();

	// Concentric rings
	for (let i = 0; i < 3; i++) {
		const r = radius * (0.3 + i * 0.25);
		ctx.strokeStyle = `rgba(255, 200, 80, ${intensity * 0.15 * (1 - i * 0.3)})`;
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.arc(px, py, r, 0, Math.PI * 2);
		ctx.stroke();
	}

	// Pressure text
	ctx.fillStyle = `rgba(255, 220, 120, ${intensity * 0.9})`;
	ctx.font = "bold 11px monospace";
	ctx.textAlign = "center";
	ctx.fillText(`${(state.pressureWave * 100).toFixed(0)} kPa`, px, py - radius - 6);
}

// ─── Delivery Output ─────────────────────────────────────────────────────────

function drawDeliveryOutput(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	state: RamState,
) {
	if (state.deliveryValveLift < 0.3) return;

	const x = layout.deliveryTop.x;
	const y = layout.deliveryTop.y;

	// Output pipe end
	ctx.fillStyle = "#6a8aaa";
	ctx.fillRect(x - 7, y - 3, 14, 6);

	// Flowing water sheet / spray
	const t = Date.now() / 1000;
	const flow = Math.min(state.flowVelocity / 2, 1);

	// Water arc
	ctx.strokeStyle = `rgba(64, 200, 255, ${0.2 + 0.15 * flow})`;
	ctx.lineWidth = 3 + flow * 3;
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.quadraticCurveTo(x + 10 + flow * 15, y - 18 - flow * 10, x + 5 + flow * 20, y - 8);
	ctx.stroke();

	// Spray droplets
	for (let i = 0; i < 6; i++) {
		const dx = x + Math.sin(t * 3 + i * 1.1) * (6 + flow * 12);
		const dy = y - 4 - Math.abs(Math.cos(t * 2.5 + i * 0.7)) * (8 + flow * 12);
		ctx.beginPath();
		ctx.arc(dx, dy, 1.5 + Math.random() * 1.5, 0, Math.PI * 2);
		ctx.fillStyle = `rgba(64, 200, 255, ${0.3 + 0.3 * Math.random()})`;
		ctx.fill();
	}
}

// ─── Elevation Lines ─────────────────────────────────────────────────────────

function drawElevationLines(
	ctx: CanvasRenderingContext2D,
	layout: RamState["layout"],
	W: number,
) {
	const dashColor = "rgba(200, 220, 240, 0.12)";

	// Source elevation line (horizontal dashed)
	ctx.strokeStyle = dashColor;
	ctx.setLineDash([4, 6]);
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(layout.source.x + 40, layout.source.y);
	ctx.lineTo(W - 10, layout.source.y);
	ctx.stroke();

	// Delivery elevation line
	ctx.beginPath();
	ctx.moveTo(layout.deliveryTop.x - 40, layout.deliveryTop.y);
	ctx.lineTo(W - 10, layout.deliveryTop.y);
	ctx.stroke();
	ctx.setLineDash([]);

	// Vertical comparison bracket at the right edge
	const bracketX = W - 8;
	const topY = layout.deliveryTop.y;
	const midY = layout.source.y;

	ctx.strokeStyle = "rgba(200, 220, 240, 0.15)";
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(bracketX, topY);
	ctx.lineTo(bracketX, midY);
	ctx.stroke();

	// Arrow heads
	ctx.beginPath();
	ctx.moveTo(bracketX - 3, topY + 3);
	ctx.lineTo(bracketX, topY);
	ctx.lineTo(bracketX + 3, topY + 3);
	ctx.stroke();

	ctx.beginPath();
	ctx.moveTo(bracketX - 3, midY - 3);
	ctx.lineTo(bracketX, midY);
	ctx.lineTo(bracketX + 3, midY - 3);
	ctx.stroke();
}

// ─── Labels ──────────────────────────────────────────────────────────────────

function drawLabels(
	ctx: CanvasRenderingContext2D,
	W: number,
	H: number,
	layout: RamState["layout"],
	state: RamState,
) {
	ctx.font = "12px system-ui, sans-serif";
	ctx.textAlign = "center";

	// Source label
	ctx.fillStyle = "rgba(100, 200, 255, 0.7)";
	ctx.fillText("🌊 Water Source", layout.source.x, layout.source.y - 30);
	ctx.fillStyle = "rgba(180, 200, 220, 0.4)";
	ctx.font = "10px system-ui, sans-serif";
	ctx.fillText("(spring / stream)", layout.source.x, layout.source.y - 18);

	// Drive pipe label
	ctx.font = "11px system-ui, sans-serif";
	ctx.fillStyle = "rgba(180, 200, 220, 0.6)";
	const dpMidX = (layout.source.x + layout.drivePipeEnd.x) / 2;
	const dpMidY = (layout.source.y + layout.drivePipeEnd.y) / 2 - 18;
	ctx.fillText("⬇ Drive Pipe", dpMidX, dpMidY);

	// Waste valve label
	ctx.font = "11px system-ui, sans-serif";
	const wvX = layout.wasteValvePos.x;
	const wvY = layout.wasteValvePos.y + 44;
	ctx.fillStyle = state.wasteValveOpen
		? "rgba(100, 220, 255, 0.85)"
		: "rgba(255, 200, 100, 0.85)";
	ctx.fillText(
		`Waste Valve — ${state.wasteValveOpen ? "OPEN ↕" : "SHUT ⛔"}`,
		wvX,
		wvY,
	);

	// Air chamber label
	ctx.fillStyle = "rgba(180, 200, 220, 0.65)";
	ctx.fillText(
		"Air Chamber",
		layout.airChamberCenter.x,
		layout.airChamberCenter.y + 52,
	);

	// Delivery valve label
	ctx.font = "10px system-ui, sans-serif";
	ctx.fillStyle = state.deliveryValveOpen
		? "rgba(100, 255, 150, 0.85)"
		: "rgba(255, 200, 100, 0.85)";
	ctx.fillText(
		`Delivery Valve ${state.deliveryValveOpen ? "⬆ OPEN" : "⬇ SHUT"}`,
		layout.airChamberBottom.x + 50,
		layout.airChamberBottom.y + 4,
	);

	// Delivery pipe label
	ctx.font = "11px system-ui, sans-serif";
	ctx.fillStyle = "rgba(180, 200, 220, 0.6)";
	const delMidX = layout.airChamberTop.x + 40;
	const delMidY = (layout.airChamberTop.y + layout.deliveryTop.y) / 2;
	ctx.fillText("⬆ Delivery Pipe", delMidX, delMidY);

	// Delivery output label
	ctx.font = "11px system-ui, sans-serif";
	ctx.fillStyle = "rgba(100, 220, 255, 0.7)";
	ctx.fillText(
		"💧 Water Output",
		layout.deliveryTop.x + 40,
		layout.deliveryTop.y - 10,
	);
	ctx.fillStyle = "rgba(180, 200, 220, 0.35)";
	ctx.font = "10px system-ui, sans-serif";
	ctx.fillText(
		"(to storage tank above)",
		layout.deliveryTop.x + 40,
		layout.deliveryTop.y + 4,
	);

	// Elevation note
	ctx.font = "10px system-ui, sans-serif";
	ctx.fillStyle = "rgba(200, 220, 240, 0.2)";
	ctx.textAlign = "right";
	ctx.fillText(
		"↑ Delivery elevation (above source)",
		W - 12,
		(layout.deliveryTop.y + layout.source.y) / 2,
	);

	// ── Title ──
	ctx.textAlign = "left";
	ctx.font = "bold 18px system-ui, sans-serif";
	ctx.fillStyle = "rgba(200, 220, 240, 0.9)";
	ctx.fillText("Hydraulic Ram Pump", 16, 28);

	ctx.font = "12px system-ui, sans-serif";
	ctx.fillStyle = "rgba(150, 180, 210, 0.5)";
	ctx.fillText(
		"Water hammer effect lifts water higher than the source — no external power",
		16,
		46,
	);

	// ── Phase indicator ──
	const phaseColors: Record<string, string> = {
		acceleration: "rgba(64, 180, 255, 0.85)",
		valve_shut: "rgba(255, 200, 60, 0.85)",
		delivery: "rgba(100, 255, 150, 0.85)",
		recovery: "rgba(180, 140, 255, 0.85)",
	};
	const phaseNames: Record<string, string> = {
		acceleration:
			"Phase: Acceleration — water flows through open waste valve, gaining speed",
		valve_shut:
			"Phase: Valve Slam ⚡ — waste valve snaps shut, pressure spike from water hammer!",
		delivery:
			"Phase: Delivery ⬆ — high-pressure water pushed into air chamber and up delivery pipe",
		recovery:
			"Phase: Recovery — pressure equalizes, waste valve reopens, cycle restarts",
	};
	ctx.textAlign = "center";
	ctx.fillStyle = phaseColors[state.phase] || "rgba(180, 200, 220, 0.7)";
	ctx.font = "13px system-ui, sans-serif";
	ctx.fillText(phaseNames[state.phase] || "", W / 2, H - 16);
}
