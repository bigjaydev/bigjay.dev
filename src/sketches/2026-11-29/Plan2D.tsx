import {
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
	forwardRef,
	type PointerEvent as REPointerEvent,
} from "react";
import { BY_ID, GROUND, type GroundKind } from "./catalog";
import {
	cellIndex,
	gridSize,
	nearestWall,
	openingPose,
	snapMetric,
	snapPoint,
	snapToWallEnds,
	snapWallEnd,
	wallLength,
	worldToCell,
	type Builds,
	type LotState,
	type Opening,
	type PlacedItem,
	type Slab,
	type Wall,
	type WallHit,
} from "./garden";

export type Tool =
	| { mode: "select" }
	| { mode: "paint"; ground: GroundKind }
	| { mode: "ruler" };

export type Plan2DHandle = {
	worldFromClient: (clientX: number, clientY: number) => { x: number; z: number } | null;
};

type ResizeHandle = "e" | "w" | "n" | "s" | "ne" | "nw" | "se" | "sw";

type Props = {
	lot: LotState;
	builds: Builds;
	grid: GroundKind[];
	items: PlacedItem[];
	selectedId: string | null;
	tool: Tool;
	/** Ghost while dragging from the palette */
	paletteGhost: { catalogId: string; x: number; z: number } | null;
	onEditSelect: (id: string | null) => void;
	onMoveItem: (id: string, x: number, z: number) => void;
	onPaint: (cells: number[], ground: GroundKind) => void;
	onMoveWall: (id: string, patch: Partial<Wall>) => void;
	onMoveSlab: (id: string, x: number, z: number) => void;
	onResizeSlab: (id: string, patch: Pick<Slab, "x" | "z" | "w" | "d">) => void;
	onMoveOpening: (id: string, hit: WallHit) => void;
	/** Fired once at the start of a paint stroke or drag-edit so undo can checkpoint. */
	onGestureStart: () => void;
};

function clientToWorld(
	svg: SVGSVGElement,
	clientX: number,
	clientY: number,
): { x: number; z: number } {
	const pt = svg.createSVGPoint();
	pt.x = clientX;
	pt.y = clientY;
	const ctm = svg.getScreenCTM();
	if (ctm) {
		const local = pt.matrixTransform(ctm.inverse());
		return { x: local.x, z: local.y };
	}
	// Fallback if CTM is unavailable
	const rect = svg.getBoundingClientRect();
	const vb = svg.viewBox.baseVal;
	const sx = vb.width / Math.max(1, rect.width);
	const sy = vb.height / Math.max(1, rect.height);
	return {
		x: vb.x + (clientX - rect.left) * sx,
		z: vb.y + (clientY - rect.top) * sy,
	};
}

/** Snap candidates for the ruler: slab corners/edges, wall ends/mids, plant centres. */
function measureSnapPoints(builds: Builds, items: PlacedItem[]): { x: number; z: number }[] {
	const pts: { x: number; z: number }[] = [];
	for (const s of builds.slabs) {
		const hw = s.w / 2;
		const hd = s.d / 2;
		const corners = [
			[-hw, -hd],
			[hw, -hd],
			[hw, hd],
			[-hw, hd],
			[0, -hd],
			[0, hd],
			[-hw, 0],
			[hw, 0],
		] as const;
		const c = Math.cos(s.rotation);
		const sn = Math.sin(s.rotation);
		for (const [lx, lz] of corners) {
			pts.push({
				x: s.x + lx * c - lz * sn,
				z: s.z + lx * sn + lz * c,
			});
		}
	}
	for (const w of builds.walls) {
		pts.push({ x: w.x0, z: w.z0 }, { x: w.x1, z: w.z1 });
		pts.push({ x: (w.x0 + w.x1) / 2, z: (w.z0 + w.z1) / 2 });
		const len = wallLength(w);
		if (len > 1) {
			const n = Math.min(20, Math.floor(len / 0.5));
			for (let i = 1; i < n; i++) {
				const t = i / n;
				pts.push({
					x: w.x0 + (w.x1 - w.x0) * t,
					z: w.z0 + (w.z1 - w.z0) * t,
				});
			}
		}
	}
	for (const it of items) pts.push({ x: it.x, z: it.z });
	return pts;
}

