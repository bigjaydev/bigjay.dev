import { useEffect, useRef, useState } from "react";
import { HOLSTER_Y, banner, createDuel, hint, holdAmount, step, type Duel } from "./duel";
import {
	EMPTY,
	cameraMessage,
	paintHand,
	startHandCamera,
	type HandCamera,
	type Reading,
} from "./hand";
import { burst, kick, paintScene, themLiftOf, type View } from "./scene";
import { createBooth, type Booth } from "./sound";
import "./quickdraw.css";

type Gate = "closed" | "opening" | "live" | "error";

type Hud = {
	you: number;
	them: number;
	banner: string;
	hint: string;
};

const IDLE_HUD: Hud = {
	you: 0,
	them: 0,
	banner: "",
	hint: "",
};

export default function Quickdraw() {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const videoRef = useRef<HTMLVideoElement>(null);
	const overlayRef = useRef<HTMLCanvasElement>(null);
	const readerRef = useRef<HandCamera | null>(null);
	const duelRef = useRef<Duel>(createDuel());
	const boothRef = useRef<Booth | null>(null);
	const poseRef = useRef(0);
	const lifeRef = useRef(0);
	const heardRef = useRef({ call: 0, you: 0, them: 0, foul: 0, wait: 0 });
	const hudKey = useRef("");

	const [gate, setGate] = useState<Gate>("closed");
	const [error, setError] = useState("");
	const [hud, setHud] = useState<Hud>(IDLE_HUD);

	useEffect(() => {
		const canvas = canvasRef.current;
		const root = rootRef.current;
		if (!canvas || !root) return;
		const fit = () => {
			const rect = root.getBoundingClientRect();
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			canvas.width = Math.max(1, Math.floor(rect.width * dpr));
			canvas.height = Math.max(1, Math.floor(rect.height * dpr));
		};
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(root);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		if (!ctx) return;
		const media = window.matchMedia("(prefers-reduced-motion: reduce)");
		let alive = true;
		let raf = 0;

		const frame = (now: number) => {
			if (!alive) return;
			raf = requestAnimationFrame(frame);
			const reading = readerRef.current?.read(now) ?? EMPTY;
			if (readerRef.current) {
				duelRef.current = step(duelRef.current, reading, now);
				cue(boothRef.current, heardRef.current, duelRef.current, now);
				const next = toHud(duelRef.current, reading);
				const key = `${next.you}|${next.them}|${next.banner}|${next.hint}`;
				if (key !== hudKey.current) {
					hudKey.current = key;
					setHud(next);
				}
			}
			paintScene(ctx, toView(duelRef.current, reading, now, poseRef, media.matches));
			const overlay = overlayRef.current;
			const video = videoRef.current;
			if (overlay && video && video.videoWidth > 0) {
				if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
					overlay.width = video.videoWidth;
					overlay.height = video.videoHeight;
				}
				const octx = overlay.getContext("2d");
				if (octx) paintHand(octx, reading.landmarks, reading.gun);
			}
		};

		raf = requestAnimationFrame(frame);
		return () => {
			alive = false;
			cancelAnimationFrame(raf);
		};
	}, []);

	useEffect(() => {
		return () => {
			lifeRef.current += 1;
			readerRef.current?.stop();
			readerRef.current = null;
			boothRef.current?.close();
			boothRef.current = null;
		};
	}, []);

	const open = () => {
		const video = videoRef.current;
		if (!video || gate === "opening") return;
		const ticket = lifeRef.current + 1;
		lifeRef.current = ticket;
		if (!boothRef.current) boothRef.current = createBooth();
		boothRef.current.unlock();
		setGate("opening");
		setError("");
		void startHandCamera(video)
			.then((reader) => {
				if (lifeRef.current !== ticket) {
					reader.stop();
					return;
				}
				readerRef.current?.stop();
				readerRef.current = reader;
				duelRef.current = createDuel();
				heardRef.current = { call: 0, you: 0, them: 0, foul: 0, wait: 0 };
				hudKey.current = "";
				setHud(IDLE_HUD);
				setGate("live");
			})
			.catch((err: unknown) => {
				if (lifeRef.current !== ticket) return;
				setError(cameraMessage(err));
				setGate("error");
			});
	};

	const reset = () => {
		duelRef.current = createDuel();
		poseRef.current = 0;
		heardRef.current = { call: 0, you: 0, them: 0, foul: 0, wait: 0 };
		hudKey.current = "";
		setHud(IDLE_HUD);
	};

	const live = gate === "live";
	const showCam = gate === "live" || gate === "opening";

	return (
		<div className="qd" ref={rootRef}>
			<canvas ref={canvasRef} className="qd-stage" aria-hidden="true" />
			<div className="qd-score">
				<span>
					Them <strong>{hud.them}</strong>
				</span>
				{live ? (
					<button type="button" className="qd-reset" onClick={reset}>
						Reset
					</button>
				) : (
					<span />
				)}
				<span>
					You <strong>{hud.you}</strong>
				</span>
			</div>
			{live && hud.banner ? (
				<div className="qd-banner">
					<p key={hud.banner}>{hud.banner}</p>
				</div>
			) : null}
			<p className="qd-live" aria-live="polite">
				{live ? `${hud.banner} ${hud.hint}` : error}
			</p>
			{live ? <p className="qd-hint">{hud.hint}</p> : null}
			<div className="qd-cam" data-hidden={showCam ? "false" : "true"}>
				<video ref={videoRef} playsInline muted autoPlay />
				<canvas ref={overlayRef} />
				<i className="qd-line" style={{ top: `${HOLSTER_Y * 100}%` }}>
					<span>Holster</span>
				</i>
			</div>
			{live ? null : (
				<div className="qd-start">
					<button type="button" onClick={open} disabled={gate === "opening"}>
						{gate === "opening" ? "Starting…" : gate === "error" ? "Try again" : "Open camera"}
					</button>
					<p>
						{gate === "error"
							? error
							: "Your hand is the gun. Hold a fist below the line, then on the call lift it and point."}
					</p>
				</div>
			)}
		</div>
	);
}

