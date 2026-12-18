import { handCovers, type HandRead, type Sim } from "./fight";
import type { Ring } from "./ring";

const INK = "#1a120e";
const CREAM = "#f3ead8";
const SKIN = "#e4a883";
const HAIR = "#241c16";
const VEST = "#1d3557";
const GOLD = "#e2b340";
const RED = "#d6453d";
const FELT = "#1a4034";
const TEAL = "#7dcec4";

type Glove = { x: number; y: number; r: number };

function ease(u: number) {
	const t = Math.min(1, Math.max(0, u));
	return t * t * (3 - 2 * t);
}

function clock(seconds: number) {
	const t = Math.max(0, Math.ceil(seconds));
	const m = Math.floor(t / 60);
	const s = t % 60;
	return `${m}:${s.toString().padStart(2, "0")}`;
}

function opponentGloves(ring: Ring, sim: Sim): { left: Glove; right: Glove } {
	const { head, body } = ring;
	const breathe = Math.sin(sim.anim * 2.1) * head.r * 0.035;
	const restR = head.r * 0.56;
	const left: Glove = { x: ring.cx - head.r * 2.25, y: body.y + breathe, r: restR };
	const right: Glove = { x: ring.cx + head.r * 2.25, y: body.y + breathe, r: restR };
	const atk = sim.opp.side < 0 ? left : right;
	const guard = sim.opp.side < 0 ? right : left;
	const u = sim.opp.dur > 0 ? sim.opp.t / sim.opp.dur : 0;
	const e = ease(u);
	const restX = atk.x;
	const restY = atk.y;
	const cockX = restX + sim.opp.side * head.r * 0.9;
	const cockY = restY - head.r * 1.15;
	const extX = ring.cx + sim.opp.side * head.r * 0.15;
	const extY = head.y + head.r * 1.75;

	if (sim.opp.mode === "cock") {
		atk.x = restX + (cockX - restX) * e;
		atk.y = restY + (cockY - restY) * e;
		atk.r = restR * (1 - 0.08 * e);
	} else if (sim.opp.mode === "shoot") {
		atk.x = cockX + (extX - cockX) * e;
		atk.y = cockY + (extY - cockY) * e;
		atk.r = restR * 0.92 + (restR * 1.85 - restR * 0.92) * e;
	} else if (sim.opp.mode === "recover") {
		atk.x = extX + (restX - extX) * e;
		atk.y = extY + (restY - extY) * e;
		atk.r = restR * 1.85 + (restR - restR * 1.85) * e;
	}

	if (sim.opp.mode === "cock" || sim.opp.mode === "shoot") {
		const g = sim.opp.mode === "shoot" ? 1 : e;
		const gx = ring.cx - sim.opp.side * head.r * 0.9;
		const gy = head.y + head.r * 0.72;
		guard.x += (gx - guard.x) * g;
		guard.y += (gy - guard.y) * g;
	}
	return { left, right };
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
}

