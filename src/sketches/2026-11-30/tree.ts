/**
 * Procedural 3D tree — learned from EZ-Tree’s skeleton → mesh pipeline
 * (section growth, stratified children, merged ring/leaf buffers).
 * Own implementation; no library dependency.
 */

import * as THREE from "three";

export type TreeParams = {
	seed: number;
	levels: number;
	sections: number;
	segments: number;
	children: number;
	start: number;
	angle: number;
	length: number;
	radius: number;
	lengthDecay: number;
	radiusDecay: number;
	taper: number;
	gnarliness: number;
	force: number;
	twist: number;
	barkHue: number;
	barkSat: number;
	barkLight: number;
	barkScale: number;
	leafCount: number;
	leafStart: number;
	leafAngle: number;
	leafSize: number;
	leafVariance: number;
	/** 0 = round, 1 = broad, 2 = long/willow */
	leafShape: number;
	leafHue: number;
	leafSat: number;
	leafLight: number;
	rootCount: number;
	rootLength: number;
	rootRadius: number;
	rootGnarliness: number;
	rootForce: number;
};

export const DEFAULT_PARAMS: TreeParams = {
	seed: 36330,
	levels: 3,
	sections: 10,
	segments: 7,
	children: 5,
	start: 0.32,
	angle: 55,
	length: 9,
	radius: 0.55,
	lengthDecay: 0.68,
	radiusDecay: 0.55,
	taper: 0.7,
	gnarliness: 0.12,
	force: 0.03,
	twist: 0.02,
	barkHue: 28,
	barkSat: 22,
	barkLight: 34,
	barkScale: 2.5,
	leafCount: 14,
	leafStart: 0.2,
	leafAngle: 35,
	leafSize: 0.85,
	leafVariance: 0.35,
	leafShape: 0.2,
	leafHue: 110,
	leafSat: 42,
	leafLight: 38,
	rootCount: 5,
	rootLength: 2.4,
	rootRadius: 0.22,
	rootGnarliness: 0.14,
	rootForce: 0.05,
};

type Section = {
	origin: THREE.Vector3;
	orientation: THREE.Euler;
	radius: number;
};

type BranchSkel = {
	sections: Section[];
	segmentCount: number;
};

type LeafSkel = {
	origin: THREE.Vector3;
	orientation: THREE.Euler;
	size: number;
};

export type TreeMeshes = {
	branches: THREE.BufferGeometry;
	roots: THREE.BufferGeometry;
	leaves: THREE.BufferGeometry;
};

type Buf = {
	verts: number[];
	normals: number[];
	uvs: number[];
	indices: number[];
};

function createRng(seed: number) {
	let s = (seed >>> 0) || 1;
	return {
		next() {
			s = (s + 0x6d2b79f5) | 0;
			let t = Math.imul(s ^ (s >>> 15), 1 | s);
			t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
			return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
		},
		range(min: number, max: number) {
			return min + (max - min) * this.next();
		},
	};
}

type Rng = ReturnType<typeof createRng>;

function shuffle(rng: Rng, count: number) {
	const arr = Array.from({ length: count }, (_, i) => i);
	for (let k = count - 1; k > 0; k--) {
		const r = Math.floor(rng.next() * (k + 1));
		[arr[k], arr[r]] = [arr[r]!, arr[k]!];
	}
	return arr;
}

function levelValue(base: number, decay: number, level: number) {
	return base * Math.pow(decay, level);
}

export function generateTree(params: TreeParams): TreeMeshes {
	const rng = createRng(params.seed);
	const branches: BranchSkel[] = [];
	const roots: BranchSkel[] = [];
	const leaves: LeafSkel[] = [];
	const queue: Array<{
		origin: THREE.Vector3;
		orientation: THREE.Euler;
		length: number;
		radius: number;
		level: number;
		sectionCount: number;
		segmentCount: number;
	}> = [];

	const levels = Math.max(1, Math.round(params.levels));
	const sections0 = Math.max(3, Math.round(params.sections));
	const segments0 = Math.max(3, Math.round(params.segments));

	queue.push({
		origin: new THREE.Vector3(0, 0, 0),
		orientation: new THREE.Euler(0, 0, 0),
		length: params.length,
		radius: params.radius,
		level: 0,
		sectionCount: sections0,
		segmentCount: segments0,
	});

	while (queue.length) {
		growBranch(queue.shift()!, params, levels, rng, branches, leaves, queue);
	}

	growRoots(params, rng, roots);

	return {
		branches: meshBranches(branches, params.barkScale),
		roots: meshBranches(roots, params.barkScale * 0.7),
		leaves: meshLeaves(leaves, params.leafShape),
	};
}

