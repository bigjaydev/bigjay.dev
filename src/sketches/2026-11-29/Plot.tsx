import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type CSSProperties,
	type PointerEvent as REPointerEvent,
} from "react";
import { BY_ID, CATALOG, GROUND, KINDS, type GroundKind, type ItemKind } from "./catalog";
import {
	LOT_MAX,
	LOT_MIN,
	OPENING_DEFAULTS,
	clampItemsToLot,
	clampOpeningAlong,
	defaultLot,
	emptyBuilds,
	emptyGrid,
	nearestWall,
	resizeGrid,
	seedGarden,
	snapPoint,
	uid,
	type Builds,
	type LotState,
	type Opening,
	type PlacedItem,
	type Slab,
	type Wall,
	type WallHit,
} from "./garden";
import Plan2D, { type Plan2DHandle, type Tool } from "./Plan2D";
import { clearPlot as clearStoredPlot, initialPlot, savePlot } from "./persist";
import View3D from "./View3D";

const FONT =
	"@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;700&family=Figtree:wght@400;500;600;700&display=swap');";

type ViewMode = "plan" | "walk";

type Snapshot = {
	lot: LotState;
	builds: Builds;
	grid: GroundKind[];
	items: PlacedItem[];
};

function cloneSnap(s: Snapshot): Snapshot {
	return {
		lot: { ...s.lot },
		builds: {
			walls: s.builds.walls.map((w) => ({ ...w })),
			slabs: s.builds.slabs.map((sl) => ({ ...sl })),
			openings: s.builds.openings.map((o) => ({ ...o })),
		},
		grid: s.grid.slice(),
		items: s.items.map((it) => ({ ...it })),
	};
}

