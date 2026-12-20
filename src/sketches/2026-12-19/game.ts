import Matter from "matter-js";
import {
	addFighter,
	breakBalance,
	clearGrip,
	createFighter,
	faceToward,
	footOf,
	handOf,
	holdPose,
	isDown,
	tryGrip,
	walkFighter,
	type Dir,
	type Fighter,
	type Limb,
} from "./ragdoll";

const { Engine, Bodies, Body, Composite } = Matter;

export interface Keys {
	left: boolean;
	right: boolean;
	up: boolean;
	down: boolean;
	leftHand: boolean;
	rightHand: boolean;
	leftFoot: boolean;
	rightFoot: boolean;
}

export interface Game {
	w: number;
	h: number;
	groundY: number;
	scale: number;
	engine: Matter.Engine;
	ground: Matter.Body;
	you: Fighter;
	them: Fighter;
	keys: Keys;
	limbPressed: Record<Limb, boolean>;
	prevLimbs: Record<Limb, boolean>;
	lastMove: string;
	youScore: number;
	themScore: number;
	resetT: number;
	aiT: number;
	flash: number;
}

const LIMBS: Limb[] = ["leftHand", "rightHand", "leftFoot", "rightFoot"];

function emptyKeys(): Keys {
	return {
		left: false,
		right: false,
		up: false,
		down: false,
		leftHand: false,
		rightHand: false,
		leftFoot: false,
		rightFoot: false,
	};
}

function dirOf(keys: Keys, facing: 1 | -1): Dir {
	if (keys.up) return "up";
	if (keys.down) return "down";
	if (facing === 1) {
		if (keys.right) return "forward";
		if (keys.left) return "back";
	} else {
		if (keys.left) return "forward";
		if (keys.right) return "back";
	}
	return "neutral";
}

function moveName(limb: Limb, dir: Dir) {
	const limbName =
		limb === "leftHand" ? "Left hand" : limb === "rightHand" ? "Right hand" : limb === "leftFoot" ? "Left foot" : "Right foot";
	if (dir === "neutral") {
		if (limb === "leftHand" || limb === "rightHand") return `${limbName}  ·  grip`;
		return `${limbName}  ·  step`;
	}
	if (limb === "leftHand" || limb === "rightHand") {
		if (dir === "back") return `${limbName} + back  ·  pull`;
		if (dir === "forward") return `${limbName} + forward  ·  push`;
		if (dir === "down") return `${limbName} + down  ·  break posture`;
		return `${limbName} + up  ·  lift`;
	}
	if (dir === "forward") return `${limbName} + forward  ·  step in`;
	if (dir === "back") return `${limbName} + back  ·  step out`;
	if (dir === "down") return `${limbName} + down  ·  reap`;
	return `${limbName} + up  ·  lift`;
}

function reachTarget(fighter: Fighter, foe: Fighter, limb: Limb, dir: Dir) {
	const s = fighter.scale;
	const toward = foe.torso.position.x - fighter.torso.position.x;
	const sign = Math.sign(toward) || fighter.facing;
	let x = fighter.torso.position.x + sign * 52 * s;
	let y = fighter.torso.position.y - 10 * s;
	if (limb === "leftFoot" || limb === "rightFoot") {
		y = fighter.groundY - 8 * s;
		x = fighter.torso.position.x + sign * 34 * s;
	}
	if (dir === "forward") x += sign * 26 * s;
	if (dir === "back") x -= sign * 20 * s;
	if (dir === "up") y -= 34 * s;
	if (dir === "down") y += 26 * s;
	if (limb === "leftHand") x -= 6 * s;
	if (limb === "rightHand") x += 6 * s;
	if (limb === "leftFoot") x -= 8 * s;
	if (limb === "rightFoot") x += 8 * s;
	return { x, y };
}

function closeEnough(fighter: Fighter, foe: Fighter, extra = 0) {
	return Math.abs(fighter.torso.position.x - foe.torso.position.x) < (120 + extra) * fighter.scale;
}

