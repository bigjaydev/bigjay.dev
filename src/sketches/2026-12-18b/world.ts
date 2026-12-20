export const W = 40;
export const H = 8;
export const D = 30;

export const AIR = 0;
export const STONE = 1;
export const BRICK = 2;
export const CRATE = 3;
export const SHELL = 4;
export const SITE_A = 5;
export const SITE_B = 6;
export const GLASS = 7;
export const SMOKE = 8;

const COUNT = W * H * D;

export const MAX_HP = [0, 4, 5, 2, 0, 0, 0, 1, 2];

const DESTRUCTIBLE = [false, true, true, true, false, false, false, true, true];

const HEX = [0, 0xc4c6bc, 0xe07a64, 0xf0c56e, 0xd9d7cf, 0x3ecf9a, 0xf2b15a, 0xe7f7fb, 0xd5dde4];

const LIN: Array<[number, number, number]> = HEX.map(toLinear);

const FACE_SHADE = [0.8, 0.88, 1, 0.55, 0.94, 0.74];

const FACES: Array<{ n: [number, number, number]; v: number[] }> = [
	{ n: [1, 0, 0], v: [1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 1] },
	{ n: [-1, 0, 0], v: [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0] },
	{ n: [0, 1, 0], v: [0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0] },
	{ n: [0, -1, 0], v: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1] },
	{ n: [0, 0, 1], v: [1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1] },
	{ n: [0, 0, -1], v: [0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0] },
];

export type Zone = {
	id: "A" | "B";
	x0: number;
	x1: number;
	z0: number;
	z1: number;
	cx: number;
	cz: number;
};

export const ZONE_A: Zone = { id: "A", x0: 3, x1: 9, z0: 20, z1: 24, cx: 6.5, cz: 22.5 };
export const ZONE_B: Zone = { id: "B", x0: 30, x1: 36, z0: 20, z1: 24, cx: 33.5, cz: 22.5 };
export const ZONES = [ZONE_A, ZONE_B];

export type VoxelHit = {
	x: number;
	y: number;
	z: number;
	t: number;
	nx: number;
	ny: number;
	nz: number;
};

export type MeshData = {
	positions: Float32Array;
	colors: Float32Array;
};

function toLinear(hex: number): [number, number, number] {
	const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
	return [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)];
}

