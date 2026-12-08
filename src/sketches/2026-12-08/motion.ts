import * as THREE from "three";
import type { FigureAsset } from "./body";

// Optical captures from the CMU Graphics Lab Motion Capture Database
// (mocap.cs.cmu.edu, NSF EIA-0196217), BVH conversion by Bruce Hahne.
// Walk is trial 08_01, run is trial 09_01. Each clip is one repeating stride.
// Arms take the captured direction. The body, head, and legs take the
// captured rotation, because this skeleton rests in an A-pose.

export type ClipId = "still" | "walk" | "run";

export const CLIPS: { id: ClipId; label: string }[] = [
	{ id: "still", label: "Still" },
	{ id: "walk", label: "Walk" },
	{ id: "run", label: "Run" },
];

export type MotionClip = {
	plant: boolean;
	frames: number;
	fps: number;
	restHipY: number;
	hipY: Float32Array;
	tracks: Float32Array;
};

export type MotionLibrary = {
	bones: { name: string; mode: number }[];
	clips: Partial<Record<ClipId, MotionClip>>;
};

const xAxis = new THREE.Vector3();
const yAxis = new THREE.Vector3();
const zAxis = new THREE.Vector3();
const head = new THREE.Vector3();
const tail = new THREE.Vector3();
const p0 = new THREE.Vector3();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const pos = new THREE.Vector3();
const dir = new THREE.Vector3();
const dirB = new THREE.Vector3();
const swing = new THREE.Quaternion();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const q = new THREE.Quaternion();
const posed = new THREE.Matrix4();

const bind: THREE.Matrix4[] = [];
const inverse: THREE.Matrix4[] = [];
const restLocal: THREE.Matrix4[] = [];
const world: THREE.Matrix4[] = [];
const skin: THREE.Matrix4[] = [];

function ensure(count: number) {
	while (bind.length < count) {
		bind.push(new THREE.Matrix4());
		inverse.push(new THREE.Matrix4());
		restLocal.push(new THREE.Matrix4());
		world.push(new THREE.Matrix4());
		skin.push(new THREE.Matrix4());
	}
}

function joint(rest: Float32Array, ids: Uint16Array, into: THREE.Vector3) {
	let x = 0;
	let y = 0;
	let z = 0;
	for (let i = 0; i < ids.length; i++) {
		const v = ids[i] * 3;
		x += rest[v];
		y += rest[v + 1];
		z += rest[v + 2];
	}
	const n = ids.length || 1;
	into.set(x / n, y / n, z / n);
}

let pending: Promise<MotionLibrary> | null = null;

export function loadMotion(): Promise<MotionLibrary> {
	if (pending) return pending;
	const url = new URL("./clips.bin", import.meta.url);
	pending = fetch(url)
		.then((res) => {
			if (!res.ok) throw new Error(String(res.status));
			return res.arrayBuffer();
		})
		.then((buffer) => {
			const view = new DataView(buffer);
			const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
			if (magic !== "CMU1" || view.getUint32(4, true) !== 1) throw new Error("unexpected motion");
			let offset = 8;
			const boneCount = view.getUint32(offset, true);
			offset += 4;
			const decoder = new TextDecoder();
			const bones: MotionLibrary["bones"] = [];
			for (let i = 0; i < boneCount; i++) {
				const length = view.getUint16(offset, true);
				offset += 2;
				const name = decoder.decode(new Uint8Array(buffer, offset, length));
				offset += length + (length % 2);
				bones.push({ name, mode: view.getUint8(offset) });
				offset += 1;
			}
			const clipCount = view.getUint32(offset, true);
			offset += 4;
			const clips: MotionLibrary["clips"] = {};
			for (let i = 0; i < clipCount; i++) {
				const length = view.getUint16(offset, true);
				offset += 2;
				const name = decoder.decode(new Uint8Array(buffer, offset, length)) as ClipId;
				offset += length + (length % 2);
				const plant = view.getUint8(offset) === 1;
				offset += 1;
				const frames = view.getUint16(offset, true);
				offset += 2;
				const fps = view.getFloat32(offset, true);
				offset += 4;
				const restHipY = view.getFloat32(offset, true);
				offset += 4;
				const hipY = new Float32Array(frames);
				for (let frame = 0; frame < frames; frame++) {
					hipY[frame] = view.getFloat32(offset, true);
					offset += 4;
				}
				const tracks = new Float32Array(frames * boneCount * 4);
				for (let k = 0; k < tracks.length; k++) {
					tracks[k] = view.getFloat32(offset, true);
					offset += 4;
				}
				clips[name] = { plant, frames, fps, restHipY, hipY, tracks };
			}
			if (offset !== buffer.byteLength) throw new Error("unexpected motion");
			return { bones, clips };
		});
	return pending;
}

