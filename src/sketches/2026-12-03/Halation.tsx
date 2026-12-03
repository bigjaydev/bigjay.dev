import { useEffect, useRef, useState } from "react";
import "./halation.css";
import { FRAG } from "./frag";
import { fragmentForStack } from "./stackShader";

const FONTS = [
	{ id: "display", label: "Baskerville", family: '"Libre Baskerville", Georgia, serif', weight: 400 },
	{ id: "mast", label: "Condensed", family: '"Barlow Condensed", "Arial Narrow", sans-serif', weight: 700 },
	{ id: "grotesk", label: "Grotesk", family: '"Space Grotesk", sans-serif', weight: 700 },
	{ id: "mono", label: "Mono", family: '"IBM Plex Mono", ui-monospace, monospace', weight: 500 },
] as const;

type FontId = (typeof FONTS)[number]["id"];

const EFFECTS = [
	{
		group: "Move",
		key: "wave",
		label: "Wave",
		title: "Sine-warp the letters",
		aim: true,
		knobs: [
			{ label: "Frequency", fallback: 0.34 },
			{ label: "Speed", fallback: 0.35 },
			{ label: "Vertical", fallback: 0.45 },
		],
	},
	{
		group: "Move",
		key: "ripple",
		label: "Ripple",
		title: "Rings from the pointer",
		knobs: [
			{ label: "Frequency", fallback: 0.49 },
			{ label: "Speed", fallback: 0.5 },
			{ label: "Falloff", fallback: 0.37 },
		],
	},
	{
		group: "Move",
		key: "swirl",
		label: "Swirl",
		title: "Twist around the center",
		knobs: [
			{ label: "Radius", fallback: 0.45 },
			{ label: "Spin", fallback: 0 },
		],
	},
	{
		group: "Move",
		key: "melt",
		label: "Melt",
		title: "Drip the letters along a direction",
		aim: true,
		knobs: [
			{ label: "Coverage", fallback: 0.42 },
			{ label: "Speed", fallback: 0.35 },
		],
	},
	{
		group: "Move",
		key: "flames",
		label: "Flames",
		title: "Burn the letters along a direction",
		aim: true,
		knobs: [
			{ label: "Speed", fallback: 0.4 },
			{ label: "Detail", fallback: 0.35 },
			{ label: "Heat", fallback: 0.55 },
			{ label: "Lick", fallback: 0.38 },
		],
	},
	{
		group: "Move",
		key: "shake",
		label: "Shake",
		title: "Jitter the whole frame",
		knobs: [
			{ label: "Rate", fallback: 0.5 },
			{ label: "Horizontal", fallback: 0.5 },
		],
	},
	{
		group: "Break",
		key: "glitch",
		label: "Glitch",
		title: "Slice the lines apart",
		aim: true,
		knobs: [
			{ label: "Rate", fallback: 0.58 },
			{ label: "Bands", fallback: 0.5 },
			{ label: "Shift", fallback: 0.55 },
			{ label: "Chance", fallback: 0.7 },
		],
	},
	{
		group: "Break",
		key: "blocks",
		label: "Blocks",
		title: "Shift random rectangles",
		knobs: [
			{ label: "Size", fallback: 0.28 },
			{ label: "Rate", fallback: 0.35 },
			{ label: "Shift", fallback: 0.7 },
			{ label: "Chance", fallback: 0.55 },
		],
	},
	{
		group: "Break",
		key: "tear",
		label: "Tear",
		title: "Split the color channels",
		knobs: [{ label: "Angle", fallback: 0.08 }],
	},
	{
		group: "Break",
		key: "flicker",
		label: "Flicker",
		title: "Strobe the frame",
		knobs: [
			{ label: "Rate", fallback: 0.36 },
			{ label: "Chance", fallback: 0.48 },
			{ label: "Depth", fallback: 0.9 },
		],
	},
	{
		group: "Break",
		key: "echo",
		label: "Echo",
		title: "Ghost copies beside the type",
		knobs: [
			{ label: "Distance", fallback: 0.4 },
			{ label: "Angle", fallback: 0 },
			{ label: "Fade", fallback: 0.7 },
		],
	},
	{
		group: "Break",
		key: "pixel",
		label: "Pixel",
		title: "Chunk the letters into cells",
		knobs: [{ label: "Size", fallback: 0.22 }],
	},
	{
		group: "Break",
		key: "bars",
		label: "Bars",
		title: "Rolling blanking bars",
		aim: true,
		knobs: [
			{ label: "Count", fallback: 0.4 },
			{ label: "Speed", fallback: 0.45 },
			{ label: "Width", fallback: 0.6 },
			{ label: "Darkness", fallback: 0.8 },
		],
	},
	{
		group: "Surface",
		key: "glow",
		label: "Glow",
		title: "Halo of flare color",
		knobs: [{ label: "Radius", fallback: 0.25 }],
	},
	{
		group: "Surface",
		key: "edge",
		label: "Edge",
		title: "Outline the strokes",
		knobs: [{ label: "Width", fallback: 0.2 }],
	},
	{
		group: "Surface",
		key: "grain",
		label: "Grain",
		title: "Film noise",
		knobs: [
			{ label: "Scale", fallback: 0 },
			{ label: "Speed", fallback: 0.43 },
		],
	},
	{
		group: "Surface",
		key: "scan",
		label: "Scan",
		title: "CRT scanlines",
		aim: true,
		knobs: [
			{ label: "Density", fallback: 0.23 },
			{ label: "Contrast", fallback: 0.5 },
		],
	},
	{
		group: "Surface",
		key: "dissolve",
		label: "Dissolve",
		title: "Eat the strokes with noise",
		knobs: [
			{ label: "Scale", fallback: 0.58 },
			{ label: "Speed", fallback: 0.28 },
			{ label: "Softness", fallback: 0.28 },
		],
	},
	{
		group: "Surface",
		key: "poster",
		label: "Poster",
		title: "Flatten the colors",
		knobs: [{ label: "Levels", fallback: 0.25 }],
	},
	{
		group: "Surface",
		key: "invert",
		label: "Invert",
		title: "Flip ink and paper",
		knobs: [{ label: "Letters", fallback: 0 }],
	},
	{
		group: "Surface",
		key: "hue",
		label: "Hue",
		title: "Rotate the ink color",
		knobs: [{ label: "Spin", fallback: 0 }],
	},
	{
		group: "Surface",
		key: "vignette",
		label: "Vignette",
		title: "Darken the corners",
		knobs: [
			{ label: "Reach", fallback: 0.75 },
			{ label: "Roundness", fallback: 0.5 },
		],
	},
	{
		group: "Move",
		key: "flip",
		label: "Flip",
		title: "Mirror everything below. Direction 0 is left–right, 0.5 is up–down.",
		knobs: [{ label: "Direction", fallback: 0.5 }],
	},
] as const;

