import { FilesetResolver, HandLandmarker, type NormalizedLandmark } from "@mediapipe/tasks-vision";

const WASM_ROOT = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL =
	"https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export type Pose = {
	seen: boolean;
	wristX: number;
	wristY: number;
	tipX: number;
	tipY: number;
};

export type Hands = {
	left: Pose;
	right: Pose;
};

export const EMPTY_POSE: Pose = { seen: false, wristX: 0.5, wristY: 0.8, tipX: 0.5, tipY: 0.7 };

const EMPTY: Hands = { left: EMPTY_POSE, right: EMPTY_POSE };

export type HandCamera = {
	read: (now: number) => Hands;
	stop: () => void;
};

function pose(landmarks: NormalizedLandmark[] | undefined): Pose {
	if (!landmarks || landmarks.length < 21) return EMPTY_POSE;
	const wrist = landmarks[0];
	const tip = landmarks[8];
	if (!wrist || !tip) return EMPTY_POSE;
	return {
		seen: true,
		wristX: 1 - wrist.x,
		wristY: wrist.y,
		tipX: 1 - tip.x,
		tipY: tip.y,
	};
}

async function createLandmarker(
	fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>,
) {
	const shared = {
		runningMode: "VIDEO" as const,
		numHands: 2,
		minHandDetectionConfidence: 0.5,
		minHandPresenceConfidence: 0.5,
		minTrackingConfidence: 0.5,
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

export async function openHands(video: HTMLVideoElement): Promise<HandCamera> {
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: false,
		video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
	});
	video.srcObject = stream;
	video.muted = true;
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
	let last = EMPTY;

	return {
		read(now: number) {
			if (video.readyState < 2) return last;
			const ts = Math.max(lastTs + 1, now);
			try {
				const result = landmarker.detectForVideo(video, ts);
				lastTs = ts;
				const next: Hands = { left: EMPTY_POSE, right: EMPTY_POSE };
				result.landmarks.forEach((landmarks, index) => {
					const name = result.handednesses[index]?.[0]?.categoryName;
					const reading = pose(landmarks);
					if (name === "Left") next.left = reading;
					else if (name === "Right") next.right = reading;
				});
				last = next;
			} catch {
				return last;
			}
			return last;
		},
		stop() {
			landmarker.close();
			for (const track of stream.getTracks()) track.stop();
			video.srcObject = null;
		},
	};
}

export function cameraMessage(error: unknown): string {
	if (
		error instanceof DOMException &&
		(error.name === "NotAllowedError" || error.name === "SecurityError")
	) {
		return "Camera permission is needed to track your hands.";
	}
	if (error instanceof DOMException && error.name === "NotFoundError") {
		return "No camera was found.";
	}
	return "Couldn't start hand tracking.";
}