export default function Plot() {
	const boot = useRef(initialPlot());
	const planRef = useRef<Plan2DHandle>(null);
	const [lot, setLot] = useState<LotState>(boot.current.lot);
	const [builds, setBuilds] = useState<Builds>(boot.current.builds);
	const [grid, setGrid] = useState<GroundKind[]>(boot.current.grid);
	const [items, setItems] = useState<PlacedItem[]>(boot.current.items);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [tool, setTool] = useState<Tool>({ mode: "select" });
	const [kindTab, setKindTab] = useState<ItemKind>("build");
	const [view, setView] = useState<ViewMode>(boot.current.view ?? "plan");
	const [lotWInput, setLotWInput] = useState(String(boot.current.lot.w));
	const [lotDInput, setLotDInput] = useState(String(boot.current.lot.d));
	const [paletteDrag, setPaletteDrag] = useState<{
		catalogId: string;
		clientX: number;
		clientY: number;
	} | null>(null);
	const [paletteGhost, setPaletteGhost] = useState<{
		catalogId: string;
		x: number;
		z: number;
	} | null>(null);

	const stateRef = useRef<Snapshot>({
		lot: boot.current.lot,
		builds: boot.current.builds,
		grid: boot.current.grid,
		items: boot.current.items,
	});
	stateRef.current = { lot, builds, grid, items };
	const undoStack = useRef<Snapshot[]>([]);
	const redoStack = useRef<Snapshot[]>([]);

	const checkpoint = useCallback(() => {
		undoStack.current.push(cloneSnap(stateRef.current));
		if (undoStack.current.length > 80) undoStack.current.shift();
		redoStack.current = [];
	}, []);

	const restore = useCallback((snap: Snapshot) => {
		setLot(snap.lot);
		setBuilds(snap.builds);
		setGrid(snap.grid);
		setItems(snap.items);
		setLotWInput(String(snap.lot.w));
		setLotDInput(String(snap.lot.d));
		setSelectedId(null);
	}, []);

	const undo = useCallback(() => {
		if (!undoStack.current.length) return;
		redoStack.current.push(cloneSnap(stateRef.current));
		const prev = undoStack.current.pop()!;
		restore(prev);
	}, [restore]);

	const redo = useCallback(() => {
		if (!redoStack.current.length) return;
		undoStack.current.push(cloneSnap(stateRef.current));
		const next = redoStack.current.pop()!;
		restore(next);
	}, [restore]);

	useEffect(() => {
		savePlot({ lot, builds, grid, items, view });
	}, [lot, builds, grid, items, view]);

	const applyLotSize = useCallback(
		(nextW: number, nextD: number) => {
			const w = Math.min(LOT_MAX, Math.max(LOT_MIN, Math.round(nextW * 10) / 10));
			const d = Math.min(LOT_MAX, Math.max(LOT_MIN, Math.round(nextD * 10) / 10));
			const next: LotState = { w, d };
			setLotWInput(String(w));
			setLotDInput(String(d));
			const prev = stateRef.current.lot;
			if (prev.w === w && prev.d === d) return;
			checkpoint();
			setGrid((g) => resizeGrid(g, prev, next));
			setItems((its) => clampItemsToLot(its, next));
			setLot(next);
		},
		[checkpoint],
	);

	const onPaint = useCallback((cells: number[], ground: GroundKind) => {
		setGrid((prev) => {
			const next = prev.slice();
			for (const i of cells) next[i] = ground;
			return next;
		});
	}, []);

	const onPlace = useCallback(
		(catalogId: string, x: number, z: number) => {
			checkpoint();
			const id = uid();
			setItems((prev) => [
				...prev,
				{ uid: id, catalogId, x, z, rotation: Math.random() * Math.PI * 2 },
			]);
			setSelectedId(id);
			setTool({ mode: "select" });
		},
		[checkpoint],
	);

	const onMoveItem = useCallback((id: string, x: number, z: number) => {
		setItems((prev) => prev.map((it) => (it.uid === id ? { ...it, x, z } : it)));
	}, []);

	const onPlaceWall = useCallback(
		(wall: Omit<Wall, "uid">) => {
			checkpoint();
			const next: Wall = { ...wall, uid: uid("w") };
			setBuilds((b) => ({ ...b, walls: [...b.walls, next] }));
			setSelectedId(next.uid);
			setTool({ mode: "select" });
		},
		[checkpoint],
	);

	const onMoveWall = useCallback((id: string, patch: Partial<Wall>) => {
		setBuilds((b) => ({
			...b,
			walls: b.walls.map((w) => (w.uid === id ? { ...w, ...patch } : w)),
		}));
	}, []);

	const onPlaceSlab = useCallback(
		(kind: "pad" | "paving", x: number, z: number) => {
			checkpoint();
			const cat = BY_ID[kind];
			const fp = cat?.footprint ?? { w: 4, d: 4 };
			const slab: Slab = {
				uid: uid(kind === "pad" ? "pad" : "pv"),
				kind,
				x,
				z,
				w: fp.w,
				d: fp.d,
				rotation: 0,
			};
			setBuilds((b) => ({ ...b, slabs: [...b.slabs, slab] }));
			setSelectedId(slab.uid);
			setTool({ mode: "select" });
		},
		[checkpoint],
	);

	const onMoveSlab = useCallback((id: string, x: number, z: number) => {
		setBuilds((b) => ({
			...b,
			slabs: b.slabs.map((s) => (s.uid === id ? { ...s, x, z } : s)),
		}));
	}, []);

	const onResizeSlab = useCallback((id: string, patch: Pick<Slab, "x" | "z" | "w" | "d">) => {
		setBuilds((b) => ({
			...b,
			slabs: b.slabs.map((s) => (s.uid === id ? { ...s, ...patch } : s)),
		}));
	}, []);

	const onPlaceOpening = useCallback(
		(kind: "door" | "window", hit: WallHit) => {
			checkpoint();
			const defaults = OPENING_DEFAULTS[kind];
			const along = clampOpeningAlong(hit.wall, hit.along, defaults.width);
			const opening: Opening = {
				uid: uid(kind === "door" ? "d" : "win"),
				kind,
				wallId: hit.wall.uid,
				along,
				...defaults,
			};
			setBuilds((b) => ({ ...b, openings: [...b.openings, opening] }));
			setSelectedId(opening.uid);
			setTool({ mode: "select" });
		},
		[checkpoint],
	);

	const onMoveOpening = useCallback((id: string, hit: WallHit) => {
		setBuilds((b) => ({
			...b,
			openings: b.openings.map((o) => {
				if (o.uid !== id) return o;
				return {
					...o,
					wallId: hit.wall.uid,
					along: clampOpeningAlong(hit.wall, hit.along, o.width),
				};
			}),
		}));
	}, []);

	const onEditSelect = useCallback((id: string | null) => {
		setSelectedId(id);
		if (id) setTool({ mode: "select" });
	}, []);

	const onDelete = useCallback(
		(id: string) => {
			checkpoint();
			setItems((prev) => prev.filter((it) => it.uid !== id));
			setBuilds((b) => ({
				walls: b.walls.filter((w) => w.uid !== id),
				slabs: b.slabs.filter((s) => s.uid !== id),
				openings: b.openings.filter((o) => o.uid !== id && o.wallId !== id),
			}));
			setSelectedId(null);
		},
		[checkpoint],
	);

	useEffect(() => {
		if (view !== "plan") return;
		const inField = (t: EventTarget | null) => {
			const el = t as HTMLElement | null;
			return (
				!!el &&
				(el.tagName === "INPUT" ||
					el.tagName === "TEXTAREA" ||
					el.tagName === "SELECT" ||
					el.isContentEditable)
			);
		};
		const onKey = (e: KeyboardEvent) => {
			if (inField(e.target)) return;

			const mod = e.ctrlKey || e.metaKey;
			if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
				e.preventDefault();
				undo();
				return;
			}
			if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
				e.preventDefault();
				redo();
				return;
			}

			if (e.key === "Escape") {
				e.preventDefault();
				setSelectedId(null);
				setTool({ mode: "select" });
				return;
			}

			if (e.key !== "Delete" && e.key !== "Backspace") return;
			if (!selectedId) return;
			e.preventDefault();
			onDelete(selectedId);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [view, selectedId, onDelete, undo, redo]);

	/** Palette → plan drag */
	useEffect(() => {
		if (!paletteDrag) return;
		const onMove = (e: PointerEvent) => {
			setPaletteDrag((d) => (d ? { ...d, clientX: e.clientX, clientY: e.clientY } : null));
			const world = planRef.current?.worldFromClient(e.clientX, e.clientY) ?? null;
			if (world) {
				setPaletteGhost({ catalogId: paletteDrag.catalogId, x: world.x, z: world.z });
			} else {
				setPaletteGhost(null);
			}
		};
		const onUp = (e: PointerEvent) => {
			const catalogId = paletteDrag.catalogId;
			const world = planRef.current?.worldFromClient(e.clientX, e.clientY);
			setPaletteDrag(null);
			setPaletteGhost(null);
			if (!world) return;

			const { x, z } = world;
			if (Math.abs(x) > lot.w / 2 - 0.2 || Math.abs(z) > lot.d / 2 - 0.2) return;

			if (catalogId === "pad" || catalogId === "paving") {
				const p = snapPoint(x, z);
				onPlaceSlab(catalogId, p.x, p.z);
				return;
			}
			if (catalogId === "door" || catalogId === "window") {
				const hit = nearestWall(x, z, builds.walls);
				if (hit) onPlaceOpening(catalogId, hit);
				return;
			}
			if (catalogId === "wall") {
				const p = snapPoint(x, z);
				const half = 2;
				onPlaceWall({ x0: p.x - half, z0: p.z, x1: p.x + half, z1: p.z });
				return;
			}
			onPlace(catalogId, x, z);
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		return () => {
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
		};
	}, [paletteDrag, lot.w, lot.d, builds.walls, onPlace, onPlaceSlab, onPlaceOpening, onPlaceWall]);

	const startPaletteDrag = (catalogId: string, e: REPointerEvent) => {
		e.preventDefault();
		setTool({ mode: "select" });
		setPaletteDrag({ catalogId, clientX: e.clientX, clientY: e.clientY });
		const world = planRef.current?.worldFromClient(e.clientX, e.clientY);
		if (world) setPaletteGhost({ catalogId, x: world.x, z: world.z });
	};

	const clearAll = () => {
		checkpoint();
		setItems([]);
		setBuilds(emptyBuilds());
		setGrid(emptyGrid(lot, "soil"));
		setSelectedId(null);
		setTool({ mode: "select" });
	};

	const reset = () => {
		checkpoint();
		clearStoredPlot();
		const next = seedGarden(defaultLot());
		setLot(next.lot);
		setBuilds(next.builds);
		setGrid(next.grid);
		setItems(next.items);
		setView("plan");
		setLotWInput(String(next.lot.w));
		setLotDInput(String(next.lot.d));
		setSelectedId(null);
		setTool({ mode: "select" });
	};

	const palette = CATALOG.filter((c) => c.kind === kindTab);
	const selectedSlab = builds.slabs.find((s) => s.uid === selectedId);

	return (
		<div
			className="plot-root"
			style={{
				height: "calc(100dvh - 13.5rem)",
				minHeight: 480,
				display: "flex",
				flexDirection: "column",
				fontFamily: "Figtree, system-ui, sans-serif",
				color: "#2a2418",
				borderRadius: 16,
				overflow: "hidden",
				border: "1px solid #c4b496",
				background:
					"linear-gradient(160deg, #eef4e4 0%, #e4ecd4 40%, #d8e4ec 100%)",
				boxShadow: "0 12px 40px rgba(40, 50, 30, 0.12)",
			}}
		>
			<style>{FONT}</style>

			<header
				style={{
					display: "flex",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 12,
					padding: "12px 16px",
					background:
						"linear-gradient(90deg, rgba(255,252,245,0.92), rgba(232,240,220,0.85))",
					borderBottom: "1px solid #c8bca0",
					flexShrink: 0,
				}}
			>
				<div>
					<h1
						style={{
							margin: 0,
							fontFamily: "Fraunces, Georgia, serif",
							fontSize: "1.45rem",
							fontWeight: 700,
							letterSpacing: "-0.02em",
							lineHeight: 1.1,
							color: "#1e2e18",
						}}
					>
						Plot
					</h1>
					<p style={{ margin: "2px 0 0", fontSize: 12, color: "#5a6a48", opacity: 0.9 }}>
						{view === "plan"
							? "Drag from the palette · click to edit · Delete to remove"
							: "Drag to look around · scroll to zoom"}
					</p>
				</div>

				<div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
					<div
						role="tablist"
						aria-label="View mode"
						style={{
							display: "flex",
							background: "#1e2a18",
							borderRadius: 10,
							padding: 3,
						}}
					>
						{(
							[
								["plan", "Plan"],
								["walk", "3D walk"],
							] as const
						).map(([id, label]) => (
							<button
								key={id}
								type="button"
								role="tab"
								aria-selected={view === id}
								onClick={() => setView(id)}
								style={{
									border: "none",
									cursor: "pointer",
									padding: "7px 14px",
									borderRadius: 8,
									fontSize: 13,
									fontWeight: 600,
									fontFamily: "inherit",
									background: view === id ? "#d8ecb0" : "transparent",
									color: view === id ? "#1a2814" : "#c8d8b0",
								}}
							>
								{label}
							</button>
						))}
					</div>
					<button type="button" onClick={clearAll} style={ghostBtn}>
						Clear
					</button>
					<button type="button" onClick={reset} style={ghostBtn}>
						Reset
					</button>
				</div>
			</header>

			<div style={{ display: "flex", flex: 1, minHeight: 0 }}>
				{view === "plan" && (
					<aside
						style={{
							width: 212,
							flexShrink: 0,
							display: "flex",
							flexDirection: "column",
							gap: 10,
							padding: 12,
							background: "rgba(255,250,240,0.72)",
							borderRight: "1px solid #c8bca0",
							overflowY: "auto",
						}}
					>
						<section>
							<p style={sectionLabel}>Lot size (m)</p>
							<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
								<label style={fieldLabel}>
									Width
									<input
										type="number"
										min={LOT_MIN}
										max={LOT_MAX}
										step={0.5}
										value={lotWInput}
										onChange={(e) => setLotWInput(e.target.value)}
										onBlur={() =>
											applyLotSize(Number(lotWInput) || lot.w, Number(lotDInput) || lot.d)
										}
										onKeyDown={(e) => {
											if (e.key === "Enter")
												applyLotSize(
													Number(lotWInput) || lot.w,
													Number(lotDInput) || lot.d,
												);
										}}
										style={numInput}
									/>
								</label>
								<label style={fieldLabel}>
									Depth
									<input
										type="number"
										min={LOT_MIN}
										max={LOT_MAX}
										step={0.5}
										value={lotDInput}
										onChange={(e) => setLotDInput(e.target.value)}
										onBlur={() =>
											applyLotSize(Number(lotWInput) || lot.w, Number(lotDInput) || lot.d)
										}
										onKeyDown={(e) => {
											if (e.key === "Enter")
												applyLotSize(
													Number(lotWInput) || lot.w,
													Number(lotDInput) || lot.d,
												);
										}}
										style={numInput}
									/>
								</label>
							</div>
						</section>

						<section>
							<p style={sectionLabel}>Tools</p>
							<button
								type="button"
								onClick={() => setTool({ mode: "select" })}
								style={toolBtn(tool.mode === "select")}
							>
								Select / move
							</button>
							<button
								type="button"
								onClick={() => {
									setTool({ mode: "ruler" });
									setSelectedId(null);
								}}
								style={toolBtn(tool.mode === "ruler")}
							>
								Ruler
							</button>
						</section>

						{selectedSlab && (
							<section>
								<p style={sectionLabel}>
									{selectedSlab.kind === "pad" ? "Pad" : "Paving"} size (m)
								</p>
								<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
									<label style={fieldLabel}>
										Width
										<input
											type="number"
											min={1}
											max={40}
											step={0.25}
											value={selectedSlab.w}
											onChange={(e) => {
												const w = Math.max(1, Number(e.target.value) || 1);
												onResizeSlab(selectedSlab.uid, {
													x: selectedSlab.x,
													z: selectedSlab.z,
													w,
													d: selectedSlab.d,
												});
											}}
											style={numInput}
										/>
									</label>
									<label style={fieldLabel}>
										Depth
										<input
											type="number"
											min={1}
											max={40}
											step={0.25}
											value={selectedSlab.d}
											onChange={(e) => {
												const d = Math.max(1, Number(e.target.value) || 1);
												onResizeSlab(selectedSlab.uid, {
													x: selectedSlab.x,
													z: selectedSlab.z,
													w: selectedSlab.w,
													d,
												});
											}}
											style={numInput}
										/>
									</label>
								</div>
							</section>
						)}

						<section>
							<p style={sectionLabel}>Ground</p>
							<div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
								{(Object.keys(GROUND) as GroundKind[]).map((g) => (
									<button
										key={g}
										type="button"
										onClick={() => setTool({ mode: "paint", ground: g })}
										style={{
											...toolBtn(tool.mode === "paint" && tool.ground === g),
											display: "flex",
											alignItems: "center",
											gap: 6,
											padding: "6px 8px",
											fontSize: 12,
										}}
									>
										<span
											style={{
												width: 12,
												height: 12,
												borderRadius: 3,
												background: GROUND[g].plan,
												border: "1px solid #5a5040",
												flexShrink: 0,
											}}
										/>
										{GROUND[g].label}
									</button>
								))}
							</div>
						</section>

						<section style={{ flex: 1 }}>
							<p style={sectionLabel}>Place · drag onto plan</p>
							<div
								style={{
									display: "grid",
									gridTemplateColumns: "1fr 1fr",
									gap: 4,
									marginBottom: 8,
								}}
							>
								{KINDS.map((k) => (
									<button
										key={k.id}
										type="button"
										onClick={() => setKindTab(k.id)}
										style={{
											border: "none",
											cursor: "pointer",
											padding: "5px 0",
											borderRadius: 6,
											fontSize: 11,
											fontWeight: 600,
											fontFamily: "inherit",
											background: kindTab === k.id ? "#2a3a20" : "#e8e0d0",
											color: kindTab === k.id ? "#e8f0d8" : "#4a4030",
										}}
									>
										{k.label}
									</button>
								))}
							</div>
							<div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
								{palette.map((c) => (
									<button
										key={c.id}
										type="button"
										onPointerDown={(e) => startPaletteDrag(c.id, e)}
										style={{
											...toolBtn(false),
											display: "flex",
											alignItems: "center",
											gap: 8,
											textAlign: "left",
											cursor: "grab",
											touchAction: "none",
										}}
									>
										<span
											style={{
												width: 18,
												height: 18,
												borderRadius:
													c.kind === "feature" || c.kind === "build" ? 4 : "50%",
												background: c.fill,
												border: `1.5px solid ${c.stroke}`,
												flexShrink: 0,
											}}
										/>
										{c.label}
									</button>
								))}
							</div>
						</section>
					</aside>
				)}

				<main style={{ flex: 1, minWidth: 0, position: "relative" }}>
					{view === "plan" ? (
						<Plan2D
							ref={planRef}
							lot={lot}
							builds={builds}
							grid={grid}
							items={items}
							selectedId={selectedId}
							tool={tool}
							paletteGhost={paletteGhost}
							onEditSelect={onEditSelect}
							onMoveItem={onMoveItem}
							onPaint={onPaint}
							onMoveWall={onMoveWall}
							onMoveSlab={onMoveSlab}
							onResizeSlab={onResizeSlab}
							onMoveOpening={onMoveOpening}
							onGestureStart={checkpoint}
						/>
					) : (
						<View3D lot={lot} builds={builds} grid={grid} items={items} />
					)}

					{view === "plan" && (
						<div
							style={{
								position: "absolute",
								left: 12,
								bottom: 12,
								padding: "6px 10px",
								borderRadius: 8,
								background: "rgba(30, 40, 24, 0.78)",
								color: "#e8f0d4",
								fontSize: 12,
								pointerEvents: "none",
							}}
						>
							{paletteDrag
								? "Drop on the plan to place"
								: tool.mode === "select" && selectedId
									? builds.walls.some((w) => w.uid === selectedId)
										? "Wall ends snap axis-aligned on the 0.25 m grid · drag yellow points"
										: "Edit mode · snap grid 0.25 m · Delete removes · Ctrl+Z undo"
									: tool.mode === "select"
										? "Click to edit · drag from palette · Ctrl+Z undo"
										: tool.mode === "paint"
											? `Brush: ${GROUND[tool.ground].label}`
											: tool.mode === "ruler"
												? "Click start point · move · click end point"
												: null}
						</div>
					)}

					{paletteDrag && (
						<div
							style={{
								position: "fixed",
								left: paletteDrag.clientX + 12,
								top: paletteDrag.clientY + 12,
								pointerEvents: "none",
								zIndex: 50,
								padding: "4px 8px",
								borderRadius: 6,
								background: "#1e2a18",
								color: "#e8f0d4",
								fontSize: 12,
								fontWeight: 600,
							}}
						>
							{BY_ID[paletteDrag.catalogId]?.label ?? "Place"}
						</div>
					)}
				</main>
			</div>
		</div>
	);
}

const sectionLabel: CSSProperties = {
	margin: "0 0 6px",
	fontSize: 10,
	fontWeight: 700,
	letterSpacing: "0.08em",
	textTransform: "uppercase",
	color: "#6a5a40",
};

const fieldLabel: CSSProperties = {
	display: "flex",
	flexDirection: "column",
	gap: 3,
	fontSize: 11,
	fontWeight: 600,
	color: "#4a4030",
};

const numInput: CSSProperties = {
	border: "1px solid #c8bca0",
	borderRadius: 6,
	padding: "6px 8px",
	fontSize: 13,
	fontFamily: "inherit",
	background: "#fffaf0",
	color: "#2a2418",
	width: "100%",
};

const ghostBtn: CSSProperties = {
	border: "1px solid #a89878",
	background: "rgba(255,252,245,0.85)",
	color: "#2a2418",
	borderRadius: 8,
	padding: "7px 12px",
	fontSize: 13,
	fontWeight: 600,
	fontFamily: "inherit",
	cursor: "pointer",
};

function toolBtn(active: boolean): CSSProperties {
	return {
		border: active ? "1.5px solid #2a3a20" : "1px solid #c8bca0",
		background: active ? "#d4e8a8" : "rgba(255,252,245,0.9)",
		color: "#2a2418",
		borderRadius: 8,
		padding: "7px 10px",
		fontSize: 13,
		fontWeight: 600,
		fontFamily: "inherit",
		cursor: "pointer",
		width: "100%",
		marginBottom: 4,
	};
}
