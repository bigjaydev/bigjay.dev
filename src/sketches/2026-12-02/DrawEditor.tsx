import { useCallback, useEffect, useRef, useState } from "react";
import {
	DRAW_RES as RES, // the editor always works at the fixed draw resolution, whatever the detail level
	NODE_DEFS,
	applyFieldEffect,
	defaultParams,
	sculptDab,
	type Field,
	type FieldEffect,
	type ParamDef,
	type SculptTool,
} from "./engine";

interface Props {
	/** Heightmap currently stored on the node (if any). */
	initial: Field | undefined;
	/** Called (batched to animation frames) with the live working heightmap. */
	onCommit: (field: Field) => void;
	onClose: () => void;
}

const TOOLS: { id: SculptTool; label: string; hint: string }[] = [
	{ id: "raise", label: "Raise", hint: "Build height up. Right-click lowers." },
	{ id: "lower", label: "Lower", hint: "Dig height down. Right-click raises." },
	{ id: "smooth", label: "Smooth", hint: "Relax bumps toward their neighbours. Hold Shift with any tool." },
	{ id: "paint", label: "Paint", hint: "Pull the surface toward the chosen height level." },
];

const EFFECTS: { kind: FieldEffect; label: string }[] = [
	{ kind: "blur", label: "Blur" },
	{ kind: "sharpen", label: "Sharpen" },
	{ kind: "addnoise", label: "Add noise" },
	{ kind: "contrast", label: "Contrast" },
	{ kind: "levels", label: "Levels" },
	{ kind: "terrace", label: "Terrace" },
	{ kind: "invert", label: "Invert" },
	{ kind: "normalize", label: "Normalize" },
];

const HISTORY_LIMIT = 40;

function Slider({
	label,
	value,
	min,
	max,
	step,
	onChange,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	onChange: (v: number) => void;
}) {
	return (
		<label className="block">
			<span className="flex items-baseline justify-between text-[9px] tracking-[0.06em] uppercase text-neutral-500">
				<span>{label}</span>
				<span className="text-neutral-800 tabular-nums">
					{step >= 1 ? Math.round(value) : value.toFixed(2)}
				</span>
			</span>
			<input
				type="range"
				className="tf-range"
				min={min}
				max={max}
				step={step}
				value={value}
				onChange={(e) => onChange(Number(e.target.value))}
			/>
		</label>
	);
}