function hash(x: number, y: number, z: number) {
	let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function isSolid(type: number) {
	return type !== AIR && type !== SMOKE;
}

export function blockHex(type: number) {
	return HEX[type] ?? 0x888888;
}

export function inZone(x: number, z: number, zone: Zone) {
	const cx = Math.floor(x);
	const cz = Math.floor(z);
	return cx >= zone.x0 && cx <= zone.x1 && cz >= zone.z0 && cz <= zone.z1;
}

export class World {
	blocks = new Uint8Array(COUNT);
	hp = new Uint8Array(COUNT);
	smoke = new Float32Array(COUNT);
	smokeList: number[] = [];
	dirty = true;
	smokeDirty = true;
	rev = 1;

	constructor() {
		this.generate();
	}

	index(x: number, y: number, z: number) {
		return x + W * (y + H * z);
	}

	in(x: number, y: number, z: number) {
		return x >= 0 && y >= 0 && z >= 0 && x < W && y < H && z < D;
	}

	get(x: number, y: number, z: number) {
		if (!this.in(x, y, z)) return SHELL;
		return this.blocks[this.index(x, y, z)];
	}

	generate() {
		this.blocks.fill(AIR);
		this.hp.fill(0);
		this.smoke.fill(0);
		this.smokeList.length = 0;

		for (let z = 0; z < D; z++) {
			for (let x = 0; x < W; x++) this.paint(x, 0, z, SHELL);
		}
		for (let y = 1; y <= 4; y++) {
			for (let x = 0; x < W; x++) {
				this.paint(x, y, 0, SHELL);
				this.paint(x, y, D - 1, SHELL);
			}
			for (let z = 0; z < D; z++) {
				this.paint(0, y, z, SHELL);
				this.paint(W - 1, y, z, SHELL);
			}
		}
		for (let z = ZONE_A.z0; z <= ZONE_A.z1; z++) {
			for (let x = ZONE_A.x0; x <= ZONE_A.x1; x++) this.paint(x, 0, z, SITE_A);
		}
		for (let z = ZONE_B.z0; z <= ZONE_B.z1; z++) {
			for (let x = ZONE_B.x0; x <= ZONE_B.x1; x++) this.paint(x, 0, z, SITE_B);
		}

		this.fill(12, 1, 7, 12, 3, 26, STONE);
		this.fill(12, 2, 10, 12, 2, 11, AIR);
		this.fill(12, 2, 15, 12, 2, 16, AIR);
		this.fill(27, 1, 7, 27, 3, 26, STONE);
		this.fill(27, 2, 10, 27, 2, 11, AIR);
		this.fill(27, 2, 15, 27, 2, 16, AIR);

		this.fill(13, 1, 20, 26, 3, 20, STONE);
		this.fill(16, 1, 20, 17, 3, 20, AIR);
		this.fill(22, 1, 20, 23, 3, 20, AIR);

		this.fill(3, 1, 19, 8, 1, 19, STONE);
		this.fill(3, 3, 19, 8, 3, 19, STONE);
		this.fill(31, 1, 19, 36, 1, 19, STONE);
		this.fill(31, 3, 19, 36, 3, 19, STONE);

		this.fill(18, 1, 16, 21, 1, 16, STONE);
		this.fill(18, 2, 16, 21, 2, 16, GLASS);
		this.fill(18, 3, 16, 21, 3, 16, STONE);

		this.fill(18, 1, 12, 21, 2, 13, CRATE);
		this.fill(5, 1, 11, 6, 2, 11, CRATE);
		this.fill(33, 1, 11, 34, 2, 11, CRATE);
		this.fill(4, 1, 22, 5, 1, 22, CRATE);
		this.fill(5, 1, 23, 5, 2, 23, CRATE);
		this.fill(34, 1, 22, 35, 1, 22, CRATE);
		this.fill(34, 1, 23, 34, 2, 23, CRATE);
		this.fill(16, 1, 4, 16, 2, 4, BRICK);
		this.fill(23, 1, 4, 23, 2, 4, BRICK);
		this.fill(17, 1, 6, 18, 2, 6, BRICK);
		this.fill(22, 1, 6, 23, 2, 6, BRICK);
		this.fill(20, 1, 8, 20, 1, 8, CRATE);
		this.fill(15, 1, 24, 15, 1, 24, CRATE);
		this.fill(24, 1, 24, 24, 1, 24, CRATE);
		this.fill(17, 1, 25, 18, 2, 25, BRICK);
		this.fill(22, 1, 25, 23, 2, 25, BRICK);
		this.fill(8, 1, 25, 8, 3, 25, BRICK);
		this.fill(31, 1, 25, 31, 3, 25, BRICK);
		this.fill(9, 1, 14, 9, 2, 14, BRICK);
		this.fill(30, 1, 14, 30, 2, 14, BRICK);
		this.fill(14, 1, 27, 14, 1, 27, CRATE);
		this.fill(20, 1, 28, 20, 1, 28, CRATE);
		this.fill(26, 1, 27, 26, 1, 27, CRATE);

		this.dirty = true;
		this.smokeDirty = true;
		this.rev++;
	}

	fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, type: number) {
		for (let z = z0; z <= z1; z++) {
			for (let y = y0; y <= y1; y++) {
				for (let x = x0; x <= x1; x++) this.paint(x, y, z, type);
			}
		}
	}

	paint(x: number, y: number, z: number, type: number) {
		if (!this.in(x, y, z)) return;
		const i = this.index(x, y, z);
		this.blocks[i] = type;
		this.hp[i] = MAX_HP[type] ?? 0;
	}

	placeSmoke(x: number, y: number, z: number, time: number) {
		if (!this.in(x, y, z)) return false;
		const i = this.index(x, y, z);
		const type = this.blocks[i];
		if (type !== AIR && type !== SMOKE) return false;
		if (type !== SMOKE) this.smokeList.push(i);
		this.blocks[i] = SMOKE;
		this.hp[i] = MAX_HP[SMOKE];
		this.smoke[i] = time;
		this.smokeDirty = true;
		this.rev++;
		return true;
	}

	tickSmoke(dt: number) {
		for (let n = this.smokeList.length - 1; n >= 0; n--) {
			const i = this.smokeList[n]!;
			if (this.blocks[i] !== SMOKE) {
				this.smoke[i] = 0;
				this.smokeList.splice(n, 1);
				this.smokeDirty = true;
				continue;
			}
			this.smoke[i] -= dt;
			if (this.smoke[i] <= 0) {
				this.blocks[i] = AIR;
				this.hp[i] = 0;
				this.smoke[i] = 0;
				this.smokeList.splice(n, 1);
				this.smokeDirty = true;
				this.rev++;
			}
		}
	}

	damage(x: number, y: number, z: number): "destroyed" | "chip" | "stop" {
		if (!this.in(x, y, z)) return "stop";
		const i = this.index(x, y, z);
		const type = this.blocks[i];
		if (type === AIR) return "stop";
		if (!DESTRUCTIBLE[type]) return "stop";
		this.hp[i] -= 1;
		if (this.hp[i] <= 0) {
			this.blocks[i] = AIR;
			this.smoke[i] = 0;
			if (type === SMOKE) this.smokeDirty = true;
			else this.dirty = true;
			this.rev++;
			return "destroyed";
		}
		if (type === SMOKE) this.smokeDirty = true;
		else this.dirty = true;
		this.rev++;
		return "chip";
	}

	smoky(x: number, y: number, z: number) {
		if (!this.in(x, y, z)) return false;
		return this.blocks[this.index(x, y, z)] === SMOKE;
	}

	walkable(x: number, z: number) {
		if (x <= 0 || z <= 0 || x >= W - 1 || z >= D - 1) return false;
		if (!isSolid(this.get(x, 0, z))) return false;
		if (isSolid(this.get(x, 1, z))) return false;
		if (isSolid(this.get(x, 2, z))) return false;
		return true;
	}

	nearestWalkable(x: number, z: number) {
		if (this.walkable(x, z)) return { x, z };
		for (let r = 1; r <= 5; r++) {
			for (let dz = -r; dz <= r; dz++) {
				for (let dx = -r; dx <= r; dx++) {
					if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
					if (this.walkable(x + dx, z + dz)) return { x: x + dx, z: z + dz };
				}
			}
		}
		return null;
	}

	path(sx: number, sz: number, gx: number, gz: number) {
		const startX = Math.floor(sx);
		const startZ = Math.floor(sz);
		let goalX = Math.floor(gx);
		let goalZ = Math.floor(gz);
		if (!this.walkable(startX, startZ)) return [];
		if (!this.walkable(goalX, goalZ)) {
			const near = this.nearestWalkable(goalX, goalZ);
			if (!near) return [];
			goalX = near.x;
			goalZ = near.z;
		}
		const start = startX + startZ * W;
		const goal = goalX + goalZ * W;
		if (start === goal) return [];

		const gScore = new Float32Array(W * D);
		gScore.fill(Infinity);
		const parent = new Int32Array(W * D);
		parent.fill(-1);
		const closed = new Uint8Array(W * D);
		gScore[start] = 0;

		const heap: number[] = [start];
		const heapF: number[] = [Math.abs(goalX - startX) + Math.abs(goalZ - startZ)];
		const bubbleUp = (n: number) => {
			while (n > 0) {
				const p = (n - 1) >> 1;
				if (heapF[p]! <= heapF[n]!) break;
				[heap[p], heap[n]] = [heap[n]!, heap[p]!];
				[heapF[p], heapF[n]] = [heapF[n]!, heapF[p]!];
				n = p;
			}
		};
		const pop = () => {
			const top = heap[0]!;
			const last = heap.pop()!;
			const lastF = heapF.pop()!;
			if (heap.length) {
				heap[0] = last;
				heapF[0] = lastF;
				let n = 0;
				for (;;) {
					const l = n * 2 + 1;
					const r = l + 1;
					let s = n;
					if (l < heap.length && heapF[l]! < heapF[s]!) s = l;
					if (r < heap.length && heapF[r]! < heapF[s]!) s = r;
					if (s === n) break;
					[heap[n], heap[s]] = [heap[s]!, heap[n]!];
					[heapF[n], heapF[s]] = [heapF[s]!, heapF[n]!];
					n = s;
				}
			}
			return top;
		};

		let guard = 0;
		while (heap.length && guard++ < 1600) {
			const cur = pop();
			if (closed[cur]) continue;
			if (cur === goal) break;
			closed[cur] = 1;
			const x = cur % W;
			const z = (cur / W) | 0;
			const base = gScore[cur]!;
			const steps: Array<[number, number]> = [
				[1, 0],
				[-1, 0],
				[0, 1],
				[0, -1],
			];
			for (const [dx, dz] of steps) {
				const nx = x + dx;
				const nz = z + dz;
				if (!this.walkable(nx, nz)) continue;
				const ni = nx + nz * W;
				const g = base + 1;
				if (g >= gScore[ni]!) continue;
				gScore[ni] = g;
				parent[ni] = cur;
				heap.push(ni);
				heapF.push(g + Math.abs(goalX - nx) + Math.abs(goalZ - nz));
				bubbleUp(heap.length - 1);
			}
		}

		if (parent[goal] === -1 && goal !== start) return [];
		const cells: { x: number; z: number }[] = [];
		let cur = goal;
		while (cur !== start && cur !== -1) {
			cells.push({ x: (cur % W) + 0.5, z: ((cur / W) | 0) + 0.5 });
			cur = parent[cur]!;
		}
		cells.reverse();
		return cells;
	}

	voxelRay(
		ox: number,
		oy: number,
		oz: number,
		dx: number,
		dy: number,
		dz: number,
		maxDist: number,
	) {
		let x = Math.floor(ox);
		let y = Math.floor(oy);
		let z = Math.floor(oz);
		const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
		const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
		const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
		const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
		const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
		const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;
		let tMaxX = stepX > 0 ? (x + 1 - ox) * tDeltaX : stepX < 0 ? (ox - x) * tDeltaX : Infinity;
		let tMaxY = stepY > 0 ? (y + 1 - oy) * tDeltaY : stepY < 0 ? (oy - y) * tDeltaY : Infinity;
		let tMaxZ = stepZ > 0 ? (z + 1 - oz) * tDeltaZ : stepZ < 0 ? (oz - z) * tDeltaZ : Infinity;

		if (this.in(x, y, z)) {
			const type = this.blocks[this.index(x, y, z)];
			if (type !== AIR && type !== SMOKE) return { x, y, z, t: 0, nx: 0, ny: 0, nz: 0 };
		}

		for (let i = 0; i < 96; i++) {
			let nx = 0;
			let ny = 0;
			let nz = 0;
			let t: number;
			if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
				if (tMaxX > maxDist) return null;
				x += stepX;
				t = tMaxX;
				tMaxX += tDeltaX;
				nx = -stepX;
			} else if (tMaxY <= tMaxZ) {
				if (tMaxY > maxDist) return null;
				y += stepY;
				t = tMaxY;
				tMaxY += tDeltaY;
				ny = -stepY;
			} else {
				if (tMaxZ > maxDist) return null;
				z += stepZ;
				t = tMaxZ;
				tMaxZ += tDeltaZ;
				nz = -stepZ;
			}
			if (this.get(x, y, z) !== AIR) return { x, y, z, t, nx, ny, nz };
		}
		return null;
	}
}

