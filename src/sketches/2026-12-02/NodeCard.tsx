import { createContext, useContext, useEffect, useRef } from "react";
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from "@xyflow/react";
import {
	COMBINE_MAX_INPUTS,
	COMBINE_MIN_INPUTS,
	NODE_DEFS,
	fieldRes,
	inputCountOf,
	inputHandles,
	inputLetter,
	isCombineKind,
	nodeParamDefs,
	paramHandle,
	type Category,
	type Field,
	type NodeKind,
	type ParamDef,
} from "./engine";

export type ForgeNodeData = {
	kind: NodeKind;
	label: string;
	params: Record<string, number>;
	/** Number of heightmap inputs on a combine node (2..8, default 2). */
	inputCount?: number;
};

export type ForgeNode = Node<ForgeNodeData, "forge">;

interface ForgeCtxValue {
	setParam: (id: string, key: string, value: number) => void;
	/** Latest evaluated output field per node id (for heightmap previews). */
	nodeFields: Map<string, Field>;
	/** Unconnected input handle ids per node id. */
	nodeMissing: Map<string, string[]>;
	/** Open the heightmap editor for a Custom Draw node. */
	openEditor: (id: string) => void;
	/** Scalar output per Value node id. */
	nodeValues: Map<string, number>;
	/** Effective (driven) parameter values: node id → param key → value. */
	nodeDriven: Map<string, Map<string, number>>;
	/** Add an input to a combine node. */
	addInput: (id: string) => void;
	/** Remove one specific input (by index) from a combine node. */
	removeInput: (id: string, index: number) => void;
}

const ForgeContext = createContext<ForgeCtxValue>({
	setParam: () => {},
	nodeFields: new Map(),
	nodeMissing: new Map(),
	openEditor: () => {},
	nodeValues: new Map(),
	nodeDriven: new Map(),
	addInput: () => {},
	removeInput: () => {},
});

export const ForgeProvider = ForgeContext.Provider;

export function useForge(): ForgeCtxValue {
	return useContext(ForgeContext);
}

const CATEGORY_COLOR: Record<Category, string> = {
	Noise: "#5e7f92",
	Landform: "#6f8a5a",
	Drawn: "#8a6f52",
	Combine: "#60828e",
	Effect: "#344a58",
	Value: "#b5651d",
	Scene: "#2f86a8",
	Output: "#101a1b",
};

function ParamSlider({
	id,
	def,
	value,
	driven,
	inputHandle,
	onRemove,
}: {
	id: string;
	def: ParamDef;
	value: number;
	/** Effective value from a wired-in Value node; when present it overrides the slider. */
	driven?: number;
	/** Combine nodes: the heightmap input this factor belongs to (its handle sits on the label line). */
	inputHandle?: string;
	/** Combine nodes: remove this whole input (only offered while there are more than 2). */
	onRemove?: () => void;
}) {
	const ctx = useForge();
	const shown = driven ?? value;
	const display = def.step >= 1 ? String(Math.round(shown)) : shown.toFixed(2);
	return (
		// -mx-2.5/px-2.5 stretch the label to the card's full width so the handle's
		// left edge (its containing block) lands on the card border, like the field handles.
		<label className="relative -mx-2.5 block px-2.5" title={driven !== undefined ? "Driven by a wired-in Value node — disconnect it to use this slider" : "Wire a Value node into the dot on the left to drive this control"}>
			{/* A Value node can be wired into this control. When it is, it wins over the slider. */}
			{inputHandle ? (
				<Handle id={inputHandle} type="target" position={Position.Left} style={{ top: 7 }} />
			) : null}
			<Handle
				id={paramHandle(def.key)}
				type="target"
				position={Position.Left}
				className="tf-param-handle"
				style={inputHandle ? { top: "calc(100% - 8px)" } : undefined}
			/>
			<span className="flex items-baseline justify-between text-[9px] tracking-[0.06em] uppercase text-neutral-500">
				<span>{def.label}</span>
				<span className="flex items-baseline gap-1.5">
					<span className={driven !== undefined ? "font-medium text-[#b5651d] tabular-nums" : "text-neutral-800 tabular-nums"}>
						{driven !== undefined ? `ext ${display}` : display}
					</span>
					{onRemove ? (
						<button
							type="button"
							className="nodrag nopan -my-0.5 border border-neutral-300 px-1 text-[10px] leading-none text-neutral-500 hover:border-neutral-950 hover:bg-neutral-950 hover:text-white"
							title="Remove this input"
							aria-label={`Remove input ${def.label}`}
							onClick={(e) => {
								e.preventDefault();
								e.stopPropagation();
								onRemove();
							}}
						>
							×
						</button>
					) : null}
				</span>
			</span>
			<input
				type="range"
				className="tf-range nodrag nopan"
				min={def.min}
				max={def.max}
				step={def.step}
				value={shown}
				disabled={driven !== undefined}
				onChange={(e) => ctx.setParam(id, def.key, Number(e.target.value))}
			/>
		</label>
	);
}