function growBranch(
	branch: {
		origin: THREE.Vector3;
		orientation: THREE.Euler;
		length: number;
		radius: number;
		level: number;
		sectionCount: number;
		segmentCount: number;
	},
	params: TreeParams,
	levels: number,
	rng: Rng,
	branches: BranchSkel[],
	leaves: LeafSkel[],
	queue: Array<{
		origin: THREE.Vector3;
		orientation: THREE.Euler;
		length: number;
		radius: number;
		level: number;
		sectionCount: number;
		segmentCount: number;
	}>,
) {
	const forceDir = new THREE.Vector3(0, 1, 0);
	const sectionDiv = Math.max(1, levels - 1);
	const sectionLength = branch.length / branch.sectionCount / sectionDiv;

	const sectionOrientation = branch.orientation.clone();
	const sectionOrigin = branch.origin.clone();
	const sections: Section[] = [];

	for (let i = 0; i <= branch.sectionCount; i++) {
		let radius = branch.radius;
		if (i === branch.sectionCount && branch.level === levels) {
			radius = 0.001;
		} else {
			radius *= 1 - params.taper * (i / branch.sectionCount);
		}

		sections.push({
			origin: sectionOrigin.clone(),
			orientation: sectionOrientation.clone(),
			radius: Math.max(0.001, radius),
		});

		if (i === branch.sectionCount) break;

		sectionOrigin.add(new THREE.Vector3(0, sectionLength, 0).applyEuler(sectionOrientation));

		const g =
			Math.max(1, 1 / Math.sqrt(Math.max(radius, 0.05))) * params.gnarliness;
		sectionOrientation.x += rng.range(-g, g);
		sectionOrientation.z += rng.range(-g, g);

		const qSection = new THREE.Quaternion().setFromEuler(sectionOrientation);
		qSection.multiply(
			new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), params.twist),
		);

		const sectionUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qSection);
		const axis = new THREE.Vector3().crossVectors(sectionUp, forceDir);
		const sinFull = axis.length();
		if (sinFull > 1e-6) {
			axis.divideScalar(sinFull);
			const fullAngle = Math.atan2(sinFull, sectionUp.dot(forceDir));
			const step = params.force / Math.max(radius, 0.05);
			const clamped = THREE.MathUtils.clamp(step, -fullAngle, fullAngle);
			qSection.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, clamped));
		}
		sectionOrientation.setFromQuaternion(qSection);
	}

	branches.push({ sections, segmentCount: branch.segmentCount });

	const last = sections[sections.length - 1]!;

	if (branch.level < levels) {
		// Tip continuation (deciduous) — same section/segment count as parent.
		queue.push({
			origin: last.origin.clone(),
			orientation: last.orientation.clone(),
			length: levelValue(params.length, params.lengthDecay, branch.level + 1),
			radius: last.radius,
			level: branch.level + 1,
			sectionCount: branch.sectionCount,
			segmentCount: branch.segmentCount,
		});

		spawnChildren(
			Math.max(0, Math.round(params.children)),
			branch.level + 1,
			sections,
			params,
			rng,
			queue,
		);
	} else {
		spawnLeaves(sections, params, rng, leaves);
		recordLeaf(last.origin, last.orientation, params, rng, leaves);
	}
}

