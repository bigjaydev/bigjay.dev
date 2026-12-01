import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BufferAttribute, BufferGeometry, Color, type PerspectiveCamera } from "three";
import { brushBakeKey, brushSwatch, cloneAttributes, createLibrary, forkBrush, type Brush } from "./brushes";
import DrawPad from "./DrawPad";
import { coastMask, emptyPaint, forgetPaint, MAP, type Paint } from "./draw";
import { bakeField, BOARD, composeLand, type Field, type UnitField } from "./field";
import { FIELDS, MODIFIER } from "./noise";

const BG = "#101311";
const DENSITY = [
	{ id: 64, label: "Draft" },
	{ id: 96, label: "Fine" },
	{ id: 128, label: "Dense" },
] as const;

type BakeHit = { key: string; unit: UnitField };

export default function Relief() {
	const [brushes, setBrushes] = useState<Brush[]>(createLibrary);
	const [selected, setSelected] = useState("sharpMountains");
	const brushesRef = useRef(brushes);
	const selectedRef = useRef(selected);
	const paintRef = useRef<Paint>(emptyPaint());
	const landRef = useRef<Float32Array>(coastMask(0.22));
	const cacheRef = useRef<Map<string, BakeHit>>(new Map());
	const [segments, setSegments] = useState(96);
	const [wire, setWire] = useState(false);
	const [open, setOpen] = useState<number | null>(0);
	const [field, setField] = useState<Field | null>(null);
	const [units, setUnits] = useState<Record<string, UnitField>>({});
	const [progress, setProgress] = useState(0);
	const [baking, setBaking] = useState(true);
	const [paintIds, setPaintIds] = useState("");
	const [paintRev, setPaintRev] = useState(0);
	const [inspector, setInspector] = useState<string | null>(null);
	const [draftFrom, setDraftFrom] = useState<string | null>(null);
	const [layer, setLayer] = useState<"land" | "terrain">("land");
	const [landTool, setLandTool] = useState<"raise" | "lower">("raise");
	const [size, setSize] = useState(72);
	const [strength, setStrength] = useState(0.12);

	const brush = brushes.find((item) => item.id === selected) ?? brushes[0];
	const examples = brushes.filter((item) => item.example);
	const custom = brushes.filter((item) => !item.example);
	const inspecting = brushes.find((item) => item.id === inspector && !item.example) ?? null;
	const colors = useMemo(() => {
		const map: Record<string, [number, number, number]> = {};
		for (const item of brushes) map[item.id] = brushSwatch(item.id);
		return map;
	}, [brushes]);

	const commit = (next: Brush[], select?: string) => {
		brushesRef.current = next;
		setBrushes(next);
		if (select) {
			selectedRef.current = select;
			setSelected(select);
			setOpen(0);
		}
	};

	const editBrush = (recipe: (brush: Brush) => Brush) => {
		const list = brushesRef.current;
		const current = list.find((item) => item.id === selectedRef.current);
		if (!current || current.example) return;
		commit(list.map((item) => (item.id === current.id ? recipe(current) : item)));
	};

	const chooseBrush = (id: string) => {
		selectedRef.current = id;
		setSelected(id);
		setOpen(0);
	};

	const openBrush = (id: string) => {
		const item = brushesRef.current.find((brush) => brush.id === id);
		if (!item || item.example) return;
		chooseBrush(id);
		setInspector(id);
	};

	const syncPaint = () => {
		const key = paintRef.current.ids.join(",");
		setPaintIds((prev) => (prev === key ? prev : key));
		setPaintRev((n) => n + 1);
	};

	const neededKey = useMemo(() => {
		const ids = new Set([selected, ...paintIds.split(",").filter(Boolean)]);
		return brushes
			.filter((item) => ids.has(item.id))
			.map((item) => brushBakeKey(item, segments))
			.join("|");
	}, [brushes, selected, paintIds, segments]);

	const visualKey = useMemo(
		() => brushes.map((item) => `${item.id}:${item.seed}:${JSON.stringify(item.shape)}`).join("|"),
		[brushes],
	);

	useEffect(() => {
		let cancel = false;
		const timer = window.setTimeout(() => {
			const list = brushesRef.current;
			const ids = new Set([selectedRef.current, ...paintRef.current.ids]);
			const needed = list.filter((item) => ids.has(item.id));
			const stale = needed.filter((item) => cacheRef.current.get(item.id)?.key !== brushBakeKey(item, segments));
			const publish = () => {
				if (cancel) return;
				const next: Record<string, UnitField> = {};
				for (const item of brushesRef.current) {
					const hit = cacheRef.current.get(item.id);
					if (hit && hit.key === brushBakeKey(item, segments)) next[item.id] = hit.unit;
				}
				setUnits(next);
				setBaking(false);
				setProgress(1);
			};
			if (stale.length === 0) {
				publish();
				return;
			}
			setBaking(true);
			void (async () => {
				for (let i = 0; i < stale.length; i++) {
					const item = stale[i];
					const key = brushBakeKey(item, segments);
					const unit = await bakeField(
						{ ...item.shape, seed: item.seed, segments, stack: item.stack },
						(t) => {
							if (!cancel) setProgress((i + t) / stale.length);
						},
						() => cancel,
					);
					if (cancel || !unit) return;
					cacheRef.current.set(item.id, { key, unit });
				}
				publish();
			})();
		}, 80);
		return () => {
			cancel = true;
			window.clearTimeout(timer);
		};
	}, [neededKey, segments]);

	useEffect(() => {
		const layers = paintRef.current.ids.flatMap((id) => {
			const painted = brushes.find((item) => item.id === id);
			const unit = units[id];
			const weight = paintRef.current.weights[paintRef.current.ids.indexOf(id)];
			if (!painted || !unit || !weight) return [];
			return [{ brush: painted, unit, weight }];
		});
		setField(composeLand(landRef.current, layers, segments));
	}, [units, brushes, visualKey, paintRev, segments]);

	return (
		<div className="relief-shell" style={shell}>
			<style>{panelCss}</style>
			<aside className="relief-tools">
				<div className="relief-modes">
					<button
						type="button"
						className={layer === "land" ? "is-on" : ""}
						onClick={() => {
							setLayer("land");
							setInspector(null);
							setDraftFrom(null);
						}}
					>
						Land
					</button>
					<button type="button" className={layer === "terrain" ? "is-on" : ""} onClick={() => setLayer("terrain")}>
						Terrain
					</button>
				</div>
				{layer === "land" ? (
					<div className="relief-land">
						<p className="relief-note">Raise adds land and lifts it. Lower brings it back down to the sea.</p>
						<div className="relief-land-actions">
							<button type="button" className={landTool === "raise" ? "is-on" : ""} onClick={() => setLandTool("raise")}>
								Raise
							</button>
							<button type="button" className={landTool === "lower" ? "is-on" : ""} onClick={() => setLandTool("lower")}>
								Lower
							</button>
						</div>
					</div>
				) : draftFrom ? (
					<div className="relief-inspector">
						<div className="relief-inspector-head">
							<button type="button" onClick={() => setDraftFrom(null)}>
								Brushes
							</button>
						</div>
						<label className="relief-label">
							Clone from
							<select value={draftFrom} onChange={(e) => setDraftFrom(e.target.value)}>
								{brushes.map((item) => (
									<option key={item.id} value={item.id}>
										{item.example ? item.name : `${item.name} (yours)`}
									</option>
								))}
							</select>
						</label>
						<p className="relief-note">The new brush starts with that brush's relief, noise, and seed.</p>
						<button
							type="button"
							className="relief-new"
							onClick={() => {
								const source = brushesRef.current.find((item) => item.id === draftFrom);
								if (!source) return;
								const copy = forkBrush(source, brushesRef.current);
								commit([...brushesRef.current, copy], copy.id);
								setDraftFrom(null);
								setInspector(copy.id);
							}}
						>
							Create
						</button>
					</div>
				) : inspecting ? (
					<div className="relief-inspector">
						<div className="relief-inspector-head">
							<button type="button" onClick={() => setInspector(null)}>
								Brushes
							</button>
							<button
								type="button"
								onClick={() => {
									forgetPaint(paintRef.current, inspecting.id);
									const fallback = brushesRef.current.find((item) => item.example)?.id ?? "sharpMountains";
									commit(
										brushesRef.current.filter((item) => item.id !== inspecting.id),
										fallback,
									);
									setInspector(null);
									syncPaint();
								}}
							>
								Delete
							</button>
						</div>
						<label className="relief-label">
							Name
							<input
								value={inspecting.name}
								onChange={(e) => {
									const name = e.target.value;
									editBrush((item) => ({ ...item, name }));
								}}
							/>
						</label>
						<label className="relief-label">
							Clone from
							<select
								value=""
								onChange={(e) => {
									const source = brushesRef.current.find((item) => item.id === e.target.value);
									if (!source) return;
									editBrush((item) => cloneAttributes(source, item));
								}}
							>
								<option value="">Choose a brush</option>
								{brushes
									.filter((item) => item.id !== inspecting.id)
									.map((item) => (
										<option key={item.id} value={item.id}>
											{item.name}
										</option>
									))}
							</select>
						</label>
						<p className="relief-note">This terrain paints onto the land. The land layer still decides where the ground is.</p>
						<div className="relief-seed">
							<label className="relief-label">
								Seed
								<input
									type="number"
									value={inspecting.seed}
									onChange={(e) => {
										const seed = Math.trunc(Number(e.target.value) || 0);
										editBrush((item) => ({ ...item, seed }));
									}}
								/>
							</label>
							<button type="button" onClick={() => editBrush((item) => ({ ...item, seed: (item.seed + 1) >>> 0 }))}>
								Reseed
							</button>
						</div>
						<Slider label="Relief" min={80} max={900} step={10} value={inspecting.shape.heightScale} onChange={(v) => editBrush((item) => ({ ...item, shape: { ...item.shape, heightScale: v } }))} suffix="m" />
						<Slider label="Sea" min={0} max={Math.round(inspecting.shape.heightScale * 0.55)} step={2} value={inspecting.shape.seaLevel} onChange={(v) => editBrush((item) => ({ ...item, shape: { ...item.shape, seaLevel: v } }))} suffix="m" />
						<Slider label="Features" min={12} max={90} step={1} value={inspecting.shape.noiseScale} onChange={(v) => editBrush((item) => ({ ...item, shape: { ...item.shape, noiseScale: v } }))} />
						<Slider label="Noise" min={0.2} max={1.6} step={0.01} value={inspecting.shape.noiseStrength} onChange={(v) => editBrush((item) => ({ ...item, shape: { ...item.shape, noiseStrength: v } }))} />
						<Slider label="Snow line" min={0.3} max={1} step={0.01} value={inspecting.shape.snowLine} onChange={(v) => editBrush((item) => ({ ...item, shape: { ...item.shape, snowLine: v } }))} />
						<div className="relief-layers">
							{inspecting.stack.layers.map((layer, index) => (
								<div key={`${layer.name}-${index}`} className={layer.enabled ? "relief-layer" : "relief-layer is-off"}>
									<button type="button" className="relief-layer-head" onClick={() => setOpen(open === index ? null : index)}>
										<span>{layer.name}</span>
										<em>{MODIFIER.has(layer.type) ? layer.type : layer.blend}</em>
									</button>
									<div className="relief-layer-row">
										<input
											type="checkbox"
											checked={layer.enabled}
											aria-label={`${layer.name} enabled`}
											onChange={(e) => {
												const enabled = e.target.checked;
												editBrush((item) => ({
													...item,
													stack: {
														...item.stack,
														layers: item.stack.layers.map((entry, i) => (i === index ? { ...entry, enabled } : entry)),
													},
												}));
											}}
										/>
										<input
											type="range"
											min={0}
											max={1.4}
											step={0.01}
											value={layer.strength}
											aria-label={`${layer.name} strength`}
											onChange={(e) => {
												const layerStrength = Number(e.target.value);
												editBrush((item) => ({
													...item,
													stack: {
														...item.stack,
														layers: item.stack.layers.map((entry, i) => (i === index ? { ...entry, strength: layerStrength } : entry)),
													},
												}));
											}}
										/>
									</div>
									{open === index ? (
										<div className="relief-fields">
											{FIELDS[layer.type].map((fieldSpec) => (
												<Slider
													key={fieldSpec.key}
													label={fieldSpec.label}
													min={fieldSpec.min}
													max={fieldSpec.max}
													step={fieldSpec.step}
													value={layer.params[fieldSpec.key] ?? fieldSpec.min}
													onChange={(v) => {
														const value = fieldSpec.integer ? Math.round(v) : v;
														editBrush((item) => ({
															...item,
															stack: {
																...item.stack,
																layers: item.stack.layers.map((entry, i) =>
																	i === index ? { ...entry, params: { ...entry.params, [fieldSpec.key]: value } } : entry,
																),
															},
														}));
													}}
												/>
											))}
										</div>
									) : null}
								</div>
							))}
						</div>
					</div>
				) : (
					<div className="relief-palette">
						<p className="relief-kicker">Examples</p>
						{examples.map((item) => (
							<BrushRow
								key={item.id}
								item={item}
								swatch={colors[item.id]}
								selected={brush.id === item.id}
								onPick={() => chooseBrush(item.id)}
							/>
						))}
						{custom.length > 0 ? <p className="relief-kicker">Yours</p> : null}
						{custom.map((item) => (
							<BrushRow
								key={item.id}
								item={item}
								swatch={colors[item.id]}
								selected={brush.id === item.id}
								onPick={() => chooseBrush(item.id)}
								onOpen={() => openBrush(item.id)}
							/>
						))}
						<button
							type="button"
							className="relief-new"
							onClick={() => {
								setInspector(null);
								setDraftFrom(selectedRef.current);
							}}
						>
							New brush
						</button>
					</div>
				)}
			</aside>
			<section className="relief-draw" aria-label="Drawing">
				<div className="relief-toolbar">
					<span className="relief-active">
						{layer === "terrain" ? (
							<i className="relief-swatch" style={{ background: `rgb(${(colors[brush.id] ?? [214, 176, 122]).join(",")})` }} />
						) : null}
						{layer === "land" ? (landTool === "raise" ? "Raise land" : "Lower land") : brush.name}
					</span>
					<label>
						Size <b>{size}</b>
						<input type="range" min={16} max={220} step={1} value={size} onChange={(e) => setSize(Number(e.target.value))} />
					</label>
					<label>
						Strength <b>{strength.toFixed(2)}</b>
						<input type="range" min={0.02} max={0.4} step={0.01} value={strength} onChange={(e) => setStrength(Number(e.target.value))} />
					</label>
					<button
						type="button"
						onClick={() => {
							if (layer === "land") landRef.current.fill(0);
							else {
								paintRef.current.ids.length = 0;
								paintRef.current.weights.length = 0;
							}
							syncPaint();
						}}
					>
						{layer === "land" ? "Clear land" : "Clear terrain"}
					</button>
				</div>
				<div className="relief-stage-wrap">
					<DrawPad
						paintRef={paintRef}
						landRef={landRef}
						layer={layer}
						landTool={landTool}
						brushId={brush.id}
						size={size}
						strength={strength}
						colors={colors}
						revision={paintRev}
						onChange={syncPaint}
					/>
					{inspecting ? (
						<BrushPreview
							key={inspecting.id}
							brush={inspecting}
							unit={matchedUnit(inspecting, units, cacheRef.current)}
							baking={baking}
							progress={progress}
						/>
					) : null}
				</div>
			</section>
			<section className="relief-view" aria-label="Preview">
				<div className="relief-toolbar">
					<span>Preview</span>
					<div className="relief-density">
						{DENSITY.map((item) => (
							<button
								key={item.id}
								type="button"
								className={segments === item.id ? "is-on" : ""}
								onClick={() => setSegments(item.id)}
							>
								{item.label}
							</button>
						))}
						<button type="button" className={wire ? "is-on" : ""} onClick={() => setWire((v) => !v)}>
							Wire
						</button>
					</div>
				</div>
				<div className="relief-gl">
					<div className="relief-bar" style={{ transform: `scaleX(${progress})`, opacity: baking ? 1 : 0 }} />
					<Canvas
						dpr={[1, 1.5]}
						gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
						camera={{ fov: 38, near: 2, far: 20000, position: [1800, 1400, 1800] }}
						style={{ position: "absolute", inset: 0 }}
						onCreated={({ gl }) => gl.setClearColor(new Color(BG), 1)}
					>
						<fog attach="fog" args={[BG, 2400, 7600]} />
						<hemisphereLight args={["#c5d0c8", "#1a1814", 0.55]} />
						<ambientLight intensity={0.22} />
						<directionalLight position={[900, 1600, 400]} intensity={1.7} color="#f4efe4" />
						<directionalLight position={[-700, 400, -500]} intensity={0.35} color="#7f93a3" />
						{field && field.sea > 0 ? (
							<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, field.sea, 0]}>
								<planeGeometry args={[BOARD, BOARD]} />
								<meshStandardMaterial color="#1d4a52" transparent opacity={0.62} roughness={0.18} metalness={0.04} />
							</mesh>
						) : null}
						{field ? <Terrain field={field} wire={wire} /> : null}
						<Orbit lookY={80} />
					</Canvas>
				</div>
				<p className="relief-status">
					{field ? `${Math.round(field.minY)}–${Math.round(field.maxY)} m` : "Raising the board…"}
					{paintIds ? " · terrain painted" : ""}
					{field ? " · drag to orbit · scroll to zoom" : ""}
				</p>
			</section>
		</div>
	);
}

