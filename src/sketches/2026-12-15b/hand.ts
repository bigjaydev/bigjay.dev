import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL =
	"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export type Reading = {
	seen: boolean;
	/** Mirrored so the preview matches a selfie camera. */
	x: number;
	y: number;
	gun: boolean;
	landmarks: NormalizedLandmark[] | null;
};

export const EMPTY: Reading = {
	seen: false,
	x: 0.5,
	y: 0.9,
	gun: false,
	landmarks: null,
};

export type HandCamera = {
	read: (now: number) => Reading;
	stop: () => void;
};

function dist(a: NormalizedLandmark, b: NormalizedLandmark): number {
	return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/** 1 when the finger is straight, near 0 when it is folded into the palm. */
function stretch(
	lm: NormalizedLandmark[],
	tip: number,
	dip: number,
	pip: number,
	mcp: number,
): number {
	const reach = dist(lm[tip]!, lm[mcp]!);
	const bone = dist(lm[mcp]!, lm[pip]!) + dist(lm[pip]!, lm[dip]!) + dist(lm[dip]!, lm[tip]!);
	if (bone < 1e-4) return 0;
	return reach / bone;
}

/** Index out, the other three fingers curled. Scale-independent. */
export function isGun(lm: NormalizedLandmark[]): boolean {
	if (lm.length < 21) return false;
	const index = stretch(lm, 8, 7, 6, 5);
	const middle = stretch(lm, 12, 11, 10, 9);
	const ring = stretch(lm, 16, 15, 14, 13);
	const pinky = stretch(lm, 20, 19, 18, 17);
	return index > 0.72 && middle < 0.68 && ring < 0.72 && pinky < 0.76 && index > middle + 0.14;
}

function toReading(landmarks: NormalizedLandmark[] | undefined): Reading {
	if (!landmarks || landmarks.length < 21) return EMPTY;
	const wrist = landmarks[0]!;
	return {
		seen: true,
		x: 1 - wrist.x,
		y: wrist.y,
		gun: isGun(landmarks),
		landmarks,
	};
}

async function createLandmarker(
	fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
) {
	const shared = {
		runningMode: "VIDEO" as const,
		numHands: 1,
		minHandDetectionConfidence: 0.45,
		minHandPresenceConfidence: 0.45,
		minTrackingConfidence: 0.45,
	};
	try {
		return await HandLandmarker.createFromOptions(fileset, {
			...shared,
			baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
		});
	} catch {
		return await HandLandmarker.createFromOptions(fileset, {
			...shared,
			baseOptions: { modelAssetPath: MODEL, delegate: "CPU" },
		});
	}
}

export async function startHandCamera(video: HTMLVideoElement): Promise<HandCamera> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: false,
		video: {
			facingMode: "user",
			width: { ideal: 640 },
			height: { ideal: 480 },
		},
	});
	video.srcObject = stream;
	try {
		await video.play();
	} catch (error) {
		for (const track of stream.getTracks()) track.stop();
		video.srcObject = null;
		throw error;
	}

	let landmarker: HandLandmarker;
	try {
		const fileset = await FilesetResolver.forVisionTasks(WASM_ROOT);
		landmarker = await createLandmarker(fileset);
	} catch (error) {
		for (const track of stream.getTracks()) track.stop();
		video.srcObject = null;
		throw error;
	}

	let lastTs = -1;
	let cache = EMPTY;

	return {
		read(now: number): Reading {
			if (video.readyState < 2 || video.videoWidth === 0) return cache;
			const ts = Math.round(now);
			if (ts <= lastTs) return cache;
			lastTs = ts;
			try {
				const result = landmarker.detectForVideo(video, ts);
				cache = toReading(result.landmarks[0]);
			} catch {
				return cache;
			}
			return cache;
		},
		stop() {
			landmarker.close();
			for (const track of stream.getTracks()) track.stop();
			video.srcObject = null;
		},
	};
}

export function paintHand(
	ctx: CanvasRenderingContext2D,
	landmarks: NormalizedLandmark[] | null,
	gun: boolean,
) {
	const { width, height } = ctx.canvas;
	ctx.clearRect(0, 0, width, height);
	if (!landmarks) return;
	const color = gun ? "#e6d7b0" : "#f7f3ea";
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = Math.max(2, width * 0.008);
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	for (const bone of HandLandmarker.HAND_CONNECTIONS) {
		const a = landmarks[bone.start];
		const b = landmarks[bone.end];
		if (!a || !b) continue;
		ctx.beginPath();
		ctx.moveTo(a.x * width, a.y * height);
		ctx.lineTo(b.x * width, b.y * height);
		ctx.stroke();
	}
	const dot = Math.max(2.5, width * 0.012);
	for (const point of landmarks) {
		ctx.beginPath();
		ctx.arc(point.x * width, point.y * height, dot, 0, Math.PI * 2);
		ctx.fill();
	}
}

export function cameraMessage(error: unknown): string {
	if (error instanceof DOMException && error.name === "NotAllowedError") {
		return "Camera permission was blocked. Allow it, then try again.";
	}
	if (error instanceof DOMException && error.name === "NotFoundError") {
		return "No camera was found on this machine.";
	}
	if (error instanceof DOMException && error.name === "NotReadableError") {
		return "The camera is in use by another app.";
	}
	return "The camera or the hand model didn't start.";
}