export default function DrawEditor({ initial, onCommit, onClose }: Props) {
	const [working] = useState<Field>(() => {
		const f = new Float32Array(RES * RES);
		if (initial) f.set(initial);
		return f;
	});

	const [tool, setTool] = useState<SculptTool>("raise");
	const [size, setSize] = useState(7);
	const [flow, setFlow] = useState(0.25);
	const [hardness, setHardness] = useState(0.3);
	const [level, setLevel] = useState(0.8);
	const [effectParams, setEffectParams] = useState<Record<string, Record<string, number>>>(() => {
		const out: Record<string, Record<string, number>> = {};
		for (const e of EFFECTS) out[e.kind] = defaultParams(e.kind);
		return out;
	});
	const [canUndo, setCanUndo] = useState(false);
	const [canRedo, setCanRedo] = useState(false);
	const [box, setBox] = useState(360);

	const areaRef = useRef<HTMLDivElement | null>(null);
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const historyRef = useRef<Field[]>([]);
	const futureRef = useRef<Field[]>([]);
	const rafRef = useRef(0);
	const strokeRef = useRef<{ active: boolean; tool: SculptTool; last: { x: number; y: number } | null }>({
		active: false,
		tool: "raise",
		last: null,
	});
	const commitRef = useRef(onCommit);
	commitRef.current = onCommit;

	const render = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const g = canvas.getContext("2d");
		if (!g) return;
		const img = g.createImageData(RES, RES);
		for (let i = 0; i < RES * RES; i++) {
			const v = Math.round(Math.min(1, Math.max(0, working[i] ?? 0)) * 255);
			img.data[i * 4] = v;
			img.data[i * 4 + 1] = v;
			img.data[i * 4 + 2] = v;
			img.data[i * 4 + 3] = 255;
		}
		g.putImageData(img, 0, 0);
	}, [working]);

	const flush = useCallback(() => {
		rafRef.current = 0;
		render();
		commitRef.current(working);
	}, [render, working]);

	const schedule = useCallback(() => {
		if (!rafRef.current) rafRef.current = requestAnimationFrame(flush);
	}, [flush]);

	const flushNow = useCallback(() => {
		if (rafRef.current) cancelAnimationFrame(rafRef.current);
		flush();
	}, [flush]);

	const pushHistory = useCallback(() => {
		historyRef.current.push(new Float32Array(working));
		if (historyRef.current.length > HISTORY_LIMIT) historyRef.current.shift();
		futureRef.current = [];
		setCanUndo(true);
		setCanRedo(false);
	}, [working]);

	const undo = useCallback(() => {
		const prev = historyRef.current.pop();
		if (!prev) return;
		futureRef.current.push(new Float32Array(working));
		working.set(prev);
		setCanUndo(historyRef.current.length > 0);
		setCanRedo(true);
		flushNow();
	}, [working, flushNow]);

	const redo = useCallback(() => {
		const next = futureRef.current.pop();
		if (!next) return;
		historyRef.current.push(new Float32Array(working));
		working.set(next);
		setCanUndo(true);
		setCanRedo(futureRef.current.length > 0);
		flushNow();
	}, [working, flushNow]);

	// First paint + cleanup.
	useEffect(() => {
		render();
		return () => {
			if (rafRef.current) cancelAnimationFrame(rafRef.current);
		};
	}, [render]);

	// Fit the square canvas inside whatever room the panel has.
	useEffect(() => {
		const el = areaRef.current;
		if (!el) return;
		const measure = () => {
			const side = Math.floor(Math.min(el.clientWidth, el.clientHeight)) - 24;
			setBox(Math.max(160, side));
		};
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(el);
		return () => ro.disconnect();
	}, []);

	// Keyboard: Esc closes, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo.
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				onClose();
				return;
			}
			const mod = e.ctrlKey || e.metaKey;
			if (!mod) return;
			const k = e.key.toLowerCase();
			if (k === "z" && !e.shiftKey) {
				e.preventDefault();
				undo();
			} else if ((k === "z" && e.shiftKey) || k === "y") {
				e.preventDefault();
				redo();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose, undo, redo]);

	const toField = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		return {
			x: ((e.clientX - rect.left) / rect.width) * RES - 0.5,
			y: ((e.clientY - rect.top) / rect.height) * RES - 0.5,
		};
	};

	const dabTo = (p: { x: number; y: number }) => {
		const s = strokeRef.current;
		const spacing = Math.max(0.6, size * 0.25);
		if (s.last) {
			const dist = Math.hypot(p.x - s.last.x, p.y - s.last.y);
			const steps = Math.max(1, Math.ceil(dist / spacing));
			for (let i = 1; i <= steps; i++) {
				const t = i / steps;
				sculptDab(
					working,
					s.tool,
					s.last.x + (p.x - s.last.x) * t,
					s.last.y + (p.y - s.last.y) * t,
					size,
					flow,
					hardness,
					level,
				);
			}
		} else {
			sculptDab(working, s.tool, p.x, p.y, size, flow, hardness, level);
		}
		s.last = p;
		schedule();
	};

	const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
		e.preventDefault();
		try {
			e.currentTarget.setPointerCapture(e.pointerId);
		} catch {
			// Capture is only a nicety (keeps the stroke alive outside the canvas); drawing works without it.
		}
		let effective: SculptTool = tool;
		if (e.shiftKey) effective = "smooth";
		else if (e.button === 2 && tool === "raise") effective = "lower";
		else if (e.button === 2 && tool === "lower") effective = "raise";
		pushHistory();
		strokeRef.current = { active: true, tool: effective, last: null };
		dabTo(toField(e));
	};

	const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
		if (strokeRef.current.active) dabTo(toField(e));
	};

	const endStroke = () => {
		if (strokeRef.current.active) {
			strokeRef.current = { active: false, tool, last: null };
			flushNow();
		}
	};

	const applyEffect = (kind: FieldEffect) => {
		pushHistory();
		const out = applyFieldEffect(kind, effectParams[kind] ?? {}, working);
		working.set(out);
		flushNow();
	};

	const fillWith = (v: number) => {
		pushHistory();
		working.fill(v);
		flushNow();
	};

	const setEffectParam = (kind: string, key: string, value: number) => {
		setEffectParams((prev) => ({ ...prev, [kind]: { ...prev[kind], [key]: value } }));
	};

	const toolHint = TOOLS.find((t) => t.id === tool)?.hint ?? "";

	return (
		<div
			className="absolute inset-0 z-40 flex flex-col bg-neutral-50"
			role="dialog"
			aria-label="Custom heightmap editor"
		>
			<div className="font-meta flex flex-wrap items-center gap-2 border-b border-neutral-950 bg-white px-3 py-2 text-[10px]">
				<span className="text-[11px] font-medium tracking-[0.1em] uppercase">Custom Draw</span>
				<span className="text-neutral-400">terrain above updates live</span>
				<span className="ml-auto flex items-center gap-1.5">
					<button type="button" className="tf-mini-btn" disabled={!canUndo} onClick={undo} title="Ctrl+Z">
						Undo
					</button>
					<button type="button" className="tf-mini-btn" disabled={!canRedo} onClick={redo} title="Ctrl+Shift+Z">
						Redo
					</button>
					<button type="button" className="tf-mini-btn" onClick={() => fillWith(0)}>
						Clear
					</button>
					<button type="button" className="tf-mini-btn" onClick={() => fillWith(level)}>
						Fill
					</button>
					<button
						type="button"
						onClick={onClose}
						className="border border-neutral-950 bg-neutral-950 px-3 py-1 text-[10px] tracking-[0.08em] text-neutral-50 uppercase hover:bg-neutral-700"
					>
						Done
					</button>
				</span>
			</div>

			<div className="flex min-h-0 flex-1">
				<div className="w-60 shrink-0 space-y-3 overflow-y-auto border-r border-neutral-950 bg-white p-3">
					<section>
						<p className="font-meta mb-1.5 text-[9.5px] tracking-[0.1em] uppercase text-neutral-500">Brush</p>
						<div className="mb-2 grid grid-cols-2 gap-1">
							{TOOLS.map((t) => (
								<button
									key={t.id}
									type="button"
									className="tf-mini-btn"
									data-active={tool === t.id}
									onClick={() => setTool(t.id)}
									title={t.hint}
								>
									{t.label}
								</button>
							))}
						</div>
						<p className="mb-2 text-[9px] leading-relaxed text-neutral-500">{toolHint}</p>
						<div className="space-y-1.5">
							<Slider label="Size" value={size} min={1} max={30} step={0.5} onChange={setSize} />
							<Slider label="Strength" value={flow} min={0.02} max={1} step={0.01} onChange={setFlow} />
							<Slider label="Hardness" value={hardness} min={0} max={1} step={0.01} onChange={setHardness} />
							<Slider label="Height level" value={level} min={0} max={1} step={0.01} onChange={setLevel} />
						</div>
					</section>

					<section>
						<p className="font-meta mb-1.5 text-[9.5px] tracking-[0.1em] uppercase text-neutral-500">
							Effects · applied to whole map
						</p>
						<div className="space-y-2.5">
							{EFFECTS.map((effect) => {
								const defs: ParamDef[] = NODE_DEFS[effect.kind].params;
								return (
									<div key={effect.kind} className="border border-neutral-200 p-2">
										<div className="flex items-center justify-between">
											<span className="text-[10px] font-medium tracking-[0.06em] uppercase">
												{effect.label}
											</span>
											<button
												type="button"
												className="tf-mini-btn"
												onClick={() => applyEffect(effect.kind)}
											>
												Apply
											</button>
										</div>
										{defs.length > 0 ? (
											<div className="mt-1.5 space-y-1">
												{defs.map((d) => (
													<Slider
														key={d.key}
														label={d.label}
														value={effectParams[effect.kind]?.[d.key] ?? d.def}
														min={d.min}
														max={d.max}
														step={d.step}
														onChange={(v) => setEffectParam(effect.kind, d.key, v)}
													/>
												))}
											</div>
										) : null}
									</div>
								);
							})}
						</div>
					</section>
				</div>

				<div ref={areaRef} className="relative flex min-w-0 flex-1 items-center justify-center overflow-hidden bg-[#e4e8ea]">
					<canvas
						ref={canvasRef}
						width={RES}
						height={RES}
						style={{ width: box, height: box, imageRendering: "auto" }}
						// Built-in arrow (white fill, black outline) — reads on the black canvas and on white heightmaps.
						// A black crosshair disappears against the dark heightmap.
						className="block cursor-default touch-none border border-neutral-950 bg-neutral-950"
						onPointerDown={onPointerDown}
						onPointerMove={onPointerMove}
						onPointerUp={endStroke}
						onPointerCancel={endStroke}
						onContextMenu={(e) => e.preventDefault()}
						aria-label="Heightmap drawing surface"
					/>
					<div className="font-meta pointer-events-none absolute right-3 bottom-2 flex items-center gap-2 text-[9px] tracking-[0.06em] uppercase text-neutral-500">
						<span>low</span>
						<span
							className="h-1.5 w-20 border border-neutral-950"
							style={{ background: "linear-gradient(to right, #000, #fff)" }}
						/>
						<span>high</span>
					</div>
				</div>
			</div>
		</div>
	);
}
