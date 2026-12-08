import * as THREE from "three";

// MakeHuman hm08 base mesh and macro targets, released CC0 in 2020.
// Young-adult shape: equal blend of the african, asian, and caucasian
// gender targets, then the universal weight and muscle targets.
// Factor split matches makehuman/apps/human.py: the average band is
// 1 - max(0, v*2-1) - max(0, 1-v*2), and the two side bands are those maxes.

export type FigureInput = {
	build: number;
	frame: number;
	muscle: number;
};

type Target = {
	index: Uint32Array;
	delta: Float32Array;
};

export type FigureRig = {
	index: Record<string, number>;
	parent: Int16Array;
	headJoint: Uint16Array;
	tailJoint: Uint16Array;
	plane: Uint16Array;
	joints: Uint16Array[];
	skinBones: Uint16Array;
	skinWeights: Uint8Array;
	ground: Uint32Array;
};

export type FigureAsset = {
	base: Float32Array;
	skin: Uint32Array;
	eye: Uint32Array;
	tooth: Uint32Array;
	lash: Uint32Array;
	race: Target[];
	universal: Target[];
	rig: FigureRig;
};

const BANDS = ["min", "average", "max"] as const;

function split(value: number) {
	const max = Math.max(0, value * 2 - 1);
	const min = Math.max(0, 1 - value * 2);
	return { min, average: 1 - (max + min), max };
}

function addTarget(out: Float32Array, target: Target, weight: number) {
	if (weight === 0 || target.index.length === 0) return;
	const { index, delta } = target;
	for (let i = 0; i < index.length; i++) {
		const v = index[i] * 3;
		const d = i * 3;
		out[v] += weight * delta[d];
		out[v + 1] += weight * delta[d + 1];
		out[v + 2] += weight * delta[d + 2];
	}
}

function paintEyes(positions: Float32Array, eye: Uint32Array, colors: Float32Array) {
	const seen = new Set<number>();
	const left: number[] = [];
	const right: number[] = [];
	for (let i = 0; i < eye.length; i++) {
		const id = eye[i];
		if (seen.has(id)) continue;
		seen.add(id);
		(positions[id * 3] < 0 ? left : right).push(id);
	}
	for (const ids of [left, right]) {
		if (ids.length === 0) continue;
		let cx = 0;
		let cy = 0;
		let cz = 0;
		for (const id of ids) {
			cx += positions[id * 3];
			cy += positions[id * 3 + 1];
			cz += positions[id * 3 + 2];
		}
		cx /= ids.length;
		cy /= ids.length;
		cz /= ids.length;
		let front = ids[0];
		let best = -Infinity;
		for (const id of ids) {
			const z = positions[id * 3 + 2];
			if (z > best) {
				best = z;
				front = id;
			}
		}
		let ax = positions[front * 3] - cx;
		let ay = positions[front * 3 + 1] - cy;
		let az = positions[front * 3 + 2] - cz;
		const span = Math.hypot(ax, ay, az) || 1;
		ax /= span;
		ay /= span;
		az /= span;
		let radius = 0;
		for (const id of ids) {
			radius = Math.max(
				radius,
				Math.hypot(positions[id * 3] - cx, positions[id * 3 + 1] - cy, positions[id * 3 + 2] - cz),
			);
		}
		const iris = radius * 0.48;
		const pupil = radius * 0.2;
		for (const id of ids) {
			const dx = positions[id * 3] - cx;
			const dy = positions[id * 3 + 1] - cy;
			const dz = positions[id * 3 + 2] - cz;
			const along = dx * ax + dy * ay + dz * az;
			const radial = Math.hypot(dx - ax * along, dy - ay * along, dz - az * along);
			let r = 0.96;
			let g = 0.95;
			let b = 0.93;
			if (along > 0 && radial < pupil) {
				r = 0.05;
				g = 0.04;
				b = 0.035;
			} else if (along > 0 && radial < iris) {
				r = 0.29;
				g = 0.16;
				b = 0.09;
			}
			colors[id * 3] = r;
			colors[id * 3 + 1] = g;
			colors[id * 3 + 2] = b;
		}
	}
}

