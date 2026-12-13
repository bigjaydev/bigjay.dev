/** Floor robot. 0 north, 1 east, 2 south, 3 west. */

export type Dir = 0 | 1 | 2 | 3;

export type Instr = "step" | "left" | "right" | "take" | "give" | "f";

export type ColorName = "rust" | "teal" | "ink";

export const COLOR: Record<ColorName, string> = {
	rust: "#c4512c",
	teal: "#1f6f6a",
	ink: "#2c4c6e",
};

export const COMMANDS: { id: Instr; label: string; title: string }[] = [
	{ id: "step", label: "Step", title: "Move one tile forward" },
	{ id: "left", label: "Left", title: "Turn left" },
	{ id: "right", label: "Right", title: "Turn right" },
	{ id: "take", label: "Take", title: "Pick up the parcel on this tile" },
	{ id: "give", label: "Give", title: "Set the parcel on the matching pad" },
	{ id: "f", label: "F", title: "Run the F row" },
];

const DIR_NAME = ["north", "east", "south", "west"] as const;

const DELTA: readonly { x: number; y: number }[] = [
	{ x: 0, y: -1 },
	{ x: 1, y: 0 },
	{ x: 0, y: 1 },
	{ x: -1, y: 0 },
];

const PARCEL: Record<string, ColorName> = { p: "rust", q: "teal", s: "ink" };
const PAD: Record<string, ColorName> = { a: "rust", b: "teal", c: "ink" };

export type Level = {
	name: string;
	hint: string;
	dir: Dir;
	mainSlots: number;
	funcSlots: number;
	palette: Instr[];
	rows: string[];
};

export type Parcel = { id: number; color: ColorName; x: number; y: number };
export type PadCell = { color: ColorName; x: number; y: number };

export type World = {
	w: number;
	h: number;
	walls: Set<string>;
	pads: PadCell[];
	parcels: Parcel[];
	x: number;
	y: number;
	dir: Dir;
	carried: number | null;
	home: { x: number; y: number; dir: Dir };
};

export type Frame = { track: "main" | "f"; pc: number };

export type Phase = "idle" | "running" | "paused" | "won" | "lost";

export type Engine = {
	world: World;
	stack: Frame[];
	phase: Phase;
	message: string;
	cursor: { track: "main" | "f"; index: number } | null;
};

export type Program = { main: Instr[]; f: Instr[] };

/**
 * # wall  . floor  R robot
 * p q s parcels — rust, teal, ink
 * a b c pads in those same colors
 */
export const levels: Level[] = [
	{
		name: "Across",
		hint: "Step onto the crate, take it, and give it to the pad of the same color.",
		dir: 1,
		mainSlots: 8,
		funcSlots: 0,
		palette: ["step", "left", "right", "take", "give"],
		rows: [
			"#########",
			"#.......#",
			"#.......#",
			"#.R.p.a.#",
			"#.......#",
			"#.......#",
			"#########",
		],
	},
	{
		name: "Corner",
		hint: "It only steps the way it faces. Turn, then walk the parcel up to the pad.",
		dir: 1,
		mainSlots: 12,
		funcSlots: 0,
		palette: ["step", "left", "right", "take", "give"],
		rows: ["#######", "#...a.#", "#.....#", "#.....#", "#.....#", "#.R.p.#", "#######"],
	},
	{
		name: "Twice",
		hint: "The two trips are the same. Write one in F, and call F twice.",
		dir: 1,
		mainSlots: 2,
		funcSlots: 4,
		palette: ["step", "take", "give", "f"],
		rows: [
			"#########",
			"#.......#",
			"#.......#",
			"#Rpaqb..#",
			"#.......#",
			"#.......#",
			"#########",
		],
	},
	{
		name: "Bridge",
		hint: "Put each pickup in F. The main row crosses the bridge between them.",
		dir: 0,
		mainSlots: 12,
		funcSlots: 4,
		palette: ["step", "left", "right", "take", "give", "f"],
		rows: ["#######", "#.a.b.#", "#.p#q.#", "#.R#..#", "#.....#", "#.....#", "#######"],
	},
	{
		name: "Lanes",
		hint: "Teach F one column, including the step into the next. Call it three times.",
		dir: 1,
		mainSlots: 3,
		funcSlots: 12,
		palette: ["step", "left", "right", "take", "give", "f"],
		rows: [
			"#########",
			"#.......#",
			"#.abc...#",
			"#.pqs...#",
			"#.R.....#",
			"#.......#",
			"#########",
		],
	},
];

export function dirName(dir: Dir): string {
	return DIR_NAME[dir];
}

