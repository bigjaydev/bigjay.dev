import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import "./gyre.css";
import {
	DETAILS,
	FORMULA_INDEX,
	FORMULAS,
	ITER_RANGE,
	LOOKS,
	PALETTES,
	SCENE,
	type FormulaId,
	type Look,
	type Params,
	fromSeed,
	lookFor,
	preset,
	statusLine,
} from "./model";
import { FRAG, VERT } from "./shader";

const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2.8;
const PITCH_MIN = -1.05;
const PITCH_MAX = 1.05;

type View = {
	yaw: number;
	pitch: number;
	zoom: number;
	spin: boolean;
};

function prefersStill() {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function openingParams(): Params {
	const params = preset("bulb");
	if (prefersStill()) params.spin = false;
	return params;
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

export default function Gyre() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [params, setParams] = useState<Params>(openingParams);
	const [seedText, setSeedText] = useState("");
	const [fault, setFault] = useState<string | null>(null);

	const paramsRef = useRef(params);
	const opening = lookFor("bulb");
	const viewRef = useRef<View>({
		yaw: opening.yaw,
		pitch: opening.pitch,
		zoom: params.zoom,
		spin: params.spin,
	});
	const hotRef = useRef(0);
	const memoryRef = useRef<Record<FormulaId, Params>>({
		bulb: preset("bulb"),
		box: preset("box"),
		julia: preset("julia"),
		sponge: preset("sponge"),
	});

	function commit(next: Params, view?: Partial<Pick<View, "yaw" | "pitch">>) {
		const copy = { ...next };
		paramsRef.current = copy;
		viewRef.current.zoom = copy.zoom;
		viewRef.current.spin = copy.spin;
		if (view?.yaw !== undefined) viewRef.current.yaw = view.yaw;
		if (view?.pitch !== undefined) viewRef.current.pitch = view.pitch;
		memoryRef.current[copy.formula] = { ...copy };
		hotRef.current = performance.now() + 280;
		setParams(copy);
	}

	function patch(partial: Partial<Params>) {
		commit({ ...paramsRef.current, ...partial });
	}

	function selectFormula(formula: FormulaId) {
		if (formula === paramsRef.current.formula) return;
		memoryRef.current[paramsRef.current.formula] = { ...paramsRef.current };
		const remembered = memoryRef.current[formula];
		commit({
			...remembered,
			zoom: paramsRef.current.zoom,
			spin: paramsRef.current.spin,
			detail: paramsRef.current.detail,
			palette: paramsRef.current.palette,
		});
	}

	function applyLook(look: Look) {
		commit(
			{
				...look.params,
				spin: paramsRef.current.spin,
				detail: paramsRef.current.detail,
			},
			{ yaw: look.yaw, pitch: look.pitch },
		);
	}

	function applyGenerated(seed: number) {
		const made = fromSeed(seed);
		commit(
			{
				...made.params,
				spin: paramsRef.current.spin,
				detail: paramsRef.current.detail,
			},
			{ yaw: made.yaw, pitch: made.pitch },
		);
	}

	function generate() {
		const seed = 1000 + Math.floor(Math.random() * 9000);
		setSeedText(String(seed));
		applyGenerated(seed);
	}

	function applySeedText() {
		if (!seedText) return;
		const seed = Number(seedText);
		if (!Number.isFinite(seed)) return;
		applyGenerated(Math.floor(seed));
	}

	function resetView() {
		const look = lookFor(paramsRef.current.formula);
		commit({ ...paramsRef.current, zoom: look.params.zoom }, { yaw: look.yaw, pitch: look.pitch });
	}

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;

		const renderer = new THREE.WebGLRenderer({
			canvas,
			antialias: false,
			alpha: false,
			depth: false,
			stencil: false,
			powerPreference: "high-performance",
		});
		if (!renderer.capabilities.isWebGL2) {
			setFault("This sketch needs WebGL2.");
			renderer.dispose();
			return;
		}
		renderer.setClearColor(0x101a1b, 1);
		renderer.debug.checkShaderErrors = true;
		renderer.debug.onShaderError = (gl, _program, vertexShader, fragmentShader) => {
			const log = `${gl.getShaderInfoLog(vertexShader) ?? ""}\n${gl.getShaderInfoLog(fragmentShader) ?? ""}`;
			console.error(log);
			setFault("The fractal shader failed to compile.");
		};

		const uniforms = {
			uResolution: { value: new THREE.Vector2(1, 1) },
			uCamPos: { value: new THREE.Vector3(0, 0, 3) },
			uCamTarget: { value: new THREE.Vector3(0, 0, 0) },
			uFormula: { value: 0 },
			uShape: { value: new THREE.Vector4(8, 7, -1.7, 1) },
			uGap: { value: 1 },
			uJulia: { value: new THREE.Vector4(-0.16, 0.68, 0.18, 0.12) },
			uPalette: { value: 1 },
			uSteps: { value: 72 },
			uBound: { value: 1.6 },
			uRelax: { value: 0.7 },
			uFast: { value: 0 },
		};

		const material = new THREE.ShaderMaterial({
			vertexShader: VERT,
			fragmentShader: FRAG,
			uniforms,
			depthTest: false,
			depthWrite: false,
			precision: "highp",
		});
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
		mesh.frustumCulled = false;
		const scene = new THREE.Scene();
		scene.add(mesh);
		const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

		let dragging = false;
		let quality = 0.86;
		let appliedScale = -1;
		let compiled = false;
		let lastResize = 0;
		let last = performance.now();

		const applySize = (scale: number) => {
			const width = canvas.clientWidth;
			const height = canvas.clientHeight;
			const ratio = Math.min(window.devicePixelRatio || 1, 1.5) * scale;
			const bufferW = Math.max(2, Math.floor(width * ratio));
			const bufferH = Math.max(2, Math.floor(height * ratio));
			if (
				bufferW === canvas.width &&
				bufferH === canvas.height &&
				Math.abs(scale - appliedScale) < 0.02
			) {
				return;
			}
			appliedScale = scale;
			renderer.setPixelRatio(1);
			renderer.setSize(bufferW, bufferH, false);
			uniforms.uResolution.value.set(bufferW, bufferH);
			lastResize = performance.now();
		};

		const resize = () => {
			const detail = DETAILS[paramsRef.current.detail] ?? DETAILS[1]!;
			const hot = performance.now() < hotRef.current || dragging;
			applySize(detail.scale * quality * (hot ? 0.62 : 1));
		};

		const onPointerDown = (event: PointerEvent) => {
			if (event.button !== 0) return;
			dragging = true;
			hotRef.current = performance.now() + 120;
			canvas.classList.add("is-grabbing");
			if (event.isTrusted) {
				try {
					canvas.setPointerCapture(event.pointerId);
				} catch {
					// Some pointers cannot be captured. Drag still tracks move events.
				}
			}
		};
		const onPointerMove = (event: PointerEvent) => {
			if (!dragging) return;
			viewRef.current.yaw -= event.movementX * 0.005;
			viewRef.current.pitch = clamp(
				viewRef.current.pitch + event.movementY * 0.005,
				PITCH_MIN,
				PITCH_MAX,
			);
			hotRef.current = performance.now() + 160;
		};
		const endDrag = (event: PointerEvent) => {
			if (!dragging) return;
			dragging = false;
			hotRef.current = performance.now() + 220;
			canvas.classList.remove("is-grabbing");
			if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
		};
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			const dy = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
			const zoom = clamp(viewRef.current.zoom * Math.exp(-dy * 0.00115), ZOOM_MIN, ZOOM_MAX);
			commit({ ...paramsRef.current, zoom });
		};
		const onDoubleClick = () => {
			const look = lookFor(paramsRef.current.formula);
			commit(
				{ ...paramsRef.current, zoom: look.params.zoom },
				{ yaw: look.yaw, pitch: look.pitch },
			);
		};

		canvas.addEventListener("pointerdown", onPointerDown);
		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerup", endDrag);
		canvas.addEventListener("pointercancel", endDrag);
		canvas.addEventListener("wheel", onWheel, { passive: false });
		canvas.addEventListener("dblclick", onDoubleClick);
		const observer = new ResizeObserver(resize);
		observer.observe(canvas.parentElement ?? canvas);
		resize();

		renderer.setAnimationLoop(() => {
			if (document.hidden) return;
			const now = performance.now();
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			const detail = DETAILS[paramsRef.current.detail] ?? DETAILS[1]!;
			const hot = now < hotRef.current || dragging;
			const view = viewRef.current;
			const current = paramsRef.current;
			if (view.spin && !dragging) view.yaw += dt * 0.18;
			view.pitch = clamp(view.pitch, PITCH_MIN, PITCH_MAX);

			const sceneFit = SCENE[current.formula];
			const dist = sceneFit.dist / view.zoom;
			const cp = Math.cos(view.pitch);
			uniforms.uCamPos.value.set(
				Math.sin(view.yaw) * cp * dist,
				Math.sin(view.pitch) * dist,
				Math.cos(view.yaw) * cp * dist,
			);
			uniforms.uCamTarget.value.set(0, 0, 0);
			uniforms.uFormula.value = FORMULA_INDEX[current.formula];
			uniforms.uShape.value.set(current.power, current.iterations, current.scale, current.fold);
			uniforms.uGap.value = current.gap;
			uniforms.uJulia.value.set(current.juliaX, current.juliaY, current.juliaZ, current.juliaW);
			uniforms.uPalette.value = current.palette;
			uniforms.uBound.value = sceneFit.bound;
			uniforms.uRelax.value = sceneFit.relax;

			const stepScale = current.formula === "box" ? 1.25 : 1;
			uniforms.uSteps.value = Math.min(
				96,
				Math.max(28, Math.round(detail.steps * stepScale * (hot ? 0.55 : 1))),
			);
			uniforms.uFast.value = hot ? 1 : 0;
			applySize(detail.scale * quality * (hot ? 0.62 : 1));

			const started = performance.now();
			renderer.render(scene, camera);
			const frameMs = performance.now() - started;
			if (!compiled) {
				compiled = true;
				return;
			}
			if (now - lastResize < 180) return;
			if (frameMs > 38) quality = Math.max(0.42, quality * 0.86);
			else if (frameMs < 15 && quality < 1) quality = Math.min(1, quality * 1.05);
		});

		return () => {
			renderer.setAnimationLoop(null);
			observer.disconnect();
			canvas.removeEventListener("pointerdown", onPointerDown);
			canvas.removeEventListener("pointermove", onPointerMove);
			canvas.removeEventListener("pointerup", endDrag);
			canvas.removeEventListener("pointercancel", endDrag);
			canvas.removeEventListener("wheel", onWheel);
			canvas.removeEventListener("dblclick", onDoubleClick);
			mesh.geometry.dispose();
			material.dispose();
			renderer.dispose();
		};
	}, []);

	const formula = FORMULAS.find((item) => item.id === params.formula) ?? FORMULAS[0]!;
	const [iterMin, iterMax] = ITER_RANGE[params.formula];

	return (
		<div className="gyre">
			<div className="gyre-stage">
				<canvas ref={canvasRef} aria-label="3D fractal. Drag to orbit, scroll to zoom." />
				{fault ? <p className="gyre-fault">{fault}</p> : null}
				<p className="gyre-hint">Drag to orbit · Scroll to zoom</p>
			</div>
			<aside className="gyre-panel paper-grain" aria-label="Fractal controls">
				<section className="gyre-section">
					<p className="gyre-kicker">Looks</p>
					<div className="gyre-grid" role="group" aria-label="Looks">
						{LOOKS.map((look) => (
							<button
								key={look.id}
								type="button"
								className="gyre-btn"
								onClick={() => applyLook(look)}
							>
								{look.label}
							</button>
						))}
					</div>
					<div className="gyre-row">
						<button type="button" className="gyre-btn gyre-btn--solid" onClick={generate}>
							Generate
						</button>
						<input
							className="gyre-seed"
							value={seedText}
							placeholder="Seed"
							inputMode="numeric"
							aria-label="Seed"
							onChange={(event) =>
								setSeedText(event.target.value.replace(/[^\d]/g, "").slice(0, 6))
							}
							onBlur={applySeedText}
							onKeyDown={(event) => {
								if (event.key === "Enter") event.currentTarget.blur();
							}}
						/>
					</div>
				</section>

				<section className="gyre-section">
					<p className="gyre-kicker">Formula</p>
					<div className="gyre-seg gyre-seg-4" role="radiogroup" aria-label="Formula">
						{FORMULAS.map((item) => (
							<button
								key={item.id}
								type="button"
								role="radio"
								aria-checked={params.formula === item.id}
								className={params.formula === item.id ? "gyre-btn is-on" : "gyre-btn"}
								onClick={() => selectFormula(item.id)}
							>
								{item.label}
							</button>
						))}
					</div>
					<p className="gyre-note">{formula.blurb}</p>
					{params.formula === "bulb" ? (
						<Slider
							label="Power"
							min={2}
							max={12}
							step={0.1}
							value={params.power}
							display={params.power.toFixed(1)}
							onChange={(value) => patch({ power: value })}
						/>
					) : null}
					{params.formula === "box" ? (
						<>
							<Slider
								label="Scale"
								min={-2.6}
								max={-1.2}
								step={0.01}
								value={params.scale}
								display={params.scale.toFixed(2)}
								onChange={(value) => patch({ scale: value })}
							/>
							<Slider
								label="Fold"
								min={0.6}
								max={1.4}
								step={0.01}
								value={params.fold}
								display={params.fold.toFixed(2)}
								onChange={(value) => patch({ fold: value })}
							/>
						</>
					) : null}
					{params.formula === "julia" ? (
						<>
							<Slider
								label="X"
								min={-1}
								max={1}
								step={0.01}
								value={params.juliaX}
								display={params.juliaX.toFixed(2)}
								onChange={(value) => patch({ juliaX: value })}
							/>
							<Slider
								label="Y"
								min={-1}
								max={1}
								step={0.01}
								value={params.juliaY}
								display={params.juliaY.toFixed(2)}
								onChange={(value) => patch({ juliaY: value })}
							/>
							<Slider
								label="Z"
								min={-1}
								max={1}
								step={0.01}
								value={params.juliaZ}
								display={params.juliaZ.toFixed(2)}
								onChange={(value) => patch({ juliaZ: value })}
							/>
							<Slider
								label="W"
								min={-1}
								max={1}
								step={0.01}
								value={params.juliaW}
								display={params.juliaW.toFixed(2)}
								onChange={(value) => patch({ juliaW: value })}
							/>
						</>
					) : null}
					{params.formula === "sponge" ? (
						<Slider
							label="Gap"
							min={0.82}
							max={1.16}
							step={0.01}
							value={params.gap}
							display={params.gap.toFixed(2)}
							onChange={(value) => patch({ gap: value })}
						/>
					) : null}
					<Slider
						label={params.formula === "sponge" ? "Depth" : "Iterations"}
						min={iterMin}
						max={iterMax}
						step={1}
						value={params.iterations}
						display={String(params.iterations)}
						onChange={(value) => patch({ iterations: Math.round(value) })}
					/>
				</section>

				<section className="gyre-section">
					<p className="gyre-kicker">Color</p>
					<div className="gyre-swatches" role="group" aria-label="Palette">
						{PALETTES.map((palette) => (
							<button
								key={palette.id}
								type="button"
								className={params.palette === palette.id ? "gyre-swatch is-on" : "gyre-swatch"}
								style={{ background: `linear-gradient(90deg, ${palette.stops})` }}
								title={palette.label}
								aria-label={palette.label}
								aria-pressed={params.palette === palette.id}
								onClick={() => patch({ palette: palette.id })}
							/>
						))}
					</div>
				</section>

				<section className="gyre-section">
					<p className="gyre-kicker">View</p>
					<Slider
						label="Zoom"
						min={ZOOM_MIN}
						max={ZOOM_MAX}
						step={0.01}
						value={params.zoom}
						display={`${params.zoom.toFixed(2)}×`}
						onChange={(value) => patch({ zoom: value })}
					/>
					<div className="gyre-row">
						<button
							type="button"
							className={params.spin ? "gyre-btn is-on" : "gyre-btn"}
							aria-pressed={params.spin}
							onClick={() => patch({ spin: !paramsRef.current.spin })}
						>
							Spin
						</button>
						<button type="button" className="gyre-btn" onClick={resetView}>
							Reset
						</button>
					</div>
					<div className="gyre-seg gyre-seg-3" role="radiogroup" aria-label="Detail">
						{DETAILS.map((detail) => (
							<button
								key={detail.id}
								type="button"
								role="radio"
								aria-checked={params.detail === detail.id}
								className={params.detail === detail.id ? "gyre-btn is-on" : "gyre-btn"}
								onClick={() => patch({ detail: detail.id })}
							>
								{detail.label}
							</button>
						))}
					</div>
				</section>

				<p className="gyre-status">{statusLine(params)}</p>
			</aside>
		</div>
	);
}

function Slider({
	label,
	min,
	max,
	step,
	value,
	display,
	onChange,
}: {
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
	display: string;
	onChange: (value: number) => void;
}) {
	return (
		<label className="gyre-slider">
			<span className="gyre-slider-top">
				<span>{label}</span>
				<span className="gyre-value">{display}</span>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				aria-valuetext={display}
				onChange={(event) => onChange(Number(event.target.value))}
			/>
		</label>
	);
}
