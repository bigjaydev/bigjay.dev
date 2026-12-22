import { WORLD_H, WORLD_W, type Building, type City } from "./city";
import {
	liveCount,
	minimapRect,
	selectedCount,
	worldToScreen,
	type Game,
	type Tank,
} from "./game";

let ground: HTMLCanvasElement | null = null;
let groundSeed = -1;

export function draw(ctx: CanvasRenderingContext2D, game: Game) {
	const { width, height } = game;
	ctx.save();
	ctx.clearRect(0, 0, width, height);
	ctx.fillStyle = "#2a2c28";
	ctx.fillRect(0, 0, width, height);

	const shakeX = game.shake ? (Math.random() - 0.5) * game.shake : 0;
	const shakeY = game.shake ? (Math.random() - 0.5) * game.shake : 0;

	ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
	ctx.scale(game.zoom, game.zoom);
	ctx.translate(-game.camX, -game.camY);

	ensureGround(game.city);
	if (ground) ctx.drawImage(ground, 0, 0);

	drawTracks(ctx, game);
	drawRubbleAndFires(ctx, game);
	drawWrecks(ctx, game);
	drawTanks(ctx, game);
	drawShells(ctx, game);
	drawParticles(ctx, game);
	drawMarkers(ctx, game);
	ctx.restore();

	drawHud(ctx, game);
	drawMinimap(ctx, game);
	if (game.drag?.active || (game.drag && game.pointer.down)) {
		const d = game.drag;
		if (Math.hypot(game.pointer.x - d.x, game.pointer.y - d.y) > 6) {
			d.active = true;
			ctx.strokeStyle = "rgba(232, 220, 170, 0.9)";
			ctx.fillStyle = "rgba(232, 220, 170, 0.12)";
			ctx.lineWidth = 1;
			const x = Math.min(d.x, game.pointer.x);
			const y = Math.min(d.y, game.pointer.y);
			ctx.fillRect(x, y, Math.abs(game.pointer.x - d.x), Math.abs(game.pointer.y - d.y));
			ctx.strokeRect(x, y, Math.abs(game.pointer.x - d.x), Math.abs(game.pointer.y - d.y));
		}
	}
	if (!game.started) drawBanner(ctx, game, "RUBBLE", "Select tanks, then right-click to move or fire");
	if (game.over) {
		drawBanner(
			ctx,
			game,
			game.over === "win" ? "CITY HELD" : "PLATOON LOST",
			"Press R or click to fight again",
		);
	}
}

function ensureGround(city: City) {
	if (ground && groundSeed === city.seed && !city.dirty) return;
	if (!ground) ground = document.createElement("canvas");
	ground.width = WORLD_W;
	ground.height = WORLD_H;
	const g = ground.getContext("2d")!;
	paintCity(g, city);
	groundSeed = city.seed;
	city.dirty = false;
}

function paintCity(ctx: CanvasRenderingContext2D, city: City) {
	ctx.fillStyle = "#3a3c36";
	ctx.fillRect(0, 0, WORLD_W, WORLD_H);

	for (const p of city.patches) {
		ctx.fillStyle = p.color;
		ctx.fillRect(p.x, p.y, p.w, p.h);
	}

	ctx.fillStyle = "#32342f";
	for (const x of city.streetsX) ctx.fillRect(x, 0, city.streetW, WORLD_H);
	for (const y of city.streetsY) ctx.fillRect(0, y, WORLD_W, city.streetW);

	ctx.strokeStyle = "rgba(168, 156, 120, 0.18)";
	ctx.lineWidth = 2;
	ctx.setLineDash([16, 18]);
	for (const x of city.streetsX) {
		ctx.beginPath();
		ctx.moveTo(x + city.streetW / 2, 0);
		ctx.lineTo(x + city.streetW / 2, WORLD_H);
		ctx.stroke();
	}
	for (const y of city.streetsY) {
		ctx.beginPath();
		ctx.moveTo(0, y + city.streetW / 2);
		ctx.lineTo(WORLD_W, y + city.streetW / 2);
		ctx.stroke();
	}
	ctx.setLineDash([]);

	ctx.fillStyle = "#4a463e";
	for (const x of city.streetsX) {
		ctx.fillRect(x - 7, 0, 7, WORLD_H);
		ctx.fillRect(x + city.streetW, 0, 7, WORLD_H);
	}
	for (const y of city.streetsY) {
		ctx.fillRect(0, y - 7, WORLD_W, 7);
		ctx.fillRect(0, y + city.streetW, WORLD_W, 7);
	}

	for (const c of city.craters) drawCrater(ctx, c.x, c.y, c.r, c.rot);

	for (const b of city.buildings) {
		if (b.state === "rubble") drawRubblePile(ctx, b);
		else drawBuilding(ctx, b);
	}
}

