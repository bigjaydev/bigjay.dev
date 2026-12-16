import { useEffect, useRef, useState, type FormEvent } from "react";
import { chartFrom, type Chart } from "./beats";
import { cameraMessage, EMPTY_POSE, openHands, type HandCamera } from "./hands";
import { LEAD, mountStage, type FrameStats, type Stage } from "./stage";
import { loadTrack, type Track } from "./track";
import "./sabre.css";

type Phase = "ask" | "load" | "ready" | "play" | "done";

type Loaded = {
	track: Track;
	chart: Chart;
};

function clock(seconds: number) {
	const safe = Math.max(0, Math.round(seconds));
	return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export default function Sabre() {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const videoRef = useRef<HTMLVideoElement>(null);
	const stageRef = useRef<Stage | null>(null);
	const audioRef = useRef<AudioContext | null>(null);
	const loadedRef = useRef<Loaded | null>(null);
	const handsRef = useRef<HandCamera | null>(null);
	const sourceRef = useRef<AudioBufferSourceNode | null>(null);
	const modeRef = useRef<"idle" | "play">("idle");
	const clockRef = useRef<{ start: number; duration: number } | null>(null);
	const abortRef = useRef<AbortController | null>(null);
	const tokenRef = useRef(0);
	const scoreRef = useRef<HTMLSpanElement>(null);
	const comboRef = useRef<HTMLSpanElement>(null);
	const progressRef = useRef<HTMLSpanElement>(null);
	const bannerRef = useRef<HTMLParagraphElement>(null);
	const finishRef = useRef<(stats: FrameStats) => void>(() => {});
	const bannerUntil = useRef(0);
	const armingRef = useRef(false);

	const [phase, setPhase] = useState<Phase>("ask");
	const [url, setUrl] = useState("");
	const [status, setStatus] = useState("");
	const [error, setError] = useState("");
	const [song, setSong] = useState<{
		title: string;
		author: string;
		thumb: string;
		bpm: number;
		notes: number;
		duration: number;
	} | null>(null);
	const [result, setResult] = useState<FrameStats | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		const root = rootRef.current;
		if (!canvas || !root) return;
		const stage = mountStage(canvas);
		stageRef.current = stage;
		const observer = new ResizeObserver(() => stage.resize());
		observer.observe(root);
		stage.resize();
		let frame = 0;
		let then = performance.now();
		const loop = (now: number) => {
			const dt = (now - then) / 1000;
			then = now;
			if (modeRef.current === "play" && clockRef.current && audioRef.current) {
				const hands = handsRef.current?.read(now) ?? { left: EMPTY_POSE, right: EMPTY_POSE };
				const audioTime = audioRef.current.currentTime - clockRef.current.start;
				const stats = stage.update(
					audioTime,
					hands.left,
					hands.right,
					dt,
					clockRef.current.duration,
				);
				if (scoreRef.current) scoreRef.current.textContent = stats.score.toLocaleString();
				if (comboRef.current)
					comboRef.current.textContent = stats.combo > 0 ? `${stats.combo}` : "";
				if (progressRef.current) {
					const ratio = clockRef.current.duration
						? Math.min(1, Math.max(0, audioTime / clockRef.current.duration))
						: 0;
					progressRef.current.style.transform = `scaleX(${ratio})`;
				}
				if (bannerRef.current) {
					if (stats.event) {
						bannerRef.current.textContent = stats.event === "cut" ? "Cut" : "Miss";
						bannerRef.current.dataset.kind = stats.event;
						bannerUntil.current = now + 420;
					} else if (now > bannerUntil.current && bannerRef.current.textContent) {
						bannerRef.current.textContent = "";
					}
				}
				if (stats.finished) finishRef.current(stats);
			} else {
				stage.idle();
			}
			frame = requestAnimationFrame(loop);
		};
		frame = requestAnimationFrame(loop);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			stage.dispose();
			stageRef.current = null;
		};
	}, []);

	useEffect(() => {
		return () => {
			tokenRef.current += 1;
			modeRef.current = "idle";
			abortRef.current?.abort();
			handsRef.current?.stop();
			try {
				sourceRef.current?.stop();
			} catch {
				/* already stopped */
			}
			void audioRef.current?.close();
		};
	}, []);

	function context() {
		if (!audioRef.current) audioRef.current = new AudioContext();
		return audioRef.current;
	}

	function silence() {
		try {
			sourceRef.current?.stop();
		} catch {
			/* already stopped */
		}
		sourceRef.current = null;
	}

	function finish(stats: FrameStats) {
		if (modeRef.current !== "play") return;
		modeRef.current = "idle";
		clockRef.current = null;
		silence();
		handsRef.current?.stop();
		handsRef.current = null;
		setResult(stats);
		setPhase("done");
	}
	finishRef.current = finish;

	async function load(event: FormEvent) {
		event.preventDefault();
		const ctx = context();
		void ctx.resume();
		abortRef.current?.abort();
		const controller = new AbortController();
		abortRef.current = controller;
		setPhase("load");
		setError("");
		setStatus("Finding a stream…");
		try {
			const track = await loadTrack(url, ctx, setStatus, controller.signal);
			if (controller.signal.aborted) return;
			setStatus("Reading the beat…");
			const chart = await chartFrom(track.buffer, setStatus);
			if (controller.signal.aborted) return;
			loadedRef.current = { track, chart };
			setSong({
				title: track.title,
				author: track.author,
				thumb: track.thumb,
				bpm: chart.bpm,
				notes: chart.notes.length,
				duration: track.buffer.duration,
			});
			setStatus("");
			setPhase("ready");
		} catch (caught) {
			if (controller.signal.aborted) return;
			setStatus("");
			setError(caught instanceof Error ? caught.message : "Couldn't open that video.");
			setPhase("ask");
		}
	}

	async function start() {
		const loaded = loadedRef.current;
		const video = videoRef.current;
		const stage = stageRef.current;
		const ctx = audioRef.current;
		if (!loaded || !video || !stage || !ctx || armingRef.current) return;
		armingRef.current = true;
		void ctx.resume();
		const token = ++tokenRef.current;
		setError("");
		setStatus("Opening the camera…");
		setPhase("ready");
		try {
			const hands = await openHands(video);
			if (token !== tokenRef.current) {
				hands.stop();
				return;
			}
			handsRef.current = hands;
			await ctx.resume();
			stage.begin(loaded.chart);
			silence();
			const source = ctx.createBufferSource();
			source.buffer = loaded.track.buffer;
			source.connect(ctx.destination);
			const startAt = ctx.currentTime + LEAD;
			source.start(startAt);
			sourceRef.current = source;
			clockRef.current = { start: startAt, duration: loaded.track.buffer.duration };
			if (scoreRef.current) scoreRef.current.textContent = "0";
			if (comboRef.current) comboRef.current.textContent = "";
			if (bannerRef.current) bannerRef.current.textContent = "";
			if (progressRef.current) progressRef.current.style.transform = "scaleX(0)";
			modeRef.current = "play";
			setStatus("");
			setPhase("play");
		} catch (caught) {
			if (token !== tokenRef.current) return;
			handsRef.current?.stop();
			handsRef.current = null;
			setStatus("");
			setError(cameraMessage(caught));
			setPhase("ready");
		} finally {
			armingRef.current = false;
		}
	}

	function stop() {
		const stage = stageRef.current;
		if (!stage || modeRef.current !== "play") return;
		finish(stage.stop());
	}

	const accuracy =
		result && result.hits + result.misses > 0
			? Math.round((100 * result.hits) / (result.hits + result.misses))
			: 0;

	return (
		<div className="sabre" ref={rootRef}>
			<canvas ref={canvasRef} className="sabre-canvas" />
			<video
				ref={videoRef}
				className={phase === "play" ? "sabre-cam" : "sabre-cam is-hidden"}
				playsInline
				muted
				disablePictureInPicture
			/>
			<div className={phase === "play" ? "sabre-hud" : "sabre-hud is-hidden"}>
				<div>
					<p className="sabre-kicker">Score</p>
					<span className="sabre-score" ref={scoreRef}>
						0
					</span>
				</div>
				<p className="sabre-banner" ref={bannerRef} />
				<div className="sabre-hud-side">
					<span className="sabre-combo" ref={comboRef} />
					<button type="button" className="sabre-stop" onClick={stop}>
						Stop
					</button>
				</div>
			</div>
			<div className={phase === "play" ? "sabre-progress" : "sabre-progress is-hidden"}>
				<span ref={progressRef} />
			</div>

			{phase !== "play" && (
				<div className="sabre-panel">
					<div className="sabre-card">
						<p className="sabre-kicker">Sabre</p>
						{phase === "done" && result ? (
							<>
								<h1>Clear</h1>
								<p className="sabre-stat">
									{result.score.toLocaleString()} · {accuracy}% cut
								</p>
								<p className="sabre-note">
									{result.hits} hits, {result.misses} misses
									{song ? ` · ${song.bpm} BPM` : ""}
								</p>
								<div className="sabre-actions">
									<button type="button" className="sabre-go" onClick={() => void start()}>
										Replay
									</button>
									<button
										type="button"
										className="sabre-ghost"
										onClick={() => {
											setError("");
											setPhase("ask");
										}}
									>
										Another song
									</button>
								</div>
							</>
						) : phase === "ready" && song ? (
							<>
								<div className="sabre-song">
									{song.thumb ? <img src={song.thumb} alt="" /> : null}
									<div>
										<h1>{song.title}</h1>
										<p className="sabre-note">
											{song.author ? `${song.author} · ` : ""}
											{song.bpm} BPM · {song.notes} blocks · {clock(song.duration)}
										</p>
									</div>
								</div>
								<p className="sabre-note">
									Left hand cuts red, right hand cuts blue. Swing through the arrow.
								</p>
								{status ? <p className="sabre-note">{status}</p> : null}
								{error ? (
									<p className="sabre-error" role="alert">
										{error}
									</p>
								) : null}
								<div className="sabre-actions">
									<button
										type="button"
										className="sabre-go"
										onClick={() => void start()}
										disabled={Boolean(status)}
									>
										{status ? "Opening" : "Start"}
									</button>
									<button
										type="button"
										className="sabre-ghost"
										onClick={() => {
											setError("");
											setPhase("ask");
										}}
									>
										Back
									</button>
								</div>
							</>
						) : (
							<>
								<h1>Slice the song</h1>
								<p className="sabre-note">
									Paste a YouTube link. The beat becomes the blocks, and both hands are the blades.
								</p>
								<form className="sabre-form" onSubmit={(event) => void load(event)}>
									<label className="sabre-sr" htmlFor="sabre-url">
										YouTube URL
									</label>
									<input
										id="sabre-url"
										className="sabre-url"
										value={url}
										onChange={(event) => setUrl(event.target.value)}
										placeholder="https://www.youtube.com/watch?v="
										autoComplete="off"
										spellCheck={false}
										disabled={phase === "load"}
									/>
									<button
										type="submit"
										className="sabre-go"
										disabled={phase === "load" || !url.trim()}
									>
										{phase === "load" ? "Working" : "Load"}
									</button>
								</form>
								{status ? <p className="sabre-note">{status}</p> : null}
								{error ? (
									<p className="sabre-error" role="alert">
										{error}
									</p>
								) : null}
							</>
						)}
					</div>
				</div>
			)}
		</div>
	);
}
