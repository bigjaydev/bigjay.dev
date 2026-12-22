export const WORLD_W = 48;
export const WORLD_H = 22;
export const WORLD_D = 48;
export const WORLD_SIZE = WORLD_W * WORLD_H * WORLD_D;

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const WOOD = 4;
export const ICE = 5;
export const MAGMA = 6;
export const BEDROCK = 7;
export const BRICK = 8;

export type BlockId = number;

export const BLOCK_COLOR: Record<number, [number, number, number]> = {
	[GRASS]: [0.38, 0.62, 0.28],
	[DIRT]: [0.45, 0.32, 0.2],
	[STONE]: [0.52, 0.52, 0.54],
	[WOOD]: [0.5, 0.34, 0.18],
	[ICE]: [0.62, 0.84, 0.95],
	[MAGMA]: [0.92, 0.32, 0.1],
	[BEDROCK]: [0.18, 0.18, 0.2],
	[BRICK]: [0.58, 0.42, 0.32],
};

export function idx(x: number, y: number, z: number) {
	return x + WORLD_W * (z + WORLD_D * y);
}

export function inBounds(x: number, y: number, z: number) {
	return x >= 0 && y >= 0 && z >= 0 && x < WORLD_W && y < WORLD_H && z < WORLD_D;
}

export function hash2(x: number, z: number) {
	let n = Math.imul(x, 374761393) + Math.imul(z, 668265263);
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise(x: number, z: number) {
	const x0 = Math.floor(x);
	const z0 = Math.floor(z);
	const fx = x - x0;
	const fz = z - z0;
	const sx = fx * fx * (3 - 2 * fx);
	const sz = fz * fz * (3 - 2 * fz);
	const n00 = hash2(x0, z0);
	const n10 = hash2(x0 + 1, z0);
	const n01 = hash2(x0, z0 + 1);
	const n11 = hash2(x0 + 1, z0 + 1);
	const nx0 = n00 + (n10 - n00) * sx;
	const nx1 = n01 + (n11 - n01) * sx;
	return nx0 + (nx1 - nx0) * sz;
}

export class VoxelWorld {
	data = new Uint8Array(WORLD_SIZE);
	dirty = true;

	get(x: number, y: number, z: number) {
		if (!inBounds(x, y, z)) return y < 0 ? BEDROCK : AIR;
		return this.data[idx(x, y, z)];
	}

	set(x: number, y: number, z: number, v: number) {
		if (!inBounds(x, y, z) || y === 0) return false;
		const i = idx(x, y, z);
		if (this.data[i] === v) return false;
		this.data[i] = v;
		this.dirty = true;
		return true;
	}

	solid(x: number, y: number, z: number) {
		return this.get(x, y, z) !== AIR;
	}

	fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, v: number) {
		for (let y = y0; y <= y1; y++) {
			for (let z = z0; z <= z1; z++) {
				for (let x = x0; x <= x1; x++) this.set(x, y, z, v);
			}
		}
	}

	heightAt(x: number, z: number) {
		for (let y = WORLD_H - 1; y >= 0; y--) {
			if (this.solid(x, y, z)) return y;
		}
		return 0;
	}
}

export function generateArena(world: VoxelWorld) {
	world.data.fill(AIR);
	const cx = WORLD_W / 2;
	const cz = WORLD_D / 2;

	for (let z = 0; z < WORLD_D; z++) {
		for (let x = 0; x < WORLD_W; x++) {
			world.data[idx(x, 0, z)] = BEDROCK;
			const n = valueNoise(x * 0.11, z * 0.11) * 0.65 + valueNoise(x * 0.27, z * 0.27) * 0.35;
			const dx = x + 0.5 - cx;
			const dz = z + 0.5 - cz;
			const r = Math.hypot(dx, dz);
			let h = 3 + Math.floor(n * 5);
			if (r < 15) h = 5;
			else if (r < 18) h = Math.round(5 + (h - 5) * ((r - 15) / 3));
			h = Math.max(2, Math.min(WORLD_H - 6, h));
			for (let y = 1; y <= h; y++) {
				let b = STONE;
				if (y === h) b = GRASS;
				else if (y >= h - 2) b = DIRT;
				world.data[idx(x, y, z)] = b;
			}
		}
	}

	for (let z = 0; z < WORLD_D; z++) {
		for (let x = 0; x < WORLD_W; x++) {
			const dx = x + 0.5 - cx;
			const dz = z + 0.5 - cz;
			const r = Math.hypot(dx, dz);
			if (r > 20.2 && r < 22.2) {
				for (let y = 6; y <= 11; y++) world.data[idx(x, y, z)] = STONE;
			}
			if (r >= 22.2) {
				for (let y = 1; y < WORLD_H; y++) {
					if (world.data[idx(x, y, z)] === AIR && y <= 12) world.data[idx(x, y, z)] = STONE;
				}
			}
		}
	}

	const pillars: [number, number][] = [
		[16, 16],
		[31, 16],
		[16, 31],
		[31, 31],
		[24, 14],
		[24, 33],
		[14, 24],
		[33, 24],
	];
	for (const [px, pz] of pillars) {
		for (let y = 6; y <= 10; y++) {
			world.set(px, y, pz, STONE);
			world.set(px + 1, y, pz, STONE);
			world.set(px, y, pz + 1, STONE);
			world.set(px + 1, y, pz + 1, STONE);
		}
	}

	for (let i = 0; i < 5; i++) {
		world.set(20 + i, 6, 20, BRICK);
		world.set(20 + i, 7, 20, BRICK);
		world.set(23, 6, 27 + i, WOOD);
		world.set(23, 7, 27 + i, WOOD);
	}

	world.dirty = true;
}

