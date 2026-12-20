import type Matter from "matter-js";
import type { Fighter } from "./ragdoll";
import type { Game } from "./game";

const INK = "#1a1612";
const SKIN = "#e0b48a";

function drawBody(ctx: CanvasRenderingContext2D, body: Matter.Body, fill: string) {
	ctx.save();
	ctx.translate(body.position.x, body.position.y);
	ctx.rotate(body.angle);
	ctx.fillStyle = fill;
	ctx.strokeStyle = INK;
	ctx.lineWidth = 2;
	if (body.circleRadius) {
		ctx.beginPath();
		ctx.arc(0, 0, body.circleRadius, 0, Math.PI * 2);
		ctx.fill();
		ctx.stroke();
	} else {
		const hw = ((body.plugin?.w as number) ?? 16) / 2;
		const hh = ((body.plugin?.h as number) ?? 16) / 2;
		ctx.beginPath();
		ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 5);
		ctx.fill();
		ctx.stroke();
	}
	ctx.restore();
}

function drawFighter(ctx: CanvasRenderingContext2D, fighter: Fighter) {
	const gi = fighter.gi;
	drawBody(ctx, fighter.upperLegL, gi);
	drawBody(ctx, fighter.lowerLegL, gi);
	drawBody(ctx, fighter.footL, INK);
	drawBody(ctx, fighter.upperLegR, gi);
	drawBody(ctx, fighter.lowerLegR, gi);
	drawBody(ctx, fighter.footR, INK);
	drawBody(ctx, fighter.upperArmL, gi);
	drawBody(ctx, fighter.lowerArmL, gi);
	drawBody(ctx, fighter.handL, SKIN);
	drawBody(ctx, fighter.torso, gi);
	drawBody(ctx, fighter.neck, SKIN);
	drawBody(ctx, fighter.upperArmR, gi);
	drawBody(ctx, fighter.lowerArmR, gi);
	drawBody(ctx, fighter.handR, SKIN);
	drawBody(ctx, fighter.head, SKIN);

	ctx.save();
	ctx.translate(fighter.torso.position.x, fighter.torso.position.y);
	ctx.rotate(fighter.torso.angle);
	ctx.fillStyle = fighter.belt;
	ctx.fillRect(-16, 10, 32, 8);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 2;
	ctx.strokeRect(-16, 10, 32, 8);
	ctx.restore();

	ctx.save();
	ctx.translate(fighter.head.position.x, fighter.head.position.y);
	ctx.rotate(fighter.head.angle);
	ctx.fillStyle = INK;
	ctx.beginPath();
	ctx.arc(fighter.facing * 4, -1, 1.7, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();

	if (fighter.gripL?.bodyB) {
		ctx.strokeStyle = "rgba(26,22,18,0.55)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(fighter.handL.position.x, fighter.handL.position.y);
		ctx.lineTo(fighter.gripL.bodyB.position.x, fighter.gripL.bodyB.position.y);
		ctx.stroke();
	}
	if (fighter.gripR?.bodyB) {
		ctx.strokeStyle = "rgba(26,22,18,0.55)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(fighter.handR.position.x, fighter.handR.position.y);
		ctx.lineTo(fighter.gripR.bodyB.position.x, fighter.gripR.bodyB.position.y);
		ctx.stroke();
	}
}

function drawDojo(ctx: CanvasRenderingContext2D, game: Game) {
	ctx.fillStyle = "#e7d3b0";
	ctx.fillRect(0, 0, game.w, game.h);
	ctx.fillStyle = "#d7c09a";
	ctx.fillRect(0, 0, game.w, game.h * 0.22);
	ctx.fillStyle = "#c4a36c";
	ctx.fillRect(0, game.h * 0.22, game.w, game.groundY - game.h * 0.22);
	ctx.strokeStyle = "rgba(120,86,42,0.25)";
	ctx.lineWidth = 1.3;
	for (let y = game.h * 0.26; y < game.groundY; y += 28) {
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(game.w, y);
		ctx.stroke();
	}
	ctx.fillStyle = "#a67c45";
	ctx.fillRect(0, game.groundY, game.w, game.h - game.groundY);
}

function drawHud(ctx: CanvasRenderingContext2D, game: Game) {
	const boxW = Math.min(560, game.w - 36);
	ctx.fillStyle = "rgba(243,234,216,0.94)";
	ctx.fillRect(18, 18, boxW, 92);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 2;
	ctx.strokeRect(18, 18, boxW, 92);
	ctx.fillStyle = INK;
	ctx.font = "600 16px Georgia, serif";
	ctx.fillText(`You ${game.youScore}     Them ${game.themScore}`, 34, 44);
	ctx.font = "14px Georgia, serif";
	ctx.fillText(game.lastMove, 34, 68);
	ctx.font = "13px Georgia, serif";
	ctx.fillText("Right / D close in    J K grip    Left+J pull    Down+N reap", 34, 92);
}

function drawPad(ctx: CanvasRenderingContext2D, game: Game) {
	const labels: { limb: keyof Game["keys"]; text: string; x: number }[] = [
		{ limb: "leftHand", text: "J  left hand", x: game.w / 2 - 210 },
		{ limb: "rightHand", text: "K  right hand", x: game.w / 2 - 70 },
		{ limb: "leftFoot", text: "N  left foot", x: game.w / 2 + 70 },
		{ limb: "rightFoot", text: "M  right foot", x: game.w / 2 + 210 },
	];
	for (const item of labels) {
		const on = Boolean(game.keys[item.limb]);
		ctx.fillStyle = on ? "#a12d28" : "rgba(243,234,216,0.92)";
		ctx.strokeStyle = INK;
		ctx.lineWidth = 2;
		ctx.fillRect(item.x - 58, game.h - 52, 116, 32);
		ctx.strokeRect(item.x - 58, game.h - 52, 116, 32);
		ctx.fillStyle = on ? "#f3ead8" : INK;
		ctx.font = "600 12px Georgia, serif";
		ctx.textAlign = "center";
		ctx.fillText(item.text, item.x, game.h - 31);
	}
	ctx.textAlign = "left";
}

export function draw(ctx: CanvasRenderingContext2D, game: Game) {
	drawDojo(ctx, game);
	drawFighter(ctx, game.you);
	drawFighter(ctx, game.them);
	drawHud(ctx, game);
	drawPad(ctx, game);
	if (game.flash > 0) {
		ctx.fillStyle = `rgba(255,248,236,${game.flash * 0.18})`;
		ctx.fillRect(0, 0, game.w, game.h);
	}
}

export function hitPad(game: Game, x: number, y: number) {
	if (y < game.h - 52 || y > game.h - 20) return null;
	const labels = [
		{ limb: "leftHand" as const, x: game.w / 2 - 210 },
		{ limb: "rightHand" as const, x: game.w / 2 - 70 },
		{ limb: "leftFoot" as const, x: game.w / 2 + 70 },
		{ limb: "rightFoot" as const, x: game.w / 2 + 210 },
	];
	for (const item of labels) {
		if (x >= item.x - 58 && x <= item.x + 58) return item.limb;
	}
	return null;
}