function applyMove(game: Game, fighter: Fighter, foe: Fighter, limb: Limb, dir: Dir) {
	fighter.reach[limb] = reachTarget(fighter, foe, limb, dir);

	if (limb === "leftHand" || limb === "rightHand") {
		const gripped = limb === "leftHand" ? fighter.gripL : fighter.gripR;
		if (!gripped) {
			tryGrip(game.engine.world, fighter, foe, limb);
			return;
		}
		if (!closeEnough(fighter, foe, 10)) return;

		const power = fighter.side === "you" ? 1 : 0.55;
		if (dir === "back") {
			foe.anchorX -= fighter.facing * 36 * fighter.scale;
			foe.tension = Math.max(0.12, foe.tension - 0.42 * power);
			Body.applyForce(foe.torso, foe.torso.position, { x: -fighter.facing * 0.04 * power, y: 0.01 });
			Body.setAngularVelocity(foe.torso, foe.torso.angularVelocity - fighter.facing * 0.14 * power);
			if (foe.tension < 0.4) breakBalance(foe, -fighter.facing);
		} else if (dir === "forward") {
			foe.anchorX += fighter.facing * 26 * fighter.scale;
			foe.tension = Math.max(0.2, foe.tension - 0.22 * power);
			Body.applyForce(foe.torso, foe.torso.position, { x: fighter.facing * 0.03 * power, y: 0 });
		} else if (dir === "down") {
			foe.tension = Math.max(0.12, foe.tension - 0.38 * power);
			foe.anchorX += fighter.facing * 10 * fighter.scale;
			Body.applyForce(foe.torso, foe.torso.position, { x: fighter.facing * 0.014, y: 0.036 * power });
			if (foe.tension < 0.4) breakBalance(foe, fighter.facing, 0.4);
		} else if (dir === "up") {
			foe.tension = Math.max(0.1, foe.tension - 0.4 * power);
			Body.applyForce(foe.torso, foe.torso.position, { x: fighter.facing * 0.01, y: -0.036 * power });
			if (foe.tension < 0.4) breakBalance(foe, fighter.facing, 1.2);
		}
		return;
	}

	if (dir === "forward") {
		fighter.anchorX += fighter.facing * 26 * fighter.scale;
	} else if (dir === "back") {
		fighter.anchorX -= fighter.facing * 20 * fighter.scale;
	} else if (dir === "down") {
		if (!closeEnough(fighter, foe, 16)) return;
		const foot = footOf(fighter, limb);
		const targetFoot =
			Math.abs(foot.position.x - foe.footL.position.x) < Math.abs(foot.position.x - foe.footR.position.x)
				? foe.footL
				: foe.footR;
		Body.applyForce(targetFoot, targetFoot.position, { x: fighter.facing * 0.03, y: -0.012 });
		const power = fighter.side === "you" ? 1 : 0.55;
		foe.tension = Math.max(0.08, foe.tension - 0.7 * power);
		foe.anchorX += fighter.facing * 22 * fighter.scale;
		Body.setAngularVelocity(foe.torso, foe.torso.angularVelocity + fighter.facing * 0.2 * power);
		if (foe.tension < 0.42) breakBalance(foe, fighter.facing, 0.6);
	} else if (dir === "up") {
		if (!closeEnough(fighter, foe, 8)) return;
		foe.tension = Math.max(0.16, foe.tension - 0.28);
		Body.applyForce(foe.torso, foe.torso.position, { x: fighter.facing * 0.01, y: -0.02 });
	}
}

function breakFarGrips(game: Game, fighter: Fighter) {
	for (const limb of ["leftHand", "rightHand"] as const) {
		const grip = limb === "leftHand" ? fighter.gripL : fighter.gripR;
		if (!grip || !grip.bodyB) continue;
		const hand = handOf(fighter, limb);
		const d = Matter.Vector.magnitude(Matter.Vector.sub(hand.position, grip.bodyB.position));
		if (d > 96 * fighter.scale) clearGrip(game.engine.world, fighter, limb);
	}
}