function spawnChildren(
	count: number,
	level: number,
	sections: Section[],
	params: TreeParams,
	rng: Rng,
	queue: Array<{
		origin: THREE.Vector3;
		orientation: THREE.Euler;
		length: number;
		radius: number;
		level: number;
		sectionCount: number;
		segmentCount: number;
	}>,
) {
	if (count <= 0 || sections.length < 2) return;

	const radialOffset = rng.next();
	const startMin = THREE.MathUtils.clamp(params.start, 0.02, 0.95);
	const heightStep = (1 - startMin) / count;
	const angleSlots = shuffle(rng, count);
	const sectionCount = Math.max(3, Math.round(params.sections * Math.pow(0.75, level)));
	const segmentCount = Math.max(3, Math.round(params.segments * Math.pow(0.85, level)));

	for (let i = 0; i < count; i++) {
		const childStart = startMin + (i + rng.next()) * heightStep;
		const { origin, orientation, radius } = sampleSection(sections, childStart);

		const radialJitter = rng.range(-0.5, 0.5);
		const radialAngle =
			2 * Math.PI * (radialOffset + (angleSlots[i]! + radialJitter) / count);

		const q1 = new THREE.Quaternion().setFromAxisAngle(
			new THREE.Vector3(1, 0, 0),
			(params.angle * Math.PI) / 180,
		);
		const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), radialAngle);
		const q3 = new THREE.Quaternion().setFromEuler(orientation);
		const childOrientation = new THREE.Euler().setFromQuaternion(q3.multiply(q2.multiply(q1)));

		queue.push({
			origin,
			orientation: childOrientation,
			length: levelValue(params.length, params.lengthDecay, level),
			radius: levelValue(params.radius, params.radiusDecay, level) * (radius / Math.max(sections[0]!.radius, 1e-4)),
			level,
			sectionCount,
			segmentCount,
		});
	}
}

function spawnLeaves(sections: Section[], params: TreeParams, rng: Rng, leaves: LeafSkel[]) {
	const count = Math.max(0, Math.round(params.leafCount));
	if (count <= 0 || sections.length < 2) return;

	const radialOffset = rng.next();
	const startMin = THREE.MathUtils.clamp(params.leafStart, 0, 0.95);
	const heightStep = (1 - startMin) / count;
	const angleSlots = shuffle(rng, count);

	for (let i = 0; i < count; i++) {
		const leafStart = startMin + (i + rng.next()) * heightStep;
		const { origin, orientation } = sampleSection(sections, leafStart);

		const radialJitter = rng.range(-0.5, 0.5);
		const radialAngle =
			2 * Math.PI * (radialOffset + (angleSlots[i]! + radialJitter) / count);

		const q1 = new THREE.Quaternion().setFromAxisAngle(
			new THREE.Vector3(1, 0, 0),
			(params.leafAngle * Math.PI) / 180,
		);
		const q2 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), radialAngle);
		const q3 = new THREE.Quaternion().setFromEuler(orientation);
		const leafOrientation = new THREE.Euler().setFromQuaternion(q3.multiply(q2.multiply(q1)));

		recordLeaf(origin, leafOrientation, params, rng, leaves);
	}
}

function recordLeaf(
	origin: THREE.Vector3,
	orientation: THREE.Euler,
	params: TreeParams,
	rng: Rng,
	leaves: LeafSkel[],
) {
	const size = params.leafSize * (1 + rng.range(-params.leafVariance, params.leafVariance));
	leaves.push({
		origin: origin.clone(),
		orientation: orientation.clone(),
		size: Math.max(0.05, size),
	});
}

function sampleSection(sections: Section[], t: number) {
	const clamped = THREE.MathUtils.clamp(t, 0, 0.999);
	const f = clamped * (sections.length - 1);
	const index = Math.min(sections.length - 2, Math.floor(f));
	const a = sections[index]!;
	const b = sections[index + 1] ?? a;
	const alpha = f - index;

	const origin = new THREE.Vector3().lerpVectors(a.origin, b.origin, alpha);
	const qA = new THREE.Quaternion().setFromEuler(a.orientation);
	const qB = new THREE.Quaternion().setFromEuler(b.orientation);
	const orientation = new THREE.Euler().setFromQuaternion(qA.clone().slerp(qB, alpha));
	const radius = THREE.MathUtils.lerp(a.radius, b.radius, alpha);
	return { origin, orientation, radius };
}