function drawCrater(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(rot);
	ctx.fillStyle = "#2b2a26";
	ctx.beginPath();
	ctx.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = "rgba(90, 82, 68, 0.7)";
	ctx.lineWidth = 3;
	ctx.stroke();
	ctx.fillStyle = "rgba(20, 18, 16, 0.45)";
	ctx.beginPath();
	ctx.ellipse(-r * 0.1, -r * 0.08, r * 0.45, r * 0.32, 0, 0, Math.PI * 2);
	ctx.fill();
	ctx.restore();
}

function drawBuilding(ctx: CanvasRenderingContext2D, b: Building) {
	ctx.fillStyle = "rgba(0,0,0,0.28)";
	ctx.fillRect(b.x + 6, b.y + 7, b.w, b.h);

	ctx.fillStyle = b.trim;
	ctx.fillRect(b.x, b.y, b.w, b.h);
	ctx.fillStyle = b.state === "damaged" ? shade(b.roof, -18) : b.roof;
	ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);

	if (b.chip > 0) {
		ctx.fillStyle = "#3a3832";
		ctx.beginPath();
		ctx.moveTo(b.x + b.w, b.y);
		ctx.lineTo(b.x + b.w - b.w * b.chip, b.y);
		ctx.lineTo(b.x + b.w, b.y + b.h * b.chip);
		ctx.closePath();
		ctx.fill();
	}

	ctx.fillStyle = "rgba(40, 38, 34, 0.35)";
	const cols = b.windows;
	const rows = Math.max(2, Math.round((b.h / b.w) * cols));
	for (let i = 0; i < cols; i++) {
		for (let j = 0; j < rows; j++) {
			if (b.state === "damaged" && (i + j) % 3 === 0) continue;
			const wx = b.x + 10 + ((b.w - 20) * (i + 0.5)) / cols;
			const wy = b.y + 10 + ((b.h - 20) * (j + 0.5)) / rows;
			ctx.fillRect(wx - 3, wy - 2, 6, 4);
		}
	}

	for (const hole of b.holes) {
		ctx.fillStyle = "#1d1c19";
		ctx.beginPath();
		ctx.arc(b.x + hole.x, b.y + hole.y, hole.r, 0, Math.PI * 2);
		ctx.fill();
		ctx.strokeStyle = "rgba(90, 78, 62, 0.8)";
		ctx.lineWidth = 2;
		ctx.stroke();
	}

	ctx.strokeStyle = "rgba(255,255,255,0.08)";
	ctx.strokeRect(b.x + 4.5, b.y + 4.5, b.w - 9, b.h - 9);
}

function drawRubblePile(ctx: CanvasRenderingContext2D, b: Building) {
	ctx.fillStyle = "#4a443a";
	ctx.fillRect(b.x, b.y, b.w, b.h);
	const bits = 18 + Math.floor((b.w * b.h) / 280);
	for (let i = 0; i < bits; i++) {
		const px = b.x + ((i * 47) % Math.max(8, b.w - 8));
		const py = b.y + ((i * 29) % Math.max(8, b.h - 8));
		ctx.fillStyle = i % 3 === 0 ? "#6a5e50" : i % 3 === 1 ? "#5a5146" : "#3f3a34";
		ctx.save();
		ctx.translate(px, py);
		ctx.rotate((i * 0.7) % Math.PI);
		ctx.fillRect(-5, -3, 10 + (i % 5), 5 + (i % 3));
		ctx.restore();
	}
	ctx.strokeStyle = "rgba(30,28,24,0.35)";
	ctx.strokeRect(b.x, b.y, b.w, b.h);
}

