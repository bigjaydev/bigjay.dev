import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { Landmark } from "@mediapipe/tasks-vision";
import * as THREE from "three";
import type { FigureAsset } from "./body";
import { fillRestOrientations, type MotionClip } from "./motion";

// The person faces the camera. MediaPipe depth is negative toward the camera, and the figure faces +Z,
// so that depth is negated and a hand reached forward stays in front. x is negated, and the person's
// left limbs drive the figure's right side, so the hand on the left of the mirrored preview moves the
// arm on the left of the figure. Joints outside the frame stay on the rest pose. The torso keeps that
// rest facing, so the chest is not spun around. The neck and head follow the nose.

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL_URL =
	"https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

const NOSE = 0;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;
const LEFT_KNEE = 25;
const RIGHT_KNEE = 26;
const LEFT_ANKLE = 27;
const RIGHT_ANKLE = 28;
const LEFT_HEEL = 29;
const RIGHT_HEEL = 30;
const LEFT_FOOT = 31;
const RIGHT_FOOT = 32;

const REST_NAMES = ["root", "spine05", "spine02", "neck01", "head"];

type Body = { rig: FigureAsset["rig"]; rest: Float32Array };

const LINKS: [number, number][] = [
	[11, 12],
	[11, 13],
	[13, 15],
	[12, 14],
	[14, 16],
	[11, 23],
	[12, 24],
	[23, 24],
	[23, 25],
	[25, 27],
	[27, 29],
	[29, 31],
	[27, 31],
	[24, 26],
	[26, 28],
	[28, 30],
	[30, 32],
	[28, 32],
];

const DRAWN = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

export const TRACK_LINKS: [number, number][] = [
	[11, 12],
	[11, 13],
	[13, 15],
	[12, 14],
	[14, 16],
	[11, 23],
	[12, 24],
	[23, 24],
	[23, 25],
	[25, 27],
	[27, 29],
	[29, 31],
	[27, 31],
	[24, 26],
	[26, 28],
	[28, 30],
	[30, 32],
	[28, 32],
	[0, 11],
	[0, 12],
];

export type PoseRecorder = {
	video: HTMLVideoElement;
	canvas: HTMLCanvasElement;
	/** Latest placed landmarks, 33 joints by xyz. Hip center is the origin, Y is up, +Z faces the camera. */
	live: Float32Array;
	liveSeen: Uint8Array;
	liveStamp: { current: number };
	start: (
		clip: MotionClip,
		bones: { name: string; mode: number }[],
		body: { current: Body | null },
		onSample: (frames: number, done: boolean) => void,
	) => Promise<void>;
	stop: () => void;
};

const raw = new THREE.Vector3();
const midShoulder = new THREE.Vector3();
const aim = new THREE.Vector3();
const swing = new THREE.Quaternion();
const bindQuats = REST_NAMES.map(() => new THREE.Quaternion());
const bindAxes = REST_NAMES.map(() => new THREE.Vector3());

function place(landmarks: Landmark[], index: number, into: THREE.Vector3) {
	const landmark = landmarks[index];
	into.set(-landmark.x, -landmark.y, -landmark.z);
}

function writeCloud(
	world: Landmark[],
	smoothed: THREE.Vector3[],
	into: Float32Array,
	seen: Uint8Array,
	pointOffset: number,
	seenOffset: number,
) {
	for (let i = 0; i < 33; i++) {
		const landmark = world[i];
		const at = pointOffset + i * 3;
		const point = smoothed[i];
		into[at] = point?.x ?? 0;
		into[at + 1] = point?.y ?? 0;
		into[at + 2] = point?.z ?? 0;
		if (!landmark) {
			seen[seenOffset + i] = 0;
			continue;
		}
		const presence = landmark.presence ?? 1;
		seen[seenOffset + i] = (landmark.visibility ?? 0) >= 0.5 && presence >= 0.5 ? 1 : 0;
	}
}

function onScreen(landmark: Landmark | undefined, min = 0.6) {
	if (!landmark) return false;
	const presence = landmark.presence ?? 1;
	return (
		(landmark.visibility ?? 0) >= min &&
		presence >= min &&
		landmark.x >= 0.04 &&
		landmark.x <= 0.96 &&
		landmark.y >= 0.04 &&
		landmark.y <= 0.96
	);
}

function direction(from: THREE.Vector3, to: THREE.Vector3, into: THREE.Vector3) {
	into.subVectors(to, from);
	if (into.lengthSq() < 1e-8) return false;
	into.normalize();
	return true;
}

function writeDirection(tracks: Float32Array, frame: number, boneCount: number, bone: number, dir: THREE.Vector3) {
	const offset = (frame * boneCount + bone) * 4;
	tracks[offset] = dir.x;
	tracks[offset + 1] = dir.y;
	tracks[offset + 2] = dir.z;
	tracks[offset + 3] = 0;
}

function writeQuat(tracks: Float32Array, frame: number, boneCount: number, bone: number, quat: THREE.Quaternion) {
	if (quat.w < 0) quat.set(-quat.x, -quat.y, -quat.z, -quat.w);
	const offset = (frame * boneCount + bone) * 4;
	tracks[offset] = quat.x;
	tracks[offset + 1] = quat.y;
	tracks[offset + 2] = quat.z;
	tracks[offset + 3] = quat.w;
}