export function writeRest(out: Float32Array, colors: Float32Array, asset: FigureAsset, input: FigureInput) {
	out.set(asset.base);
	const female = 1 - input.frame;
	const male = input.frame;
	for (let i = 0; i < asset.race.length; i++) {
		addTarget(out, asset.race[i], (i % 2 === 1 ? male : female) / 3);
	}
	const muscle = split(input.muscle);
	const weight = split(input.build);
	let cursor = 0;
	for (const gender of [female, male]) {
		for (const muscleBand of BANDS) {
			for (const weightBand of BANDS) {
				addTarget(out, asset.universal[cursor], gender * muscle[muscleBand] * weight[weightBand]);
				cursor++;
			}
		}
	}

	let minY = Infinity;
	let minX = Infinity;
	let maxX = -Infinity;
	let minZ = Infinity;
	let maxZ = -Infinity;
	for (let i = 0; i < asset.skin.length; i++) {
		const v = asset.skin[i] * 3;
		const x = out[v];
		const y = out[v + 1];
		const z = out[v + 2];
		if (y < minY) minY = y;
		if (x < minX) minX = x;
		if (x > maxX) maxX = x;
		if (z < minZ) minZ = z;
		if (z > maxZ) maxZ = z;
	}
	const cx = (minX + maxX) / 2;
	const cz = (minZ + maxZ) / 2;
	for (let i = 0; i < out.length; i += 3) {
		out[i] -= cx;
		out[i + 1] -= minY;
		out[i + 2] -= cz;
	}
	colors.fill(1);
	paintEyes(out, asset.eye, colors);

	let crown = 0;
	for (let i = 0; i < asset.skin.length; i++) {
		const y = out[asset.skin[i] * 3 + 1];
		if (y > crown) crown = y;
	}
	return crown;
}

function readTarget(view: DataView, offset: number): { target: Target; offset: number } {
	const count = view.getUint32(offset, true);
	offset += 4;
	const index = new Uint32Array(view.buffer, view.byteOffset + offset, count);
	offset += count * 4;
	const delta = new Float32Array(view.buffer, view.byteOffset + offset, count * 3);
	offset += count * 12;
	return { target: { index, delta }, offset };
}

let pending: Promise<FigureAsset> | null = null;