function matchedUnit(brush: Brush, units: Record<string, UnitField>, cache: Map<string, BakeHit>) {
	const unit = units[brush.id];
	if (!unit) return undefined;
	const hit = cache.get(brush.id);
	if (!hit || hit.unit !== unit || hit.key !== brushBakeKey(brush, unit.segments)) return undefined;
	return unit;
}

function BrushPreview({
	brush,
	unit,
	baking,
	progress,
}: {
	brush: Brush;
	unit?: UnitField;
	baking: boolean;
	progress: number;
}) {
	const plates = useRef<{ land: Float32Array; weight: Float32Array } | null>(null);
	const shown = useRef<Field | null>(null);
	if (!plates.current) {
		plates.current = {
			land: new Float32Array(MAP * MAP).fill(1),
			weight: new Float32Array(MAP * MAP).fill(1),
		};
	}
	const field = useMemo(() => {
		if (!unit || !plates.current) return shown.current;
		const next = composeLand(plates.current.land, [{ brush, unit, weight: plates.current.weight }], unit.segments);
		shown.current = next;
		return next;
	}, [brush, unit]);

	return (
		<div className="relief-brush-preview" aria-label="Brush result">
			<p>
				{brush.name}
				{field ? ` · ${Math.round(field.minY)}–${Math.round(field.maxY)} m` : " · baking"}
				{!unit && field ? " · updating" : ""}
			</p>
			<div className="relief-gl">
				<div className="relief-bar" style={{ transform: `scaleX(${progress})`, opacity: baking ? 1 : 0 }} />
				{field ? (
					<Canvas
						dpr={[1, 1.5]}
						gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
						camera={{ fov: 38, near: 2, far: 20000, position: [1800, 1400, 1800] }}
						style={{ position: "absolute", inset: 0 }}
						onCreated={({ gl }) => gl.setClearColor(new Color(BG), 1)}
					>
						<fog attach="fog" args={[BG, 2400, 7600]} />
						<hemisphereLight args={["#c5d0c8", "#1a1814", 0.55]} />
						<ambientLight intensity={0.22} />
						<directionalLight position={[900, 1600, 400]} intensity={1.7} color="#f4efe4" />
						<directionalLight position={[-700, 400, -500]} intensity={0.35} color="#7f93a3" />
						{field.sea > 0 ? (
							<mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, field.sea, 0]}>
								<planeGeometry args={[BOARD, BOARD]} />
								<meshStandardMaterial color="#1d4a52" transparent opacity={0.62} roughness={0.18} metalness={0.04} />
							</mesh>
						) : null}
						<Terrain field={field} wire={false} />
						<Orbit lookY={80} />
					</Canvas>
				) : null}
			</div>
		</div>
	);
}