type EffectKey = (typeof EFFECTS)[number]["key"];
type KnobSet = [number, number, number, number];

const GROUP_ORDER = ["Move", "Break", "Surface"] as const;

type Layer = {
	id: string;
	effect: EffectKey;
	amount: number;
	knobs: KnobSet;
	direction: number;
	visible: boolean;
};

type StackSpec = readonly (readonly [EffectKey, number])[];

type Params = {
	phrase: string;
	font: FontId;
	size: number;
	tracking: number;
	speed: number;
	ink: string;
	paper: string;
	flare: string;
	layers: Layer[];
};

function nextId() {
	return `l-${Math.random().toString(36).slice(2, 9)}`;
}

function knobsFor(effect: EffectKey): KnobSet {
	const values: KnobSet = [0, 0, 0, 0];
	const definition = EFFECTS.find((item) => item.key === effect);
	definition?.knobs.forEach((knob, index) => {
		values[index] = knob.fallback;
	});
	return values;
}

function makeLayer(effect: EffectKey, amount: number): Layer {
	return { id: nextId(), effect, amount, knobs: knobsFor(effect), direction: 0, visible: true };
}

function stackFrom(spec: StackSpec): Layer[] {
	return spec.map(([effect, amount]) => makeLayer(effect, amount));
}

