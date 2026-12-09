// A hide wrapped around the bones and muscles. Each volume is padded by the
// skin thickness, then a smooth union closes the gaps. The surface is the
// zero of that field, cut off at the ground.

import { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js";
import type { Skeleton, Vec3 } from "./skeleton";

export type SkinMesh = {
	positions: Float32Array;
	normals: Float32Array;
	indices: Uint32Array;
};

const EMPTY: SkinMesh = {
	positions: new Float32Array(),
	normals: new Float32Array(),
	indices: new Uint32Array(),
};

const GROUND = 0.004;
const CELL_TARGET = 0.026;
const CELL_BUDGET = 70000;
const BUCKET = 0.24;

const CORNER_X = [0, 1, 1, 0, 0, 1, 1, 0];
const CORNER_Y = [0, 0, 1, 1, 0, 0, 1, 1];
const CORNER_Z = [0, 0, 0, 0, 1, 1, 1, 1];
const EDGE_AXIS = [0, 1, 0, 1, 0, 1, 0, 1, 2, 2, 2, 2];
const EDGE_OX = [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0];
const EDGE_OY = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1];
const EDGE_OZ = [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0];
const EDGE_A = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3];
const EDGE_B = [1, 2, 3, 0, 5, 6, 7, 4, 4, 5, 6, 7];

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function num(value: number, min: number, max: number, fallback: number) {
	if (!Number.isFinite(value)) return fallback;
	return clamp(value, min, max);
}

function bucketKey(ix: number, iy: number, iz: number) {
	return ix + 400 + (iy + 400) * 800 + (iz + 400) * 640000;
}

