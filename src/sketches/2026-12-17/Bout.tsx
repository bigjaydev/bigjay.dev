import { useEffect, useRef, useState } from "react";
import "./bout.css";
import { drawFrame } from "./draw";
import { createSim, resetSim, step, type HandRead, type Sim, type Winner } from "./fight";
import { openHands, type HandTracker, type RawHand } from "./hands";
import { coverBox, mirrorPoint, ringOf } from "./ring";
import { createBooth, type Booth } from "./sound";

type Screen = "gate" | "loading" | "live" | "error";

function gloveRadius(span: number, coverW: number, headR: number) {
	return Math.min(headR * 1.2, Math.max(headR * 0.42, span * coverW * 0.7));
}

export default function Bout() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const trackerRef = useRef<HandTracker | null>(null);
	const boothRef = useRef<Booth | null>(null);
	const simRef = useRef<Sim | null>(null);
	const trailsRef = useRef<Map<string, { x: number; y: number }[]>>(new Map());
	const winnerRef = useRef<Winner | null>(null);
	const aliveRef = useRef(true);
	const [screen, setScreen] = useState<Screen>("gate");
	const [error, setError] = useState("");
	const [winner, setWinner] = useState<Winner | null>(null);

	useEffect(() => {
		aliveRef.current = true;
		return () => {
			aliveRef.current = false;
			streamRef.current?.getTracks().forEach((track) => track.stop());
			trackerRef.current?.close();
			boothRef.current?.close();
			streamRef.current = null;
			trackerRef.current = null;
			boothRef.current = null;
		};
	}, []);

	useEffect(() => {
		if (screen !== "live") return;
		const canvas = canvasRef.current;
		const video = videoRef.current;
		const tracker = trackerRef.current;
		const sim = simRef.current;
		const booth = boothRef.current;
		if (!canvas || !video || !tracker || !sim || !booth) return;

		const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		let raf = 0;
		let stopped = false;
		let last = performance.now();

		const loop = (now: number) => {
			if (stopped) return;
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const cssW = canvas.clientWidth;
			const cssH = canvas.clientHeight;
			if (cssW < 2 || cssH < 2) {
				raf = requestAnimationFrame(loop);
				return;
			}
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			const w = Math.round(cssW * dpr);
			const h = Math.round(cssH * dpr);
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
			}
			const ctx = canvas.getContext("2d");
			if (!ctx) {
				raf = requestAnimationFrame(loop);
				return;
			}

			let raw: RawHand[] = [];
			try {
				raw = tracker.read(video, now);
			} catch {
				raw = [];
			}
			const ring = ringOf(w, h);
			const cover = coverBox(video.videoWidth, video.videoHeight, w, h);
			const hands: HandRead[] = raw.map((hand) => {
				const point = mirrorPoint(hand.x, hand.y, cover);
				return {
					id: hand.id,
					x: point.x,
					y: point.y,
					yNorm: hand.y,
					span: hand.span,
					fist: hand.fist,
					z: hand.z,
					radius: gloveRadius(hand.span, cover.dw, ring.head.r),
				};
			});

			const trails = trailsRef.current;
			const seen = new Set(hands.map((hand) => hand.id));
			for (const id of trails.keys()) {
				if (!seen.has(id)) trails.delete(id);
			}
			for (const hand of hands) {
				const trail = trails.get(hand.id) ?? [];
				trail.push({ x: hand.x, y: hand.y });
				while (trail.length > 8) trail.shift();
				trails.set(hand.id, trail);
			}

			for (const cue of step(sim, hands, dt, ring)) booth.play(cue.kind, cue.power);
			drawFrame(ctx, sim, ring, hands, trails, calm);

			if (sim.winner && winnerRef.current !== sim.winner) {
				winnerRef.current = sim.winner;
				setWinner(sim.winner);
			}
			raf = requestAnimationFrame(loop);
		};

		raf = requestAnimationFrame(loop);
		return () => {
			stopped = true;
			cancelAnimationFrame(raf);
		};
	}, [screen]);

	async function laceUp() {
		if (screen === "loading") return;
		setError("");
		setScreen("loading");
		const booth = createBooth();
		void booth.resume();
		boothRef.current = booth;
		const streamPromise = navigator.mediaDevices.getUserMedia({
			audio: false,
			video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
		});
		const handsPromise = openHands();
		try {
			const stream = await streamPromise;
			streamRef.current = stream;
			if (!aliveRef.current) {
				stream.getTracks().forEach((track) => track.stop());
				handsPromise.then((tracker) => tracker.close()).catch(() => {});
				return;
			}
			const video = videoRef.current;
			if (video) {
				video.srcObject = stream;
				await video.play();
			}
			const tracker = await handsPromise;
			trackerRef.current = tracker;
			if (!aliveRef.current) {
				stream.getTracks().forEach((track) => track.stop());
				tracker.close();
				return;
			}
			simRef.current = createSim();
			trailsRef.current.clear();
			winnerRef.current = null;
			setWinner(null);
			booth.play("bell");
			setScreen("live");
		} catch (err) {
			streamPromise
				.then((stream) => stream.getTracks().forEach((track) => track.stop()))
				.catch(() => {});
			handsPromise.then((tracker) => tracker.close()).catch(() => {});
			streamRef.current = null;
			trackerRef.current = null;
			booth.close();
			boothRef.current = null;
			if (!aliveRef.current) return;
			setError(err instanceof Error ? err.message : "Camera unavailable");
			setScreen("error");
		}
	}

	function rematch() {
		const sim = simRef.current;
		if (!sim) return;
		resetSim(sim);
		trailsRef.current.clear();
		winnerRef.current = null;
		setWinner(null);
		boothRef.current?.play("bell");
	}

	const verdict =
		winner === "you"
			? "You win"
			: winner === "them"
				? "You are down"
				: winner === "draw"
					? "Draw"
					: "";

	return (
		<section className="bout" aria-label="Bout, a camera boxing game">
			<video ref={videoRef} className="bout-video" playsInline muted autoPlay aria-hidden="true" />
			<canvas ref={canvasRef} className="bout-canvas" aria-hidden="true" />
			<p className="bout-status" role="status">
				{verdict}
			</p>

			{screen !== "live" ? (
				<div className="bout-gate">
					<p className="bout-kicker">One round, two fists</p>
					<h2 className="bout-title">Bout</h2>
					<p className="bout-copy">
						Punch the screen with a closed fist. When a side lights up, get that hand up before the
						glove arrives.
					</p>
					{screen === "error" ? <p className="bout-error">{error}</p> : null}
					<button
						type="button"
						className="bout-btn"
						onClick={laceUp}
						disabled={screen === "loading"}
					>
						{screen === "loading"
							? "Wrapping hands…"
							: screen === "error"
								? "Try again"
								: "Lace up"}
					</button>
				</div>
			) : null}

			{winner ? (
				<div className="bout-end">
					<button type="button" className="bout-btn" onClick={rematch}>
						Rematch
					</button>
				</div>
			) : null}
		</section>
	);
}