function shade(hex: string, amt: number) {
	const n = parseInt(hex.slice(1), 16);
	const r = clamp(((n >> 16) & 255) + amt);
	const g = clamp(((n >> 8) & 255) + amt);
	const b = clamp((n & 255) + amt);
	return `rgb(${r},${g},${b})`;
}

function clamp(v: number) {
	return Math.max(0, Math.min(255, v));
}

function drawTracks(ctx: CanvasRenderingContext2D, game: Game) {
	for (const t of game.tracks) {
		ctx.save();
		ctx.translate(t.x, t.y);
		ctx.rotate(t.angle);
		ctx.fillStyle = `rgba(24, 22, 18, ${0.28 * (1 - t.age / 8)})`;
		ctx.fillRect(-10, -9, 8, 4);
		ctx.fillRect(-10, 5, 8, 4);
		ctx.restore();
	}
}

function drawRubbleAndFires(ctx: CanvasRenderingContext2D, game: Game) {
	for (const b of game.city.buildings) {
		if (b.fire <= 0) continue;
		const x = b.x + b.w * 0.5;
		const y = b.y + b.h * 0.45;
		const flicker = 0.7 + Math.sin(game.time * 9 + b.id) * 0.3;
		ctx.fillStyle = `rgba(255, 140, 40, ${0.18 * b.fire * flicker})`;
		ctx.beginPath();
		ctx.arc(x, y, 16 + b.fire * 10, 0, Math.PI * 2);
		ctx.fill();
	}
}

function drawWrecks(ctx: CanvasRenderingContext2D, game: Game) {
	for (const w of game.city.wrecks) {
		if (!w.alive) {
			ctx.fillStyle = "rgba(30,28,24,0.45)";
			ctx.fillRect(w.x, w.y, w.w, w.h);
			continue;
		}
		ctx.save();
		ctx.translate(w.x + w.w / 2, w.y + w.h / 2);
		ctx.rotate(w.angle);
		ctx.fillStyle = "rgba(0,0,0,0.25)";
		ctx.fillRect(-w.w / 2 + 2, -w.h / 2 + 3, w.w, w.h);
		ctx.fillStyle = w.hue;
		ctx.fillRect(-w.w / 2, -w.h / 2, w.w, w.h);
		ctx.fillStyle = "#2a2622";
		ctx.fillRect(-w.w / 2 + 4, -w.h / 2 + 3, w.w - 8, 5);
		ctx.restore();
	}
}

function drawTanks(ctx: CanvasRenderingContext2D, game: Game) {
	for (const tank of game.tanks) {
		if (!tank.alive) {
			drawHulk(ctx, tank);
			continue;
		}
		drawTank(ctx, tank, game.time);
	}
}

function drawHulk(ctx: CanvasRenderingContext2D, tank: Tank) {
	ctx.save();
	ctx.translate(tank.x, tank.y);
	ctx.rotate(tank.hull);
	ctx.fillStyle = "#2a2622";
	ctx.fillRect(-14, -10, 28, 20);
	ctx.fillStyle = "#1a1816";
	ctx.fillRect(-6, -6, 12, 12);
	ctx.restore();
}