export function buildSkin(skeleton: Skeleton, thickness: number, blend: number): SkinMesh {
	const pad = num(thickness, 0, 0.08, 0.018);
	const k = 0.008 + num(blend, 0, 1, 0.65) * 0.09;

	const balls: number[] = [];
	const caps: number[] = [];
	const ells: number[] = [];

	const addBall = (p: Vec3, radius: number) => {
		const r = radius + pad;
		if (r < 0.004) return;
		balls.push(p.x, p.y, p.z, r);
	};

	for (const joint of skeleton.joints) {
		if (joint.kind === "eye") continue;
		addBall(joint.position, joint.radius);
	}

	for (const bone of skeleton.bones) {
		if (bone.kind === "eye") continue;
		const a = skeleton.joints[bone.a];
		const b = skeleton.joints[bone.b];
		if (!a || !b) continue;
		const r = Math.min(a.radius, b.radius) + pad;
		if (r < 0.004) continue;
		const abx = b.position.x - a.position.x;
		const aby = b.position.y - a.position.y;
		const abz = b.position.z - a.position.z;
		const len2 = abx * abx + aby * aby + abz * abz;
		if (len2 < 1e-8) continue;
		caps.push(
			a.position.x,
			a.position.y,
			a.position.z,
			b.position.x,
			b.position.y,
			b.position.z,
			r,
			abx,
			aby,
			abz,
			1 / len2,
		);
	}

	for (const muscle of skeleton.muscles) {
		const rx = muscle.radius + pad;
		// Extra length closes the gaps between segments, which are easy for the
		// grid to miss and which otherwise break the hide into beads.
		const ry = Math.max(muscle.length / 2, muscle.radius) + pad + 0.045;
		if (rx < 0.004) continue;
		const dx = muscle.direction.x;
		const dy = muscle.direction.y;
		const dz = muscle.direction.z;
		if (dx * dx + dy * dy + dz * dz < 0.5) continue;
		ells.push(muscle.center.x, muscle.center.y, muscle.center.z, dx, dy, dz, rx, ry);
	}

	const nBall = balls.length / 4;
	const nCap = caps.length / 11;
	const nEll = ells.length / 8;
	if (nBall + nCap + nEll === 0) return EMPTY;

	let minX = Infinity;
	let minY = Infinity;
	let minZ = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	let maxZ = -Infinity;
	const grow = (x: number, y: number, z: number, r: number) => {
		minX = Math.min(minX, x - r);
		minY = Math.min(minY, y - r);
		minZ = Math.min(minZ, z - r);
		maxX = Math.max(maxX, x + r);
		maxY = Math.max(maxY, y + r);
		maxZ = Math.max(maxZ, z + r);
	};
	for (let i = 0; i < nBall; i++) {
		const o = i * 4;
		grow(balls[o]!, balls[o + 1]!, balls[o + 2]!, balls[o + 3]!);
	}
	for (let i = 0; i < nCap; i++) {
		const o = i * 11;
		const r = caps[o + 6]!;
		grow(caps[o]!, caps[o + 1]!, caps[o + 2]!, r);
		grow(caps[o + 3]!, caps[o + 4]!, caps[o + 5]!, r);
	}
	for (let i = 0; i < nEll; i++) {
		const o = i * 8;
		const rx = ells[o + 6]!;
		const ry = ells[o + 7]!;
		const dx = ells[o + 3]!;
		const dy = ells[o + 4]!;
		const dz = ells[o + 5]!;
		const ex = Math.sqrt(rx * rx * (1 - dx * dx) + ry * ry * dx * dx);
		const ey = Math.sqrt(rx * rx * (1 - dy * dy) + ry * ry * dy * dy);
		const ez = Math.sqrt(rx * rx * (1 - dz * dz) + ry * ry * dz * dz);
		const cx = ells[o]!;
		const cy = ells[o + 1]!;
		const cz = ells[o + 2]!;
		minX = Math.min(minX, cx - ex);
		maxX = Math.max(maxX, cx + ex);
		minY = Math.min(minY, cy - ey);
		maxY = Math.max(maxY, cy + ey);
		minZ = Math.min(minZ, cz - ez);
		maxZ = Math.max(maxZ, cz + ez);
	}

	const spanX = Math.max(0.08, maxX - minX);
	const spanY = Math.max(0.08, maxY - Math.min(minY, GROUND));
	const spanZ = Math.max(0.08, maxZ - minZ);
	const baseMinX = minX;
	const baseMinY = Math.min(minY, GROUND);
	const baseMinZ = minZ;
	let cell = CELL_TARGET;
	const rough = (step: number) => {
		const margin = k + step * 1.6;
		return {
			margin,
			nx: Math.max(2, Math.ceil((spanX + margin * 2) / step)),
			ny: Math.max(2, Math.ceil((spanY + margin * 2) / step)),
			nz: Math.max(2, Math.ceil((spanZ + margin * 2) / step)),
		};
	};
	let layout = rough(cell);
	if (layout.nx * layout.ny * layout.nz > CELL_BUDGET) {
		cell *= Math.cbrt((layout.nx * layout.ny * layout.nz) / CELL_BUDGET);
		layout = rough(cell);
	}
	const { margin, nx, ny, nz } = layout;
	minX = baseMinX - margin;
	minY = baseMinY - margin;
	minZ = baseMinZ - margin;
	maxX = minX + nx * cell;
	maxY = minY + ny * cell;
	maxZ = minZ + nz * cell;

	const reach = k + cell * 2;
	const invB = 1 / BUCKET;
	const buckets = new Map<number, number[]>();
	const cover = (
		x0: number,
		y0: number,
		z0: number,
		x1: number,
		y1: number,
		z1: number,
		id: number,
	) => {
		const ix0 = Math.floor(x0 * invB);
		const iy0 = Math.floor(y0 * invB);
		const iz0 = Math.floor(z0 * invB);
		const ix1 = Math.floor(x1 * invB);
		const iy1 = Math.floor(y1 * invB);
		const iz1 = Math.floor(z1 * invB);
		for (let iz = iz0; iz <= iz1; iz++) {
			for (let iy = iy0; iy <= iy1; iy++) {
				for (let ix = ix0; ix <= ix1; ix++) {
					const key = bucketKey(ix, iy, iz);
					let list = buckets.get(key);
					if (!list) {
						list = [];
						buckets.set(key, list);
					}
					list.push(id);
				}
			}
		}
	};

	for (let i = 0; i < nBall; i++) {
		const o = i * 4;
		const r = balls[o + 3]! + reach;
		cover(
			balls[o]! - r,
			balls[o + 1]! - r,
			balls[o + 2]! - r,
			balls[o]! + r,
			balls[o + 1]! + r,
			balls[o + 2]! + r,
			i,
		);
	}
	for (let i = 0; i < nCap; i++) {
		const o = i * 11;
		const r = caps[o + 6]! + reach;
		const x0 = Math.min(caps[o]!, caps[o + 3]!) - r;
		const y0 = Math.min(caps[o + 1]!, caps[o + 4]!) - r;
		const z0 = Math.min(caps[o + 2]!, caps[o + 5]!) - r;
		const x1 = Math.max(caps[o]!, caps[o + 3]!) + r;
		const y1 = Math.max(caps[o + 1]!, caps[o + 4]!) + r;
		const z1 = Math.max(caps[o + 2]!, caps[o + 5]!) + r;
		cover(x0, y0, z0, x1, y1, z1, nBall + i);
	}
	for (let i = 0; i < nEll; i++) {
		const o = i * 8;
		const rx = ells[o + 6]!;
		const ry = ells[o + 7]!;
		const dx = ells[o + 3]!;
		const dy = ells[o + 4]!;
		const dz = ells[o + 5]!;
		const ex = Math.sqrt(rx * rx * (1 - dx * dx) + ry * ry * dx * dx) + reach;
		const ey = Math.sqrt(rx * rx * (1 - dy * dy) + ry * ry * dy * dy) + reach;
		const ez = Math.sqrt(rx * rx * (1 - dz * dz) + ry * ry * dz * dz) + reach;
		cover(
			ells[o]! - ex,
			ells[o + 1]! - ey,
			ells[o + 2]! - ez,
			ells[o]! + ex,
			ells[o + 1]! + ey,
			ells[o + 2]! + ez,
			nBall + nCap + i,
		);
	}

	const ball = new Float32Array(balls);
	const cap = new Float32Array(caps);
	const ell = new Float32Array(ells);
	const primDist = (id: number, x: number, y: number, z: number) => {
		if (id < nBall) {
			const o = id * 4;
			return Math.hypot(x - ball[o]!, y - ball[o + 1]!, z - ball[o + 2]!) - ball[o + 3]!;
		}
		if (id < nBall + nCap) {
			const o = (id - nBall) * 11;
			let t =
				((x - cap[o]!) * cap[o + 7]! +
					(y - cap[o + 1]!) * cap[o + 8]! +
					(z - cap[o + 2]!) * cap[o + 9]!) *
				cap[o + 10]!;
			if (t < 0) t = 0;
			else if (t > 1) t = 1;
			return (
				Math.hypot(
					x - (cap[o]! + cap[o + 7]! * t),
					y - (cap[o + 1]! + cap[o + 8]! * t),
					z - (cap[o + 2]! + cap[o + 9]! * t),
				) - cap[o + 6]!
			);
		}
		const o = (id - nBall - nCap) * 8;
		const ox = x - ell[o]!;
		const oy = y - ell[o + 1]!;
		const oz = z - ell[o + 2]!;
		const axial = ox * ell[o + 3]! + oy * ell[o + 4]! + oz * ell[o + 5]!;
		const radial = Math.sqrt(Math.max(0, ox * ox + oy * oy + oz * oz - axial * axial));
		const rx = ell[o + 6]!;
		const ry = ell[o + 7]!;
		const qx = radial / rx;
		const qy = axial / ry;
		const k0 = Math.hypot(qx, qy);
		const k1 = Math.hypot(qx / rx, qy / ry);
		if (k1 < 1e-8) return -Math.min(rx, ry);
		return (k0 * (k0 - 1)) / k1;
	};

	const gx = nx + 1;
	const gy = ny + 1;
	const gz = nz + 1;
	const field = new Float32Array(gx * gy * gz);
	const hard = k < 1e-4;
	for (let iz = 0; iz < gz; iz++) {
		const z = minZ + iz * cell;
		const bz = Math.floor(z * invB);
		for (let iy = 0; iy < gy; iy++) {
			const y = minY + iy * cell;
			const by = Math.floor(y * invB);
			const row = iy + gy * iz;
			for (let ix = 0; ix < gx; ix++) {
				const x = minX + ix * cell;
				const list = buckets.get(bucketKey(Math.floor(x * invB), by, bz));
				let d = 8;
				if (list) {
					for (let n = 0; n < list.length; n++) {
						const pd = primDist(list[n]!, x, y, z);
						if (hard) {
							if (pd < d) d = pd;
							continue;
						}
						if (pd >= d + k) continue;
						if (pd <= d - k) {
							d = pd;
							continue;
						}
						const h = 0.5 + (0.5 * (pd - d)) / k;
						d = pd * (1 - h) + d * h - k * h * (1 - h);
					}
				}
				const plane = GROUND - y;
				if (plane > d) d = plane;
				field[ix + gx * row] = d;
			}
		}
	}

	const indexOf = (ix: number, iy: number, iz: number) => ix + gx * (iy + gy * iz);
	const at = (ix: number, iy: number, iz: number) => {
		if (ix < 0) ix = 0;
		else if (ix >= gx) ix = gx - 1;
		if (iy < 0) iy = 0;
		else if (iy >= gy) iy = gy - 1;
		if (iz < 0) iz = 0;
		else if (iz >= gz) iz = gz - 1;
		return field[indexOf(ix, iy, iz)]!;
	};
	const grad = (ix: number, iy: number, iz: number) => {
		const dx =
			ix <= 0
				? at(1, iy, iz) - at(0, iy, iz)
				: ix >= gx - 1
					? at(gx - 1, iy, iz) - at(gx - 2, iy, iz)
					: at(ix + 1, iy, iz) - at(ix - 1, iy, iz);
		const dy =
			iy <= 0
				? at(ix, 1, iz) - at(ix, 0, iz)
				: iy >= gy - 1
					? at(ix, gy - 1, iz) - at(ix, gy - 2, iz)
					: at(ix, iy + 1, iz) - at(ix, iy - 1, iz);
		const dz =
			iz <= 0
				? at(ix, iy, 1) - at(ix, iy, 0)
				: iz >= gz - 1
					? at(ix, iy, gz - 1) - at(ix, iy, gz - 2)
					: at(ix, iy, iz + 1) - at(ix, iy, iz - 1);
		return [dx, dy, dz];
	};

	const positions: number[] = [];
	const normals: number[] = [];
	const indices: number[] = [];
	const cache = new Map<number, number>();
	const strideY = ny + 1;
	const edgeKey = (axis: number, x: number, y: number, z: number) =>
		axis + 3 * (x + (nx + 1) * (y + strideY * z));

	const values = new Float64Array(8);
	const cornerN = new Float64Array(24);

	for (let iz = 0; iz < nz; iz++) {
		for (let iy = 0; iy < ny; iy++) {
			for (let ix = 0; ix < nx; ix++) {
				let mask = 0;
				for (let c = 0; c < 8; c++) {
					const value = field[indexOf(ix + CORNER_X[c]!, iy + CORNER_Y[c]!, iz + CORNER_Z[c]!)]!;
					values[c] = value;
					if (value < 0) mask |= 1 << c;
				}
				const bits = edgeTable[mask] ?? 0;
				if (bits === 0) continue;

				for (let c = 0; c < 8; c++) {
					const g = grad(ix + CORNER_X[c]!, iy + CORNER_Y[c]!, iz + CORNER_Z[c]!);
					cornerN[c * 3] = g[0];
					cornerN[c * 3 + 1] = g[1];
					cornerN[c * 3 + 2] = g[2];
				}

				const vert = (edge: number) => {
					const x = ix + EDGE_OX[edge]!;
					const y = iy + EDGE_OY[edge]!;
					const z = iz + EDGE_OZ[edge]!;
					const key = edgeKey(EDGE_AXIS[edge]!, x, y, z);
					const found = cache.get(key);
					if (found !== undefined) return found;
					const a = EDGE_A[edge]!;
					const b = EDGE_B[edge]!;
					const va = values[a]!;
					const vb = values[b]!;
					const denom = vb - va;
					let t = Math.abs(denom) < 1e-8 ? 0.5 : -va / denom;
					if (t < 0) t = 0;
					else if (t > 1) t = 1;
					const ax = minX + (ix + CORNER_X[a]!) * cell;
					const ay = minY + (iy + CORNER_Y[a]!) * cell;
					const az = minZ + (iz + CORNER_Z[a]!) * cell;
					const bx = minX + (ix + CORNER_X[b]!) * cell;
					const by = minY + (iy + CORNER_Y[b]!) * cell;
					const bz = minZ + (iz + CORNER_Z[b]!) * cell;
					let nxv = cornerN[a * 3]! + (cornerN[b * 3]! - cornerN[a * 3]!) * t;
					let nyv = cornerN[a * 3 + 1]! + (cornerN[b * 3 + 1]! - cornerN[a * 3 + 1]!) * t;
					let nzv = cornerN[a * 3 + 2]! + (cornerN[b * 3 + 2]! - cornerN[a * 3 + 2]!) * t;
					const nl = Math.hypot(nxv, nyv, nzv);
					if (nl < 1e-8) {
						nxv = 0;
						nyv = 1;
						nzv = 0;
					} else {
						nxv /= nl;
						nyv /= nl;
						nzv /= nl;
					}
					const id = positions.length / 3;
					positions.push(ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t);
					normals.push(nxv, nyv, nzv);
					cache.set(key, id);
					return id;
				};

				const tri = mask << 4;
				for (let i = 0; triTable[tri + i] !== -1; i += 3) {
					const e0 = triTable[tri + i]!;
					const e1 = triTable[tri + i + 1]!;
					const e2 = triTable[tri + i + 2]!;
					indices.push(vert(e0), vert(e2), vert(e1));
				}
			}
		}
	}

	if (indices.length === 0) return EMPTY;
	return {
		positions: new Float32Array(positions),
		normals: new Float32Array(normals),
		indices: new Uint32Array(indices),
	};
}