export function loadFigure(): Promise<FigureAsset> {
	if (pending) return pending;
	const url = new URL("./figure.bin", import.meta.url);
	pending = fetch(url)
		.then((res) => {
			if (!res.ok) throw new Error(String(res.status));
			return res.arrayBuffer();
		})
		.then((buffer) => {
			const view = new DataView(buffer);
			let offset = 4;
			const version = view.getUint32(offset, true);
			offset += 4;
			if (version !== 3) throw new Error("unexpected figure");
			const vertexCount = view.getUint32(offset, true);
			offset += 4;
			const skinCount = view.getUint32(offset, true);
			offset += 4;
			const eyeCount = view.getUint32(offset, true);
			offset += 4;
			const toothCount = view.getUint32(offset, true);
			offset += 4;
			const lashCount = view.getUint32(offset, true);
			offset += 4;
			const raceCount = view.getUint32(offset, true);
			offset += 4;
			const universalCount = view.getUint32(offset, true);
			offset += 4;
			const boneCount = view.getUint32(offset, true);
			offset += 4;
			const jointCount = view.getUint32(offset, true);
			offset += 4;
			const base = new Float32Array(buffer, offset, vertexCount * 3);
			offset += vertexCount * 12;
			const skin = new Uint32Array(buffer, offset, skinCount);
			offset += skinCount * 4;
			const eye = new Uint32Array(buffer, offset, eyeCount);
			offset += eyeCount * 4;
			const tooth = new Uint32Array(buffer, offset, toothCount);
			offset += toothCount * 4;
			const lash = new Uint32Array(buffer, offset, lashCount);
			offset += lashCount * 4;
			const race: Target[] = [];
			for (let i = 0; i < raceCount; i++) {
				const read = readTarget(view, offset);
				race.push(read.target);
				offset = read.offset;
			}
			const universal: Target[] = [];
			for (let i = 0; i < universalCount; i++) {
				const read = readTarget(view, offset);
				universal.push(read.target);
				offset = read.offset;
			}
			const parent = new Int16Array(boneCount);
			const headJoint = new Uint16Array(boneCount);
			const tailJoint = new Uint16Array(boneCount);
			const plane = new Uint16Array(boneCount * 3);
			const index: Record<string, number> = {};
			const decoder = new TextDecoder();
			for (let i = 0; i < boneCount; i++) {
				const length = view.getUint16(offset, true);
				offset += 2;
				index[decoder.decode(new Uint8Array(buffer, offset, length))] = i;
				offset += length + (length % 2);
				parent[i] = view.getInt16(offset, true);
				offset += 2;
				headJoint[i] = view.getUint16(offset, true);
				offset += 2;
				tailJoint[i] = view.getUint16(offset, true);
				offset += 2;
				for (let k = 0; k < 3; k++) {
					plane[i * 3 + k] = view.getUint16(offset, true);
					offset += 2;
				}
			}
			const joints: Uint16Array[] = [];
			for (let i = 0; i < jointCount; i++) {
				const count = view.getUint16(offset, true);
				offset += 2;
				joints.push(new Uint16Array(buffer, offset, count));
				offset += count * 2;
			}
			const skinBones = new Uint16Array(buffer, offset, vertexCount * 4);
			offset += vertexCount * 8;
			const skinWeights = new Uint8Array(buffer, offset, vertexCount * 4);
			const rig: FigureRig = {
				index,
				parent,
				headJoint,
				tailJoint,
				plane,
				joints,
				skinBones,
				skinWeights,
				ground: skin,
			};
			return { base, skin, eye, tooth, lash, race, universal, rig };
		});
	return pending;
}

function indexedGeometry(asset: FigureAsset, position: Float32Array, colors: Float32Array) {
	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(position, 3));
	geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
	const index = new Uint32Array(asset.skin.length + asset.eye.length + asset.tooth.length + asset.lash.length);
	let start = 0;
	index.set(asset.skin, start);
	geo.addGroup(start, asset.skin.length, 0);
	start += asset.skin.length;
	index.set(asset.eye, start);
	geo.addGroup(start, asset.eye.length, 1);
	start += asset.eye.length;
	index.set(asset.tooth, start);
	geo.addGroup(start, asset.tooth.length, 2);
	start += asset.tooth.length;
	index.set(asset.lash, start);
	geo.addGroup(start, asset.lash.length, 3);
	geo.setIndex(new THREE.BufferAttribute(index, 1));
	geo.computeVertexNormals();
	geo.computeBoundingSphere();
	if (geo.boundingSphere) geo.boundingSphere.radius += 0.55;
	return geo;
}

export function createFigure(asset: FigureAsset, input: FigureInput) {
	const position = new Float32Array(asset.base.length);
	const colors = new Float32Array(asset.base.length);
	const stature = writeRest(position, colors, asset, input);
	return { geometry: indexedGeometry(asset, position, colors), stature };
}

function band(value: number, low: string, mid: string, high: string) {
	if (value < 0.34) return low;
	if (value > 0.66) return high;
	return mid;
}

export function figureLine(input: FigureInput, stature: number) {
	const build = band(input.build, "light build", "medium build", "heavy build");
	const frame = band(input.frame, "wider hips", "even frame", "wider shoulders");
	const muscle = band(input.muscle, "soft muscle", "medium muscle", "defined muscle");
	const metres = stature > 0 ? `${stature.toFixed(2)} m` : "—";
	return `${metres} · ${build} · ${frame} · ${muscle}`;
}