let trackOf: Int16Array | null = null;
let trackRig: FigureAsset["rig"] | null = null;
let trackLibrary: MotionLibrary | null = null;

function trackIndex(rig: FigureAsset["rig"], library: MotionLibrary) {
	if (trackOf && trackRig === rig && trackLibrary === library) return trackOf;
	trackOf = new Int16Array(rig.parent.length).fill(-1);
	library.bones.forEach((bone, index) => {
		const found = rig.index[bone.name];
		if (found !== undefined) trackOf![found] = index;
	});
	trackRig = rig;
	trackLibrary = library;
	return trackOf;
}

function buildBind(rig: FigureAsset["rig"], rest: Float32Array) {
	const count = rig.parent.length;
	ensure(count);
	for (let i = 0; i < count; i++) {
		joint(rest, rig.joints[rig.headJoint[i]], head);
		joint(rest, rig.joints[rig.tailJoint[i]], tail);
		yAxis.subVectors(tail, head);
		if (yAxis.lengthSq() < 1e-10) yAxis.set(0, 1, 0);
		else yAxis.normalize();
		joint(rest, rig.joints[rig.plane[i * 3]], p0);
		joint(rest, rig.joints[rig.plane[i * 3 + 1]], p1);
		joint(rest, rig.joints[rig.plane[i * 3 + 2]], p2);
		xAxis.subVectors(p1, p0).cross(zAxis.subVectors(p2, p0));
		const along = xAxis.dot(yAxis);
		xAxis.addScaledVector(yAxis, -along);
		if (xAxis.lengthSq() < 1e-10) xAxis.crossVectors(yAxis, zAxis.set(0, 0, 1));
		xAxis.normalize();
		zAxis.crossVectors(xAxis, yAxis).normalize();
		bind[i].makeBasis(xAxis, yAxis, zAxis);
		bind[i].setPosition(head);
		inverse[i].copy(bind[i]).invert();
	}
	for (let i = 0; i < count; i++) {
		if (rig.parent[i] < 0) restLocal[i].copy(bind[i]);
		else restLocal[i].multiplyMatrices(inverse[rig.parent[i]], bind[i]);
	}
}

