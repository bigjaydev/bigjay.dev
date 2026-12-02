import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
	ReactFlow,
	Background,
	BackgroundVariant,
	Controls,
	addEdge,
	reconnectEdge,
	useEdgesState,
	useNodesState,
	type Connection,
	type Edge,
	type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./terrain.css";
import {
	COMBINE_MIN_INPUTS,
	NODE_DEFS,
	PALETTE_GROUPS,
	RES,
	computeStats,
	factorKey,
	inputCountOf,
	inputHandles,
	isCombineKind,
	isParamHandle,
	nodeParamDefs,
	paramHandle,
	paramKeyFromHandle,
	randomParams,
	evaluateHeightmap,
	type Field,
	type NodeKind,
} from "./engine";
import { ForgeNodeCard, ForgeProvider, type ForgeNode } from "./NodeCard";
import DrawEditor from "./DrawEditor";
import TerrainView from "./TerrainView";
import { PRESETS, clonePreset } from "./presets";

// v2: landform nodes replaced the old paint-mask "draw-*" nodes, so v1 saves can't load.
const STORAGE_KEY = "terrain-forge-v2";

const nodeTypes = { forge: ForgeNodeCard };

const PALETTE_MIME = "application/x-terrain-forge-node";

function fieldToB64(field: Field): string {
	const bytes = new Uint8Array(RES * RES);
	for (let i = 0; i < RES * RES; i++) bytes[i] = Math.round(Math.min(1, Math.max(0, field[i] ?? 0)) * 255);
	let bin = "";
	const CHUNK = 8192;
	for (let i = 0; i < bytes.length; i += CHUNK) {
		bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
	}
	return btoa(bin);
}

function b64ToField(b64: string): Field {
	const bin = atob(b64);
	const field = new Float32Array(RES * RES);
	for (let i = 0; i < RES * RES; i++) field[i] = bin.charCodeAt(i) / 255;
	return field;
}

interface SavedGraph {
	nodes: ForgeNode[];
	edges: Edge[];
	draws: Record<string, string>;
}

function loadInitial(): { nodes: ForgeNode[]; edges: Edge[]; draws: Map<string, Field> } {
	try {
		const raw = typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
		if (raw) {
			const saved = JSON.parse(raw) as SavedGraph;
			if (saved && Array.isArray(saved.nodes) && saved.nodes.length > 0 && Array.isArray(saved.edges)) {
				const draws = new Map<string, Field>();
				for (const [id, b64] of Object.entries(saved.draws ?? {})) {
					try {
						draws.set(id, b64ToField(b64));
					} catch {
						// skip a corrupt draw field
					}
				}
				// Repair graphs saved with duplicate node ids (an earlier id-collision bug).
				const seen = new Set<string>();
				const nodes = saved.nodes.filter((n) => {
					if (seen.has(n.id)) return false;
					if (!n.data || !(n.data.kind in NODE_DEFS)) return false;
					seen.add(n.id);
					return true;
				});
				const edges = saved.edges.filter((e) => seen.has(e.source) && seen.has(e.target));
				return { nodes, edges, draws };
			}
		}
	} catch {
		// fall through to the default preset
	}
	const preset = clonePreset(PRESETS[0]!);
	return { nodes: preset.nodes, edges: preset.edges, draws: preset.draws };
}