const DEFAULT_STACK = [
	["wave", 0.42],
	["tear", 0.16],
	["glow", 0.48],
	["grain", 0.16],
	["vignette", 0.22],
] as const satisfies StackSpec;

const INITIAL: Params = {
	phrase: "light around\nthe letter",
	font: "display",
	size: 0.78,
	tracking: -0.02,
	speed: 0.7,
	ink: "#1a120e",
	paper: "#efe6d6",
	flare: "#e07a3d",
	layers: stackFrom(DEFAULT_STACK),
};

const PRESETS: { id: string; label: string; layers: StackSpec }[] = [
	{
		id: "wave",
		label: "Wavy",
		layers: [
			["wave", 0.9],
			["ripple", 0.45],
			["swirl", 0.28],
			["glow", 0.4],
		],
	},
	{
		id: "flames",
		label: "Flames",
		layers: [
			["wave", 0.12],
			["melt", 0.12],
			["flames", 0.58],
			["glow", 0.55],
			["grain", 0.12],
		],
	},
	{
		id: "glitch",
		label: "Glitch",
		layers: [
			["shake", 0.35],
			["glitch", 0.85],
			["blocks", 0.6],
			["tear", 0.75],
			["flicker", 0.4],
			["bars", 0.45],
			["scan", 0.25],
		],
	},
	{
		id: "stack",
		label: "Stack",
		layers: [
			["wave", 0.4],
			["glitch", 0.35],
			["flames", 0.4],
			["tear", 0.4],
			["echo", 0.3],
			["glow", 0.55],
			["grain", 0.2],
		],
	},
];

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
	vUv = aPos * 0.5 + 0.5;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

function fontById(id: FontId) {
	return FONTS.find((font) => font.id === id) ?? FONTS[0];
}