function BrushRow({
	item,
	swatch,
	selected,
	onPick,
	onOpen,
}: {
	item: Brush;
	swatch?: [number, number, number];
	selected: boolean;
	onPick: () => void;
	onOpen?: () => void;
}) {
	const color = swatch ?? [214, 176, 122];
	return (
		<div className={selected ? "relief-tool is-on" : "relief-tool"}>
			<button type="button" className="relief-tool-pick" onClick={onPick}>
				<i className="relief-swatch" style={{ background: `rgb(${color.join(",")})` }} />
				<span>{item.name}</span>
			</button>
			{onOpen ? (
				<button type="button" className="relief-tool-open" onClick={onOpen}>
					Open
				</button>
			) : (
				<span className="relief-lock">Locked</span>
			)}
		</div>
	);
}

function Terrain({ field, wire }: { field: Field; wire: boolean }) {
	const geometry = useMemo(() => {
		const geo = new BufferGeometry();
		geo.setAttribute("position", new BufferAttribute(field.positions, 3));
		geo.setAttribute("color", new BufferAttribute(field.colors, 3));
		geo.setIndex(new BufferAttribute(field.indices, 1));
		geo.computeVertexNormals();
		return geo;
	}, [field]);

	useEffect(() => () => geometry.dispose(), [geometry]);

	return (
		<mesh geometry={geometry}>
			<meshStandardMaterial vertexColors wireframe={wire} roughness={0.96} metalness={0} />
		</mesh>
	);
}

