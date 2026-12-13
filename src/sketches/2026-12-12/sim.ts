import { CAVES, type CaveDef } from "./caves";

export const TICK_MS = 120;
export const LIVES = 4;

export type Kind =
	| "empty"
	| "dirt"
	| "steel"
	| "brick"
	| "boulder"
	| "diamond"
	| "player"
	| "exit"
	| "firefly"
	| "butterfly"
	| "boom";

export type Dir = 0 | 1 | 2 | 3;

export const DX: readonly number[] = [0, 1, 0, -1];
export const DY: readonly number[] = [-1, 0, 1, 0];

export type Phase = "title" | "play" | "dying" | "clear" | "over" | "done";

export type Sfx = "dig" | "gem" | "push" | "land" | "boom" | "open" | "die" | "clear";

export type Cell = {
	k: Kind;
	fall: boolean;
	dir: Dir;
	age: number;
	gem: boolean;
	ox: number;
	oy: number;
	skip: boolean;
	punch: number;
};

export type Spark = {
	x: number;
	y: number;
	life: number;
	max: number;
	kind: "dirt" | "gem";
};

export type World = {
	w: number;
	h: number;
	cells: Cell[];
	px: number;
	py: number;
	face: Dir;
	got: number;
	need: number;
	score: number;
	scoreBase: number;
	lives: number;
	timeMs: number;
	phase: Phase;
	exitOpen: boolean;
	cave: number;
	name: string;
	hint: string;
	shake: number;
	wait: number;
	cause: string;
	bonus: number;
	intro: number;
	frame: number;
	sparks: Spark[];
	sfx: Sfx[];
};

const GLYPH: Record<string, Kind> = {
	" ": "empty",
	".": "dirt",
	"#": "steel",
	"=": "brick",
	O: "boulder",
	"*": "diamond",
	"@": "player",
	X: "exit",
	F: "firefly",
	B: "butterfly",
};

export function at(world: World, x: number, y: number): Cell | null {
	if (x < 0 || y < 0 || x >= world.w || y >= world.h) return null;
	return world.cells[y * world.w + x] ?? null;
}

export function findAll(world: World, kind: Kind): { x: number; y: number }[] {
	const found: { x: number; y: number }[] = [];
	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			if (world.cells[y * world.w + x]?.k === kind) found.push({ x, y });
		}
	}
	return found;
}

function blank(kind: Kind, x: number, y: number, dir: Dir): Cell {
	return {
		k: kind,
		fall: false,
		dir,
		age: 0,
		gem: false,
		ox: x,
		oy: y,
		skip: false,
		punch: 0,
	};
}

function loadFrom(
	def: CaveDef,
	index: number,
	keep: { score: number; lives: number; phase: Phase },
): World {
	const h = def.rows.length;
	const w = def.rows[0]?.length ?? 0;
	const cells: Cell[] = [];
	let px = 1;
	let py = 1;
	let diamonds = 0;
	for (let y = 0; y < h; y++) {
		const row = def.rows[y] ?? "";
		for (let x = 0; x < w; x++) {
			const ch = row[x] ?? "#";
			const kind = GLYPH[ch];
			if (!kind) throw new Error(`bad tile ${ch} in ${def.name}`);
			const dir: Dir = kind === "firefly" ? 1 : kind === "butterfly" ? 0 : 1;
			cells.push(blank(kind, x, y, dir));
			if (kind === "player") {
				px = x;
				py = y;
			}
			if (kind === "diamond") diamonds += 1;
		}
	}
	return {
		w,
		h,
		cells,
		px,
		py,
		face: 1,
		got: 0,
		need: def.need ?? diamonds,
		score: keep.score,
		scoreBase: keep.score,
		lives: keep.lives,
		timeMs: def.time * 1000,
		phase: keep.phase,
		exitOpen: false,
		cave: index,
		name: def.name,
		hint: def.hint,
		shake: 0,
		wait: 0,
		cause: "",
		bonus: 0,
		intro: 0,
		frame: 0,
		sparks: [],
		sfx: [],
	};
}