function toHud(duel: Duel, reading: Reading): Hud {
	return {
		you: duel.you,
		them: duel.them,
		banner: banner(duel),
		hint: hint(duel, reading),
	};
}

function toView(
	duel: Duel,
	reading: Reading,
	now: number,
	pose: { current: number },
	still: boolean,
): View {
	const target = reading.seen ? clamp((0.7 - reading.y) / 0.4, 0, 1) : 0;
	pose.current += (target - pose.current) * (still ? 1 : 0.38);
	if (duel.youAt != null) pose.current = Math.max(pose.current, 0.94);

	const sinceCall = now - duel.callAt;
	const called = duel.phase === "draw" || (duel.phase === "result" && duel.outcome !== "foul");
	const themFlash =
		duel.outcome === "foul" || duel.outcome === "you" || duel.themAt <= 0
			? 0
			: burst(duel.themAt, now);
	const youFlinch =
		duel.outcome === "foul" && duel.youAt != null
			? kick(duel.youAt, now)
			: duel.outcome === "them"
				? kick(duel.themAt, now)
				: 0;
	const themFlinch = duel.outcome === "you" && duel.youAt != null ? kick(duel.youAt, now) : 0;

	return {
		now,
		still,
		waiting: duel.phase === "wait",
		hold: holdAmount(duel, now),
		youLift: pose.current,
		themLift: themLiftOf(duel, now),
		youFlash: burst(duel.youAt, now),
		themFlash,
		youFlinch,
		themFlinch,
		wash: called && sinceCall >= 0 && sinceCall < 170 ? 1 - sinceCall / 170 : 0,
	};
}

type Heard = { call: number; you: number; them: number; foul: number; wait: number };

function cue(booth: Booth | null, heard: Heard, duel: Duel, now: number) {
	if (!booth) return;
	if (duel.phase === "wait" && heard.wait !== duel.callAt) {
		heard.wait = duel.callAt;
		booth.ready();
	}
	if (
		duel.callAt > 0 &&
		now >= duel.callAt &&
		duel.outcome !== "foul" &&
		heard.call !== duel.callAt
	) {
		heard.call = duel.callAt;
		booth.draw();
	}
	if (duel.outcome === "foul" && heard.foul !== duel.resultUntil) {
		heard.foul = duel.resultUntil;
		booth.foul();
	}
	if (duel.youAt != null && heard.you !== duel.youAt) {
		heard.you = duel.youAt;
		booth.shot(0.4);
	}
	if (
		duel.themAt > 0 &&
		now >= duel.themAt &&
		duel.outcome !== "foul" &&
		duel.outcome !== "you" &&
		heard.them !== duel.themAt
	) {
		heard.them = duel.themAt;
		booth.shot(-0.4);
	}
}

function clamp(n: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, n));
}
