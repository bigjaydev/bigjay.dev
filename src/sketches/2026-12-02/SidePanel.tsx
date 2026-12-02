import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
	NODE_DEFS,
	PALETTE_GROUPS,
	SCENE_KINDS,
	defaultParams,
	type NodeKind,
	type SceneEffect,
	type SceneKind,
} from "./engine";

export const PALETTE_MIME = "application/x-terrain-forge-node";

export type SceneState = Record<SceneKind, { on: boolean; params: Record<string, number> }>;

export function defaultSceneState(): SceneState {
	const out = {} as SceneState;
	for (const kind of SCENE_KINDS) out[kind] = { on: false, params: defaultParams(kind) };
	return out;
}

/** Fill in any missing effects / params (older saves, presets that set only a few values). */
export function normalizeScene(
	partial: Partial<Record<SceneKind, { on?: boolean; params?: Record<string, number> }>> | undefined,
): SceneState {
	const out = defaultSceneState();
	if (!partial) return out;
	for (const kind of SCENE_KINDS) {
		const p = partial[kind];
		if (!p) continue;
		out[kind] = { on: !!p.on, params: { ...out[kind].params, ...p.params } };
	}
	return out;
}

/** A preset's scene: the listed effects switched on with their overrides, everything else off. */
export function sceneFromPreset(preset: Partial<Record<SceneKind, Record<string, number>>> | undefined): SceneState {
	const out = defaultSceneState();
	if (!preset) return out;
	for (const kind of SCENE_KINDS) {
		const params = preset[kind];
		if (params) out[kind] = { on: true, params: { ...out[kind].params, ...params } };
	}
	return out;
}

/** The effects the 3D view should render. */
export function activeSceneEffects(scene: SceneState): SceneEffect[] {
	return SCENE_KINDS.filter((k) => scene[k].on).map((k) => ({ kind: k, params: scene[k].params }));
}

function Accordion({
	title,
	open,
	onToggle,
	leading,
	trailing,
	children,
}: {
	title: string;
	open: boolean;
	onToggle: () => void;
	leading?: ReactNode;
	trailing?: ReactNode;
	children: ReactNode;
}) {
	const Icon = open ? ChevronDown : ChevronRight;
	return (
		<div className="border-b border-neutral-200 last:border-b-0">
			<div className="flex items-center gap-1.5 py-1">
				{leading}
				<button
					type="button"
					onClick={onToggle}
					aria-expanded={open}
					className="font-meta flex flex-1 items-center gap-1 text-left text-[9.5px] tracking-[0.1em] uppercase text-neutral-700 hover:text-neutral-950"
				>
					<Icon size={11} strokeWidth={2} aria-hidden="true" />
					<span className="flex-1">{title}</span>
				</button>
				{trailing}
			</div>
			{open ? <div className="pb-2">{children}</div> : null}
		</div>
	);
}

