const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
	vUv = aPos * 0.5 + 0.5;
	gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `#version 300 es
precision highp float;

uniform sampler2D uTemple0;
uniform sampler2D uTemple1;
uniform sampler2D uTemple2;
uniform float uOpen;
uniform float uAspect;
uniform float uImageAspect;
uniform float uTime;
uniform float uScale;
uniform float uStretch;
uniform float uDetail;
uniform float uBreak;
uniform float uGround;
uniform float uDrift;
uniform vec3 uColor;

in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash(i);
	float b = hash(i + vec2(1.0, 0.0));
	float c = hash(i + vec2(0.0, 1.0));
	float d = hash(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	for (int i = 0; i < 4; i++) {
		v += a * noise(p);
		p = p * 2.15 + vec2(1.7, 9.2);
		a *= 0.5;
	}
	return v;
}

vec2 coverUv(vec2 uv) {
	vec2 scale = uAspect > uImageAspect
		? vec2(1.0, uImageAspect / uAspect)
		: vec2(uAspect / uImageAspect, 1.0);
	return (uv - 0.5) * scale + 0.5;
}

float flameReach(float across, float along, float time, float seed) {
	float flameSpeed = 0.02;
	float detail = 6.58;
	float broad = fbm(vec2(across * 2.2 + seed, along * 0.7 - time * flameSpeed));
	float tongues = fbm(vec2(across * detail + seed, along * detail * 0.38 - time * flameSpeed));
	tongues += fbm(vec2(across * detail * 2.0 + 3.0 + seed, along * detail * 0.7 - time * flameSpeed * 1.15)) * 0.35;
	return (broad - 0.5) * 0.95 + (tongues - 0.55) * 0.38;
}

void main() {
	vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
	float t = uTime * 0.001;
	float open = clamp(uOpen, 0.0, 1.0);
	float cutoff = mix(1.15, 0.18, pow(open, 0.4));
	float leftField = uv.x + flameReach(uv.y, uv.x, t, 0.0);
	float rightField = (1.0 - uv.x) + flameReach(uv.y, 1.0 - uv.x, t, 17.0);
	float cover = max(step(leftField, cutoff), step(rightField, cutoff));
	vec3 linen = vec3(0.902, 0.835, 0.706);
	vec3 temple = texture(uTemple0, coverUv(vUv)).rgb;
	outColor = vec4(mix(temple, linen, cover), 1.0);
}
`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
	const shader = gl.createShader(type);
	if (!shader) return null;
	gl.shaderSource(shader, source);
	gl.compileShader(shader);
	if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
		console.error(gl.getShaderInfoLog(shader));
		gl.deleteShader(shader);
		return null;
	}
	return shader;
}

const IMAGE_ASPECT = 840 / 624;

export type CloudSettings = {
	scale: number;
	stretch: number;
	detail: number;
	breakup: number;
	ground: number;
	drift: number;
	color: [number, number, number];
};

export const defaultCloudSettings: CloudSettings = {
	scale: 3.2,
	stretch: 0.28,
	detail: 1.15,
	breakup: 0.5,
	ground: 1,
	drift: 1,
	color: [1, 0.38, 0.05],
};

export type CloudLayer = {
	resize: (cssWidth: number, cssHeight: number, dpr: number) => void;
	setTemples: (sources: HTMLImageElement[]) => void;
	draw: (open: number, time: number, settings: CloudSettings) => void;
};

function makeTexture(gl: WebGL2RenderingContext): WebGLTexture | null {
	const texture = gl.createTexture();
	if (!texture) return null;
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
	gl.texImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA,
		1,
		1,
		0,
		gl.RGBA,
		gl.UNSIGNED_BYTE,
		new Uint8Array([232, 213, 180, 255]),
	);
	return texture;
}

export function createCloudLayer(canvas: HTMLCanvasElement): CloudLayer | null {
	const gl = canvas.getContext("webgl2", {
		alpha: false,
		antialias: false,
		premultipliedAlpha: false,
	});
	if (!gl) return null;

	const vert = compile(gl, gl.VERTEX_SHADER, VERT);
	const frag = compile(gl, gl.FRAGMENT_SHADER, FRAG);
	if (!vert || !frag) return null;

	const program = gl.createProgram();
	if (!program) return null;
	gl.attachShader(program, vert);
	gl.attachShader(program, frag);
	gl.bindAttribLocation(program, 0, "aPos");
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
		console.error(gl.getProgramInfoLog(program));
		return null;
	}

	const buffer = gl.createBuffer();
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

	const textures = [makeTexture(gl), makeTexture(gl), makeTexture(gl)];
	if (textures.some((texture) => !texture)) return null;

	const openLoc = gl.getUniformLocation(program, "uOpen");
	const aspectLoc = gl.getUniformLocation(program, "uAspect");
	const timeLoc = gl.getUniformLocation(program, "uTime");
	const scaleLoc = gl.getUniformLocation(program, "uScale");
	const stretchLoc = gl.getUniformLocation(program, "uStretch");
	const detailLoc = gl.getUniformLocation(program, "uDetail");
	const breakLoc = gl.getUniformLocation(program, "uBreak");
	const groundLoc = gl.getUniformLocation(program, "uGround");
	const driftLoc = gl.getUniformLocation(program, "uDrift");
	const colorLoc = gl.getUniformLocation(program, "uColor");

	gl.useProgram(program);
	gl.uniform1i(gl.getUniformLocation(program, "uTemple0"), 0);
	gl.uniform1i(gl.getUniformLocation(program, "uTemple1"), 1);
	gl.uniform1i(gl.getUniformLocation(program, "uTemple2"), 2);
	gl.uniform1f(gl.getUniformLocation(program, "uImageAspect"), IMAGE_ASPECT);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

	let width = 1;
	let height = 1;

	return {
		resize(cssWidth, cssHeight, dpr) {
			width = Math.max(1, Math.round(cssWidth * dpr));
			height = Math.max(1, Math.round(cssHeight * dpr));
			canvas.width = width;
			canvas.height = height;
			canvas.style.width = `${cssWidth}px`;
			canvas.style.height = `${cssHeight}px`;
			gl.viewport(0, 0, width, height);
		},
		setTemples(sources) {
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			sources.slice(0, 3).forEach((source, index) => {
				const texture = textures[index];
				if (!texture) return;
				gl.bindTexture(gl.TEXTURE_2D, texture);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
			});
		},
		draw(open, time, settings) {
			gl.useProgram(program);
			gl.uniform1f(openLoc, open);
			gl.uniform1f(aspectLoc, width / height);
			gl.uniform1f(timeLoc, time);
			gl.uniform1f(scaleLoc, settings.scale);
			gl.uniform1f(stretchLoc, settings.stretch);
			gl.uniform1f(detailLoc, settings.detail);
			gl.uniform1f(breakLoc, settings.breakup);
			gl.uniform1f(groundLoc, settings.ground);
			gl.uniform1f(driftLoc, settings.drift);
			gl.uniform3f(colorLoc, settings.color[0], settings.color[1], settings.color[2]);
			textures.forEach((texture, index) => {
				gl.activeTexture(gl.TEXTURE0 + index);
				gl.bindTexture(gl.TEXTURE_2D, texture);
			});
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
	};
}
