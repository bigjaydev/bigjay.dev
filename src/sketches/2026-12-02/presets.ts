import {
	createDrawField,
	defaultParams,
	paintStroke,
	type Field,
	type NodeKind,
	type SceneKind,
} from "./engine";
import type { ForgeNode } from "./NodeCard";
import type { Edge } from "@xyflow/react";

export interface Preset {
	id: string;
	label: string;
	nodes: ForgeNode[];
	edges: Edge[];
	draws: Map<string, Field>;
	/** Scene effects switched on with this preset (params override the defaults). */
	scene?: Partial<Record<SceneKind, Record<string, number>>>;
}

let seq = 0;
function mk(id: string, kind: NodeKind, x: number, y: number, params?: Record<string, number>): ForgeNode {
	return {
		id,
		type: "forge",
		position: { x, y },
		data: { kind, label: "", params: { ...defaultParams(kind), ...params } },
	};
}

function edge(id: string, source: string, target: string, targetHandle = "in0"): Edge {
	return { id, source, target, targetHandle, sourceHandle: "out" };
}

/** A pre-drawn heightmap for the Custom Draw preset. */
function sketchedMap(): Field {
	const f = createDrawField();
	// A broad massif, a long spur and a couple of foothill bumps.
	paintStroke(f, [[40, 70], [58, 54], [74, 52], [88, 66]], 15, 0.8);
	paintStroke(f, [[58, 60], [64, 56], [70, 58]], 9, 1);
	paintStroke(f, [[88, 66], [100, 82], [112, 96]], 8, 0.55);
	paintStroke(f, [[18, 100], [30, 96]], 10, 0.4);
	paintStroke(f, [[96, 24], [108, 30]], 9, 0.45);
	return f;
}

export const PRESETS: Preset[] = [
	{
		id: "mountains",
		label: "Mountains",
		nodes: [
			mk("p-mtn", "mountain", 40, 40, { peaks: 4, spread: 0.5, rugged: 0.7, detail: 5, seed: 11 }),
			mk("p-mtn-out", "output", 330, 120),
		],
		edges: [edge("e1", "p-mtn", "p-mtn-out")],
		draws: new Map(),
		scene: { ocean: { level: 0.28 } },
	},
	{
		id: "range",
		label: "Mountain Range",
		nodes: [
			mk("p-range", "ridge", 40, 40, { angle: 35, width: 0.2, wander: 0.5, rugged: 0.7, seed: 5 }),
			mk("p-range-out", "output", 330, 120),
		],
		edges: [edge("e1", "p-range", "p-range-out")],
		draws: new Map(),
	},
	{
		id: "valley",
		label: "Valley",
		nodes: [
			mk("p-valley", "valley", 40, 40, { angle: 60, width: 0.17, depth: 0.9, wander: 0.55, rough: 0.55, seed: 8 }),
			mk("p-valley-out", "output", 330, 120),
		],
		edges: [edge("e1", "p-valley", "p-valley-out")],
		draws: new Map(),
	},
	{
		id: "canyon",
		label: "Canyon",
		nodes: [
			mk("p-canyon", "canyon", 40, 40, { angle: 25, width: 0.13, depth: 0.85, terraces: 5, wander: 0.6, seed: 4 }),
			mk("p-canyon-out", "output", 330, 120),
		],
		edges: [edge("e1", "p-canyon", "p-canyon-out")],
		draws: new Map(),
	},
	{
		id: "hills",
		label: "Rolling Hills",
		nodes: [
			mk("p-hills", "hills", 40, 40, { scale: 1.8, roundness: 1.3, height: 0.65, seed: 9 }),
			mk("p-hills-out", "output", 330, 120),
		],
		edges: [edge("e1", "p-hills", "p-hills-out")],
		draws: new Map(),
	},
	{
		id: "sketched",
		label: "Hand Drawn",
		nodes: [
			mk("p-draw", "draw", 40, 40),
			mk("p-draw-blur", "blur", 300, 40, { radius: 2.5 }),
			mk("p-draw-noise", "addnoise", 560, 40, { amount: 0.12, scale: 9, octaves: 3, seed: 6 }),
			mk("p-draw-out", "output", 820, 120),
		],
		edges: [
			edge("e1", "p-draw", "p-draw-blur"),
			edge("e2", "p-draw-blur", "p-draw-noise"),
			edge("e3", "p-draw-noise", "p-draw-out"),
		],
		draws: new Map([["p-draw", sketchedMap()]]),
	},
	{
		id: "highlands",
		label: "Highlands (combined)",
		nodes: [
			mk("p-hl-mtn", "mountain", 40, 20, { peaks: 3, spread: 0.4, rugged: 0.65, seed: 17 }),
			mk("p-hl-hills", "hills", 40, 360, { scale: 1.8, height: 0.5, seed: 3 }),
			mk("p-hl-max", "maximum", 330, 220),
			mk("p-hl-noise", "addnoise", 560, 220, { amount: 0.06, scale: 12, seed: 2 }),
			mk("p-hl-out", "output", 820, 220),
		],
		edges: [
			edge("e1", "p-hl-mtn", "p-hl-max", "in0"),
			edge("e2", "p-hl-hills", "p-hl-max", "in1"),
			edge("e3", "p-hl-max", "p-hl-noise"),
			edge("e4", "p-hl-noise", "p-hl-out"),
		],
		draws: new Map(),
	},
	{
		id: "ridged-noise",
		label: "Ridged Noise",
		nodes: [
			mk("p-rn", "ridged", 40, 60, { scale: 2.4, octaves: 5, persistence: 0.55, power: 1.4, seed: 12 }),
			// A Value node driving Crest power (0.30 → ≈1.41, matching the slider): drag its slider to reshape the ridges.
			mk("p-rn-val", "constant", 40, 340, { value: 0.3 }),
			mk("p-rn-levels", "levels", 300, 60, { black: 0.3, white: 0.95, gamma: 1.3 }),
			mk("p-rn-sharp", "sharpen", 560, 60, { amount: 0.7, radius: 1 }),
			mk("p-rn-out", "output", 820, 120),
		],
		edges: [
			edge("e1", "p-rn", "p-rn-levels"),
			edge("e2", "p-rn-levels", "p-rn-sharp"),
			edge("e3", "p-rn-sharp", "p-rn-out"),
			edge("e4", "p-rn-val", "p-rn", "p_power"),
		],
		draws: new Map(),
	},
];

export function clonePreset(preset: Preset): Preset {
	seq++;
	const suffix = `-${seq}`;
	const idMap = new Map<string, string>();
	const nodes: ForgeNode[] = preset.nodes.map((n) => {
		const nid = `${n.id}${suffix}`;
		idMap.set(n.id, nid);
		return { ...n, id: nid, position: { ...n.position }, data: { ...n.data, params: { ...n.data.params } } };
	});
	const edges: Edge[] = preset.edges.map((e) => ({
		...e,
		id: `${e.id}${suffix}`,
		source: idMap.get(e.source) ?? e.source,
		target: idMap.get(e.target) ?? e.target,
	}));
	const draws = new Map<string, Field>();
	for (const [id, f] of preset.draws) {
		const nid = idMap.get(id) ?? id;
		draws.set(nid, new Float32Array(f));
	}
	return { id: preset.id, label: preset.label, nodes, edges, draws, scene: preset.scene };
}