export default function TerrainForge() {
	const [initial] = useState(loadInitial);
	const [nodes, setNodes, onNodesChange] = useNodesState<ForgeNode>(initial.nodes);
	const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges);
	const [field, setField] = useState<Field | null>(null);
	const [nodeFields, setNodeFields] = useState<Map<string, Field>>(new Map());
	const [nodeMissing, setNodeMissing] = useState<Map<string, string[]>>(new Map());
	const [nodeValues, setNodeValues] = useState<Map<string, number>>(new Map());
	const [nodeDriven, setNodeDriven] = useState<Map<string, Map<string, number>>>(new Map());
	const [evalError, setEvalError] = useState<string | null>(null);
	const [drawVersion, setDrawVersion] = useState(0);
	const [exaggeration, setExaggeration] = useState(1);
	const [wireframe, setWireframe] = useState(false);
	const [flat, setFlat] = useState(false);
	const [spin, setSpin] = useState(false);
	const [ocean, setOcean] = useState(false);
	const [seaLevel, setSeaLevel] = useState(0.25);
	const [presetId, setPresetId] = useState(PRESETS[0]!.id);
	const [split, setSplit] = useState(0.44);
	const [editingId, setEditingId] = useState<string | null>(null);
	const rootRef = useRef<HTMLDivElement | null>(null);

	const drawsRef = useRef<Map<string, Field>>(initial.draws);
	const nodesRef = useRef(nodes);
	nodesRef.current = nodes;
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const counterRef = useRef(100);
	const flowRef = useRef<ReactFlowInstance<ForgeNode, Edge> | null>(null);

	// What the 3D view shows: the selected node's output (to inspect any stage of the graph),
	// otherwise the final Output. Nodes with nothing to show yet fall back to the Output.
	const viewed = useMemo(() => {
		const selected = nodes.filter((n) => n.selected);
		const node = selected.length === 1 ? selected[0]! : null;
		if (node) {
			const def = NODE_DEFS[node.data.kind];
			const handles = inputHandles(node.data.kind, node.data.inputCount);
			const unwired = nodeMissing.get(node.id)?.length === handles.length && handles.length > 0;
			const f = nodeFields.get(node.id);
			if (def.category !== "Value" && def.category !== "Output" && !unwired && f) {
				return { field: f, label: def.label, isNode: true };
			}
		}
		return { field, label: "Output", isNode: false };
	}, [nodes, nodeFields, nodeMissing, field]);

	const stats = useMemo(() => (viewed.field ? computeStats(viewed.field) : null), [viewed.field]);

	const setParam = useCallback(
		(id: string, key: string, value: number) => {
			setNodes((nds) =>
				nds.map((n) =>
					n.id === id ? { ...n, data: { ...n.data, params: { ...n.data.params, [key]: value } } } : n,
				),
			);
		},
		[setNodes],
	);

	/** Add one more input to a combine node. */
	const addInput = useCallback(
		(id: string) => {
			const node = nodesRef.current.find((n) => n.id === id);
			if (!node || !isCombineKind(node.data.kind)) return;
			const next = inputCountOf(node.data.kind, inputCountOf(node.data.kind, node.data.inputCount) + 1);
			setNodes((nds) => nds.map((n) => (n.id === id ? { ...n, data: { ...n.data, inputCount: next } } : n)));
		},
		[setNodes],
	);

	/**
	 * Remove a specific input from a combine node (only while it has more than the minimum).
	 * Wires on that input are dropped; later inputs shift up one slot, taking their wires and factors with them.
	 */
	const removeInput = useCallback(
		(id: string, index: number) => {
			const node = nodesRef.current.find((n) => n.id === id);
			if (!node || !isCombineKind(node.data.kind)) return;
			const prev = inputCountOf(node.data.kind, node.data.inputCount);
			if (prev <= COMBINE_MIN_INPUTS || index < 0 || index >= prev) return;

			setNodes((nds) =>
				nds.map((n) => {
					if (n.id !== id) return n;
					const old = n.data.params;
					const params = { ...old };
					for (let j = index + 1; j < prev; j++) {
						const v = old[factorKey(j)];
						if (v === undefined) delete params[factorKey(j - 1)];
						else params[factorKey(j - 1)] = v;
					}
					delete params[factorKey(prev - 1)];
					return { ...n, data: { ...n.data, inputCount: prev - 1, params } };
				}),
			);

			const shift = (handle: string): string | null => {
				const pm = /^in(\d+)$/.exec(handle);
				const fm = /^p_f(\d+)$/.exec(handle);
				const m = pm ?? fm;
				if (!m) return handle;
				const j = Number(m[1]);
				if (j === index) return null; // this input is being removed
				if (j < index) return handle;
				return pm ? `in${j - 1}` : paramHandle(factorKey(j - 1));
			};
			setEdges((eds) =>
				eds.flatMap((e) => {
					if (e.target !== id) return [e];
					const next = shift(e.targetHandle ?? "in0");
					return next === null ? [] : [{ ...e, targetHandle: next }];
				}),
			);
		},
		[setNodes, setEdges],
	);

	const setDraw = useCallback((id: string, next: Field) => {
		drawsRef.current.set(id, next);
		setDrawVersion((v) => v + 1);
	}, []);

	const openEditor = useCallback((id: string) => setEditingId(id), []);
	const closeEditor = useCallback(() => setEditingId(null), []);

	const ctxValue = useMemo(
		() => ({ setParam, nodeFields, nodeMissing, openEditor, nodeValues, nodeDriven, addInput, removeInput }),
		[setParam, nodeFields, nodeMissing, openEditor, nodeValues, nodeDriven, addInput, removeInput],
	);

	// If the node being edited disappears (deleted / preset switched), close its editor.
	useEffect(() => {
		if (editingId && !nodes.some((n) => n.id === editingId)) setEditingId(null);
	}, [nodes, editingId]);

	// Re-evaluate the heightmap whenever the graph or a drawing changes.
	useEffect(() => {
		const timer = setTimeout(() => {
			const result = evaluateHeightmap(
				nodes.map((n) => ({
					id: n.id,
					kind: n.data.kind,
					params: n.data.params,
					inputCount: n.data.inputCount,
				})),
				edges,
				drawsRef.current,
			);
			setField(result.field);
			setNodeFields(result.fields);
			setNodeMissing(result.missing);
			setNodeValues(result.values);
			setNodeDriven(result.driven);
			setEvalError(result.error);
		}, 30);
		return () => clearTimeout(timer);
	}, [nodes, edges, drawVersion]);

	// Persist the graph (debounced).
	useEffect(() => {
		const timer = setTimeout(() => {
			try {
				const draws: Record<string, string> = {};
				for (const [id, f] of drawsRef.current) draws[id] = fieldToB64(f);
				const saved: SavedGraph = {
					nodes: nodes.map((n) => ({
						id: n.id,
						type: n.type,
						position: n.position,
						data: {
							kind: n.data.kind,
							label: n.data.label,
							params: n.data.params,
							inputCount: n.data.inputCount,
						},
					})),
					edges,
					draws,
				};
				localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
			} catch {
				// storage full / unavailable — the toy still works in-memory
			}
		}, 500);
		return () => clearTimeout(timer);
	}, [nodes, edges, drawVersion]);

	const registerCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
		canvasRef.current = canvas;
	}, []);

	const addNode = useCallback(
		(kind: NodeKind, position: { x: number; y: number }) => {
			// The counter restarts on every page load, but saved graphs keep their old ids,
			// so skip any id that's already taken instead of overwriting that node.
			let id: string;
			do {
				id = `n${counterRef.current++}`;
			} while (nodesRef.current.some((x) => x.id === id) || drawsRef.current.has(id));
			const node: ForgeNode = {
				id,
				type: "forge",
				position,
				data: { kind, label: "", params: randomParams(kind) },
			};
			setNodes((nds) => [...nds.map((x) => (x.selected ? { ...x, selected: false } : x)), { ...node, selected: true }]);
		},
		[setNodes],
	);

	const onDragOver = useCallback((event: React.DragEvent) => {
		if (!event.dataTransfer.types.includes(PALETTE_MIME)) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
	}, []);

	const onDrop = useCallback(
		(event: React.DragEvent) => {
			const kind = event.dataTransfer.getData(PALETTE_MIME) as NodeKind;
			if (!kind || !(kind in NODE_DEFS)) return;
			event.preventDefault();
			const flow = flowRef.current;
			if (!flow) return;
			const p = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
			// Centre the card (~216px wide) horizontally on the cursor, grab it near its header.
			addNode(kind, { x: p.x - 108, y: p.y - 16 });
		},
		[addNode],
	);

	const applyPreset = useCallback(
		(id: string) => {
			const preset = PRESETS.find((p) => p.id === id) ?? PRESETS[0]!;
			const cloned = clonePreset(preset);
			drawsRef.current = cloned.draws;
			setNodes(cloned.nodes);
			setEdges(cloned.edges);
			setPresetId(preset.id);
			setDrawVersion((v) => v + 1);
		},
		[setNodes, setEdges],
	);

	const shuffleSeeds = useCallback(() => {
		setNodes((nds) =>
			nds.map((n) => {
				const cat = NODE_DEFS[n.data.kind].category;
				if (cat !== "Noise" && cat !== "Landform") return n;
				if (!("seed" in n.data.params)) return n;
				// Landforms re-roll their whole layout; noise generators only get a new seed.
				const fresh = randomParams(n.data.kind);
				const params = cat === "Landform" ? fresh : { ...n.data.params, seed: fresh.seed! };
				return { ...n, data: { ...n.data, params } };
			}),
		);
	}, [setNodes]);

	const resetAll = useCallback(() => {
		try {
			localStorage.removeItem(STORAGE_KEY);
		} catch {
			// ignore
		}
		applyPreset(PRESETS[0]!.id);
	}, [applyPreset]);

	const exportHeightmap = useCallback(() => {
		if (!field) return;
		const src = document.createElement("canvas");
		src.width = RES;
		src.height = RES;
		const g = src.getContext("2d");
		if (!g) return;
		const img = g.createImageData(RES, RES);
		for (let i = 0; i < RES * RES; i++) {
			const v = Math.round(Math.min(1, Math.max(0, field[i] ?? 0)) * 255);
			img.data[i * 4] = v;
			img.data[i * 4 + 1] = v;
			img.data[i * 4 + 2] = v;
			img.data[i * 4 + 3] = 255;
		}
		g.putImageData(img, 0, 0);
		const out = document.createElement("canvas");
		out.width = 512;
		out.height = 512;
		const og = out.getContext("2d");
		if (!og) return;
		og.imageSmoothingEnabled = false;
		og.drawImage(src, 0, 0, 512, 512);
		out.toBlob((blob) => {
			if (!blob) return;
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = "terrain-forge-heightmap.png";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}, "image/png");
	}, [field]);

	const exportTerrainPng = useCallback(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		canvas.toBlob((blob) => {
			if (!blob) return;
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = "terrain-forge.png";
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}, "image/png");
	}, []);

	const isValidConnection = useCallback((conn: Connection | Edge): boolean => {
		const source = conn.source;
		const target = conn.target;
		if (!source || !target || source === target) return false;
		const targetNode = nodesRef.current.find((n) => n.id === target);
		const sourceNode = nodesRef.current.find((n) => n.id === source);
		if (!targetNode || !sourceNode) return false;
		const sourceDef = NODE_DEFS[sourceNode.data.kind];
		if (sourceDef.outputs.length === 0) return false;
		const handle = (conn as Connection).targetHandle ?? "in0";
		// Control handles (`p_<key>`) only accept Value nodes; heightmap handles reject them.
		if (isParamHandle(handle)) {
			const key = paramKeyFromHandle(handle);
			const count = targetNode.data.inputCount;
			if (!key || !nodeParamDefs(targetNode.data.kind, count).some((p) => p.key === key)) return false;
			return sourceDef.category === "Value";
		}
		if (!inputHandles(targetNode.data.kind, targetNode.data.inputCount).includes(handle)) return false;
		return sourceDef.category !== "Value";
	}, []);

	// Each input slot holds one wire: a new connection replaces whatever was there.
	const dropOccupants = (
		eds: Edge[],
		target: string | null,
		handle: string | null,
		exceptId?: string,
	): Edge[] => {
		if (!target) return eds;
		const slot = handle ?? "in0";
		return eds.filter(
			(e) => e.id === exceptId || !(e.target === target && (e.targetHandle ?? "in0") === slot),
		);
	};

	const onConnect = useCallback(
		(conn: Connection) => {
			setEdges((eds) => addEdge(conn, dropOccupants(eds, conn.target, conn.targetHandle)));
		},
		[setEdges],
	);

	const onReconnect = useCallback(
		(oldEdge: Edge, newConn: Connection) => {
			if (!newConn.target) {
				// Dropped on empty pane — remove the wire.
				setEdges((eds) => eds.filter((e) => e.id !== oldEdge.id));
				return;
			}
			setEdges((eds) => {
				const cleaned = dropOccupants(eds, newConn.target, newConn.targetHandle, oldEdge.id);
				return reconnectEdge(oldEdge, newConn, cleaned);
			});
		},
		[setEdges],
	);

	const onEdgeContextMenu = useCallback(
		(event: React.MouseEvent, edge: Edge) => {
			event.preventDefault();
			setEdges((eds) => eds.filter((e) => e.id !== edge.id));
		},
		[setEdges],
	);

	const onDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		e.preventDefault();
		const root = rootRef.current;
		if (!root) return;
		const move = (ev: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const frac = (ev.clientY - rect.top) / rect.height;
			setSplit(Math.min(0.75, Math.max(0.22, frac)));
		};
		const up = () => {
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up);
	};

	return (
		<div
			ref={rootRef}
			style={{ height: "100dvh", minHeight: 560 }}
			className="flex flex-col overflow-hidden border-y border-neutral-950 bg-neutral-50"
		>
			{/* ---------- top: terrain view ---------- */}
			<section
				style={{ height: `${split * 100}%` }}
				className="relative shrink-0 bg-[#e4e8ea]"
				aria-label="Terrain view"
			>
				<TerrainView
					field={viewed.field}
					exaggeration={exaggeration}
					wireframe={wireframe}
					flat={flat}
					spin={spin}
					ocean={ocean}
					seaLevel={seaLevel}
					registerCanvas={registerCanvas}
				/>

				<div className="font-meta absolute inset-x-0 top-0 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-neutral-950/60 bg-white/85 px-3 py-2 text-[10px] text-neutral-800 backdrop-blur-sm">
					<span className="text-[11px] font-medium tracking-[0.1em] uppercase">Terrain</span>
					<label className="flex items-center gap-1.5">
						Height
						<input
							type="range"
							className="w-24 accent-[#344a58]"
							min={0.2}
							max={2.5}
							step={0.05}
							value={exaggeration}
							onChange={(e) => setExaggeration(Number(e.target.value))}
							aria-label="Height exaggeration"
						/>
						<span className="tabular-nums">{exaggeration.toFixed(2)}×</span>
					</label>
					<label className="flex cursor-default items-center gap-1">
						<input type="checkbox" checked={wireframe} onChange={(e) => setWireframe(e.target.checked)} />
						Wire
					</label>
					<label className="flex cursor-default items-center gap-1">
						<input type="checkbox" checked={flat} onChange={(e) => setFlat(e.target.checked)} />
						Flat
					</label>
					<label className="flex cursor-default items-center gap-1">
						<input type="checkbox" checked={spin} onChange={(e) => setSpin(e.target.checked)} />
						Spin
					</label>
					<label className="flex cursor-default items-center gap-1">
						<input type="checkbox" checked={ocean} onChange={(e) => setOcean(e.target.checked)} />
						Ocean
					</label>
					<label className={`flex items-center gap-1.5 ${ocean ? "" : "opacity-40"}`}>
						Sea level
						<input
							type="range"
							className="w-24 accent-[#2f86a8]"
							min={0}
							max={1}
							step={0.01}
							value={seaLevel}
							disabled={!ocean}
							onChange={(e) => setSeaLevel(Number(e.target.value))}
							aria-label="Sea level"
						/>
						<span className="tabular-nums">{seaLevel.toFixed(2)}</span>
					</label>
					<span className="ml-auto flex flex-wrap items-center gap-2">
						<select
							className="border border-neutral-950 bg-white px-1.5 py-1 text-[10px] uppercase"
							value={presetId}
							onChange={(e) => applyPreset(e.target.value)}
							aria-label="Terrain preset"
						>
							{PRESETS.map((p) => (
								<option key={p.id} value={p.id}>
									{p.label}
								</option>
							))}
						</select>
						<button type="button" className="tf-mini-btn" onClick={shuffleSeeds}>
							Shuffle seeds
						</button>
						<button type="button" className="tf-mini-btn" onClick={exportHeightmap}>
							Heightmap PNG
						</button>
						<button type="button" className="tf-mini-btn" onClick={exportTerrainPng}>
							Terrain PNG
						</button>
					</span>
				</div>

				<div className="font-meta absolute bottom-2 left-3 flex flex-wrap items-center gap-2 text-[9.5px] tracking-[0.06em] uppercase">
					<span
						className={
							viewed.isNode
								? "border border-[#b5651d] bg-[#fdf3e9] px-2 py-1 text-[#b5651d]"
								: "border border-neutral-950 bg-white/85 px-2 py-1"
						}
					>
						Viewing · {viewed.label}
					</span>
					<span className="border border-neutral-950 bg-white/85 px-2 py-1 tabular-nums">
						{stats
							? `min ${stats.min.toFixed(3)} · max ${stats.max.toFixed(3)} · mean ${stats.mean.toFixed(3)}`
							: "building terrain…"}
					</span>
					{evalError ? (
						<span className="border border-red-900 bg-white/90 px-2 py-1 text-red-900">{evalError}</span>
					) : null}
				</div>
			</section>

			<div
				role="separator"
				aria-orientation="horizontal"
				aria-label="Resize terrain and node editor panels"
				title="Drag to resize · double-click to reset"
				onPointerDown={onDividerPointerDown}
				onDoubleClick={() => setSplit(0.44)}
				className="group relative z-20 flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center bg-neutral-950"
			>
				<span className="h-1 w-16 bg-neutral-50/70 group-hover:bg-neutral-50" />
			</div>

			{/* ---------- bottom: node editor ---------- */}
			<section className="relative min-h-0 flex-1" aria-label="Node editor">
				<div className="tf-flow absolute inset-0">
					<ForgeProvider value={ctxValue}>
						<ReactFlow
							nodes={nodes}
							edges={edges}
							nodeTypes={nodeTypes}
							onNodesChange={onNodesChange}
							onEdgesChange={onEdgesChange}
							onConnect={onConnect}
							onReconnect={onReconnect}
							onEdgeContextMenu={onEdgeContextMenu}
							onInit={(instance) => {
								flowRef.current = instance;
							}}
							onDragOver={onDragOver}
							onDrop={onDrop}
							isValidConnection={isValidConnection}
							edgesReconnectable
							edgesFocusable
							defaultEdgeOptions={{ interactionWidth: 24 }}
							fitView
							fitViewOptions={{ padding: 0.25 }}
							deleteKeyCode={editingId ? null : ["Backspace", "Delete"]}
							minZoom={0.2}
							maxZoom={2.5}
							forceColorMode="light"
						>
							<Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#b1c2c9" />
							<Controls showInteractive={false} />
						</ReactFlow>
					</ForgeProvider>
				</div>

				<aside className="absolute top-3 left-3 z-10 max-h-[calc(100%-24px)] w-44 overflow-y-auto border border-neutral-950 bg-white/95 p-2 shadow-[3px_3px_0_rgba(16,26,27,0.12)]">
					<p className="font-meta mb-2 text-[9.5px] tracking-[0.1em] uppercase text-neutral-500">
						Drag onto canvas
					</p>
					{PALETTE_GROUPS.map((group) => (
						<div key={group.category} className="mb-2.5">
							<p className="font-meta mb-1 text-[8.5px] tracking-[0.1em] uppercase text-neutral-400">
								{group.category}
							</p>
							<div className="grid grid-cols-1 gap-1">
								{group.kinds.map((kind) => (
									<div
										key={kind}
										draggable
										title={`${NODE_DEFS[kind].blurb} — drag onto the canvas`}
										onDragStart={(e) => {
											e.dataTransfer.setData(PALETTE_MIME, kind);
											e.dataTransfer.setData("text/plain", NODE_DEFS[kind].label);
											e.dataTransfer.effectAllowed = "copy";
										}}
										className="cursor-default select-none border border-neutral-950 bg-white px-2 py-1 text-left text-[10px] tracking-wide hover:bg-[#d5e0e6]"
									>
										{NODE_DEFS[kind].label}
									</div>
								))}
							</div>
						</div>
					))}
					<button
						type="button"
						onClick={resetAll}
						className="mt-1 w-full border border-neutral-950 bg-neutral-100 px-2 py-1 text-[10px] tracking-wide hover:bg-white"
					>
						Reset graph
					</button>
				</aside>

				{editingId ? (
					<DrawEditor
						key={editingId}
						initial={drawsRef.current.get(editingId)}
						onCommit={(next) => setDraw(editingId, next)}
						onClose={closeEditor}
					/>
				) : null}
			</section>
		</div>
	);
}