function snapMeasure(
	x: number,
	z: number,
	builds: Builds,
	items: PlacedItem[],
	maxDist = 0.55,
): { x: number; z: number } {
	const pts = measureSnapPoints(builds, items);
	let best = { x, z, d: maxDist };
	for (const p of pts) {
		const d = Math.hypot(x - p.x, z - p.z);
		if (d < best.d) best = { x: p.x, z: p.z, d };
	}
	if (best.d < maxDist) return { x: best.x, z: best.z };
	// Light grid when not near geometry — keep the click location, don't jump to origin
	return snapPoint(x, z, 0.25);
}

function hitSlab(x: number, z: number, slab: Slab) {
	const c = Math.cos(-slab.rotation);
	const s = Math.sin(-slab.rotation);
	const lx = (x - slab.x) * c - (z - slab.z) * s;
	const lz = (x - slab.x) * s + (z - slab.z) * c;
	return Math.abs(lx) <= slab.w / 2 && Math.abs(lz) <= slab.d / 2;
}

function hitWall(x: number, z: number, wall: Wall, maxDist = 0.35) {
	const len = wallLength(wall);
	if (len < 1e-6) return false;
	const dx = wall.x1 - wall.x0;
	const dz = wall.z1 - wall.z0;
	let t = ((x - wall.x0) * dx + (z - wall.z0) * dz) / (len * len);
	t = Math.max(0, Math.min(1, t));
	const px = wall.x0 + dx * t;
	const pz = wall.z0 + dz * t;
	return Math.hypot(x - px, z - pz) <= maxDist;
}

function handlePos(slab: Slab, h: ResizeHandle) {
	const hx = h.includes("e") ? 1 : h.includes("w") ? -1 : 0;
	const hz = h.includes("s") ? 1 : h.includes("n") ? -1 : 0;
	return { x: (hx * slab.w) / 2, z: (hz * slab.d) / 2 };
}

function resizeFromHandle(
	orig: Slab,
	handle: ResizeHandle,
	wx: number,
	wz: number,
): Pick<Slab, "x" | "z" | "w" | "d"> {
	const min = 1;
	let left = orig.x - orig.w / 2;
	let right = orig.x + orig.w / 2;
	let top = orig.z - orig.d / 2;
	let bottom = orig.z + orig.d / 2;
	const p = snapPoint(wx, wz);

	if (handle.includes("e")) right = Math.max(left + min, p.x);
	if (handle.includes("w")) left = Math.min(right - min, p.x);
	if (handle.includes("s")) bottom = Math.max(top + min, p.z);
	if (handle.includes("n")) top = Math.min(bottom - min, p.z);

	left = snapMetric(left);
	right = snapMetric(right);
	top = snapMetric(top);
	bottom = snapMetric(bottom);
	if (right - left < min) right = left + min;
	if (bottom - top < min) bottom = top + min;

	return {
		x: (left + right) / 2,
		z: (top + bottom) / 2,
		w: right - left,
		d: bottom - top,
	};
}