function Orbit({ lookY }: { lookY: number }) {
	const { camera, gl } = useThree();
	const state = useRef({ theta: 0.75, phi: 1.02, radius: 2800, drag: false, x: 0, y: 0 });

	useEffect(() => {
		const el = gl.domElement;
		const st = state.current;
		const down = (e: PointerEvent) => {
			if (e.button !== 0) return;
			st.drag = true;
			st.x = e.clientX;
			st.y = e.clientY;
		};
		const move = (e: PointerEvent) => {
			if (!st.drag) return;
			st.theta -= (e.clientX - st.x) * 0.005;
			st.phi = Math.min(1.35, Math.max(0.28, st.phi + (e.clientY - st.y) * 0.0035));
			st.x = e.clientX;
			st.y = e.clientY;
		};
		const up = () => {
			st.drag = false;
		};
		const wheel = (e: WheelEvent) => {
			e.preventDefault();
			st.radius = Math.min(6200, Math.max(700, st.radius * Math.exp(e.deltaY * 0.001)));
		};
		el.addEventListener("pointerdown", down);
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
		el.addEventListener("wheel", wheel, { passive: false });
		return () => {
			el.removeEventListener("pointerdown", down);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
			el.removeEventListener("wheel", wheel);
		};
	}, [gl]);

	useFrame(() => {
		const st = state.current;
		const cam = camera as PerspectiveCamera;
		const lift = Math.cos(st.phi) * st.radius;
		const span = Math.sin(st.phi) * st.radius;
		cam.position.set(Math.cos(st.theta) * span, lift + lookY, Math.sin(st.theta) * span);
		cam.lookAt(0, lookY, 0);
	});

	return null;
}

