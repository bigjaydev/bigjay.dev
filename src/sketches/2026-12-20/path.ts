import { CELL, cellIndex, inBoundsCell, worldToCell, type City } from "./city";

type Node = { i: number; f: number };

class MinHeap {
	data: Node[] = [];
	push(n: Node) {
		this.data.push(n);
		let i = this.data.length - 1;
		while (i > 0) {
			const p = (i - 1) >> 1;
			if (this.data[p]!.f <= this.data[i]!.f) break;
			[this.data[p], this.data[i]] = [this.data[i]!, this.data[p]!];
			i = p;
		}
	}
	pop() {
		const top = this.data[0];
		const last = this.data.pop();
		if (!this.data.length || !last) return top;
		this.data[0] = last;
		let i = 0;
		for (;;) {
			const l = i * 2 + 1;
			const r = l + 1;
			let s = i;
			if (l < this.data.length && this.data[l]!.f < this.data[s]!.f) s = l;
			if (r < this.data.length && this.data[r]!.f < this.data[s]!.f) s = r;
			if (s === i) break;
			[this.data[s], this.data[i]] = [this.data[i]!, this.data[s]!];
			i = s;
		}
		return top;
	}
	get size() {
		return this.data.length;
	}
}

const DIRS = [
	[1, 0, 1],
	[-1, 0, 1],
	[0, 1, 1],
	[0, -1, 1],
	[1, 1, 1.41],
	[1, -1, 1.41],
	[-1, 1, 1.41],
	[-1, -1, 1.41],
] as const;

export function findPath(city: City, sx: number, sy: number, gx: number, gy: number) {
	const start = nearestOpen(city, worldToCell(sx), worldToCell(sy));
	const goal = nearestOpen(city, worldToCell(gx), worldToCell(gy));
	if (!start || !goal) return [] as { x: number; y: number }[];
	if (start.cx === goal.cx && start.cy === goal.cy) {
		return [{ x: gx, y: gy }];
	}

	const n = city.cols * city.rows;
	const came = new Int32Array(n).fill(-1);
	const gScore = new Float32Array(n).fill(Infinity);
	const closed = new Uint8Array(n);
	const startI = cellIndex(city, start.cx, start.cy);
	const goalI = cellIndex(city, goal.cx, goal.cy);
	gScore[startI] = 0;
	const open = new MinHeap();
	open.push({ i: startI, f: heuristic(start.cx, start.cy, goal.cx, goal.cy) });

	while (open.size) {
		const cur = open.pop();
		if (!cur) break;
		if (closed[cur.i]) continue;
		closed[cur.i] = 1;
		if (cur.i === goalI) break;
		const cx = cur.i % city.cols;
		const cy = (cur.i / city.cols) | 0;
		for (const [dx, dy, step] of DIRS) {
			const nx = cx + dx;
			const ny = cy + dy;
			if (!inBoundsCell(city, nx, ny)) continue;
			const ni = cellIndex(city, nx, ny);
			if (city.blocked[ni] || closed[ni]) continue;
			if (dx !== 0 && dy !== 0) {
				if (city.blocked[cellIndex(city, cx + dx, cy)] || city.blocked[cellIndex(city, cx, cy + dy)]) {
					continue;
				}
			}
			const tentative = gScore[cur.i]! + step * city.cost[ni]!;
			if (tentative >= gScore[ni]!) continue;
			came[ni] = cur.i;
			gScore[ni] = tentative;
			open.push({ i: ni, f: tentative + heuristic(nx, ny, goal.cx, goal.cy) });
		}
	}

	if (came[goalI] < 0 && goalI !== startI) return [] as { x: number; y: number }[];

	const cells: number[] = [];
	let walk = goalI;
	cells.push(walk);
	while (walk !== startI) {
		walk = came[walk]!;
		if (walk < 0) break;
		cells.push(walk);
	}
	cells.reverse();

	const raw = cells.map((i) => ({
		x: (i % city.cols) * CELL + CELL / 2,
		y: ((i / city.cols) | 0) * CELL + CELL / 2,
	}));
	raw[raw.length - 1] = { x: gx, y: gy };
	return smooth(city, raw);
}

function heuristic(ax: number, ay: number, bx: number, by: number) {
	const dx = Math.abs(ax - bx);
	const dy = Math.abs(ay - by);
	return Math.max(dx, dy) + 0.41 * Math.min(dx, dy);
}

function nearestOpen(city: City, cx: number, cy: number) {
	if (inBoundsCell(city, cx, cy) && !city.blocked[cellIndex(city, cx, cy)]) return { cx, cy };
	for (let r = 1; r < 16; r++) {
		for (let dy = -r; dy <= r; dy++) {
			for (let dx = -r; dx <= r; dx++) {
				if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
				const nx = cx + dx;
				const ny = cy + dy;
				if (!inBoundsCell(city, nx, ny)) continue;
				if (!city.blocked[cellIndex(city, nx, ny)]) return { cx: nx, cy: ny };
			}
		}
	}
	return null;
}

function losWalk(city: City, x0: number, y0: number, x1: number, y1: number) {
	const dist = Math.hypot(x1 - x0, y1 - y0);
	const steps = Math.max(2, Math.ceil(dist / 8));
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const x = x0 + (x1 - x0) * t;
		const y = y0 + (y1 - y0) * t;
		const cx = worldToCell(x);
		const cy = worldToCell(y);
		if (!inBoundsCell(city, cx, cy) || city.blocked[cellIndex(city, cx, cy)]) return false;
	}
	return true;
}

function smooth(city: City, path: { x: number; y: number }[]) {
	if (path.length <= 2) return path;
	const out = [path[0]!];
	let i = 0;
	while (i < path.length - 1) {
		let best = i + 1;
		for (let j = path.length - 1; j > i + 1; j--) {
			if (losWalk(city, path[i]!.x, path[i]!.y, path[j]!.x, path[j]!.y)) {
				best = j;
				break;
			}
		}
		out.push(path[best]!);
		i = best;
	}
	return out;
}