export function createGame(): World {
	return loadFrom(CAVES[0]!, 0, { score: 0, lives: LIVES, phase: "title" });
}

export function retry(world: World) {
	if (world.phase !== "play") return;
	const next = loadFrom(CAVES[world.cave]!, world.cave, {
		score: world.scoreBase,
		lives: world.lives,
		phase: "play",
	});
	Object.assign(world, next);
}

export function confirm(world: World) {
	if (world.phase === "title") {
		world.phase = "play";
		world.intro = 16;
		return;
	}
	if (world.phase === "clear") {
		const nextIndex = world.cave + 1;
		if (nextIndex >= CAVES.length) {
			world.phase = "done";
			return;
		}
		const next = loadFrom(CAVES[nextIndex]!, nextIndex, {
			score: world.score,
			lives: world.lives,
			phase: "play",
		});
		next.intro = 16;
		Object.assign(world, next);
		return;
	}
	if (world.phase === "over" || world.phase === "done") {
		const next = createGame();
		next.phase = "play";
		next.intro = 16;
		Object.assign(world, next);
	}
}

function rounded(kind: Kind): boolean {
	return kind === "boulder" || kind === "diamond" || kind === "brick" || kind === "steel";
}

function burst(world: World, x: number, y: number, kind: Spark["kind"]) {
	for (let i = 0; i < 4; i++) {
		world.sparks.push({ x, y, life: 5, max: 5, kind });
	}
	if (world.sparks.length > 40) world.sparks.splice(0, world.sparks.length - 40);
}

function moveCell(world: World, x: number, y: number, nx: number, ny: number) {
	const source = at(world, x, y);
	const dest = at(world, nx, ny);
	if (!source || !dest) return;
	dest.k = source.k;
	dest.fall = source.fall;
	dest.dir = source.dir;
	dest.age = source.age;
	dest.gem = source.gem;
	dest.punch = source.punch;
	dest.ox = x;
	dest.oy = y;
	source.k = "empty";
	source.fall = false;
	source.age = 0;
	source.gem = false;
	source.punch = 0;
}

function shift(world: World, x: number, y: number, nx: number, ny: number, fall: boolean) {
	moveCell(world, x, y, nx, ny);
	const dest = at(world, nx, ny);
	if (!dest) return;
	dest.fall = fall;
	dest.skip = true;
}

function placePlayer(world: World, nx: number, ny: number) {
	const prev = at(world, world.px, world.py);
	if (prev) prev.k = "empty";
	const next = at(world, nx, ny);
	if (!next) return;
	next.k = "player";
	next.ox = world.px;
	next.oy = world.py;
	next.fall = false;
	next.dir = world.face;
	world.px = nx;
	world.py = ny;
}

function explodeAt(world: World, cx: number, cy: number) {
	const pending = [{ x: cx, y: cy }];
	const queued = new Set<number>([cy * world.w + cx]);
	const blasts: { x: number; y: number; gem: boolean }[] = [];

	while (pending.length > 0) {
		const cur = pending.pop();
		if (!cur) break;
		const cell = at(world, cur.x, cur.y);
		blasts.push({ x: cur.x, y: cur.y, gem: cell?.k === "butterfly" });
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				if (dx === 0 && dy === 0) continue;
				const nx = cur.x + dx;
				const ny = cur.y + dy;
				const neighbor = at(world, nx, ny);
				if (!neighbor) continue;
				if (neighbor.k !== "firefly" && neighbor.k !== "butterfly") continue;
				const id = ny * world.w + nx;
				if (queued.has(id)) continue;
				queued.add(id);
				pending.push({ x: nx, y: ny });
			}
		}
	}

	let killed = false;
	for (const blast of blasts) {
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				const nx = blast.x + dx;
				const ny = blast.y + dy;
				const cell = at(world, nx, ny);
				if (!cell || cell.k === "steel" || cell.k === "exit") continue;
				if (cell.k === "player") killed = true;
				const gem = cell.k === "boom" ? cell.gem || blast.gem : blast.gem;
				cell.k = "boom";
				cell.age = 6;
				cell.gem = gem;
				cell.fall = false;
				cell.punch = 0;
				cell.skip = true;
				cell.ox = nx;
				cell.oy = ny;
			}
		}
	}

	world.shake = 7;
	world.sfx.push("boom");
	if (killed && world.phase === "play") {
		world.phase = "dying";
		world.wait = 12;
		if (!world.cause) world.cause = "Crushed";
		world.sfx.push("die");
	}
}