function NodesTab({ onReset }: { onReset: () => void }) {
	const [open, setOpen] = useState<Record<string, boolean>>({ Noise: true, Landform: true });
	return (
		<div>
			{PALETTE_GROUPS.map((group) => (
				<Accordion
					key={group.category}
					title={group.category}
					open={!!open[group.category]}
					onToggle={() => setOpen((o) => ({ ...o, [group.category]: !o[group.category] }))}
					trailing={<span className="font-meta text-[8.5px] text-neutral-400 tabular-nums">{group.kinds.length}</span>}
				>
					<div className="grid grid-cols-1 gap-1">
						{group.kinds.map((kind: NodeKind) => (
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
				</Accordion>
			))}
			<button
				type="button"
				onClick={onReset}
				className="mt-2 w-full border border-neutral-950 bg-neutral-100 px-2 py-1 text-[10px] tracking-wide hover:bg-white"
			>
				Reset graph
			</button>
		</div>
	);
}

function SceneTab({
	scene,
	onToggle,
	onParam,
}: {
	scene: SceneState;
	onToggle: (kind: SceneKind, on: boolean) => void;
	onParam: (kind: SceneKind, key: string, value: number) => void;
}) {
	const [open, setOpen] = useState<Partial<Record<SceneKind, boolean>>>({});
	return (
		<div>
			{SCENE_KINDS.map((kind) => {
				const def = NODE_DEFS[kind];
				const state = scene[kind];
				return (
					<Accordion
						key={kind}
						title={def.label}
						open={!!open[kind]}
						onToggle={() => setOpen((o) => ({ ...o, [kind]: !o[kind] }))}
						leading={
							<input
								type="checkbox"
								checked={state.on}
								aria-label={`${def.label} on`}
								title={state.on ? `Turn ${def.label} off` : `Turn ${def.label} on`}
								onChange={(e) => {
									onToggle(kind, e.target.checked);
									if (e.target.checked) setOpen((o) => ({ ...o, [kind]: true }));
								}}
							/>
						}
						trailing={
							<span
								className={`font-meta text-[8.5px] tracking-[0.08em] uppercase ${state.on ? "text-[#2f86a8]" : "text-neutral-400"}`}
							>
								{state.on ? "On" : "Off"}
							</span>
						}
					>
						<div className={`space-y-1.5 ${state.on ? "" : "opacity-50"}`}>
							{def.params.map((p) => {
								const v = state.params[p.key] ?? p.def;
								return (
									<label key={p.key} className="block">
										<span className="flex items-baseline justify-between text-[9px] tracking-[0.06em] uppercase text-neutral-500">
											<span>{p.label}</span>
											<span className="text-neutral-800 tabular-nums">{p.step >= 1 ? v.toFixed(0) : v.toFixed(2)}</span>
										</span>
										<input
											type="range"
											className="tf-range"
											min={p.min}
											max={p.max}
											step={p.step}
											value={v}
											onChange={(e) => onParam(kind, p.key, Number(e.target.value))}
										/>
									</label>
								);
							})}
						</div>
					</Accordion>
				);
			})}
		</div>
	);
}

export default function SidePanel({
	scene,
	onSceneToggle,
	onSceneParam,
	onReset,
}: {
	scene: SceneState;
	onSceneToggle: (kind: SceneKind, on: boolean) => void;
	onSceneParam: (kind: SceneKind, key: string, value: number) => void;
	onReset: () => void;
}) {
	const [tab, setTab] = useState<"nodes" | "scene">("nodes");
	const activeCount = SCENE_KINDS.filter((k) => scene[k].on).length;
	const tabClass = (active: boolean) =>
		`font-meta flex-1 border-b-2 px-1 py-1.5 text-[9.5px] tracking-[0.1em] uppercase ${
			active ? "border-neutral-950 text-neutral-950" : "border-transparent text-neutral-400 hover:text-neutral-700"
		}`;
	return (
		<aside className="absolute top-3 left-3 z-10 flex max-h-[calc(100%-24px)] w-48 flex-col border border-neutral-950 bg-white/95 shadow-[3px_3px_0_rgba(16,26,27,0.12)]">
			<div role="tablist" className="flex shrink-0 border-b border-neutral-200 px-2">
				<button type="button" role="tab" aria-selected={tab === "nodes"} className={tabClass(tab === "nodes")} onClick={() => setTab("nodes")}>
					Nodes
				</button>
				<button type="button" role="tab" aria-selected={tab === "scene"} className={tabClass(tab === "scene")} onClick={() => setTab("scene")}>
					Scene{activeCount > 0 ? ` · ${activeCount}` : ""}
				</button>
			</div>
			<div className="min-h-0 overflow-y-auto px-2 py-1">
				{tab === "nodes" ? (
					<NodesTab onReset={onReset} />
				) : (
					<SceneTab scene={scene} onToggle={onSceneToggle} onParam={onSceneParam} />
				)}
			</div>
		</aside>
	);
}