function separateFighters(game: Game) {
	const minSep = 86 * game.scale;
	const dx = game.them.anchorX - game.you.anchorX;
	const dist = Math.abs(dx) || 1;
	if (dist >= minSep) return;
	const push = (minSep - dist) / 2;
	const sign = dx >= 0 ? 1 : -1;
	game.you.anchorX -= sign * push;
	game.them.anchorX += sign * push;
	game.you.anchorX = Math.max(70, Math.min(game.w - 70, game.you.anchorX));
	game.them.anchorX = Math.max(70, Math.min(game.w - 70, game.them.anchorX));
}

function spawn(game: Game) {
	Composite.clear(game.engine.world, false);
	game.ground = Bodies.rectangle(game.w / 2, game.groundY + 28, game.w * 2, 56, {
		isStatic: true,
		friction: 1,
		label: "ground",
	});
	const wallL = Bodies.rectangle(-30, game.h / 2, 60, game.h * 2, { isStatic: true });
	const wallR = Bodies.rectangle(game.w + 30, game.h / 2, 60, game.h * 2, { isStatic: true });
	game.you = createFighter("you", game.w * 0.38, game.groundY, 1, game.scale);
	game.them = createFighter("them", game.w * 0.62, game.groundY, -1, game.scale);
	Composite.add(game.engine.world, [game.ground, wallL, wallR]);
	addFighter(game.engine.world, game.you);
	addFighter(game.engine.world, game.them);
	holdPose(game.you);
	holdPose(game.them);
	game.resetT = 0;
	game.aiT = 3.4;
}

export function createGame(w: number, h: number): Game {
	const engine = Engine.create({ gravity: { x: 0, y: 1 } });
	engine.constraintIterations = 10;
	engine.positionIterations = 12;
	const game: Game = {
		w,
		h,
		groundY: h * 0.82,
		scale: Math.max(1.25, Math.min(1.85, h / 460)),
		engine,
		ground: Bodies.rectangle(0, 0, 10, 10, { isStatic: true }),
		you: null as unknown as Fighter,
		them: null as unknown as Fighter,
		keys: emptyKeys(),
		limbPressed: { leftHand: false, rightHand: false, leftFoot: false, rightFoot: false },
		prevLimbs: { leftHand: false, rightHand: false, leftFoot: false, rightFoot: false },
		lastMove: "Close in, grip, then pull or reap.",
		youScore: 0,
		themScore: 0,
		resetT: 0,
		aiT: 3.6,
		flash: 0,
	};
	spawn(game);
	return game;
}

export function resizeGame(game: Game, w: number, h: number) {
	game.w = w;
	game.h = h;
	game.groundY = h * 0.82;
	game.scale = Math.max(1.25, Math.min(1.85, h / 460));
	spawn(game);
}

function scoreIfDown(game: Game, dt: number) {
	game.you.thrownT = Math.max(0, game.you.thrownT - dt);
	game.them.thrownT = Math.max(0, game.them.thrownT - dt);
	const youDown = isDown(game.you);
	const themDown = isDown(game.them);
	game.you.tension =
		youDown || game.you.thrownT > 0
			? Math.max(0.08, game.you.tension - dt * 0.4)
			: Math.min(1, game.you.tension + dt * 0.16);
	game.them.tension =
		themDown || game.them.thrownT > 0
			? Math.max(0.08, game.them.tension - dt * 0.4)
			: Math.min(1, game.them.tension + dt * 0.12);
	game.you.downT = youDown ? game.you.downT + dt : 0;
	game.them.downT = themDown ? game.them.downT + dt : 0;

	if (game.resetT > 0) return;
	if (game.them.downT > 0.75) {
		game.youScore += 1;
		game.lastMove = "Ippon.";
		game.resetT = 1.2;
		game.flash = 0.5;
	} else if (game.you.downT > 0.75) {
		game.themScore += 1;
		game.lastMove = "They threw you.";
		game.resetT = 1.2;
		game.flash = 0.5;
	}
}