function growRoots(params: TreeParams, rng: Rng, roots: BranchSkel[]) {
	const count = Math.max(0, Math.round(params.rootCount));
	if (count <= 0) return;

	const forceDir = new THREE.Vector3(0, -1, 0);
	const sectionCount = 8;
	const segments = 5;

	for (let i = 0; i < count; i++) {
		const yaw = (i / count) * Math.PI * 2 + rng.range(-0.2, 0.2);
		const pitch = THREE.MathUtils.degToRad(100) + rng.range(-0.15, 0.15);
		const q = new THREE.Quaternion()
			.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
			.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch));

		const orientation = new THREE.Euler().setFromQuaternion(q);
		const origin = new THREE.Vector3(
			Math.cos(yaw) * params.radius * 0.4,
			0.02,
			Math.sin(yaw) * params.radius * 0.4,
		);

		const length = params.rootLength * rng.range(0.85, 1.15);
		const baseRadius = params.rootRadius * rng.range(0.8, 1.05);
		const sectionLength = length / sectionCount;
		const sectionOrientation = orientation.clone();
		const sectionOrigin = origin.clone();
		const sections: Section[] = [];

		for (let s = 0; s <= sectionCount; s++) {
			const radius = baseRadius * (1 - 0.88 * (s / sectionCount));
			sections.push({
				origin: sectionOrigin.clone(),
				orientation: sectionOrientation.clone(),
				radius: Math.max(0.008, radius),
			});
			if (s === sectionCount) break;

			sectionOrigin.add(new THREE.Vector3(0, sectionLength, 0).applyEuler(sectionOrientation));

			const g =
				Math.max(1, 1 / Math.sqrt(Math.max(radius, 0.05))) * params.rootGnarliness;
			sectionOrientation.x += rng.range(-g, g);
			sectionOrientation.z += rng.range(-g, g);

			const qSection = new THREE.Quaternion().setFromEuler(sectionOrientation);
			const sectionUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qSection);
			const axis = new THREE.Vector3().crossVectors(sectionUp, forceDir);
			const sinFull = axis.length();
			if (sinFull > 1e-6) {
				axis.divideScalar(sinFull);
				const fullAngle = Math.atan2(sinFull, sectionUp.dot(forceDir));
				const step = params.rootForce / Math.max(radius, 0.05);
				const clamped = THREE.MathUtils.clamp(step, -fullAngle, fullAngle);
				qSection.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, clamped));
			}
			sectionOrientation.setFromQuaternion(qSection);
		}

		roots.push({ sections, segmentCount: segments });
	}
}

function meshBranches(branches: BranchSkel[], barkScale: number): THREE.BufferGeometry {
	const buf: Buf = { verts: [], normals: [], uvs: [], indices: [] };

	for (const branch of branches) {
		const segments = Math.max(3, branch.segmentCount);
		const sections = branch.sections;
		const indexOffset = buf.verts.length / 3;
		const baseRadius = sections[0]?.radius ?? 0.2;
		const wrapsX = Math.max(1, Math.round(baseRadius * barkScale * 2.2));

		for (let i = 0; i < sections.length; i++) {
			const section = sections[i]!;
			let firstV: THREE.Vector3 | null = null;
			let firstN: THREE.Vector3 | null = null;
			const vTile = i % 2 === 0 ? 0 : 1;

			for (let j = 0; j < segments; j++) {
				const angle = (2 * Math.PI * j) / segments;
				const local = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
				const normal = local.clone().applyEuler(section.orientation).normalize();
				const vertex = local
					.multiplyScalar(section.radius)
					.applyEuler(section.orientation)
					.add(section.origin);

				buf.verts.push(vertex.x, vertex.y, vertex.z);
				buf.normals.push(normal.x, normal.y, normal.z);
				buf.uvs.push((j / segments) * wrapsX, vTile);
				if (j === 0) {
					firstV = vertex.clone();
					firstN = normal.clone();
				}
			}

			// Seam duplicate for UV continuity around the wrap.
			if (firstV && firstN) {
				buf.verts.push(firstV.x, firstV.y, firstV.z);
				buf.normals.push(firstN.x, firstN.y, firstN.z);
				buf.uvs.push(wrapsX, vTile);
			}
		}

		const N = segments + 1;
		for (let i = 0; i < sections.length - 1; i++) {
			for (let j = 0; j < segments; j++) {
				const v1 = indexOffset + i * N + j;
				const v2 = indexOffset + i * N + (j + 1);
				const v3 = v1 + N;
				const v4 = v2 + N;
				buf.indices.push(v1, v3, v2, v2, v3, v4);
			}
		}
	}

	return buildGeometry(buf);
}