function glove(ctx: CanvasRenderingContext2D, g: Glove, color: string, ink: number) {
	ctx.fillStyle = color;
	disk(ctx, g.x, g.y, g.r);
	ctx.fill();
	ctx.lineWidth = ink;
	ctx.strokeStyle = INK;
	ctx.stroke();
	ctx.fillStyle = CREAM;
	ctx.beginPath();
	ctx.ellipse(g.x, g.y + g.r * 0.58, g.r * 0.52, g.r * 0.26, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.stroke();
	ctx.fillStyle = "rgba(255,255,255,0.32)";
	ctx.beginPath();
	ctx.ellipse(g.x - g.r * 0.22, g.y - g.r * 0.28, g.r * 0.26, g.r * 0.16, -0.5, 0, Math.PI * 2);
	ctx.fill();
}

function drawRing(ctx: CanvasRenderingContext2D, ring: Ring, frontRope: boolean) {
	const { w, h } = ring;
	const left = w * 0.07;
	const right = w * 0.93;
	const ropes = frontRope ? [0.58] : [0.22, 0.4];

	if (!frontRope) {
		ctx.strokeStyle = CREAM;
		ctx.lineWidth = Math.max(4, ring.head.r * 0.09);
		ctx.lineCap = "round";
		ctx.beginPath();
		ctx.moveTo(left, h * 0.16);
		ctx.lineTo(left, h * 0.8);
		ctx.moveTo(right, h * 0.16);
		ctx.lineTo(right, h * 0.8);
		ctx.stroke();

		ctx.fillStyle = FELT;
		ctx.beginPath();
		ctx.ellipse(ring.cx, ring.floorY, ring.head.r * 3.4, ring.head.r * 0.72, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = "rgba(243,234,216,0.45)";
		ctx.lineWidth = Math.max(2, ring.head.r * 0.04);
		ctx.stroke();
	}

	ctx.strokeStyle = CREAM;
	ctx.globalAlpha = frontRope ? 0.95 : 0.75;
	ctx.lineWidth = Math.max(3, ring.head.r * (frontRope ? 0.11 : 0.07));
	ctx.beginPath();
	for (const t of ropes) {
		ctx.moveTo(left, h * t);
		ctx.lineTo(right, h * t);
	}
	ctx.stroke();
	ctx.globalAlpha = 1;
}

function drawOpponent(ctx: CanvasRenderingContext2D, ring: Ring, sim: Sim) {
	const { head, body } = ring;
	const gloves = opponentGloves(ring, sim);
	const hurt = sim.opp.hurt > 0;
	ctx.save();
	ctx.translate(sim.opp.kick, Math.abs(sim.opp.kick) * 0.12);

	ctx.fillStyle = SKIN;
	ctx.fillRect(head.x - head.r * 0.22, head.y + head.r * 0.82, head.r * 0.44, head.r * 0.48);

	ctx.lineCap = "round";
	ctx.strokeStyle = SKIN;
	ctx.lineWidth = head.r * 0.36;
	ctx.beginPath();
	ctx.moveTo(head.x - head.r * 1.25, body.y - body.ry * 0.45);
	ctx.lineTo(gloves.left.x, gloves.left.y);
	ctx.moveTo(head.x + head.r * 1.25, body.y - body.ry * 0.45);
	ctx.lineTo(gloves.right.x, gloves.right.y);
	ctx.stroke();

	ctx.fillStyle = VEST;
	ctx.beginPath();
	ctx.moveTo(head.x - head.r * 1.55, body.y - body.ry * 0.2);
	ctx.quadraticCurveTo(
		head.x,
		body.y - body.ry * 1.15,
		head.x + head.r * 1.55,
		body.y - body.ry * 0.2,
	);
	ctx.lineTo(head.x + head.r * 1.05, body.y + body.ry * 0.55);
	ctx.lineTo(head.x + head.r * 0.85, body.y + body.ry);
	ctx.lineTo(head.x - head.r * 0.85, body.y + body.ry);
	ctx.lineTo(head.x - head.r * 1.05, body.y + body.ry * 0.55);
	ctx.closePath();
	ctx.fill();
	ctx.lineWidth = Math.max(2, head.r * 0.045);
	ctx.strokeStyle = INK;
	ctx.stroke();

	ctx.fillStyle = "#14283f";
	ctx.fillRect(head.x - head.r * 1.02, body.y + body.ry * 0.62, head.r * 2.04, head.r * 0.62);

	const legW = head.r * 0.36;
	const legTop = body.y + body.ry * 0.9;
	const legH = head.r * 1.05;
	const bootH = head.r * 0.28;
	ctx.fillStyle = SKIN;
	ctx.fillRect(head.x - head.r * 0.58, legTop, legW, legH);
	ctx.fillRect(head.x + head.r * 0.22, legTop, legW, legH);
	ctx.fillStyle = INK;
	ctx.fillRect(head.x - head.r * 0.66, legTop + legH - 2, legW + head.r * 0.16, bootH);
	ctx.fillRect(head.x + head.r * 0.14, legTop + legH - 2, legW + head.r * 0.16, bootH);

	ctx.fillStyle = SKIN;
	disk(ctx, head.x - head.r * 0.95, head.y + head.r * 0.08, head.r * 0.16);
	ctx.fill();
	disk(ctx, head.x + head.r * 0.95, head.y + head.r * 0.08, head.r * 0.16);
	ctx.fill();

	ctx.fillStyle = SKIN;
	ctx.beginPath();
	ctx.ellipse(head.x, head.y + head.r * 0.06, head.r * 0.84, head.r * 0.96, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.lineWidth = Math.max(2, head.r * 0.05);
	ctx.strokeStyle = INK;
	ctx.stroke();

	ctx.save();
	ctx.beginPath();
	ctx.ellipse(head.x, head.y + head.r * 0.06, head.r * 0.84, head.r * 0.96, 0, 0, Math.PI * 2);
	ctx.clip();
	ctx.fillStyle = HAIR;
	ctx.fillRect(head.x - head.r, head.y - head.r * 1.3, head.r * 2, head.r * 1.18);
	ctx.restore();

	const eyeY = head.y + head.r * 0.08;
	ctx.strokeStyle = INK;
	ctx.lineWidth = Math.max(2, head.r * 0.07);
	ctx.lineCap = "round";
	ctx.beginPath();
	if (hurt) {
		ctx.moveTo(head.x - head.r * 0.4, eyeY - head.r * 0.08);
		ctx.lineTo(head.x - head.r * 0.16, eyeY + head.r * 0.08);
		ctx.moveTo(head.x - head.r * 0.4, eyeY + head.r * 0.08);
		ctx.lineTo(head.x - head.r * 0.16, eyeY - head.r * 0.08);
		ctx.moveTo(head.x + head.r * 0.16, eyeY - head.r * 0.08);
		ctx.lineTo(head.x + head.r * 0.4, eyeY + head.r * 0.08);
		ctx.moveTo(head.x + head.r * 0.16, eyeY + head.r * 0.08);
		ctx.lineTo(head.x + head.r * 0.4, eyeY - head.r * 0.08);
	} else {
		ctx.moveTo(head.x - head.r * 0.42, eyeY);
		ctx.lineTo(head.x - head.r * 0.16, eyeY);
		ctx.moveTo(head.x + head.r * 0.16, eyeY);
		ctx.lineTo(head.x + head.r * 0.42, eyeY);
	}
	ctx.moveTo(head.x - head.r * 0.48, eyeY - head.r * (hurt ? 0.16 : 0.24));
	ctx.lineTo(head.x - head.r * 0.12, eyeY - head.r * 0.12);
	ctx.moveTo(head.x + head.r * 0.48, eyeY - head.r * (hurt ? 0.16 : 0.24));
	ctx.lineTo(head.x + head.r * 0.12, eyeY - head.r * 0.12);
	ctx.moveTo(head.x - head.r * 0.18, head.y + head.r * 0.42);
	ctx.lineTo(head.x + head.r * 0.18, head.y + head.r * 0.42);
	ctx.stroke();

	if (sim.them < 40 && !sim.ended) {
		ctx.strokeStyle = CREAM;
		ctx.globalAlpha = 0.7;
		ctx.lineWidth = Math.max(1.5, head.r * 0.035);
		const drip = (sim.anim * 30) % (head.r * 0.8);
		ctx.beginPath();
		ctx.moveTo(head.x + head.r * 0.55, head.y - head.r * 0.1);
		ctx.lineTo(head.x + head.r * 0.62, head.y - head.r * 0.1 + drip);
		ctx.stroke();
		ctx.globalAlpha = 1;
	}

	if (sim.themFlash > 0) {
		ctx.globalAlpha = Math.min(0.7, sim.themFlash * 3);
		ctx.fillStyle = "#fff";
		ctx.beginPath();
		ctx.ellipse(head.x, head.y + head.r * 0.06, head.r * 0.84, head.r * 0.96, 0, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = 1;
	}

	const ink = Math.max(2, head.r * 0.05);
	glove(ctx, gloves.left, RED, ink);
	glove(ctx, gloves.right, RED, ink);

	if (sim.opp.mode === "cock") {
		const g = sim.opp.side < 0 ? gloves.left : gloves.right;
		ctx.strokeStyle = GOLD;
		ctx.globalAlpha = 0.45 + 0.4 * Math.sin(sim.anim * 18);
		ctx.lineWidth = Math.max(3, head.r * 0.07);
		disk(ctx, g.x, g.y, g.r * 1.45);
		ctx.stroke();
		ctx.globalAlpha = 1;
	}

	ctx.restore();
}

function drawPlayer(
	ctx: CanvasRenderingContext2D,
	hands: HandRead[],
	trails: Map<string, { x: number; y: number }[]>,
) {
	for (const hand of hands) {
		const trail = trails.get(hand.id) ?? [];
		if (trail.length > 1) {
			ctx.strokeStyle = "rgba(226, 179, 64, 0.45)";
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.lineWidth = hand.radius * 0.55;
			ctx.beginPath();
			ctx.moveTo(trail[0].x, trail[0].y);
			for (const point of trail) ctx.lineTo(point.x, point.y);
			ctx.lineTo(hand.x, hand.y);
			ctx.stroke();
		}
		const g = { x: hand.x, y: hand.y, r: hand.radius };
		glove(ctx, g, GOLD, Math.max(2, hand.radius * 0.07));
		if (hand.fist > 0.7) {
			ctx.strokeStyle = "rgba(26,18,14,0.45)";
			ctx.lineWidth = Math.max(1.5, hand.radius * 0.045);
			ctx.beginPath();
			for (const k of [-0.28, 0, 0.28]) {
				ctx.moveTo(hand.x + hand.radius * k, hand.y - hand.radius * 0.35);
				ctx.lineTo(hand.x + hand.radius * k, hand.y - hand.radius * 0.05);
			}
			ctx.stroke();
		}
	}
}

function drawImpacts(ctx: CanvasRenderingContext2D, sim: Sim, ring: Ring) {
	for (const impact of sim.impacts) {
		const a = Math.min(1, impact.life * 3);
		const r = ring.head.r * (impact.kind === "whiff" ? 0.45 : 0.9) * (1.4 - impact.life);
		ctx.save();
		ctx.translate(impact.x, impact.y);
		ctx.globalAlpha = a;
		ctx.strokeStyle = impact.kind === "block" ? TEAL : CREAM;
		ctx.lineWidth = Math.max(2, ring.head.r * 0.06);
		ctx.beginPath();
		if (impact.kind === "whiff") {
			ctx.arc(0, 0, r, 0, Math.PI * 2);
		} else {
			for (let i = 0; i < 8; i++) {
				const ang = (i / 8) * Math.PI * 2;
				ctx.moveTo(0, 0);
				ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
			}
		}
		ctx.stroke();
		ctx.restore();
	}
}

function bar(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	pct: number,
	align: "left" | "right",
	color: string,
) {
	ctx.fillStyle = "rgba(0,0,0,0.45)";
	ctx.fillRect(x, y, w, h);
	ctx.fillStyle = color;
	const fw = Math.max(0, w * pct);
	if (align === "left") ctx.fillRect(x, y, fw, h);
	else ctx.fillRect(x + w - fw, y, fw, h);
	ctx.strokeStyle = CREAM;
	ctx.lineWidth = Math.max(2, h * 0.08);
	ctx.strokeRect(x, y, w, h);
}

function drawHud(ctx: CanvasRenderingContext2D, ring: Ring, sim: Sim, hands: HandRead[]) {
	const { w, h, head } = ring;
	const pad = Math.max(20, w * 0.035);
	const barW = Math.min(w * 0.26, h * 0.55);
	const barH = Math.max(16, h * 0.03);
	const y = h * 0.055;
	const youPct = sim.you / 100;
	const themPct = sim.them / 100;
	const youColor = youPct < 0.3 ? RED : GOLD;
	const themColor = themPct < 0.3 ? "#ffb020" : RED;

	ctx.globalAlpha = youPct < 0.3 ? 0.75 + Math.sin(sim.anim * 8) * 0.25 : 1;
	bar(ctx, pad, y, barW, barH, youPct, "left", youColor);
	ctx.globalAlpha = themPct < 0.3 ? 0.75 + Math.sin(sim.anim * 8) * 0.25 : 1;
	bar(ctx, w - pad - barW, y, barW, barH, themPct, "right", themColor);
	ctx.globalAlpha = 1;

	ctx.fillStyle = CREAM;
	ctx.textBaseline = "bottom";
	ctx.font = `600 ${Math.max(16, h * 0.028)}px "Barlow Condensed", sans-serif`;
	ctx.textAlign = "left";
	ctx.fillText("YOU", pad, y - 4);
	ctx.textAlign = "right";
	ctx.fillText("RIVAL", w - pad, y - 4);

	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = `700 ${Math.max(28, h * 0.055)}px "Barlow Condensed", sans-serif`;
	ctx.fillText(clock(sim.time), w / 2, y + barH * 0.15);

	if (sim.combo >= 2 && !sim.ended) {
		ctx.font = `700 ${Math.max(18, h * 0.032)}px "Barlow Condensed", sans-serif`;
		ctx.fillStyle = GOLD;
		ctx.fillText(`${sim.combo} HITS`, w / 2, y + barH + h * 0.04);
	}

	if (sim.elapsed < sim.messageUntil && sim.message) {
		const callX = sim.message === "LEFT" ? w * 0.24 : sim.message === "RIGHT" ? w * 0.76 : w / 2;
		ctx.font = `700 ${Math.max(42, h * 0.09)}px "Barlow Condensed", sans-serif`;
		ctx.fillStyle = sim.message === "BLOCK" ? TEAL : sim.message === "FIGHT" ? CREAM : GOLD;
		ctx.fillText(sim.message, callX, h * 0.2);
	}

	if (!sim.ended) {
		const pipR = Math.max(10, head.r * 0.22);
		const pipY = h * 0.9;
		const attacking = sim.opp.mode === "cock" || sim.opp.mode === "shoot";
		for (const side of [-1, 1] as const) {
			const on = hands.some((hand) => handCovers(hand, ring, side));
			const wanted = attacking && sim.opp.side === side;
			const px = ring.cx + side * pipR * 2.8;
			ctx.beginPath();
			ctx.arc(px, pipY, pipR, 0, Math.PI * 2);
			ctx.fillStyle = on ? GOLD : "rgba(0,0,0,0.35)";
			ctx.fill();
			ctx.lineWidth = wanted ? 4 : 2;
			ctx.strokeStyle = wanted ? CREAM : "rgba(243,234,216,0.7)";
			ctx.stroke();
		}
		ctx.font = `600 ${Math.max(13, h * 0.022)}px "Barlow Condensed", sans-serif`;
		ctx.fillStyle = CREAM;
		ctx.textBaseline = "top";
		ctx.fillText("GUARD", ring.cx, pipY + pipR + 6);
	}

	if (
		hands.length > 0 &&
		!sim.landed &&
		sim.elapsed < 9 &&
		!sim.ended &&
		sim.message !== "LEFT" &&
		sim.message !== "RIGHT"
	) {
		ctx.globalAlpha = sim.elapsed > 7 ? 1 - (sim.elapsed - 7) / 2 : 1;
		const hint = "FIST AT THE SCREEN   ·   HAND UP ON THE LIT SIDE";
		let hintSize = Math.max(16, h * 0.028);
		ctx.font = `600 ${hintSize}px "Barlow Condensed", sans-serif`;
		while (hintSize > 12 && ctx.measureText(hint).width > w * 0.9) {
			hintSize -= 1;
			ctx.font = `600 ${hintSize}px "Barlow Condensed", sans-serif`;
		}
		ctx.textBaseline = "bottom";
		ctx.fillStyle = CREAM;
		ctx.fillText(hint, w / 2, h * 0.8);
		ctx.globalAlpha = 1;
	}

	if (hands.length === 0 && sim.elapsed > 1.2 && !sim.ended) {
		ctx.font = `600 ${Math.max(18, h * 0.03)}px "Barlow Condensed", sans-serif`;
		ctx.textBaseline = "middle";
		ctx.fillStyle = CREAM;
		ctx.fillText("SHOW THE CAMERA YOUR HANDS", w / 2, h * 0.72);
	}

	for (const floater of sim.floaters) {
		ctx.globalAlpha = Math.min(1, floater.life * 1.6);
		ctx.font = `700 ${Math.max(22, h * 0.05) * floater.size}px "Barlow Condensed", sans-serif`;
		ctx.textBaseline = "middle";
		ctx.fillStyle = floater.color;
		ctx.fillText(floater.text, floater.x, floater.y);
		ctx.globalAlpha = 1;
	}

	if (sim.winner) {
		const title = sim.winner === "you" ? "YOU WIN" : sim.winner === "them" ? "DOWN" : "DRAW";
		const sub =
			sim.winner === "you"
				? "THEY'RE OUT"
				: sim.winner === "them"
					? "STAY DOWN"
					: "EVEN ON THE CLOCK";
		ctx.textBaseline = "middle";
		ctx.fillStyle = "rgba(12,10,8,0.55)";
		ctx.fillRect(0, h * 0.3, w, h * 0.28);
		ctx.fillStyle = sim.winner === "them" ? RED : CREAM;
		ctx.font = `700 ${Math.max(64, h * 0.14)}px "Barlow Condensed", sans-serif`;
		ctx.fillText(title, w / 2, h * 0.4);
		ctx.fillStyle = CREAM;
		ctx.font = `600 ${Math.max(18, h * 0.032)}px "Barlow Condensed", sans-serif`;
		ctx.fillText(sub, w / 2, h * 0.5);
	}
}

export function drawFrame(
	ctx: CanvasRenderingContext2D,
	sim: Sim,
	ring: Ring,
	hands: HandRead[],
	trails: Map<string, { x: number; y: number }[]>,
	calm: boolean,
) {
	const { w, h } = ring;
	ctx.clearRect(0, 0, w, h);
	ctx.save();
	if (!calm && sim.shake > 0.02) {
		const mag = sim.shake * Math.min(w, h) * 0.012;
		ctx.translate(Math.sin(sim.anim * 54) * mag, Math.cos(sim.anim * 47) * mag * 0.65);
	}

	ctx.fillStyle = "rgba(14, 10, 8, 0.28)";
	ctx.fillRect(-40, -40, w + 80, h + 80);
	const glow = ctx.createRadialGradient(
		ring.cx,
		ring.head.y,
		ring.head.r * 0.4,
		ring.cx,
		ring.head.y,
		Math.max(w, h) * 0.55,
	);
	glow.addColorStop(0, "rgba(255, 214, 160, 0.1)");
	glow.addColorStop(0.4, "rgba(0,0,0,0)");
	glow.addColorStop(1, "rgba(0,0,0,0.5)");
	ctx.fillStyle = glow;
	ctx.fillRect(0, 0, w, h);

	drawRing(ctx, ring, false);
	drawOpponent(ctx, ring, sim);
	drawRing(ctx, ring, true);
	drawImpacts(ctx, sim, ring);
	drawPlayer(ctx, hands, trails);
	drawHud(ctx, ring, sim, hands);

	if (sim.youFlash > 0) {
		ctx.fillStyle = `rgba(160, 24, 16, ${Math.min(0.45, sim.youFlash)})`;
		ctx.fillRect(-20, -20, w + 40, h + 40);
	}
	ctx.restore();
}