function ai(game: Game, dt: number) {
	game.aiT -= dt;
	const them = game.them;
	const you = game.you;
	if (them.tension < 0.45 || you.tension < 0.4) return;
	const dist = Math.abs(you.torso.position.x - them.torso.position.x);
	if (dist > 118 * game.scale) {
		walkFighter(them, "forward", dt, 80, game.w - 80);
		return;
	}
	if (game.aiT > 0) return;
	game.aiT = 1.3 + Math.random() * 0.6;
	if (!them.gripL || !them.gripR) {
		applyMove(game, them, you, them.gripL ? "rightHand" : "leftHand", "neutral");
		return;
	}
	const roll = Math.random();
	if (roll < 0.55) applyMove(game, them, you, "rightHand", "back");
	else if (roll < 0.8) applyMove(game, them, you, "leftHand", "down");
	else applyMove(game, them, you, "leftFoot", "down");
}

export function stepGame(game: Game, dt: number) {
	const d = Math.min(dt, 0.033);
	game.flash = Math.max(0, game.flash - d * 1.8);

	if (game.resetT > 0) {
		game.resetT -= d;
		Engine.update(game.engine, 1000 / 60);
		holdPose(game.you);
		holdPose(game.them);
		if (game.resetT <= 0) spawn(game);
		return;
	}

	faceToward(game.you, game.them);
	faceToward(game.them, game.you);

	const dir = dirOf(game.keys, game.you.facing);
	const limbHeld = LIMBS.some((limb) => game.keys[limb] || game.limbPressed[limb]);
	if (!limbHeld) {
		const closing =
			dir === "forward" && Math.abs(game.you.anchorX - game.them.anchorX) < 92 * game.scale;
		if (!closing) {
			walkFighter(game.you, dir === "forward" || dir === "back" ? dir : "neutral", d, 70, game.w - 70);
		}
	}

	for (const limb of LIMBS) {
		const held = game.keys[limb];
		if (game.limbPressed[limb] || (held && !game.prevLimbs[limb])) {
			const alreadyGripped =
				(limb === "leftHand" && game.you.gripL) || (limb === "rightHand" && game.you.gripR);
			applyMove(game, game.you, game.them, limb, dir);
			game.lastMove =
				(limb === "leftHand" || limb === "rightHand") && !alreadyGripped ? moveName(limb, "neutral") : moveName(limb, dir);
			game.limbPressed[limb] = false;
		} else if (held) {
			game.you.reach[limb] = reachTarget(game.you, game.them, limb, dir);
		} else {
			delete game.you.reach[limb];
		}
		game.prevLimbs[limb] = held;
	}

	ai(game, d);
	separateFighters(game);
	Engine.update(game.engine, 1000 / 60);
	holdPose(game.you);
	holdPose(game.them);
	breakFarGrips(game, game.you);
	breakFarGrips(game, game.them);
	scoreIfDown(game, d);
}

export function setKey(game: Game, code: string, down: boolean) {
	const key = code.length === 1 ? code.toLowerCase() : code;
	if (key === "ArrowLeft" || key === "KeyA" || key === "a") game.keys.left = down;
	if (key === "ArrowRight" || key === "KeyD" || key === "d") game.keys.right = down;
	if (key === "ArrowUp" || key === "KeyW" || key === "w") game.keys.up = down;
	if (key === "ArrowDown" || key === "KeyS" || key === "s") game.keys.down = down;
	if (key === "KeyJ" || key === "j") {
		if (down && !game.keys.leftHand) game.limbPressed.leftHand = true;
		game.keys.leftHand = down;
	}
	if (key === "KeyK" || key === "k") {
		if (down && !game.keys.rightHand) game.limbPressed.rightHand = true;
		game.keys.rightHand = down;
	}
	if (key === "KeyN" || key === "n") {
		if (down && !game.keys.leftFoot) game.limbPressed.leftFoot = true;
		game.keys.leftFoot = down;
	}
	if (key === "KeyM" || key === "m") {
		if (down && !game.keys.rightFoot) game.limbPressed.rightFoot = true;
		game.keys.rightFoot = down;
	}
}

export function setLimb(game: Game, limb: Limb, down: boolean) {
	if (down && !game.keys[limb]) game.limbPressed[limb] = true;
	game.keys[limb] = down;
}