const Plan2D = forwardRef<Plan2DHandle, Props>(function Plan2D(
	{
		lot,
		builds,
		grid,
		items,
		selectedId,
		tool,
		paletteGhost,
		onEditSelect,
		onMoveItem,
		onPaint,
		onMoveWall,
		onMoveSlab,
		onResizeSlab,
		onMoveOpening,
		onGestureStart,
	},
	ref,
) {
	const svgRef = useRef<SVGSVGElement>(null);
	const dragRef = useRef<
		| { kind: "item"; id: string; ox: number; oz: number }
		| { kind: "opening"; id: string }
		| { kind: "slab"; id: string; ox: number; oz: number }
		| { kind: "resize"; id: string; handle: ResizeHandle; orig: Slab }
		| {
				kind: "wall";
				id: string;
				mode: "body" | "a" | "b";
				ox: number;
				oz: number;
				orig: Wall;
		  }
		| null
	>(null);
	const paintRef = useRef(false);
	const painted = useRef<Set<number>>(new Set());
	/** First click placed; mouse moves second point until second click. */
	const [rulerAnchor, setRulerAnchor] = useState<{ x: number; z: number } | null>(null);
	const [hoverCell, setHoverCell] = useState<{ col: number; row: number } | null>(null);
	const [ruler, setRuler] = useState<{
		x0: number;
		z0: number;
		x1: number;
		z1: number;
	} | null>(null);

	useEffect(() => {
		if (tool.mode !== "ruler") {
			setRulerAnchor(null);
			setRuler(null);
		}
	}, [tool.mode]);

	useImperativeHandle(ref, () => ({
		worldFromClient(clientX, clientY) {
			const svg = svgRef.current;
			if (!svg) return null;
			const rect = svg.getBoundingClientRect();
			if (
				clientX < rect.left ||
				clientX > rect.right ||
				clientY < rect.top ||
				clientY > rect.bottom
			) {
				return null;
			}
			return clientToWorld(svg, clientX, clientY);
		},
	}));

	const { cols } = gridSize(lot);
	const cellW = lot.w / cols;
	const cellH = lot.d / gridSize(lot).rows;
	const vb = {
		x: -lot.w / 2 - 0.6,
		y: -lot.d / 2 - 0.6,
		w: lot.w + 1.2,
		h: lot.d + 1.2,
	};

	const inLot = (x: number, z: number) =>
		Math.abs(x) < lot.w / 2 - 0.15 && Math.abs(z) < lot.d / 2 - 0.15;

	const paintAt = useCallback(
		(x: number, z: number) => {
			if (tool.mode !== "paint") return;
			const origin = worldToCell(x, z, lot);
			if (!origin) return;
			const { rows } = gridSize(lot);
			// Brush ~1.25 m across so ground paint feels usable
			const radius = 1;
			const cells: number[] = [];
			for (let dr = -radius; dr <= radius; dr++) {
				for (let dc = -radius; dc <= radius; dc++) {
					if (dc * dc + dr * dr > radius * radius + 0.25) continue;
					const col = origin.col + dc;
					const row = origin.row + dr;
					if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
					const idx = cellIndex(col, row, cols);
					if (painted.current.has(idx)) continue;
					painted.current.add(idx);
					cells.push(idx);
				}
			}
			if (cells.length) onPaint(cells, tool.ground);
		},
		[onPaint, tool, lot, cols],
	);

	const tryBeginEdit = (x: number, z: number): boolean => {
		const grab = () => {
			onGestureStart();
			return true;
		};
		// Resize handles on selected slab first
		const selectedSlab = builds.slabs.find((s) => s.uid === selectedId);
		if (selectedSlab) {
			const handles: ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
			for (const h of handles) {
				const hp = handlePos(selectedSlab, h);
				const wx = selectedSlab.x + hp.x;
				const wz = selectedSlab.z + hp.z;
				if (Math.hypot(x - wx, z - wz) < 0.35) {
					onEditSelect(selectedSlab.uid);
					dragRef.current = {
						kind: "resize",
						id: selectedSlab.uid,
						handle: h,
						orig: { ...selectedSlab },
					};
					return grab();
				}
			}
		}

		for (let i = builds.openings.length - 1; i >= 0; i--) {
			const o = builds.openings[i];
			const pose = openingPose(builds.walls, o);
			const r = Math.max(0.4, o.width * 0.35);
			if ((x - pose.x) ** 2 + (z - pose.z) ** 2 <= r * r) {
				onEditSelect(o.uid);
				dragRef.current = { kind: "opening", id: o.uid };
				return grab();
			}
		}

		for (let i = builds.walls.length - 1; i >= 0; i--) {
			const w = builds.walls[i];
			if (Math.hypot(x - w.x0, z - w.z0) < 0.45) {
				onEditSelect(w.uid);
				dragRef.current = { kind: "wall", id: w.uid, mode: "a", ox: 0, oz: 0, orig: { ...w } };
				return grab();
			}
			if (Math.hypot(x - w.x1, z - w.z1) < 0.45) {
				onEditSelect(w.uid);
				dragRef.current = { kind: "wall", id: w.uid, mode: "b", ox: 0, oz: 0, orig: { ...w } };
				return grab();
			}
			if (hitWall(x, z, w)) {
				onEditSelect(w.uid);
				dragRef.current = {
					kind: "wall",
					id: w.uid,
					mode: "body",
					ox: x - (w.x0 + w.x1) / 2,
					oz: z - (w.z0 + w.z1) / 2,
					orig: { ...w },
				};
				return grab();
			}
		}

		for (let i = builds.slabs.length - 1; i >= 0; i--) {
			const s = builds.slabs[i];
			if (hitSlab(x, z, s)) {
				onEditSelect(s.uid);
				dragRef.current = { kind: "slab", id: s.uid, ox: x - s.x, oz: z - s.z };
				return grab();
			}
		}

		for (let i = items.length - 1; i >= 0; i--) {
			const it = items[i];
			const cat = BY_ID[it.catalogId];
			if (!cat) continue;
			const dx = x - it.x;
			const dz = z - it.z;
			if (dx * dx + dz * dz <= cat.radius * cat.radius * 1.15) {
				onEditSelect(it.uid);
				dragRef.current = { kind: "item", id: it.uid, ox: x - it.x, oz: z - it.z };
				return grab();
			}
		}
		return false;
	};

	const onPointerDown = (e: REPointerEvent<SVGSVGElement>) => {
		const svg = svgRef.current;
		if (!svg) return;
		const { x, z } = clientToWorld(svg, e.clientX, e.clientY);

		if (tool.mode === "ruler") {
			const p = snapMeasure(x, z, builds, items);
			onEditSelect(null);
			if (!rulerAnchor) {
				setRulerAnchor(p);
				setRuler({ x0: p.x, z0: p.z, x1: p.x, z1: p.z });
			} else {
				setRuler({ x0: rulerAnchor.x, z0: rulerAnchor.z, x1: p.x, z1: p.z });
				setRulerAnchor(null);
			}
			return;
		}

		svg.setPointerCapture(e.pointerId);

		if (tool.mode === "paint") {
			onGestureStart();
			paintRef.current = true;
			painted.current = new Set();
			paintAt(x, z);
			onEditSelect(null);
			return;
		}

		// Always prefer edit/move when clicking existing stuff
		if (tryBeginEdit(x, z)) return;

		onEditSelect(null);
	};

	const onPointerMove = (e: REPointerEvent<SVGSVGElement>) => {
		const svg = svgRef.current;
		if (!svg) return;
		const { x, z } = clientToWorld(svg, e.clientX, e.clientY);
		setHoverCell(worldToCell(x, z, lot));

		if (tool.mode === "ruler" && rulerAnchor) {
			const end = snapMeasure(x, z, builds, items);
			setRuler({ x0: rulerAnchor.x, z0: rulerAnchor.z, x1: end.x, z1: end.z });
			return;
		}

		if (paintRef.current && tool.mode === "paint") {
			paintAt(x, z);
			return;
		}

		const drag = dragRef.current;
		if (!drag) return;

		if (drag.kind === "item") {
			const nx = x - drag.ox;
			const nz = z - drag.oz;
			if (inLot(nx, nz)) onMoveItem(drag.id, nx, nz);
		} else if (drag.kind === "slab") {
			const p = snapPoint(x - drag.ox, z - drag.oz);
			if (inLot(p.x, p.z)) onMoveSlab(drag.id, p.x, p.z);
		} else if (drag.kind === "resize") {
			onResizeSlab(drag.id, resizeFromHandle(drag.orig, drag.handle, x, z));
		} else if (drag.kind === "opening") {
			const hit = nearestWall(x, z, builds.walls);
			if (hit) onMoveOpening(drag.id, hit);
		} else if (drag.kind === "wall") {
			const others = builds.walls.filter((w) => w.uid !== drag.id);
			if (drag.mode === "a" || drag.mode === "b") {
				const fixed =
					drag.mode === "a"
						? { x: drag.orig.x1, z: drag.orig.z1 }
						: { x: drag.orig.x0, z: drag.orig.z0 };
				// Axis-aligned + 0.25 m — no diagonal / near-miss angles
				let end = snapWallEnd(fixed.x, fixed.z, x, z);
				// Join other wall corners only when already on that axis
				const join = snapToWallEnds(end.x, end.z, others, 0.4);
				if (
					(Math.abs(join.x - fixed.x) < 0.02 || Math.abs(join.z - fixed.z) < 0.02) &&
					Math.hypot(join.x - end.x, join.z - end.z) < 0.4
				) {
					end =
						Math.abs(join.x - fixed.x) <= Math.abs(join.z - fixed.z)
							? { x: fixed.x, z: join.z }
							: { x: join.x, z: fixed.z };
				}
				onMoveWall(
					drag.id,
					drag.mode === "a" ? { x0: end.x, z0: end.z } : { x1: end.x, z1: end.z },
				);
			} else {
				const cx = x - drag.ox;
				const cz = z - drag.oz;
				const mx = (drag.orig.x0 + drag.orig.x1) / 2;
				const mz = (drag.orig.z0 + drag.orig.z1) / 2;
				const dx = snapMetric(cx - mx);
				const dz = snapMetric(cz - mz);
				onMoveWall(drag.id, {
					x0: drag.orig.x0 + dx,
					z0: drag.orig.z0 + dz,
					x1: drag.orig.x1 + dx,
					z1: drag.orig.z1 + dz,
				});
			}
		}
	};

	const endPointer = (e: REPointerEvent<SVGSVGElement>) => {
		const svg = svgRef.current;
		if (svg?.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
		dragRef.current = null;
		paintRef.current = false;
		painted.current = new Set();
	};

	const selectedSlab = builds.slabs.find((s) => s.uid === selectedId) ?? null;
	const ghostCat = paletteGhost ? BY_ID[paletteGhost.catalogId] : null;

	return (
		<svg
			ref={svgRef}
			viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
			className="h-full w-full touch-none select-none"
			style={{ background: "#d8c9a8" }}
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={endPointer}
			onPointerCancel={endPointer}
			onPointerLeave={() => setHoverCell(null)}
			role="application"
			aria-label="Garden plan editor"
		>
			<defs>
				<pattern id="plot-hatch" width="0.8" height="0.8" patternUnits="userSpaceOnUse">
					<path d="M0 0.8 L0.8 0" stroke="#000" strokeOpacity="0.06" strokeWidth="0.05" />
				</pattern>
				<pattern id="pave-pat" width="0.5" height="0.5" patternUnits="userSpaceOnUse">
					<rect width="0.5" height="0.5" fill="#d4c8b0" />
					<path
						d="M0 0.5 H0.5 M0.5 0 V0.5"
						stroke="#8a7a60"
						strokeWidth="0.04"
						opacity="0.45"
					/>
				</pattern>
				<filter id="soft" x="-40%" y="-40%" width="180%" height="180%">
					<feDropShadow dx="0.05" dy="0.08" stdDeviation="0.08" floodOpacity="0.25" />
				</filter>
			</defs>

			<rect
				x={-lot.w / 2}
				y={-lot.d / 2}
				width={lot.w}
				height={lot.d}
				fill="#c4a882"
				stroke="#6a5a40"
				strokeWidth="0.12"
			/>

			{grid.map((g, i) => {
				const col = i % cols;
				const row = (i / cols) | 0;
				const x = -lot.w / 2 + col * cellW;
				const z = -lot.d / 2 + row * cellH;
				return (
					<rect
						key={i}
						x={x}
						y={z}
						width={cellW + 0.02}
						height={cellH + 0.02}
						fill={GROUND[g].plan}
					/>
				);
			})}

			<rect
				x={-lot.w / 2}
				y={-lot.d / 2}
				width={lot.w}
				height={lot.d}
				fill="url(#plot-hatch)"
				pointerEvents="none"
			/>

			{tool.mode === "select" && selectedId && (
				<SnapGridOverlay lot={lot} step={0.25} />
			)}

			<text
				x={0}
				y={-lot.d / 2 - 0.25}
				textAnchor="middle"
				fill="#5a4a30"
				fontSize="0.55"
				fontFamily="Figtree, system-ui, sans-serif"
			>
				{lot.w.toFixed(1)} m
			</text>
			<text
				x={-lot.w / 2 - 0.25}
				y={0}
				textAnchor="middle"
				fill="#5a4a30"
				fontSize="0.55"
				fontFamily="Figtree, system-ui, sans-serif"
				transform={`rotate(-90 ${-lot.w / 2 - 0.25} 0)`}
			>
				{lot.d.toFixed(1)} m
			</text>

			{builds.slabs.map((s) => {
				const selected = s.uid === selectedId;
				return (
					<g
						key={s.uid}
						transform={`translate(${s.x} ${s.z}) rotate(${(s.rotation * 180) / Math.PI})`}
						filter="url(#soft)"
					>
						<rect
							x={-s.w / 2}
							y={-s.d / 2}
							width={s.w}
							height={s.d}
							fill={s.kind === "pad" ? "#c8c0b4" : "url(#pave-pat)"}
							stroke={selected ? "#1a2a14" : "#7a7468"}
							strokeWidth={selected ? 0.12 : 0.08}
							opacity={
								tool.mode === "paint" ? 0.35 : s.kind === "pad" ? 0.92 : 0.88
							}
						/>
						{s.kind === "pad" && tool.mode !== "paint" && (
							<text
								textAnchor="middle"
								dominantBaseline="middle"
								fill="#5a5040"
								fontSize="0.55"
								fontFamily="Figtree, system-ui, sans-serif"
								opacity="0.55"
							>
								Pad · {s.w.toFixed(1)}×{s.d.toFixed(1)} m
							</text>
						)}
						{selected &&
							(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as ResizeHandle[]).map(
								(h) => {
									const p = handlePos(s, h);
									return (
										<rect
											key={h}
											x={p.x - 0.18}
											y={p.z - 0.18}
											width={0.36}
											height={0.36}
											fill="#d8ecb0"
											stroke="#1a2a14"
											strokeWidth="0.06"
											style={{ cursor: "nwse-resize" }}
										/>
									);
								},
							)}
					</g>
				);
			})}

			{builds.walls.map((w) => {
				const selected = w.uid === selectedId;
				const len = wallLength(w);
				return (
					<g key={w.uid} style={{ cursor: selected ? "move" : "pointer" }}>
						<line
							x1={w.x0}
							y1={w.z0}
							x2={w.x1}
							y2={w.z1}
							stroke={selected ? "#1a2a14" : "#5a4a38"}
							strokeWidth={selected ? 0.28 : 0.22}
							strokeLinecap="square"
						/>
						<line
							x1={w.x0}
							y1={w.z0}
							x2={w.x1}
							y2={w.z1}
							stroke="#efe6d6"
							strokeWidth={0.14}
							strokeLinecap="square"
						/>
						{selected && (
							<>
								{[
									[w.x0, w.z0],
									[w.x1, w.z1],
								].map(([cx, cz], i) => (
									<g key={i} style={{ cursor: "grab" }}>
										<circle cx={cx} cy={cz} r="0.28" fill="#1a2a14" opacity="0.15" />
										<circle
											cx={cx}
											cy={cz}
											r="0.16"
											fill="#f0e878"
											stroke="#1a2a14"
											strokeWidth="0.06"
										/>
									</g>
								))}
								{len > 0.4 && (
									<text
										x={(w.x0 + w.x1) / 2}
										y={(w.z0 + w.z1) / 2 - 0.35}
										textAnchor="middle"
										fill="#1a2a14"
										fontSize="0.38"
										fontFamily="Figtree, system-ui, sans-serif"
										fontWeight="600"
										pointerEvents="none"
									>
										{len.toFixed(2)} m
									</text>
								)}
							</>
						)}
					</g>
				);
			})}

			{ruler && <RulerOverlay measure={ruler} />}

			{builds.openings.map((o) => (
				<OpeningMark
					key={o.uid}
					walls={builds.walls}
					opening={o}
					selected={o.uid === selectedId}
				/>
			))}

			{tool.mode === "paint" && hoverCell && (
				<g pointerEvents="none" opacity="0.75">
					{([-1, 0, 1] as const).flatMap((dr) =>
						([-1, 0, 1] as const).map((dc) => {
							if (dc * dc + dr * dr > 1.25) return null;
							return (
								<rect
									key={`${dc},${dr}`}
									x={-lot.w / 2 + (hoverCell.col + dc) * cellW}
									y={-lot.d / 2 + (hoverCell.row + dr) * cellH}
									width={cellW}
									height={cellH}
									fill={GROUND[tool.ground].plan}
									stroke="#1a1a14"
									strokeWidth="0.04"
								/>
							);
						}),
					)}
				</g>
			)}

			{items.map((it) => {
				const cat = BY_ID[it.catalogId];
				if (!cat) return null;
				const selected = it.uid === selectedId;
				return (
					<g
						key={it.uid}
						transform={`translate(${it.x} ${it.z}) rotate(${(it.rotation * 180) / Math.PI})`}
						filter="url(#soft)"
						style={{ cursor: "grab" }}
					>
						{cat.kind === "tree" ? (
							<>
								<circle r={cat.radius} fill={cat.fill} stroke={cat.stroke} strokeWidth="0.08" />
								<circle r={cat.radius * 0.35} fill={cat.accent} opacity="0.85" />
							</>
						) : cat.kind === "plant" ? (
							<>
								<ellipse
									rx={cat.radius}
									ry={cat.radius * 0.85}
									fill={cat.fill}
									stroke={cat.stroke}
									strokeWidth="0.07"
								/>
								<circle r={cat.radius * 0.25} fill={cat.accent} opacity="0.7" />
							</>
						) : cat.id === "pond" || cat.id === "waterfall" ? (
							<>
								<ellipse
									rx={cat.radius}
									ry={cat.radius * 0.7}
									fill={cat.fill}
									stroke={cat.stroke}
									strokeWidth="0.09"
								/>
								<ellipse
									rx={cat.radius * 0.55}
									ry={cat.radius * 0.35}
									fill="#a8d4e8"
									opacity="0.55"
								/>
							</>
						) : (
							<rect
								x={-cat.radius}
								y={-cat.radius * 0.45}
								width={cat.radius * 2}
								height={cat.radius * 0.9}
								rx="0.08"
								fill={cat.fill}
								stroke={cat.stroke}
								strokeWidth="0.08"
							/>
						)}
						{selected && (
							<circle
								r={cat.radius + 0.25}
								fill="none"
								stroke="#1a2a14"
								strokeWidth="0.1"
								strokeDasharray="0.25 0.18"
							/>
						)}
					</g>
				);
			})}

			{/* Palette drag ghost */}
			{paletteGhost && ghostCat && (
				<g
					transform={`translate(${paletteGhost.x} ${paletteGhost.z})`}
					opacity="0.65"
					pointerEvents="none"
				>
					{ghostCat.id === "wall" ? (
						<>
							<line
								x1={-2}
								y1={0}
								x2={2}
								y2={0}
								stroke="#5a4a38"
								strokeWidth="0.22"
								strokeLinecap="square"
							/>
							<line
								x1={-2}
								y1={0}
								x2={2}
								y2={0}
								stroke="#efe6d6"
								strokeWidth="0.14"
								strokeLinecap="square"
							/>
							<circle cx={-2} cy={0} r="0.14" fill="#f0e878" stroke="#1a2a14" strokeWidth="0.05" />
							<circle cx={2} cy={0} r="0.14" fill="#f0e878" stroke="#1a2a14" strokeWidth="0.05" />
						</>
					) : ghostCat.id === "pad" || ghostCat.id === "paving" ? (
						<rect
							x={-(ghostCat.footprint?.w ?? 4) / 2}
							y={-(ghostCat.footprint?.d ?? 4) / 2}
							width={ghostCat.footprint?.w ?? 4}
							height={ghostCat.footprint?.d ?? 4}
							fill={ghostCat.fill}
							stroke={ghostCat.stroke}
							strokeWidth="0.1"
							strokeDasharray="0.2 0.12"
						/>
					) : ghostCat.id === "door" || ghostCat.id === "window" ? (
						<rect
							x={-0.5}
							y={-0.2}
							width={1}
							height={0.4}
							fill={ghostCat.fill}
							stroke={ghostCat.stroke}
							strokeWidth="0.08"
						/>
					) : (
						<circle
							r={ghostCat.radius}
							fill={ghostCat.fill}
							stroke={ghostCat.stroke}
							strokeWidth="0.08"
							strokeDasharray="0.2 0.12"
						/>
					)}
				</g>
			)}

			{selectedSlab && (
				<text
					x={selectedSlab.x}
					y={selectedSlab.z - selectedSlab.d / 2 - 0.35}
					textAnchor="middle"
					fill="#1a2a14"
					fontSize="0.45"
					fontFamily="Figtree, system-ui, sans-serif"
					pointerEvents="none"
				>
					Drag edges to resize
				</text>
			)}
		</svg>
	);
});

export default Plan2D;

/** 0.25 m snap grid — shown while editing so axis / metric snaps are visible. */
function SnapGridOverlay({ lot, step }: { lot: LotState; step: number }) {
	const x0 = -lot.w / 2;
	const x1 = lot.w / 2;
	const z0 = -lot.d / 2;
	const z1 = lot.d / 2;
	const verts: { x: number; major: boolean }[] = [];
	const horzs: { z: number; major: boolean }[] = [];
	const startX = Math.ceil(x0 / step) * step;
	const startZ = Math.ceil(z0 / step) * step;
	for (let x = startX; x <= x1 + 1e-9; x = Math.round((x + step) * 1000) / 1000) {
		const major = Math.abs(Math.round(x) - x) < 1e-6;
		verts.push({ x, major });
	}
	for (let z = startZ; z <= z1 + 1e-9; z = Math.round((z + step) * 1000) / 1000) {
		const major = Math.abs(Math.round(z) - z) < 1e-6;
		horzs.push({ z, major });
	}
	return (
		<g pointerEvents="none">
			{verts.map(({ x, major }) => (
				<line
					key={`v${x}`}
					x1={x}
					y1={z0}
					x2={x}
					y2={z1}
					stroke="#1a2a14"
					strokeWidth={major ? 0.03 : 0.012}
					opacity={major ? 0.32 : 0.14}
				/>
			))}
			{horzs.map(({ z, major }) => (
				<line
					key={`h${z}`}
					x1={x0}
					y1={z}
					x2={x1}
					y2={z}
					stroke="#1a2a14"
					strokeWidth={major ? 0.03 : 0.012}
					opacity={major ? 0.32 : 0.14}
				/>
			))}
		</g>
	);
}

function RulerOverlay({
	measure,
}: {
	measure: { x0: number; z0: number; x1: number; z1: number };
}) {
	const dx = measure.x1 - measure.x0;
	const dz = measure.z1 - measure.z0;
	const dist = Math.hypot(dx, dz);
	const midX = (measure.x0 + measure.x1) / 2;
	const midZ = (measure.z0 + measure.z1) / 2;
	const angle = Math.atan2(dz, dx);
	const nx = dist > 1e-6 ? -dz / dist : 0;
	const nz = dist > 1e-6 ? dx / dist : 1;
	const labelOff = 0.45;
	const ticks: { x: number; z: number }[] = [];
	const step = 1;
	if (dist > 0.01) {
		const n = Math.floor(dist / step);
		for (let i = 1; i <= n; i++) {
			const t = (i * step) / dist;
			if (t >= 0.999) break;
			ticks.push({ x: measure.x0 + dx * t, z: measure.z0 + dz * t });
		}
	}
	const absDx = Math.abs(dx);
	const absDz = Math.abs(dz);
	const label =
		absDx < 0.05
			? `${absDz.toFixed(2)} m`
			: absDz < 0.05
				? `${absDx.toFixed(2)} m`
				: `${dist.toFixed(2)} m  ·  Δ${absDx.toFixed(2)} × Δ${absDz.toFixed(2)}`;

	return (
		<g pointerEvents="none">
			<line
				x1={measure.x0}
				y1={measure.z0}
				x2={measure.x1}
				y2={measure.z1}
				stroke="#1a2a14"
				strokeWidth="0.08"
			/>
			<line
				x1={measure.x0}
				y1={measure.z0}
				x2={measure.x1}
				y2={measure.z1}
				stroke="#f0e878"
				strokeWidth="0.05"
			/>
			{/* End caps */}
			{[
				[measure.x0, measure.z0],
				[measure.x1, measure.z1],
			].map(([cx, cz], i) => (
				<g key={i}>
					<line
						x1={cx + nx * 0.22}
						y1={cz + nz * 0.22}
						x2={cx - nx * 0.22}
						y2={cz - nz * 0.22}
						stroke="#1a2a14"
						strokeWidth="0.08"
					/>
					<circle cx={cx} cy={cz} r="0.12" fill="#f0e878" stroke="#1a2a14" strokeWidth="0.05" />
				</g>
			))}
			{ticks.map((t, i) => (
				<line
					key={i}
					x1={t.x + nx * 0.12}
					y1={t.z + nz * 0.12}
					x2={t.x - nx * 0.12}
					y2={t.z - nz * 0.12}
					stroke="#1a2a14"
					strokeWidth="0.05"
					opacity="0.7"
				/>
			))}
			<g transform={`translate(${midX + nx * labelOff} ${midZ + nz * labelOff})`}>
				<rect
					x={-Math.min(4.2, 0.55 + label.length * 0.11)}
					y={-0.32}
					width={Math.min(8.4, 1.1 + label.length * 0.22)}
					height="0.64"
					rx="0.12"
					fill="#1e2a18"
					opacity="0.88"
					transform={`rotate(${(angle * 180) / Math.PI})`}
				/>
				<text
					textAnchor="middle"
					dominantBaseline="middle"
					fill="#f0e878"
					fontSize="0.42"
					fontFamily="Figtree, system-ui, sans-serif"
					fontWeight="600"
					transform={`rotate(${(angle * 180) / Math.PI})`}
				>
					{label}
				</text>
			</g>
		</g>
	);
}

function OpeningMark({
	walls,
	opening,
	selected,
}: {
	walls: Wall[];
	opening: Opening;
	selected: boolean;
}) {
	const pose = openingPose(walls, opening);
	const isDoor = opening.kind === "door";
	const len = opening.width;
	const thick = isDoor ? 0.22 : 0.18;
	const deg = (pose.rotY * 180) / Math.PI;
	return (
		<g transform={`translate(${pose.x} ${pose.z}) rotate(${deg})`}>
			<rect
				x={-len / 2}
				y={-thick / 2}
				width={len}
				height={thick}
				rx="0.04"
				fill={isDoor ? "#5c4030" : "#8ab0c4"}
				stroke={selected ? "#1a2a14" : "#2a2418"}
				strokeWidth={selected ? 0.1 : 0.05}
			/>
			{!isDoor && (
				<rect
					x={-len / 2 + 0.08}
					y={-thick / 2 + 0.04}
					width={len - 0.16}
					height={thick - 0.08}
					fill="#c8e0f0"
					opacity="0.8"
				/>
			)}
		</g>
	);
}