function meshLeaves(leaves: LeafSkel[], shape: number): THREE.BufferGeometry {
	const buf: Buf = { verts: [], normals: [], uvs: [], indices: [] };
	const s = THREE.MathUtils.clamp(shape, 0, 2);
	const aspect = s <= 1 ? THREE.MathUtils.lerp(1, 1.15, s) : THREE.MathUtils.lerp(1.15, 0.4, s - 1);
	const lengthMul = s <= 1 ? 1 : THREE.MathUtils.lerp(1, 1.55, s - 1);

	for (const leaf of leaves) {
		const W = leaf.size * aspect;
		const L = leaf.size * lengthMul;
		emitLeafQuad(buf, leaf, W, L, 0);
		emitLeafQuad(buf, leaf, W, L, Math.PI / 2);
	}

	return buildGeometry(buf);
}

function emitLeafQuad(buf: Buf, leaf: LeafSkel, W: number, L: number, rotation: number) {
	const i = buf.verts.length / 3;
	const verts = [
		new THREE.Vector3(-W / 2, L, 0),
		new THREE.Vector3(-W / 2, 0, 0),
		new THREE.Vector3(W / 2, 0, 0),
		new THREE.Vector3(W / 2, L, 0),
	].map((v) =>
		v
			.applyEuler(new THREE.Euler(0, rotation, 0))
			.applyEuler(leaf.orientation)
			.add(leaf.origin),
	);

	const uvs = [
		[0, 1],
		[0, 0],
		[1, 0],
		[1, 1],
	];

	const n = new THREE.Vector3(0, 0, 1).applyEuler(leaf.orientation);
	for (let k = 0; k < 4; k++) {
		const v = verts[k]!;
		const nk = n.clone().add(v).sub(leaf.origin).normalize();
		buf.verts.push(v.x, v.y, v.z);
		buf.normals.push(nk.x, nk.y, nk.z);
		buf.uvs.push(uvs[k]![0]!, uvs[k]![1]!);
	}
	buf.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

function buildGeometry(buf: Buf) {
	const g = new THREE.BufferGeometry();
	g.setAttribute("position", new THREE.Float32BufferAttribute(buf.verts, 3));
	g.setAttribute("normal", new THREE.Float32BufferAttribute(buf.normals, 3));
	g.setAttribute("uv", new THREE.Float32BufferAttribute(buf.uvs, 2));
	const IndexArray = buf.verts.length / 3 > 65535 ? Uint32Array : Uint16Array;
	g.setIndex(new THREE.BufferAttribute(new IndexArray(buf.indices), 1));
	g.computeBoundingSphere();
	return g;
}

export function barkColor(params: TreeParams) {
	return new THREE.Color(`hsl(${params.barkHue} ${params.barkSat}% ${params.barkLight}%)`);
}

export function rootColor(params: TreeParams) {
	return new THREE.Color(
		`hsl(${params.barkHue + 6} ${Math.max(8, params.barkSat - 10)}% ${Math.max(12, params.barkLight - 12)}%)`,
	);
}

export function leafColor(params: TreeParams) {
	return new THREE.Color(`hsl(${params.leafHue} ${params.leafSat}% ${params.leafLight}%)`);
}

export function leafShapeLabel(shape: number) {
	if (shape < 0.5) return "Round";
	if (shape < 1.5) return "Broad";
	return "Willow";
}
