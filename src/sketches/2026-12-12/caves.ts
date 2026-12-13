export type CaveDef = {
	name: string;
	hint: string;
	time: number;
	need?: number;
	rows: string[];
};

function grid(w: number, h: number, fill: string): string[] {
	const edge = "#".repeat(w);
	const mid = `#${fill.repeat(w - 2)}#`;
	return Array.from({ length: h }, (_, y) => (y === 0 || y === h - 1 ? edge : mid));
}

function put(rows: string[], x: number, y: number, ch: string) {
	const row = rows[y];
	if (!row || x < 0 || x >= row.length) {
		throw new Error(`out of range ${x},${y}`);
	}
	rows[y] = row.slice(0, x) + ch + row.slice(x + 1);
}

function finish(name: string, hint: string, time: number, rows: string[], need?: number): CaveDef {
	const w = rows[0]?.length ?? 0;
	const edge = "#".repeat(w);
	if (rows[0] !== edge || rows[rows.length - 1] !== edge) {
		throw new Error(`${name} is missing a steel cap`);
	}
	for (let y = 0; y < rows.length; y++) {
		const row = rows[y] ?? "";
		if (row.length !== w) throw new Error(`${name} row ${y} is ${row.length} wide`);
		if (!row.startsWith("#") || !row.endsWith("#")) {
			throw new Error(`${name} row ${y} has an open edge`);
		}
	}
	const marks = rows.join("");
	for (const glyph of ["@", "X"] as const) {
		const count = [...marks].filter((ch) => ch === glyph).length;
		if (count !== 1) throw new Error(`${name} has ${count} ${glyph}`);
	}
	return { name, hint, time, need, rows };
}

/** First cave: dig, then learn that a rock falls into the cell you leave. */
function drift(): CaveDef {
	const rows = grid(20, 13, ".");
	put(rows, 1, 1, "@");
	put(rows, 2, 1, " ");
	put(rows, 3, 1, " ");
	put(rows, 1, 2, " ");
	put(rows, 2, 2, " ");

	for (const [x, y] of [
		[5, 2],
		[9, 2],
		[13, 3],
		[16, 4],
		[3, 7],
		[15, 7],
		[4, 10],
		[8, 10],
	] as const) {
		put(rows, x, y, "*");
	}

	for (let x = 1; x <= 18; x++) {
		if (x !== 9 && x !== 10) put(rows, x, 5, "=");
	}

	put(rows, 4, 9, "O");
	put(rows, 8, 9, "O");
	put(rows, 4, 11, "#");
	put(rows, 8, 11, "#");
	put(rows, 14, 11, "X");

	return finish("Drift", "Dig the dirt. Step clear before a rock drops on you.", 120, rows);
}

/** A loaded shaft. The rocks hang until the cave starts, then they drop. */
function ledge(): CaveDef {
	const rows = grid(20, 13, ".");
	for (let x = 1; x <= 18; x++) put(rows, x, 1, " ");
	put(rows, 1, 1, "@");
	for (const x of [4, 8, 12, 16]) put(rows, x, 1, "*");

	for (let y = 3; y <= 10; y++) {
		put(rows, 4, y, "#");
		put(rows, 6, y, "#");
	}
	for (let y = 3; y <= 6; y++) put(rows, 5, y, "O");
	for (let y = 7; y <= 10; y++) put(rows, 5, y, " ");

	for (const y of [2, 3, 5, 7, 9, 10]) put(rows, 18, y, " ");
	put(rows, 18, 4, "*");
	put(rows, 18, 6, ".");
	put(rows, 18, 8, "*");
	put(rows, 18, 11, "X");

	return finish(
		"Shaft",
		"The shaft lets go as soon as you move. Keep to the right-hand path.",
		90,
		rows,
	);
}

/** One firefly owns the inner room and always tries to turn left. */
function wick(): CaveDef {
	const rows = grid(20, 13, ".");
	put(rows, 1, 1, "@");
	put(rows, 2, 1, " ");
	put(rows, 2, 2, "*");
	put(rows, 17, 2, "*");
	put(rows, 2, 10, "*");
	put(rows, 17, 10, "*");

	for (let y = 3; y <= 8; y++) {
		for (let x = 4; x <= 15; x++) {
			const wall = x === 4 || x === 15 || y === 3 || y === 8;
			put(rows, x, y, wall ? "#" : " ");
		}
	}
	put(rows, 10, 8, " ");
	put(rows, 9, 5, "F");
	put(rows, 6, 5, "*");
	put(rows, 13, 5, "*");
	put(rows, 6, 6, "*");
	put(rows, 13, 6, "*");
	put(rows, 10, 11, "X");

	return finish(
		"Wick",
		"Fireflies turn left. Cross the middle of the room once it has passed.",
		150,
		rows,
	);
}

/**
 * The butterfly sits under a brick cap at the bottom of a shaft.
 * A falling boulder breaks that brick. The player digs the plug from a cell
 * the blast cannot reach.
 */
function hatch(): CaveDef {
	const rows = grid(20, 13, ".");
	put(rows, 1, 1, "@");
	put(rows, 2, 1, " ");
	put(rows, 3, 1, " ");
	put(rows, 16, 2, "X");

	for (let x = 3; x <= 18; x++) put(rows, x, 4, "#");
	put(rows, 10, 4, "O");

	for (let x = 1; x <= 9; x++) put(rows, x, 5, " ");
	put(rows, 10, 5, ".");
	put(rows, 11, 5, "#");

	put(rows, 9, 6, "#");
	put(rows, 10, 6, " ");
	put(rows, 11, 6, "#");

	put(rows, 9, 7, "#");
	put(rows, 10, 7, "=");
	put(rows, 11, 7, "#");

	put(rows, 9, 8, "=");
	put(rows, 10, 8, "B");
	put(rows, 11, 8, "=");
	put(rows, 9, 9, "=");
	put(rows, 10, 9, "=");
	put(rows, 11, 9, "=");

	return finish(
		"Hatch",
		"Dig under the boulder and step back. The butterfly bursts into diamonds.",
		120,
		rows,
		7,
	);
}

export const CAVES: CaveDef[] = [drift(), ledge(), wick(), hatch()];