export function buildMesh(world: World, smoke: boolean): MeshData {
	const pos: number[] = [];
	const col: number[] = [];
	for (let z = 0; z < D; z++) {
		for (let y = 0; y < H; y++) {
			for (let x = 0; x < W; x++) {
				const i = world.index(x, y, z);
				const type = world.blocks[i]!;
				if (smoke) {
					if (type !== SMOKE) continue;
				} else if (type === AIR || type === SMOKE) continue;
				const max = MAX_HP[type] || 1;
				const crack = type === SMOKE ? 1 : 0.55 + 0.45 * (world.hp[i]! / max);
				const tint = 0.82 + hash(x, y, z) * 0.28;
				const rgb = LIN[type] ?? LIN[STONE]!;
				for (let f = 0; f < FACES.length; f++) {
					const face = FACES[f]!;
					const nx = x + face.n[0];
					const ny = y + face.n[1];
					const nz = z + face.n[2];
					const nt = world.get(nx, ny, nz);
					if (smoke) {
						if (nt === SMOKE || isSolid(nt)) continue;
					} else if (nt !== AIR && nt !== SMOKE) continue;
					const shade = FACE_SHADE[f]! * crack * tint;
					const r = rgb[0] * shade;
					const g = rgb[1] * shade;
					const b = rgb[2] * shade;
					const v = face.v;
					for (let k = 0; k < 18; k += 3) {
						pos.push(x + v[k]!, y + v[k + 1]!, z + v[k + 2]!);
						col.push(r, g, b);
					}
				}
			}
		}
	}
	return { positions: Float32Array.from(pos), colors: Float32Array.from(col) };
}

export function checkRoutes(world: World) {
	const pairs: Array<[[number, number], [number, number]]> = [
		[
			[20, 3],
			[7, 22],
		],
		[
			[20, 3],
			[33, 22],
		],
		[
			[20, 3],
			[20, 26],
		],
		[
			[7, 8],
			[7, 22],
		],
		[
			[32, 8],
			[33, 22],
		],
		[
			[20, 5],
			[20, 17],
		],
		[
			[7, 22],
			[33, 22],
		],
		[
			[20, 26],
			[7, 22],
		],
		[
			[20, 26],
			[32, 22],
		],
		[
			[8, 16],
			[6, 22],
		],
		[
			[31, 16],
			[33, 22],
		],
	];
	const fails: string[] = [];
	for (const [a, b] of pairs) {
		if (!world.walkable(a[0], a[1])) fails.push(`blocked start ${a[0]},${a[1]}`);
		if (!world.walkable(b[0], b[1])) fails.push(`blocked goal ${b[0]},${b[1]}`);
		const route = world.path(a[0] + 0.5, a[1] + 0.5, b[0] + 0.5, b[1] + 0.5);
		if (!route.length) fails.push(`no path ${a[0]},${a[1]} -> ${b[0]},${b[1]}`);
	}
	return fails;
}
