import { FRAG } from "./frag";

export type StackLayer = {
	label: string;
	amount: number;
	knobs: readonly number[];
	knobLabels: readonly string[];
	direction: number | null;
	index: number;
	runs: boolean;
};

function outdent(text: string): string {
	const lines = text.replace(/^\n/, "").replace(/\s*$/, "").split("\n");
	const widths = lines.filter((line) => line.trim().length > 0).map((line) => line.match(/^\t*/)?.[0].length ?? 0);
	const cut = widths.length > 0 ? Math.min(...widths) : 0;
	return lines.map((line) => line.slice(cut)).join("\n");
}

function effectBodies(source: string): string[] {
	const parts = source.split(/if \(id < [0-9.]+\) \{\n/);
	const bodies: string[] = [];
	for (let i = 1; i < parts.length; i++) {
		const chunk = parts[i] ?? "";
		const ret = chunk.indexOf("\t\treturn;");
		if (ret < 0) return [];
		bodies.push(outdent(chunk.slice(0, ret + "\t\treturn;".length)));
		if (i === parts.length - 1) {
			const rest = chunk.slice(ret + "\t\treturn;".length).replace(/^\n\t\}\n/, "");
			bodies.push(outdent(rest.replace(/\n\}\s*$/, "")));
		}
	}
	return bodies;
}

const BODIES = effectBodies(FRAG);

const aimAt = FRAG.indexOf("float aimAng");
const AIM = outdent(FRAG.slice(FRAG.lastIndexOf("\n", aimAt) + 1, FRAG.indexOf("\tif (id < 0.5)")));

function sharedHeader(): string {
	const start = FRAG.indexOf("precision");
	const end = FRAG.indexOf("void main()");
	return FRAG.slice(start, end)
		.replace("uniform float uAim;\n", "")
		.replace("uniform float uPass;\n", "")
		.replace("uniform float uEffect;\n", "")
		.replace("uniform float uAmount;\n", "")
		.replace("uniform vec4 uKnob;\n", "")
		.trim();
}

function glslFloat(value: number): string {
	if (!Number.isFinite(value)) return "0.00";
	return value.toFixed(2);
}

function indent(text: string): string {
	return text
		.split("\n")
		.map((line) => (line.length > 0 ? `\t${line}` : line))
		.join("\n");
}

function passName(label: string, pass: number): string {
	const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "");
	return `pass_${pass}_${slug || "layer"}`;
}

export function fragmentForStack(layers: readonly StackLayer[]): string {
	if (BODIES.length === 0) return FRAG.trim();

	const skipped = layers.filter((layer) => !layer.runs).length;
	const running = layers.filter((layer) => layer.runs);
	const order = ["type", ...running.map((layer) => layer.label.toLowerCase())];
	const blocks = [
		`// Current stack, bottom to top: ${order.join(" → ")}`,
		"// Each function is one draw. It samples the previous draw through imageAt.",
		skipped > 0 ? `// ${skipped} ${skipped === 1 ? "layer is" : "layers are"} hidden or at amount 0, so they are left out.` : "",
		"",
		sharedHeader(),
		"",
		"// Pass 0 · Type",
		"void pass_0_type() {",
		"\tfloat glyph = maskAt(vUv);",
		"\tgl_FragColor = vec4(mix(uPaper, uInk, glyph), 1.0);",
		"}",
	];

	running.forEach((layer, index) => {
		const body = BODIES[layer.index];
		if (!body) return;
		const pass = index + 1;
		const settings = [
			`amount ${glslFloat(layer.amount)}`,
			...layer.knobLabels.map((label, knob) => `${label.toLowerCase()} ${glslFloat(layer.knobs[knob] ?? 0)}`),
			layer.direction === null ? "" : `direction ${glslFloat(layer.direction)}`,
		].filter(Boolean);
		const aim = layer.direction === null ? "" : `\tfloat uAim = ${glslFloat(layer.direction)};\n${indent(AIM)}\n`;
		blocks.push(
			"",
			`// Pass ${pass} · ${layer.label}`,
			`// ${settings.join(" · ")}`,
			`void ${passName(layer.label, pass)}() {`,
			`\tfloat amt = ${glslFloat(layer.amount)};`,
			`\tvec4 k = vec4(${[0, 1, 2, 3].map((knob) => glslFloat(layer.knobs[knob] ?? 0)).join(", ")});`,
			"\tfloat t = uTime;",
			"\tvec2 uv = vUv;",
			aim.trimEnd(),
			indent(body),
			"}",
		);
	});

	return blocks.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n").trim();
}