function hexToRgb(hex: string): [number, number, number] {
	const cleaned = hex.replace("#", "").trim();
	const full = cleaned.length === 3 ? cleaned.split("").map((c) => c + c).join("") : cleaned;
	const value = Number.parseInt(full, 16);
	if (!Number.isFinite(value) || full.length !== 6) return [0, 0, 0];
	return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

function applyType(
	ctx: CanvasRenderingContext2D,
	weight: number,
	px: number,
	family: string,
	trackingPx: number,
) {
	ctx.font = `${weight} ${px}px ${family}`;
	(ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${trackingPx}px`;
}

function drawMask(
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
	phrase: string,
	family: string,
	weight: number,
	size: number,
	tracking: number,
) {
	ctx.clearRect(0, 0, width, height);
	const lines = phrase.replace(/\r/g, "").split("\n").slice(0, 6);
	if (!lines.some((line) => line.trim().length > 0)) return;

	const maxWidth = width * 0.88;
	let px = Math.max(8, size * height * 0.36);
	const widest = (fontPx: number) => {
		applyType(ctx, weight, fontPx, family, tracking * fontPx);
		return Math.max(...lines.map((line) => ctx.measureText(line || " ").width), 1);
	};
	const measured = widest(px);
	if (measured > maxWidth) px *= maxWidth / measured;

	const lineHeight = px * 1.12;
	let y = (height - lineHeight * lines.length) / 2 + lineHeight / 2;
	applyType(ctx, weight, px, family, tracking * px);
	ctx.fillStyle = "#ffffff";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	for (const line of lines) {
		ctx.fillText(line, width / 2, y);
		y += lineHeight;
	}
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
	const shader = gl.createShader(type);
	if (!shader) throw new Error("Could not create a shader.");
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		const log = gl.getShaderInfoLog(shader) ?? "Shader failed to compile.";
		gl.deleteShader(shader);
		throw new Error(log);
	}
	return shader;
}

export default function Halation() {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const live = useRef<Params>(INITIAL);
	const [params, setParams] = useState<Params>(() => {
		const speed =
			typeof window !== "undefined" &&
			window.matchMedia("(prefers-reduced-motion: reduce)").matches
				? 0
				: INITIAL.speed;
		return { ...INITIAL, speed };
	});
	const [preset, setPreset] = useState<string | null>(null);
	const [open, setOpen] = useState<Record<string, boolean>>({});
	const [addValue, setAddValue] = useState("");
	const [failed, setFailed] = useState(false);
	const [codeOpen, setCodeOpen] = useState(false);
	const [codeTab, setCodeTab] = useState<"fragment" | "vertex">("fragment");
	const [copied, setCopied] = useState(false);
	const [draggingId, setDraggingId] = useState<string | null>(null);
	const [overId, setOverId] = useState<string | null>(null);
	live.current = params;
	const shaderSource =
		codeTab === "vertex"
			? VERT.trim()
			: fragmentForStack(
					params.layers.map((layer) => {
						const definition = EFFECTS.find((effect) => effect.key === layer.effect);
						return {
							label: definition?.label ?? layer.effect,
							amount: layer.amount,
							knobs: layer.knobs,
							knobLabels: definition?.knobs.map((knob) => knob.label) ?? [],
							direction: definition && "aim" in definition && definition.aim ? (layer.direction ?? 0) : null,
							index: EFFECTS.findIndex((effect) => effect.key === layer.effect),
							runs: layer.visible && layer.amount > 0,
						};
					}),
				);

	useEffect(() => {
		if (!codeOpen) return;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setCodeOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [codeOpen]);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const gl = canvas.getContext("webgl", {
			alpha: false,
			antialias: false,
			premultipliedAlpha: false,
		});
		if (!gl) {
			setFailed(true);
			return;
		}

		const mask = document.createElement("canvas");
		const maskCtx = mask.getContext("2d", { alpha: true });
		if (!maskCtx) {
			setFailed(true);
			return;
		}

		let program: WebGLProgram;
		try {
			const vs = compile(gl, gl.VERTEX_SHADER, VERT);
			const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
			const linked = gl.createProgram();
			if (!linked) throw new Error("Could not create a program.");
			program = linked;
			gl.attachShader(program, vs);
			gl.attachShader(program, fs);
			gl.bindAttribLocation(program, 0, "aPos");
			gl.linkProgram(program);
			gl.deleteShader(vs);
			gl.deleteShader(fs);
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				throw new Error(gl.getProgramInfoLog(program) ?? "Program failed to link.");
			}
		} catch (error) {
			console.error(error);
			setFailed(true);
			return;
		}

		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(
			gl.ARRAY_BUFFER,
			new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
			gl.STATIC_DRAW,
		);

		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

		const passLoc = gl.getUniformLocation(program, "uPass");
		const effectLoc = gl.getUniformLocation(program, "uEffect");
		const amountLoc = gl.getUniformLocation(program, "uAmount");
		const knobLoc = gl.getUniformLocation(program, "uKnob");
		const imageLoc = gl.getUniformLocation(program, "uImage");
		const texLoc = gl.getUniformLocation(program, "uTex");
		const timeLoc = gl.getUniformLocation(program, "uTime");
		const pointerLoc = gl.getUniformLocation(program, "uPointer");
		const resolutionLoc = gl.getUniformLocation(program, "uResolution");
		const aimLoc = gl.getUniformLocation(program, "uAim");
		const inkLoc = gl.getUniformLocation(program, "uInk");
		const paperLoc = gl.getUniformLocation(program, "uPaper");
		const flareLoc = gl.getUniformLocation(program, "uFlare");
		const effectIndex = Object.fromEntries(EFFECTS.map((effect, index) => [effect.key, index])) as Record<
			EffectKey,
			number
		>;

		const targets = [0, 1].map(() => {
			const tex = gl.createTexture();
			const fb = gl.createFramebuffer();
			if (!tex || !fb) throw new Error("Could not allocate a layer target.");
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
			return { tex, fb };
		});
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);

		const pointer = { x: 0.5, y: 0.46 };
		const target = { x: 0.5, y: 0.46 };
		let maskKey = "";
		let bufferSize = "";
		let raf = 0;
		const started = performance.now();
		const zeroKnob: KnobSet = [0, 0, 0, 0];

		const paint = (now: number) => {
			raf = requestAnimationFrame(paint);
			const view = canvas.getBoundingClientRect();
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			const width = Math.max(1, Math.floor(view.width * dpr));
			const height = Math.max(1, Math.floor(view.height * dpr));
			if (canvas.width !== width || canvas.height !== height) {
				canvas.width = width;
				canvas.height = height;
				maskKey = "";
			}

			const current = live.current;
			const face = fontById(current.font);
			const key = [current.phrase, current.font, current.size, current.tracking, width, height].join("\u0000");
			if (key !== maskKey) {
				mask.width = width;
				mask.height = height;
				drawMask(
					maskCtx,
					width,
					height,
					current.phrase,
					face.family,
					face.weight,
					current.size,
					current.tracking,
				);
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
				gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
				maskKey = key;
			}

			const sizeKey = `${width}x${height}`;
			if (sizeKey !== bufferSize) {
				for (const layerTarget of targets) {
					gl.bindTexture(gl.TEXTURE_2D, layerTarget.tex);
					gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
				}
				bufferSize = sizeKey;
			}

			pointer.x += (target.x - pointer.x) * 0.08;
			pointer.y += (target.y - pointer.y) * 0.08;

			gl.viewport(0, 0, width, height);
			gl.useProgram(program);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
			gl.uniform1i(texLoc, 0);
			gl.uniform1i(imageLoc, 1);
			gl.uniform1f(timeLoc, ((now - started) / 1000) * current.speed);
			gl.uniform3fv(inkLoc, hexToRgb(current.ink));
			gl.uniform3fv(paperLoc, hexToRgb(current.paper));
			gl.uniform3fv(flareLoc, hexToRgb(current.flare));
			gl.uniform2f(pointerLoc, pointer.x, pointer.y);
			gl.uniform2f(resolutionLoc, width, height);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, texture);

			const drawPass = (
				pass: number,
				effectId: number,
				amount: number,
				knobs: KnobSet,
				aim: number,
				read: WebGLTexture | null,
				fb: WebGLFramebuffer | null,
			) => {
				gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
				gl.uniform1f(passLoc, pass);
				gl.uniform1f(effectLoc, effectId);
				gl.uniform1f(amountLoc, amount);
				gl.uniform1f(aimLoc, aim);
				gl.uniform4f(knobLoc, knobs[0], knobs[1], knobs[2], knobs[3]);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, read);
				gl.drawArrays(gl.TRIANGLES, 0, 6);
			};

			drawPass(0, 0, 0, zeroKnob, 0, texture, targets[0]!.fb);
			let readIndex = 0;
			for (const layer of current.layers) {
				if (!layer.visible || layer.amount <= 0) continue;
				const writeIndex = 1 - readIndex;
				drawPass(
					1,
					effectIndex[layer.effect],
					layer.amount,
					layer.knobs,
					layer.direction ?? 0,
					targets[readIndex]!.tex,
					targets[writeIndex]!.fb,
				);
				readIndex = writeIndex;
			}
			drawPass(2, 0, 0, zeroKnob, 0, targets[readIndex]!.tex, null);
		};

		const placePointer = (event: PointerEvent) => {
			const rect = canvas.getBoundingClientRect();
			if (rect.width === 0 || rect.height === 0) return;
			target.x = (event.clientX - rect.left) / rect.width;
			target.y = 1 - (event.clientY - rect.top) / rect.height;
		};
		const releasePointer = () => {
			target.x = 0.5;
			target.y = 0.46;
		};

		canvas.addEventListener("pointermove", placePointer);
		canvas.addEventListener("pointerdown", placePointer);
		canvas.addEventListener("pointerleave", releasePointer);

		raf = requestAnimationFrame(paint);
		return () => {
			cancelAnimationFrame(raf);
			canvas.removeEventListener("pointermove", placePointer);
			canvas.removeEventListener("pointerdown", placePointer);
			canvas.removeEventListener("pointerleave", releasePointer);
			gl.deleteTexture(texture);
			for (const layerTarget of targets) {
				gl.deleteTexture(layerTarget.tex);
				gl.deleteFramebuffer(layerTarget.fb);
			}
			gl.deleteBuffer(buffer);
			gl.deleteProgram(program);
		};
	}, []);

	const patch = (partial: Partial<Params>) => {
		setPreset(null);
		setParams((current) => ({ ...current, ...partial }));
	};

	const applyPreset = (id: string) => {
		const next = PRESETS.find((item) => item.id === id);
		if (!next) return;
		setPreset(id);
		setOpen({});
		setParams((current) => ({ ...current, layers: stackFrom(next.layers) }));
	};

	const clearLayers = () => {
		setPreset(null);
		setOpen({});
		setParams((current) => ({ ...current, layers: [] }));
	};

	const addLayer = (effect: EffectKey) => {
		const layer = makeLayer(effect, 0.75);
		setPreset(null);
		setOpen((current) => ({ ...current, [layer.id]: true }));
		setParams((current) => ({ ...current, layers: [...current.layers, layer] }));
	};

	const updateLayer = (id: string, partial: Partial<Layer>) => {
		setPreset(null);
		setParams((current) => ({
			...current,
			layers: current.layers.map((layer) => (layer.id === id ? { ...layer, ...partial } : layer)),
		}));
	};

	const placeLayer = (fromId: string, toId: string) => {
		if (!fromId || fromId === toId) return;
		setPreset(null);
		setParams((current) => {
			const visual = [...current.layers].reverse();
			const from = visual.findIndex((layer) => layer.id === fromId);
			const to = visual.findIndex((layer) => layer.id === toId);
			if (from < 0 || to < 0) return current;
			const [item] = visual.splice(from, 1);
			if (!item) return current;
			visual.splice(to, 0, item);
			return { ...current, layers: visual.reverse() };
		});
	};

	const moveLayer = (id: string, direction: -1 | 1) => {
		setPreset(null);
		setParams((current) => {
			const index = current.layers.findIndex((layer) => layer.id === id);
			const nextIndex = index + direction;
			if (index < 0 || nextIndex < 0 || nextIndex >= current.layers.length) return current;
			const layers = current.layers.slice();
			const [item] = layers.splice(index, 1);
			if (!item) return current;
			layers.splice(nextIndex, 0, item);
			return { ...current, layers };
		});
	};

	const removeLayer = (id: string) => {
		setPreset(null);
		setParams((current) => ({ ...current, layers: current.layers.filter((layer) => layer.id !== id) }));
	};

	const setKnob = (id: string, index: number, value: number) => {
		setParams((current) => ({
			...current,
			layers: current.layers.map((layer) => {
				if (layer.id !== id) return layer;
				const knobs = layer.knobs.slice() as KnobSet;
				knobs[index] = value;
				return { ...layer, knobs };
			}),
		}));
	};

	return (
		<div className="halation">
			<div className="halation-stage">
				<canvas ref={canvasRef} />
				{failed ? (
					<p className="halation-fail">The shader didn’t start in this browser.</p>
				) : (
					<p className="halation-hint">Move across the letters</p>
				)}
				{codeOpen ? (
					<div className="halation-code" role="region" aria-label="Shader source">
						<div className="halation-code-bar">
							<p className="halation-kicker">Shader</p>
							<div className="halation-fonts" role="group" aria-label="Shader stage">
								<button
									type="button"
									aria-pressed={codeTab === "fragment"}
									onClick={() => {
										setCodeTab("fragment");
										setCopied(false);
									}}
								>
									Fragment
								</button>
								<button
									type="button"
									aria-pressed={codeTab === "vertex"}
									onClick={() => {
										setCodeTab("vertex");
										setCopied(false);
									}}
								>
									Vertex
								</button>
								<button
									type="button"
									className="halation-clear"
									onClick={() => {
										navigator.clipboard.writeText(shaderSource).then(
											() => {
												setCopied(true);
												window.setTimeout(() => setCopied(false), 1200);
											},
											() => setCopied(false),
										);
									}}
								>
									{copied ? "Copied" : "Copy"}
								</button>
							</div>
						</div>
						<pre tabIndex={0}>
							<code>{shaderSource}</code>
						</pre>
					</div>
				) : null}
			</div>

			<aside className="halation-panel">
				<div className="halation-head">
					<p className="halation-kicker">Shader</p>
					<button
						type="button"
						className="halation-clear"
						aria-pressed={codeOpen}
						onClick={() => setCodeOpen((open) => !open)}
					>
						{codeOpen ? "Hide" : "View"}
					</button>
				</div>
				<div>
					<p className="halation-kicker">Type</p>
					<label>
						<span className="sr-only">Text</span>
						<textarea
							className="halation-phrase"
							value={params.phrase}
							rows={3}
							spellCheck={false}
							onChange={(event) => patch({ phrase: event.target.value.slice(0, 180) })}
						/>
					</label>
					<div className="halation-fonts" role="group" aria-label="Typeface">
						{FONTS.map((font) => (
							<button
								key={font.id}
								type="button"
								aria-pressed={params.font === font.id}
								onClick={() => patch({ font: font.id })}
							>
								{font.label}
							</button>
						))}
					</div>
				</div>

				<div className="halation-sliders">
					<Slider label="Size" min={0.35} max={1} step={0.01} value={params.size} onChange={(size) => patch({ size })} />
					<Slider
						label="Tracking"
						min={-0.08}
						max={0.35}
						step={0.005}
						value={params.tracking}
						onChange={(tracking) => patch({ tracking })}
					/>
				</div>

				<div>
					<div className="halation-head">
						<p className="halation-kicker">Stack</p>
						<button type="button" className="halation-clear" onClick={clearLayers}>
							Clear
						</button>
					</div>
					<p className="halation-note">
						Drag a layer to reorder. They run from the bottom up, so the top of the list is applied last.
					</p>
					<div className="halation-presets" role="group" aria-label="Presets">
						{PRESETS.map((item) => (
							<button
								key={item.id}
								type="button"
								className="halation-preset"
								aria-pressed={preset === item.id}
								onClick={() => applyPreset(item.id)}
							>
								{item.label}
							</button>
						))}
					</div>
					<label className="halation-add">
						<span className="sr-only">Add layer</span>
						<select
							value={addValue}
							onChange={(event) => {
								const effect = event.target.value as EffectKey | "";
								setAddValue("");
								if (effect) addLayer(effect);
							}}
						>
							<option value="">Add layer</option>
							{GROUP_ORDER.map((group) => (
								<optgroup key={group} label={group}>
									{EFFECTS.filter((effect) => effect.group === group).map((effect) => (
										<option key={effect.key} value={effect.key}>
											{effect.label}
										</option>
									))}
								</optgroup>
							))}
						</select>
					</label>
					<ol className="halation-stack">
						{[...params.layers].reverse().map((layer, visualIndex) => {
							const definition = EFFECTS.find((effect) => effect.key === layer.effect);
							if (!definition) return null;
							const storedIndex = params.layers.length - 1 - visualIndex;
							const expanded = open[layer.id] === true;
							return (
								<li
									key={layer.id}
									className="halation-layer"
									data-hidden={layer.visible ? "false" : "true"}
									data-dragging={draggingId === layer.id ? "true" : "false"}
									data-over={overId === layer.id && draggingId !== layer.id ? "true" : "false"}
									onDragOver={(event) => {
										event.preventDefault();
										event.dataTransfer.dropEffect = "move";
										if (overId !== layer.id) setOverId(layer.id);
									}}
									onDrop={(event) => {
										event.preventDefault();
										placeLayer(event.dataTransfer.getData("text/plain"), layer.id);
										setDraggingId(null);
										setOverId(null);
									}}
								>
									<div className="halation-layer-bar">
										<button
											type="button"
											className="halation-grip"
											draggable
											aria-label={`Drag ${definition.label}`}
											onDragStart={(event) => {
												event.dataTransfer.setData("text/plain", layer.id);
												event.dataTransfer.effectAllowed = "move";
												setDraggingId(layer.id);
											}}
											onDragEnd={() => {
												setDraggingId(null);
												setOverId(null);
											}}
										>
											⋮
										</button>
										<button
											type="button"
											aria-label={layer.visible ? `Hide ${definition.label}` : `Show ${definition.label}`}
											aria-pressed={layer.visible}
											onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
										>
											{layer.visible ? "●" : "○"}
										</button>
										<button
											type="button"
											className="halation-tune"
											aria-expanded={expanded}
											title={definition.title}
											onClick={() => setOpen((current) => ({ ...current, [layer.id]: !expanded }))}
										>
											<span>
												{expanded ? "▾" : "▸"} {definition.label}
											</span>
										</button>
										<button
											type="button"
											aria-label={`Move ${definition.label} up`}
											disabled={storedIndex === params.layers.length - 1}
											onClick={() => moveLayer(layer.id, 1)}
										>
											↑
										</button>
										<button
											type="button"
											aria-label={`Move ${definition.label} down`}
											disabled={storedIndex === 0}
											onClick={() => moveLayer(layer.id, -1)}
										>
											↓
										</button>
										<button type="button" aria-label={`Remove ${definition.label}`} onClick={() => removeLayer(layer.id)}>
											×
										</button>
									</div>
									<input
										type="range"
										min={0}
										max={1}
										step={0.01}
										value={layer.amount}
										aria-label={`${definition.label} amount`}
										onChange={(event) => updateLayer(layer.id, { amount: Number(event.target.value) })}
									/>
									{expanded ? (
										<div className="halation-subs">
											{definition.knobs.map((knob, index) => (
												<Slider
													key={knob.label}
													label={knob.label}
													ariaLabel={`${definition.label} ${knob.label}`}
													min={0}
													max={1}
													step={0.01}
													value={layer.knobs[index] ?? 0}
													onChange={(value) => setKnob(layer.id, index, value)}
												/>
											))}
											{"aim" in definition && definition.aim ? (
												<Slider
													label="Direction"
													title="0 from the bottom, 0.25 from the left, 0.5 from the top, 0.75 from the right."
													ariaLabel={`${definition.label} direction`}
													min={0}
													max={1}
													step={0.01}
													value={layer.direction ?? 0}
													onChange={(direction) => updateLayer(layer.id, { direction })}
												/>
											) : null}
										</div>
									) : null}
								</li>
							);
						})}
					</ol>
					<p className="halation-base">Type</p>
				</div>

				<section>
					<h2 className="halation-kicker">Clock</h2>
					<div className="halation-sliders">
						<Slider
							label="Speed"
							min={0}
							max={2}
							step={0.01}
							value={params.speed}
							onChange={(speed) => patch({ speed })}
						/>
					</div>
				</section>

				<div className="halation-colors">
					<ColorField label="Ink" value={params.ink} onChange={(ink) => patch({ ink })} />
					<ColorField label="Paper" value={params.paper} onChange={(paper) => patch({ paper })} />
					<ColorField label="Flare" value={params.flare} onChange={(flare) => patch({ flare })} />
				</div>
			</aside>
		</div>
	);
}

function Slider({
	label,
	title,
	ariaLabel,
	value,
	min,
	max,
	step,
	onChange,
}: {
	label: string;
	title?: string;
	ariaLabel?: string;
	value: number;
	min: number;
	max: number;
	step: number;
	onChange: (value: number) => void;
}) {
	return (
		<label className="halation-slider" title={title}>
			<span>
				{label}
				<em>{value.toFixed(2)}</em>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={value}
				aria-label={ariaLabel ?? label}
				onChange={(event) => onChange(Number(event.target.value))}
			/>
		</label>
	);
}

function ColorField({
	label,
	value,
	onChange,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<label>
			{label}
			<input type="color" value={value} aria-label={label} onChange={(event) => onChange(event.target.value)} />
		</label>
	);
}