/** Live thumbnail of this node's evaluated heightmap output. */
function HeightmapPreview({
	id,
	inputCount,
	variadic,
	onDoubleClick,
}: {
	id: string;
	inputCount: number;
	/** Combine node: unconnected inputs are simply ignored, so there's no "treated as 0" warning. */
	variadic?: boolean;
	onDoubleClick?: () => void;
}) {
	const ctx = useForge();
	const canvasRef = useRef<HTMLCanvasElement | null>(null);
	const missing = ctx.nodeMissing.get(id) ?? [];
	// Nothing wired in at all: the evaluated field is just a flat 0 / 1, so don't pretend it's a heightmap.
	const waiting = inputCount > 0 && missing.length === inputCount;
	const partial = !variadic && inputCount > 0 && missing.length > 0 && !waiting;
	const field = waiting ? undefined : ctx.nodeFields.get(id);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const g = canvas.getContext("2d");
		if (!g) return;
		const f = ctx.nodeFields.get(id);
		if (!f) return;
		// The graph can be evaluated at different detail levels, so size the canvas from the field itself.
		const n = fieldRes(f);
		if (canvas.width !== n) canvas.width = n;
		if (canvas.height !== n) canvas.height = n;
		const img = g.createImageData(n, n);
		for (let i = 0; i < n * n; i++) {
			const v = Math.round(Math.min(1, Math.max(0, f[i] ?? 0)) * 255);
			img.data[i * 4] = v;
			img.data[i * 4 + 1] = v;
			img.data[i * 4 + 2] = v;
			img.data[i * 4 + 3] = 255;
		}
		g.putImageData(img, 0, 0);
	}, [ctx.nodeFields, id]);

	let lo = NaN;
	let hi = NaN;
	if (field) {
		lo = Infinity;
		hi = -Infinity;
		for (let i = 0; i < field.length; i++) {
			const v = field[i] ?? 0;
			if (v < lo) lo = v;
			if (v > hi) hi = v;
		}
	}

	return (
		<div className="space-y-1">
			<div className="flex items-baseline justify-between text-[9px] tracking-[0.06em] uppercase text-neutral-500">
				<span>Heightmap</span>
				{field ? (
					<span className="tabular-nums text-neutral-400">
						{lo.toFixed(2)}–{hi.toFixed(2)}
					</span>
				) : null}
			</div>
			{partial ? (
				<p className="text-[8.5px] tracking-[0.05em] uppercase text-amber-700">
					{missing.join(", ")} not connected (treated as flat 0)
				</p>
			) : null}
			{field ? (
				<canvas
					ref={canvasRef}
					width={fieldRes(field)}
					height={fieldRes(field)}
					className="tf-preview-canvas"
					// Chunky pixels show a low detail level honestly; big maps are shrunk into the card, so smooth them.
					style={fieldRes(field) >= 256 ? { imageRendering: "auto" } : undefined}
					aria-label="Node heightmap preview"
					onDoubleClick={onDoubleClick}
				/>
			) : (
				<div className="tf-preview-empty">
					{waiting ? (variadic ? "connect inputs" : `connect ${missing.join(" + ")}`) : "no output yet"}
				</div>
			)}
		</div>
	);
}