function Slider({
	label,
	min,
	max,
	step,
	value,
	onChange,
	suffix,
}: {
	label: string;
	min: number;
	max: number;
	step: number;
	value: number;
	onChange: (value: number) => void;
	suffix?: string;
}) {
	const shown = step >= 1 ? Math.round(value).toString() : value.toFixed(2);
	return (
		<label className="relief-slider">
			<span>
				{label}
				<b>
					{shown}
					{suffix ? ` ${suffix}` : ""}
				</b>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={Math.min(max, Math.max(min, value))}
				onChange={(e) => onChange(Number(e.target.value))}
			/>
		</label>
	);
}

const shell: CSSProperties = {
	userSelect: "none",
};

const panelCss = `
.relief-shell {
	display: grid;
	grid-template-columns: 232px minmax(0, 1fr) minmax(0, 1fr);
	height: calc(100dvh - 13.5rem);
	min-height: 420px;
	overflow: hidden;
	background: #101311;
	color: #d9d4cb;
	border-radius: 2px;
	font: 12px/1.35 ui-sans-serif, system-ui, sans-serif;
}
.relief-tools, .relief-draw, .relief-view {
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
}
.relief-tools {
	background: #141716;
	border-right: 1px solid #2a312e;
}
.relief-draw { border-right: 1px solid #2a312e; }
.relief-modes {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 4px;
	padding: 8px 8px 0;
}
.relief-modes button, .relief-land-actions button {
	font: inherit;
	color: inherit;
	background: #1c211f;
	border: 1px solid #343c38;
	border-radius: 2px;
	padding: 6px 8px;
	cursor: pointer;
}
.relief-modes .is-on, .relief-land-actions .is-on {
	background: #3a342c;
	border-color: #c4b8a4;
	color: #f3efe7;
}
.relief-land { padding: 8px; }
.relief-land-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 8px; }
.relief-palette, .relief-inspector {
	flex: 1;
	min-height: 0;
	overflow: auto;
	padding: 8px;
}
.relief-kicker {
	margin: 10px 4px 4px;
	color: #8d968f;
}
.relief-tool {
	display: grid;
	grid-template-columns: 1fr auto;
	gap: 4px;
	align-items: center;
	margin-top: 4px;
}
.relief-tool.is-on .relief-tool-pick {
	background: #3a342c;
	border-color: #c4b8a4;
	color: #f3efe7;
}
.relief-tool-pick, .relief-tool-open, .relief-new, .relief-toolbar button, .relief-inspector button, .relief-density button {
	font: inherit;
	color: inherit;
	background: #1c211f;
	border: 1px solid #343c38;
	border-radius: 2px;
	cursor: pointer;
}
.relief-tool-pick {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	padding: 6px 8px;
	text-align: left;
}
.relief-tool-pick span {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.relief-tool-open, .relief-lock {
	padding: 6px 6px;
	color: #a7aea8;
}
.relief-lock { font-size: 11px; }
.relief-new { width: 100%; margin-top: 12px; padding: 7px 8px; }
.relief-swatch {
	display: inline-block;
	width: 10px;
	height: 10px;
	flex: none;
	border-radius: 50%;
}
.relief-inspector-head {
	display: flex;
	justify-content: space-between;
	gap: 8px;
}
.relief-inspector button { padding: 5px 8px; }
.relief-inspector input[type="number"],
.relief-inspector input[type="text"],
.relief-inspector input:not([type]),
.relief-inspector select {
	font: inherit;
	color: inherit;
	background: #1c211f;
	border: 1px solid #343c38;
	border-radius: 2px;
	width: 100%;
	padding: 5px 6px;
}
.relief-label, .relief-slider { display: grid; gap: 4px; margin-top: 8px; }
.relief-slider span, .relief-label { display: flex; justify-content: space-between; gap: 8px; color: #a7aea8; }
.relief-slider b { color: #eeeae3; font-weight: 550; }
.relief-inspector input[type="range"],
.relief-toolbar input[type="range"] { width: 100%; accent-color: #c4b8a4; }
.relief-seed { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; }
.relief-note { margin: 8px 0 0; color: #8d968f; }
.relief-layers { display: grid; gap: 6px; margin-top: 12px; }
.relief-layer { padding-top: 6px; border-top: 1px solid #2a312e; }
.relief-layer.is-off { opacity: 0.45; }
.relief-layer-head {
	width: 100%;
	display: flex;
	justify-content: space-between;
	gap: 8px;
	padding: 2px 0;
	background: transparent;
	border: 0;
	color: inherit;
	text-align: left;
	cursor: pointer;
}
.relief-layer-head em { color: #8d968f; font-style: normal; }
.relief-layer-row { display: grid; grid-template-columns: auto 1fr; gap: 8px; align-items: center; }
.relief-fields { padding-bottom: 4px; }
.relief-toolbar {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
	padding: 8px 10px;
	border-bottom: 1px solid #2a312e;
}
.relief-toolbar label {
	display: flex;
	align-items: center;
	gap: 8px;
	flex: 1;
	min-width: 120px;
	color: #a7aea8;
}
.relief-toolbar label b { color: #eeeae3; font-weight: 550; }
.relief-toolbar button { padding: 5px 8px; }
.relief-active {
	display: flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
	color: #eeeae3;
}
.relief-active i { margin: 0; }
.relief-stage-wrap {
	position: relative;
	flex: 1;
	min-height: 0;
	display: flex;
	flex-direction: column;
}
.relief-brush-preview {
	position: absolute;
	inset: 8px;
	z-index: 4;
	display: flex;
	flex-direction: column;
	background: #101311;
	border: 1px solid #3a342c;
	border-radius: 2px;
	overflow: hidden;
	box-shadow: 0 16px 48px rgba(0, 0, 0, 0.45);
}
.relief-brush-preview > p {
	margin: 0;
	padding: 8px 10px;
	border-bottom: 1px solid #2a312e;
	color: #eeeae3;
}
.relief-stage {
	container-type: size;
	flex: 1;
	min-height: 0;
	display: grid;
	place-items: center;
}
.relief-pad-map {
	position: relative;
	width: min(100cqw, 100cqh);
	height: min(100cqw, 100cqh);
}
.relief-pad-map canvas {
	display: block;
	width: 100%;
	height: 100%;
	cursor: crosshair;
	touch-action: none;
}
.relief-brush {
	position: absolute;
	border: 1px solid rgba(238, 234, 227, 0.85);
	border-radius: 50%;
	transform: translate(-50%, -50%);
	pointer-events: none;
}
.relief-gl { position: relative; flex: 1; min-height: 0; }
.relief-bar {
	position: absolute;
	z-index: 2;
	top: 0;
	left: 0;
	right: 0;
	height: 2px;
	background: #c4b8a4;
	transform-origin: left center;
}
.relief-density { display: flex; flex-wrap: wrap; gap: 4px; margin-left: auto; }
.relief-density .is-on { background: #3a342c; border-color: #c4b8a4; color: #f3efe7; }
.relief-status {
	margin: 0;
	padding: 8px 10px;
	border-top: 1px solid #2a312e;
	color: #8d968f;
}
@media (max-width: 860px) {
	.relief-shell {
		grid-template-columns: 1fr;
		grid-template-rows: minmax(132px, 32%) minmax(0, 1fr) minmax(0, 1fr);
	}
	.relief-tools { border-right: 0; border-bottom: 1px solid #2a312e; }
	.relief-draw { border-right: 0; border-bottom: 1px solid #2a312e; }
	.relief-palette { display: flex; gap: 8px; align-items: flex-start; }
	.relief-kicker { flex: none; align-self: center; margin: 0; }
	.relief-tool { flex: none; min-width: 180px; }
	.relief-new { width: auto; margin-top: 0; align-self: center; }
}
`;