function tryMove(world: World, dir: Dir) {
	world.face = dir;
	const nx = world.px + (DX[dir] ?? 0);
	const ny = world.py + (DY[dir] ?? 0);
	const next = at(world, nx, ny);
	if (!next) return;

	if (next.k === "empty" || next.k === "dirt") {
		if (next.k === "dirt") {
			world.sfx.push("dig");
			burst(world, nx, ny, "dirt");
		}
		placePlayer(world, nx, ny);
		return;
	}

	if (next.k === "diamond") {
		world.got += 1;
		world.score += 10;
		world.sfx.push("gem");
		burst(world, nx, ny, "gem");
		placePlayer(world, nx, ny);
		return;
	}

	if (next.k === "boulder" && (dir === 1 || dir === 3) && !next.fall) {
		const fx = nx + (DX[dir] ?? 0);
		const fy = ny + (DY[dir] ?? 0);
		const far = at(world, fx, fy);
		if (!far || far.k !== "empty") return;
		moveCell(world, nx, ny, fx, fy);
		const moved = at(world, fx, fy);
		if (moved) {
			moved.skip = true;
			moved.fall = false;
		}
		placePlayer(world, nx, ny);
		world.sfx.push("push");
		return;
	}

	if (next.k === "exit" && world.exitOpen) {
		const bonus = Math.ceil(Math.max(0, world.timeMs) / 1000) * 5;
		world.score += bonus;
		world.scoreBase = world.score;
		world.bonus = bonus;
		world.phase = "clear";
		world.sfx.push("clear");
		return;
	}

	if (next.k === "firefly" || next.k === "butterfly" || next.k === "boom") {
		if (!world.cause) world.cause = "Crushed";
		explodeAt(world, next.k === "boom" ? world.px : nx, next.k === "boom" ? world.py : ny);
	}
}

function canRoll(world: World, x: number, y: number, dx: number): boolean {
	const side = at(world, x + dx, y);
	const below = at(world, x + dx, y + 1);
	return Boolean(side && side.k === "empty" && below && below.k === "empty");
}

function stepRock(world: World, x: number, y: number) {
	const cell = at(world, x, y);
	if (!cell) return;
	const below = at(world, x, y + 1);
	if (below && below.k === "empty") {
		shift(world, x, y, x, y + 1, true);
		return;
	}
	if (below && cell.k === "boulder" && cell.fall && below.k === "brick") {
		shift(world, x, y, x, y + 1, true);
		world.sfx.push("land");
		return;
	}
	if (
		below &&
		cell.fall &&
		(below.k === "player" || below.k === "firefly" || below.k === "butterfly")
	) {
		if (below.k === "player" && !world.cause) world.cause = "Crushed";
		explodeAt(world, x, y + 1);
		return;
	}
	if (below && !cell.fall && rounded(below.k)) {
		if (canRoll(world, x, y, -1)) {
			shift(world, x, y, x - 1, y, true);
			return;
		}
		if (canRoll(world, x, y, 1)) {
			shift(world, x, y, x + 1, y, true);
			return;
		}
	}
	if (cell.fall) {
		const kind = cell.k;
		cell.fall = false;
		cell.punch = 1;
		if (kind === "boulder") world.sfx.push("land");
	}
}

function turnOrder(dir: Dir, kind: "firefly" | "butterfly"): Dir[] {
	const left = ((dir + 3) % 4) as Dir;
	const right = ((dir + 1) % 4) as Dir;
	const back = ((dir + 2) % 4) as Dir;
	return kind === "firefly" ? [left, dir, right, back] : [right, dir, left, back];
}