function compile(level: Level): World {
	const h = level.rows.length;
	const w = level.rows[0]?.length ?? 0;
	const walls = new Set<string>();
	const pads: PadCell[] = [];
	const parcels: Parcel[] = [];
	let x = 1;
	let y = 1;
	let robots = 0;
	let nextId = 0;

	level.rows.forEach((row, yy) => {
		if (row.length !== w) {
			throw new Error(`${level.name} row ${yy} has width ${row.length}, expected ${w}`);
		}
		[...row].forEach((ch, xx) => {
			if (ch === "#") walls.add(`${xx},${yy}`);
			else if (ch === "R") {
				robots += 1;
				x = xx;
				y = yy;
			} else if (ch in PARCEL) {
				parcels.push({ id: nextId, color: PARCEL[ch]!, x: xx, y: yy });
				nextId += 1;
			} else if (ch in PAD) pads.push({ color: PAD[ch]!, x: xx, y: yy });
			else if (ch !== ".") throw new Error(`${level.name} has unknown cell '${ch}'`);
		});
	});

	if (robots !== 1) throw new Error(`${level.name} should have one robot`);

	return {
		w,
		h,
		walls,
		pads,
		parcels,
		x,
		y,
		dir: level.dir,
		carried: null,
		home: { x, y, dir: level.dir },
	};
}

export function boot(level: Level): Engine {
	return {
		world: compile(level),
		stack: [{ track: "main", pc: 0 }],
		phase: "idle",
		message: "",
		cursor: null,
	};
}

function delivered(world: World): boolean {
	if (world.carried !== null) return false;
	return world.parcels.every((parcel) =>
		world.pads.some(
			(pad) => pad.x === parcel.x && pad.y === parcel.y && pad.color === parcel.color,
		),
	);
}

function cloneWorld(world: World): World {
	return { ...world, parcels: world.parcels.map((parcel) => ({ ...parcel })) };
}

type Applied = { world: World; error?: string };

function apply(world: World, instr: Exclude<Instr, "f">): Applied {
	if (instr === "left") {
		return { world: { ...world, dir: ((world.dir + 3) % 4) as Dir } };
	}
	if (instr === "right") {
		return { world: { ...world, dir: ((world.dir + 1) % 4) as Dir } };
	}
	if (instr === "step") {
		const delta = DELTA[world.dir]!;
		const x = world.x + delta.x;
		const y = world.y + delta.y;
		if (world.walls.has(`${x},${y}`)) return { world, error: "The way is shut." };
		return { world: { ...world, x, y } };
	}
	if (instr === "take") {
		if (world.carried !== null) return { world, error: "Already carrying a parcel." };
		const parcel = world.parcels.find((item) => item.x === world.x && item.y === world.y);
		if (!parcel) return { world, error: "Nothing here to take." };
		return { world: { ...world, carried: parcel.id } };
	}
	if (world.carried === null) return { world, error: "Not carrying a parcel." };
	const pad = world.pads.find((item) => item.x === world.x && item.y === world.y);
	if (!pad) return { world, error: "No pad here." };
	const parcel = world.parcels.find((item) => item.id === world.carried);
	if (!parcel) return { world, error: "Not carrying a parcel." };
	if (pad.color !== parcel.color) return { world, error: "That pad wants a different parcel." };
	const occupied = world.parcels.some(
		(item) => item.id !== parcel.id && item.x === world.x && item.y === world.y,
	);
	if (occupied) return { world, error: "That pad is taken." };
	return {
		world: {
			...world,
			carried: null,
			parcels: world.parcels.map((item) =>
				item.id === parcel.id ? { ...item, x: world.x, y: world.y } : item,
			),
		},
	};
}

/** Run a single command. Return ticks are free: a finished row falls through to the next command. */
export function act(engine: Engine, program: Program): Engine {
	if (engine.phase === "won" || engine.phase === "lost") return engine;

	const world = cloneWorld(engine.world);
	const stack = engine.stack.map((frame) => ({ ...frame }));

	while (stack.length > 0) {
		const frame = stack[stack.length - 1]!;
		const list = program[frame.track];
		if (frame.pc < list.length) break;
		stack.pop();
	}

	if (stack.length === 0) {
		const ok = delivered(world);
		return {
			world,
			stack,
			phase: ok ? "won" : "lost",
			message: ok ? "Delivered." : "Stopped short.",
			cursor: null,
		};
	}

	const frame = stack[stack.length - 1]!;
	const list = program[frame.track];
	const instr = list[frame.pc]!;
	const cursor = { track: frame.track, index: frame.pc };
	frame.pc += 1;

	const keep = engine.phase === "running" ? "running" : "paused";

	if (instr === "f") {
		if (program.f.length === 0) {
			return { world, stack, phase: "lost", message: "F is empty.", cursor };
		}
		const depth = stack.filter((item) => item.track === "f").length;
		if (depth >= 6) {
			return { world, stack, phase: "lost", message: "F kept calling itself.", cursor };
		}
		stack.push({ track: "f", pc: 0 });
		return { world, stack, phase: keep, message: "F", cursor };
	}

	const result = apply(world, instr);
	if (result.error) {
		return { world: result.world, stack, phase: "lost", message: result.error, cursor };
	}
	if (delivered(result.world)) {
		return { world: result.world, stack, phase: "won", message: "Delivered.", cursor };
	}
	const label = COMMANDS.find((command) => command.id === instr)?.label ?? "";
	return { world: result.world, stack, phase: keep, message: label, cursor };
}