export function createPoseRecorder(): PoseRecorder {
	const live = new Float32Array(33 * 3);
	const liveSeen = new Uint8Array(33);
	const liveStamp = { current: 0 };
	const video = document.createElement("video");
	video.playsInline = true;
	video.muted = true;
	video.autoplay = true;
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");
	const points = Array.from({ length: 33 }, () => new THREE.Vector3());
	const ready = Array.from({ length: 33 }, () => false);
	let stream: MediaStream | null = null;
	let landmarker: PoseLandmarker | null = null;
	let raf = 0;
	let lastStored = 0;
	let running = false;

	async function landmarkerReady() {
		if (landmarker) return landmarker;
		const fileset = await FilesetResolver.forVisionTasks(WASM_ROOT);
		const shared = { modelAssetPath: MODEL_URL };
		const options = { runningMode: "VIDEO" as const, numPoses: 1 };
		try {
			landmarker = await PoseLandmarker.createFromOptions(fileset, {
				...options,
				baseOptions: { ...shared, delegate: "GPU" },
			});
		} catch {
			landmarker = await PoseLandmarker.createFromOptions(fileset, {
				...options,
				baseOptions: { ...shared, delegate: "CPU" },
			});
		}
		return landmarker;
	}

	function settle(world: Landmark[]) {
		for (let i = 0; i < world.length && i < points.length; i++) {
			if (!world[i]) continue;
			place(world, i, raw);
			points[i].copy(raw);
			ready[i] = true;
		}
	}

	function paint(image: Landmark[] | undefined, used: boolean[]) {
		if (!ctx || video.videoWidth < 2) return;
		if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
			canvas.width = video.videoWidth;
			canvas.height = video.videoHeight;
		}
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		if (!image) return;
		const x = (i: number) => image[i].x * canvas.width;
		const y = (i: number) => image[i].y * canvas.height;
		ctx.lineCap = "round";
		ctx.lineWidth = Math.max(3, canvas.width / 200);
		for (const [a, b] of LINKS) {
			if (!image[a] || !image[b]) continue;
			const on = used[a] && used[b];
			ctx.globalAlpha = on ? 0.95 : 0.8;
			ctx.strokeStyle = on ? "#f8f9f9" : "#ff5a45";
			ctx.beginPath();
			ctx.moveTo(x(a), y(a));
			ctx.lineTo(x(b), y(b));
			ctx.stroke();
		}
		if (image[NOSE] && image[LEFT_SHOULDER] && image[RIGHT_SHOULDER]) {
			ctx.globalAlpha = used[NOSE] ? 0.95 : 0.8;
			ctx.strokeStyle = used[NOSE] ? "#f8f9f9" : "#ff5a45";
			ctx.beginPath();
			ctx.moveTo(x(NOSE), y(NOSE));
			ctx.lineTo((x(LEFT_SHOULDER) + x(RIGHT_SHOULDER)) / 2, (y(LEFT_SHOULDER) + y(RIGHT_SHOULDER)) / 2);
			ctx.stroke();
		}
		const radius = Math.max(4, canvas.width / 150);
		ctx.globalAlpha = 1;
		for (const i of DRAWN) {
			if (!image[i]) continue;
			ctx.fillStyle = used[i] ? "#f8f9f9" : "#ff5a45";
			ctx.beginPath();
			ctx.arc(x(i), y(i), radius, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	function store(clip: MotionClip, bones: { name: string; mode: number }[], body: Body, world: Landmark[], used: boolean[]) {
		const boneCount = bones.length;
		const index = new Map(bones.map((bone, boneIndex) => [bone.name, boneIndex]));
		const frameIndex = clip.frames;
		const aimPair = (name: string, from: number, to: number) => {
			const bone = index.get(name);
			if (bone === undefined || bones[bone].mode !== 0) return;
			if (!used[from] || !used[to] || !ready[from] || !ready[to]) return;
			if (!direction(points[from], points[to], aim)) return;
			writeDirection(clip.tracks, frameIndex, boneCount, bone, aim);
		};
		aimPair("upperarm01.R", LEFT_SHOULDER, LEFT_ELBOW);
		aimPair("lowerarm01.R", LEFT_ELBOW, LEFT_WRIST);
		aimPair("upperarm01.L", RIGHT_SHOULDER, RIGHT_ELBOW);
		aimPair("lowerarm01.L", RIGHT_ELBOW, RIGHT_WRIST);
		aimPair("upperleg01.R", LEFT_HIP, LEFT_KNEE);
		aimPair("lowerleg01.R", LEFT_KNEE, LEFT_ANKLE);
		aimPair("foot.R", LEFT_HEEL, LEFT_FOOT);
		aimPair("upperleg01.L", RIGHT_HIP, RIGHT_KNEE);
		aimPair("lowerleg01.L", RIGHT_KNEE, RIGHT_ANKLE);
		aimPair("foot.L", RIGHT_HEEL, RIGHT_FOOT);

		fillRestOrientations(body.rig, body.rest, REST_NAMES, bindQuats, bindAxes);
		swing.identity();
		for (let i = 0; i < REST_NAMES.length - 2; i++) {
			const bone = index.get(REST_NAMES[i]);
			if (bone === undefined) continue;
			writeQuat(clip.tracks, frameIndex, boneCount, bone, swing);
		}
		if (used[NOSE] && ready[NOSE] && ready[LEFT_SHOULDER] && ready[RIGHT_SHOULDER]) {
			midShoulder.copy(points[LEFT_SHOULDER]).add(points[RIGHT_SHOULDER]).multiplyScalar(0.5);
		}
		const noseForward = used[NOSE] && direction(midShoulder, points[NOSE], aim) && aim.z > 0.15;
		for (const name of ["neck01", "head"] as const) {
			const bone = index.get(name);
			if (bone === undefined) continue;
			if (noseForward) swing.setFromUnitVectors(bindAxes[REST_NAMES.indexOf(name)], aim);
			else swing.identity();
			writeQuat(clip.tracks, frameIndex, boneCount, bone, swing);
		}
		if (clip.landmarks && clip.landmarkSeen) {
			writeCloud(world, points, clip.landmarks, clip.landmarkSeen, frameIndex * 33 * 3, frameIndex * 33);
		}
		clip.hipY[frameIndex] = 1;
		clip.frames += 1;
	}

	function release() {
		running = false;
		cancelAnimationFrame(raf);
		stream?.getTracks().forEach((track) => track.stop());
		stream = null;
		video.srcObject = null;
	}

	async function start(
		clip: MotionClip,
		bones: { name: string; mode: number }[],
		body: { current: Body | null },
		onSample: (frames: number, done: boolean) => void,
	) {
		release();
		stream = await navigator.mediaDevices.getUserMedia({
			video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
			audio: false,
		});
		video.srcObject = stream;
		await video.play();
		let pose: PoseLandmarker;
		try {
			pose = await landmarkerReady();
		} catch (error) {
			release();
			throw error;
		}
		ready.fill(false);
		running = true;
		lastStored = 0;
		const tick = () => {
			raf = requestAnimationFrame(tick);
			if (!running || video.readyState < 2) return;
			const now = performance.now();
			const found = pose.detectForVideo(video, now);
			const image = found.landmarks[0];
			const world = found.worldLandmarks[0];
			const used = driven(image);
			paint(image, used);
			if (world) {
				settle(world);
				writeCloud(world, points, live, liveSeen, 0, 0);
				liveStamp.current += 1;
			}
			if (!body.current || !image || !world || now - lastStored < 1000 / clip.fps) return;
			if (!onScreen(image[LEFT_SHOULDER]) || !onScreen(image[RIGHT_SHOULDER])) return;
			lastStored = now;
			store(clip, bones, body.current, world, used);
			const done = clip.frames >= clip.hipY.length;
			if (done) running = false;
			onSample(clip.frames, done);
		};
		raf = requestAnimationFrame(tick);
	}

	return { video, canvas, live, liveSeen, liveStamp, start, stop: release };
}

function driven(image: Landmark[] | undefined) {
	const used = Array.from({ length: 33 }, () => false);
	if (!image) return used;
	const leg = 0.75;
	const arm = (shoulder: number, elbow: number, wrist: number) =>
		onScreen(image[shoulder]) && onScreen(image[elbow]) && onScreen(image[wrist]);
	const limb = (hip: number, knee: number, ankle: number) =>
		onScreen(image[hip], leg) && onScreen(image[knee], leg) && onScreen(image[ankle], leg);
	if (arm(LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST)) {
		used[LEFT_SHOULDER] = true;
		used[LEFT_ELBOW] = true;
		used[LEFT_WRIST] = true;
	}
	if (arm(RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST)) {
		used[RIGHT_SHOULDER] = true;
		used[RIGHT_ELBOW] = true;
		used[RIGHT_WRIST] = true;
	}
	if (limb(LEFT_HIP, LEFT_KNEE, LEFT_ANKLE)) {
		used[LEFT_HIP] = true;
		used[LEFT_KNEE] = true;
		used[LEFT_ANKLE] = true;
		if (onScreen(image[LEFT_HEEL], leg) && onScreen(image[LEFT_FOOT], leg)) {
			used[LEFT_HEEL] = true;
			used[LEFT_FOOT] = true;
		}
	}
	if (limb(RIGHT_HIP, RIGHT_KNEE, RIGHT_ANKLE)) {
		used[RIGHT_HIP] = true;
		used[RIGHT_KNEE] = true;
		used[RIGHT_ANKLE] = true;
		if (onScreen(image[RIGHT_HEEL], leg) && onScreen(image[RIGHT_FOOT], leg)) {
			used[RIGHT_HEEL] = true;
			used[RIGHT_FOOT] = true;
		}
	}
	if (onScreen(image[NOSE]) && onScreen(image[LEFT_SHOULDER]) && onScreen(image[RIGHT_SHOULDER])) used[NOSE] = true;
	return used;
}