function stepEnemy(world: World, x: number, y: number) {
	const cell = at(world, x, y);
	if (!cell || (cell.k !== "firefly" && cell.k !== "butterfly")) return;
	const order = turnOrder(cell.dir, cell.k);
	for (const dir of order) {
		const nx = x + (DX[dir] ?? 0);
		const ny = y + (DY[dir] ?? 0);
		const next = at(world, nx, ny);
		if (!next) continue;
		if (next.k === "player" || next.k === "boom") {
			cell.dir = dir;
			if (!world.cause) world.cause = "Crushed";
			explodeAt(world, x, y);
			return;
		}
		if ((next.k === "boulder" || next.k === "diamond") && next.fall) {
			cell.dir = dir;
			explodeAt(world, x, y);
			return;
		}
		if (next.k === "empty") {
			cell.dir = dir;
			moveCell(world, x, y, nx, ny);
			const dest = at(world, nx, ny);
			if (dest) dest.skip = true;
			return;
		}
	}
	cell.dir = order[0] ?? cell.dir;
}

function stepBoom(world: World, x: number, y: number) {
	const cell = at(world, x, y);
	if (!cell || cell.k !== "boom") return;
	cell.age -= 1;
	if (cell.age > 0) return;
	if (cell.gem) {
		cell.k = "diamond";
		cell.gem = false;
		cell.fall = false;
		return;
	}
	cell.k = "empty";
	cell.gem = false;
}

function physics(world: World) {
	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			const cell = at(world, x, y);
			if (!cell || cell.skip) continue;
			if (cell.k === "boulder" || cell.k === "diamond") stepRock(world, x, y);
			else if ((cell.k === "firefly" || cell.k === "butterfly") && world.frame % 2 === 0) {
				stepEnemy(world, x, y);
			} else if (cell.k === "boom") stepBoom(world, x, y);
		}
	}
}

function beginFrame(world: World) {
	for (let y = 0; y < world.h; y++) {
		for (let x = 0; x < world.w; x++) {
			const cell = world.cells[y * world.w + x];
			if (!cell) continue;
			cell.ox = x;
			cell.oy = y;
			cell.skip = false;
			if (cell.punch > 0) cell.punch -= 1;
		}
	}
}

function fadeSparks(world: World) {
	world.sparks = world.sparks.filter((spark) => {
		spark.life -= 1;
		return spark.life > 0;
	});
}

function failLife(world: World) {
	const lives = world.lives - 1;
	if (lives <= 0) {
		world.lives = 0;
		world.score = world.scoreBase;
		world.phase = "over";
		return;
	}
	const next = loadFrom(CAVES[world.cave]!, world.cave, {
		score: world.scoreBase,
		lives,
		phase: "play",
	});
	next.intro = 10;
	Object.assign(world, next);
}

export function tick(world: World, dir: Dir | null) {
	world.sfx.length = 0;
	world.frame += 1;

	if (world.phase === "clear" || world.phase === "over" || world.phase === "done") return;

	if (world.phase === "title") {
		if (dir === null) return;
		world.phase = "play";
		world.intro = 16;
	}

	beginFrame(world);

	if (world.phase === "dying") {
		physics(world);
		fadeSparks(world);
		world.shake = Math.max(0, world.shake - 1);
		world.wait -= 1;
		if (world.wait <= 0) failLife(world);
		return;
	}

	if (dir !== null) tryMove(world, dir);
	if (world.phase !== "play") {
		fadeSparks(world);
		return;
	}

	physics(world);
	fadeSparks(world);
	world.shake = Math.max(0, world.shake - 1);
	if (world.intro > 0) world.intro -= 1;
	if (world.phase !== "play") return;

	world.timeMs = Math.max(0, world.timeMs - TICK_MS);
	if (world.timeMs <= 0) {
		world.cause = "Out of time";
		const player = findAll(world, "player")[0];
		if (player) explodeAt(world, player.x, player.y);
		else {
			world.phase = "dying";
			world.wait = 12;
		}
		return;
	}

	if (!world.exitOpen && world.got >= world.need) {
		world.exitOpen = true;
		world.sfx.push("open");
	}
}
