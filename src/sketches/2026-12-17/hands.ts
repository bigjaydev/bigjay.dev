import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL =
	"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export type RawHand = {
	id: string;
	/** Unmirrored image coordinates, 0–1. */
	x: number;
	y: number;
	z: number;
	/** Wrist-to-knuckle length as a fraction of the frame width. Grows as the hand nears the lens. */
	span: number;
	/** 0 open, 1 closed. */
	fist: number;
};

export type HandTracker = {
	read: (video: HTMLVideoElement, now: number) => RawHand[];
	close: () => void;
};

function dist(a: NormalizedLandmark, b: NormalizedLandmark) {
	return Math.hypot(a.x - b.x, a.y - b.y);
}

function measure(lm: NormalizedLandmark[]) {
	const wrist = lm[0];
	const palm = (dist(wrist, lm[5]) + dist(wrist, lm[9]) + dist(wrist, lm[17])) / 3 || 1e-4;
	let curled = 0;
	for (const i of [8, 12, 16, 20]) {
		if (dist(wrist, lm[i]) < palm * 1.5) curled += 1;
	}
	if (dist(lm[4], lm[5]) < palm * 0.9) curled += 0.35;
	return {
		span: palm,
		fist: Math.min(1, curled / 4),
		z: (lm[0].z + lm[9].z + lm[5].z) / 3,
	};
}

export async function openHands(): Promise<HandTracker> {
	const fileset = await FilesetResolver.forVisionTasks(WASM);
	const options = {
		baseOptions: { modelAssetPath: MODEL },
		runningMode: "VIDEO" as const,
		numHands: 2,
		minHandDetectionConfidence: 0.5,
		minHandPresenceConfidence: 0.5,
		minTrackingConfidence: 0.4,
	};
	let landmarker: HandLandmarker;
	try {
		landmarker = await HandLandmarker.createFromOptions(fileset, {
			...options,
			baseOptions: { ...options.baseOptions, delegate: "GPU" },
		});
	} catch {
		landmarker = await HandLandmarker.createFromOptions(fileset, {
			...options,
			baseOptions: { ...options.baseOptions, delegate: "CPU" },
		});
	}

	let lastTs = -1;

	return {
		read(video, now) {
			if (video.readyState < 2 || video.videoWidth === 0) return [];
			const ts = Math.max(now, lastTs + 1);
			lastTs = ts;
			let result;
			try {
				result = landmarker.detectForVideo(video, ts);
			} catch {
				return [];
			}
			const hands: RawHand[] = [];
			const used = new Set<string>();
			result.landmarks.forEach((lm, i) => {
				if (!lm || lm.length < 21) return;
				const label = result.handedness?.[i]?.[0]?.categoryName || "Hand";
				let id = label;
				if (used.has(id)) id = `${label}-${i}`;
				used.add(id);
				const { span, fist, z } = measure(lm);
				hands.push({ id, x: lm[0].x, y: lm[0].y, z, span, fist });
			});
			return hands;
		},
		close() {
			landmarker.close();
		},
	};
}