function drawTank(ctx: CanvasRenderingContext2D, tank: Tank, time: number) {
	const hull = tank.team === 0 ? "#5d6b3c" : "#7a3d34";
	const hullDark = tank.team === 0 ? "#3f4a28" : "#542820";
	const turret = tank.team === 0 ? "#4e5c32" : "#682f2a";

	ctx.save();
	ctx.translate(tank.x + 3, tank.y + 4);
	ctx.rotate(tank.hull);
	ctx.fillStyle = "rgba(0,0,0,0.28)";
	ctx.fillRect(-18, -12, 36, 24);
	ctx.restore();

	ctx.save();
	ctx.translate(tank.x, tank.y);
	ctx.rotate(tank.hull);
	ctx.fillStyle = "#2b2a26";
	ctx.fillRect(-18, -13, 36, 7);
	ctx.fillRect(-18, 6, 36, 7);
	ctx.fillStyle = "#3a3832";
	for (let i = 0; i < 5; i++) {
		ctx.fillRect(-16 + i * 7, -12.5, 3, 6);
		ctx.fillRect(-16 + i * 7, 6.5, 3, 6);
	}
	ctx.fillStyle = hullDark;
	ctx.beginPath();
	ctx.moveTo(-16, -9);
	ctx.lineTo(14, -9);
	ctx.lineTo(19, 0);
	ctx.lineTo(14, 9);
	ctx.lineTo(-16, 9);
	ctx.closePath();
	ctx.fill();
	ctx.fillStyle = hull;
	ctx.fillRect(-14, -7, 26, 14);
	ctx.fillStyle = tank.team === 0 ? "#d8d0a8" : "#e8d2c4";
	ctx.fillRect(-4, -2, 6, 4);
	ctx.restore();

	ctx.save();
	ctx.translate(tank.x, tank.y);
	ctx.rotate(tank.turret);
	ctx.fillStyle = turret;
	ctx.beginPath();
	ctx.arc(-tank.recoil * 2, 0, 7.5, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = hullDark;
	ctx.fillRect(4 - tank.recoil * 3, -1.6, 18, 3.2);
	if (tank.flash > 0) {
		ctx.fillStyle = `rgba(255, 210, 110, ${tank.flash})`;
		ctx.beginPath();
		ctx.arc(24, 0, 5 + tank.flash * 3, 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.restore();

	if (tank.selected) {
		ctx.strokeStyle = "rgba(232, 220, 160, 0.95)";
		ctx.lineWidth = 1.5;
		ctx.beginPath();
		ctx.ellipse(tank.x, tank.y + 10, 18, 8, 0, 0, Math.PI * 2);
		ctx.stroke();
		ctx.strokeStyle = "rgba(232, 220, 160, 0.35)";
		ctx.beginPath();
		ctx.arc(tank.x, tank.y, 22 + Math.sin(time * 6) * 1.2, 0, Math.PI * 2);
		ctx.stroke();
	}

	const hp = tank.hp / tank.maxHp;
	ctx.fillStyle = "rgba(0,0,0,0.45)";
	ctx.fillRect(tank.x - 14, tank.y - 22, 28, 4);
	ctx.fillStyle = hp > 0.45 ? "#c6d27a" : hp > 0.2 ? "#d2b15a" : "#c45a48";
	ctx.fillRect(tank.x - 14, tank.y - 22, 28 * hp, 4);
}

function drawShells(ctx: CanvasRenderingContext2D, game: Game) {
	for (const s of game.shells) {
		ctx.strokeStyle = "rgba(255, 220, 150, 0.55)";
		ctx.lineWidth = 2;
		ctx.beginPath();
		ctx.moveTo(s.px, s.py);
		ctx.lineTo(s.x, s.y);
		ctx.stroke();
		ctx.fillStyle = "#ffe6a8";
		ctx.beginPath();
		ctx.arc(s.x, s.y, 2.4, 0, Math.PI * 2);
		ctx.fill();
	}
}

function drawParticles(ctx: CanvasRenderingContext2D, game: Game) {
	for (const p of game.particles) {
		const a = Math.max(0, p.life / (p.kind === "smoke" ? 1.2 : 0.5));
		ctx.globalAlpha = Math.min(1, a);
		ctx.fillStyle = p.color;
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.size * (p.kind === "smoke" ? 1.4 - a * 0.4 : 1), 0, Math.PI * 2);
		ctx.fill();
	}
	ctx.globalAlpha = 1;
}

function drawMarkers(ctx: CanvasRenderingContext2D, game: Game) {
	for (const m of game.markers) {
		ctx.strokeStyle = m.attack ? "rgba(220, 90, 70, 0.9)" : "rgba(220, 210, 150, 0.9)";
		ctx.lineWidth = 2;
		const r = 10 + (1 - m.life) * 16;
		ctx.beginPath();
		ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
		ctx.stroke();
	}
}

function drawHud(ctx: CanvasRenderingContext2D, game: Game) {
	ctx.fillStyle = "rgba(18, 18, 16, 0.55)";
	ctx.fillRect(12, 12, 250, 78);
	ctx.fillStyle = "#e6dcc0";
	ctx.font = "600 13px ui-sans-serif, system-ui, sans-serif";
	ctx.fillText("RUBBLE", 24, 32);
	ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
	ctx.fillStyle = "#cfc4a8";
	ctx.fillText(`Platoon  ${liveCount(game, 0)}     Opposition  ${liveCount(game, 1)}`, 24, 52);
	ctx.fillText(
		game.attackMove ? "Attack-move: click the ground" : `Selected  ${selectedCount(game)}`,
		24,
		70,
	);

	ctx.fillStyle = "rgba(18, 18, 16, 0.5)";
	ctx.fillRect(12, game.height - 58, 430, 44);
	ctx.fillStyle = "#cfc4a8";
	ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
	ctx.fillText("Drag select   ·   Right-click move / fire   ·   Q then click: attack-move", 22, game.height - 38);
	ctx.fillText("WASD, arrows, or screen edge pan   ·   Middle-drag pan   ·   Wheel zoom   ·   R restart", 22, game.height - 22);
}

function drawMinimap(ctx: CanvasRenderingContext2D, game: Game) {
	const m = minimapRect(game);
	ctx.fillStyle = "rgba(16, 16, 14, 0.72)";
	ctx.fillRect(m.x - 4, m.y - 4, m.w + 8, m.h + 8);
	ctx.fillStyle = "#2f312c";
	ctx.fillRect(m.x, m.y, m.w, m.h);
	const sx = m.w / WORLD_W;
	const sy = m.h / WORLD_H;
	ctx.fillStyle = "#3a3c36";
	for (const x of game.city.streetsX) ctx.fillRect(m.x + x * sx, m.y, game.city.streetW * sx, m.h);
	for (const y of game.city.streetsY) ctx.fillRect(m.x, m.y + y * sy, m.w, game.city.streetW * sy);
	for (const b of game.city.buildings) {
		ctx.fillStyle = b.state === "rubble" ? "#5a5146" : b.state === "damaged" ? "#6e6254" : "#7d7162";
		ctx.fillRect(m.x + b.x * sx, m.y + b.y * sy, Math.max(1, b.w * sx), Math.max(1, b.h * sy));
	}
	for (const t of game.tanks) {
		if (!t.alive) continue;
		ctx.fillStyle = t.team === 0 ? "#c6d27a" : "#d07060";
		ctx.fillRect(m.x + t.x * sx - 1.5, m.y + t.y * sy - 1.5, 3, 3);
	}
	const viewW = (game.width / game.zoom) * sx;
	const viewH = (game.height / game.zoom) * sy;
	ctx.strokeStyle = "rgba(232, 220, 170, 0.8)";
	ctx.strokeRect(m.x + game.camX * sx - viewW / 2, m.y + game.camY * sy - viewH / 2, viewW, viewH);
}

function drawBanner(ctx: CanvasRenderingContext2D, game: Game, title: string, sub: string) {
	ctx.fillStyle = "rgba(12, 12, 10, 0.28)";
	ctx.fillRect(0, 0, game.width, game.height);
	ctx.fillStyle = "#efe6cc";
	ctx.font = "700 36px ui-sans-serif, system-ui, sans-serif";
	ctx.textAlign = "center";
	ctx.fillText(title, game.width / 2, game.height / 2 - 8);
	ctx.font = "14px ui-sans-serif, system-ui, sans-serif";
	ctx.fillStyle = "#d2c6a8";
	ctx.fillText(sub, game.width / 2, game.height / 2 + 20);
	ctx.textAlign = "left";
}

export function canvasCursor(game: Game) {
	if (game.attackMove) return "crosshair";
	if (game.panning) return "grabbing";
	return "default";
}

export { worldToScreen };