export function ForgeNodeCard(props: NodeProps<ForgeNode>) {
	const { id, data } = props;
	const ctx = useForge();
	const def = NODE_DEFS[data.kind];
	const color = CATEGORY_COLOR[def.category];
	const isDraw = data.kind === "draw";
	const isValue = def.category === "Value";
	const isScene = def.category === "Scene";
	const isCombine = isCombineKind(data.kind);
	const inputCount = inputCountOf(data.kind, data.inputCount);
	const handles = inputHandles(data.kind, data.inputCount);
	const paramDefs = nodeParamDefs(data.kind, data.inputCount);
	const drivenHere = ctx.nodeDriven.get(id);
	const valueOut = ctx.nodeValues.get(id);

	// Adding/removing a combine input adds/removes handles: tell xyflow to re-measure them.
	const updateNodeInternals = useUpdateNodeInternals();
	useEffect(() => {
		updateNodeInternals(id);
	}, [id, inputCount, updateNodeInternals]);

	return (
		<div className="tf-card relative text-neutral-900">
			{(isCombine ? [] : handles).map((handle, i) => {
				const offset = (i - (handles.length - 1) / 2) * 14;
				return (
					<span key={handle}>
						<Handle
							id={handle}
							type="target"
							position={Position.Left}
							style={{ top: `calc(50% + ${offset}px)` }}
						/>
						<span className="tf-handle-label" style={{ left: 6, top: 4 }}>
							{handle}
						</span>
					</span>
				);
			})}
			<div className="tf-card-header" title={def.blurb}>
				<span
					aria-hidden
					className="inline-block h-2 w-2 shrink-0"
					style={{ background: color }}
				/>
				<span className="text-[10px] font-medium tracking-[0.08em] uppercase">{def.label}</span>
				<span className="ml-auto text-[8.5px] tracking-[0.06em] uppercase text-neutral-400">
					{def.category}
				</span>
			</div>

			<div className="space-y-2 px-2.5 py-2">
				{isValue ? (
					<div className="border border-[#b5651d]/50 bg-[#fdf3e9] px-2 py-1.5">
						<p className="text-[8.5px] tracking-[0.06em] uppercase text-[#b5651d]">Outputs (0–1)</p>
						<p className="text-base font-medium text-neutral-900 tabular-nums">
							{valueOut !== undefined ? valueOut.toFixed(2) : "—"}
						</p>
						<p className="text-[8.5px] leading-relaxed text-neutral-500">
							Wire this into any control's dot to drive it.
						</p>
					</div>
				) : isScene ? (
					<div className="border border-[#2f86a8]/50 bg-[#eef6fa] px-2 py-1.5">
						<p className="text-[8.5px] tracking-[0.06em] uppercase text-[#2f86a8]">Scene effect · on</p>
						<p className="text-[8.5px] leading-relaxed text-neutral-500">
							Applies to the 3D view while this node is in the graph — no wiring needed.
						</p>
					</div>
				) : (
					<HeightmapPreview
						id={id}
						inputCount={handles.length}
						variadic={isCombine}
						onDoubleClick={isDraw ? () => ctx.openEditor(id) : undefined}
					/>
				)}
				{paramDefs.length === 0 ? (
					<p className="text-[9px] leading-relaxed text-neutral-500">{def.blurb}</p>
				) : null}
				{isDraw ? (
					<button
						type="button"
						className="nodrag nopan w-full border border-neutral-950 bg-neutral-950 px-2 py-1.5 text-[10px] tracking-[0.08em] text-neutral-50 uppercase hover:bg-neutral-700"
						onClick={() => ctx.openEditor(id)}
					>
						Edit heightmap
					</button>
				) : null}
				{paramDefs.map((paramDef, i) => (
					<ParamSlider
						key={paramDef.key}
						id={id}
						def={paramDef}
						value={data.params[paramDef.key] ?? paramDef.def}
						driven={drivenHere?.get(paramDef.key)}
						inputHandle={isCombine ? handles[i] : undefined}
						onRemove={
							isCombine && inputCount > COMBINE_MIN_INPUTS ? () => ctx.removeInput(id, i) : undefined
						}
					/>
				))}
				{isCombine ? (
					<div className="nodrag nopan pt-0.5">
						<button
							type="button"
							className="tf-mini-btn w-full"
							disabled={inputCount >= COMBINE_MAX_INPUTS}
							onClick={() => ctx.addInput(id)}
							title={`Add input ${inputLetter(inputCount)}`}
						>
							+ Input
						</button>
					</div>
				) : null}
			</div>

			{def.outputs.map((handle) => (
				<Handle key={handle} id={handle} type="source" position={Position.Right} />
			))}
		</div>
	);
}