export function applyPose(
	geometry: THREE.BufferGeometry,
	rest: Float32Array,
	rig: FigureAsset["rig"],
	clipId: ClipId,
	time: number,
	library: MotionLibrary | null,
) {
	const position = geometry.getAttribute("position").array as Float32Array;
	const clip = clipId === "still" ? undefined : library?.clips[clipId];
	if (!clip) {
		position.set(rest);
		geometry.getAttribute("position").needsUpdate = true;
		geometry.computeVertexNormals();
		return;
	}
	buildBind(rig, rest);
	const tracks = trackIndex(rig, library!);
	const boneCount = library!.bones.length;
	const cycle = ((time * clip.fps) % clip.frames + clip.frames) % clip.frames;
	const i0 = Math.floor(cycle);
	const i1 = (i0 + 1) % clip.frames;
	const blend = cycle - i0;
	const hip = clip.hipY[i0] * (1 - blend) + clip.hipY[i1] * blend;
	const hipJoint = rig.index["upperleg01.L"];
	const scale = hipJoint === undefined ? 0 : jointY(rest, rig.joints[rig.headJoint[hipJoint]]) / clip.restHipY;
	const count = rig.parent.length;
	for (let i = 0; i < count; i++) {
		const track = tracks[i];
		if (track < 0) {
			if (rig.parent[i] < 0) world[i].copy(bind[i]);
			else world[i].multiplyMatrices(world[rig.parent[i]], restLocal[i]);
			continue;
		}
		const mode = library!.bones[track].mode;
		const o0 = (i0 * boneCount + track) * 4;
		const o1 = (i1 * boneCount + track) * 4;
		if (mode === 0) {
			dir.fromArray(clip.tracks, o0);
			dirB.fromArray(clip.tracks, o1);
			dir.lerp(dirB, blend);
			if (dir.lengthSq() < 1e-8) {
				if (rig.parent[i] < 0) world[i].copy(bind[i]);
				else world[i].multiplyMatrices(world[rig.parent[i]], restLocal[i]);
				continue;
			}
			dir.normalize();
			yAxis.setFromMatrixColumn(bind[i], 1);
			xAxis.setFromMatrixColumn(bind[i], 0);
			swing.setFromUnitVectors(yAxis, dir);
			xAxis.applyQuaternion(swing);
			zAxis.crossVectors(xAxis, dir);
			if (zAxis.lengthSq() < 1e-8) zAxis.setFromMatrixColumn(bind[i], 2);
			zAxis.normalize();
			xAxis.crossVectors(dir, zAxis).normalize();
			world[i].makeBasis(xAxis, dir, zAxis);
		} else {
			qa.fromArray(clip.tracks, o0);
			qb.fromArray(clip.tracks, o1);
			q.copy(qa).slerp(qb, blend);
			qa.setFromRotationMatrix(bind[i]);
			q.multiply(qa);
			world[i].makeRotationFromQuaternion(q);
		}
		if (rig.parent[i] < 0) {
			pos.setFromMatrixPosition(bind[i]);
			pos.y += (hip - clip.restHipY) * scale;
		} else {
			posed.multiplyMatrices(world[rig.parent[i]], restLocal[i]);
			pos.setFromMatrixPosition(posed);
		}
		world[i].setPosition(pos);
	}
	for (let i = 0; i < count; i++) skin[i].multiplyMatrices(world[i], inverse[i]);
	const bones = rig.skinBones;
	const weights = rig.skinWeights;
	const vertices = rest.length / 3;
	for (let i = 0; i < vertices; i++) {
		const x = rest[i * 3];
		const y = rest[i * 3 + 1];
		const z = rest[i * 3 + 2];
		let ox = 0;
		let oy = 0;
		let oz = 0;
		let sum = 0;
		for (let k = 0; k < 4; k++) {
			const bone = bones[i * 4 + k];
			const weight = weights[i * 4 + k];
			if (bone === 65535 || weight === 0) continue;
			const e = skin[bone].elements;
			const w = weight / 255;
			ox += (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
			oy += (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
			oz += (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
			sum += w;
		}
		if (sum === 0) {
			ox = x;
			oy = y;
			oz = z;
		}
		position[i * 3] = ox;
		position[i * 3 + 1] = oy;
		position[i * 3 + 2] = oz;
	}
	if (clip.plant) {
		let minY = Infinity;
		const skinIndex = rig.ground;
		for (let i = 0; i < skinIndex.length; i++) {
			const y = position[skinIndex[i] * 3 + 1];
			if (y < minY) minY = y;
		}
		if (Number.isFinite(minY) && minY !== 0) {
			for (let i = 0; i < position.length; i += 3) position[i + 1] -= minY;
		}
	}
	geometry.getAttribute("position").needsUpdate = true;
	geometry.computeVertexNormals();
}

function jointY(rest: Float32Array, ids: Uint16Array) {
	let y = 0;
	for (let i = 0; i < ids.length; i++) y += rest[ids[i] * 3 + 1];
	return y / (ids.length || 1);
}