export type RayHit = {
	x: number;
	y: number;
	z: number;
	nx: number;
	ny: number;
	nz: number;
	dist: number;
	block: number;
};

export function raycastVoxels(
	world: VoxelWorld,
	ox: number,
	oy: number,
	oz: number,
	dx: number,
	dy: number,
	dz: number,
	maxDist: number,
): RayHit | null {
	const len = Math.hypot(dx, dy, dz) || 1;
	dx /= len;
	dy /= len;
	dz /= len;

	let x = Math.floor(ox);
	let y = Math.floor(oy);
	let z = Math.floor(oz);
	const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
	const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
	const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
	const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
	const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
	const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;
	let tMaxX =
		stepX !== 0 ? (stepX > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
	let tMaxY =
		stepY !== 0 ? (stepY > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
	let tMaxZ =
		stepZ !== 0 ? (stepZ > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
	let nx = 0;
	let ny = 0;
	let nz = 0;
	let dist = 0;

	for (let i = 0; i < 96; i++) {
		if (inBounds(x, y, z)) {
			const block = world.get(x, y, z);
			if (block !== AIR) {
				return { x, y, z, nx, ny, nz, dist, block };
			}
		} else if (dist > 0) {
			return null;
		}
		if (tMaxX < tMaxY) {
			if (tMaxX < tMaxZ) {
				dist = tMaxX;
				if (dist > maxDist) return null;
				x += stepX;
				tMaxX += tDeltaX;
				nx = -stepX;
				ny = 0;
				nz = 0;
			} else {
				dist = tMaxZ;
				if (dist > maxDist) return null;
				z += stepZ;
				tMaxZ += tDeltaZ;
				nx = 0;
				ny = 0;
				nz = -stepZ;
			}
		} else if (tMaxY < tMaxZ) {
			dist = tMaxY;
			if (dist > maxDist) return null;
			y += stepY;
			tMaxY += tDeltaY;
			nx = 0;
			ny = -stepY;
			nz = 0;
		} else {
			dist = tMaxZ;
			if (dist > maxDist) return null;
			z += stepZ;
			tMaxZ += tDeltaZ;
			nx = 0;
			ny = 0;
			nz = -stepZ;
		}
	}
	return null;
}

export function aabbHitsWorld(
	world: VoxelWorld,
	x: number,
	y: number,
	z: number,
	rx: number,
	h: number,
) {
	const minX = Math.floor(x - rx);
	const maxX = Math.floor(x + rx);
	const minY = Math.floor(y);
	const maxY = Math.floor(y + h - 0.001);
	const minZ = Math.floor(z - rx);
	const maxZ = Math.floor(z + rx);
	for (let iy = minY; iy <= maxY; iy++) {
		for (let iz = minZ; iz <= maxZ; iz++) {
			for (let ix = minX; ix <= maxX; ix++) {
				if (world.solid(ix, iy, iz)) return true;
			}
		}
	}
	return false;
}

export function standingOnMagma(world: VoxelWorld, x: number, y: number, z: number) {
	const ix = Math.floor(x);
	const iy = Math.floor(y - 0.05);
	const iz = Math.floor(z);
	return world.get(ix, iy, iz) === MAGMA;
}

export function standingOnIce(world: VoxelWorld, x: number, y: number, z: number) {
	const ix = Math.floor(x);
	const iy = Math.floor(y - 0.05);
	const iz = Math.floor(z);
	return world.get(ix, iy, iz) === ICE;
}
