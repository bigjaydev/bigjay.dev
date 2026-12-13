/** Display-space colors. These materials skip three's colorspace encode. */

export const buildingVert = /* glsl */ `
attribute float aSeed;
attribute float aLit;
attribute float aHue;
attribute float aKind;
attribute float aStyle;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vSeed;
varying float vLit;
varying float vHue;
varying float vKind;
varying float vStyle;

void main() {
	vSeed = aSeed;
	vLit = aLit;
	vHue = aHue;
	vKind = aKind;
	vStyle = aStyle;
	vec4 world = instanceMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	vNormalW = normalize(mat3(instanceMatrix) * normal);
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const buildingFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uFog;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vSeed;
varying float vLit;
varying float vHue;
varying float vKind;
varying float vStyle;

float hash11(float p) {
	p = fract(p * 0.1031);
	p *= p + 33.33;
	p *= p + p;
	return fract(p);
}

float hash21(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

void main() {
	vec3 n = normalize(vNormalW);
	vec3 viewDir = normalize(cameraPosition - vWorld);
	float roof = smoothstep(0.45, 0.85, n.y);
	float rim = pow(1.0 - clamp(abs(dot(n, viewDir)), 0.0, 1.0), 2.4);
	vec3 moonDir = normalize(vec3(0.62, 0.5, 0.22));

	vec3 col;
	if (vKind > 0.5) {
		col = vec3(0.018, 0.02, 0.026);
		col += vec3(0.05, 0.055, 0.08) * rim;
	} else {
		float along = abs(n.x) > abs(n.z) ? vWorld.z : vWorld.x;
		float cellW = mix(3.15, 4.4, fract(vSeed * 0.17));
		float cellH = mix(2.9, 3.45, fract(vSeed * 0.29));
		float ribbon = 0.0;
		if (vStyle > 0.5 && vStyle < 1.5) {
			cellW = 8.2;
			cellH = 3.15;
			ribbon = 1.0;
		} else if (vStyle > 1.5 && vStyle < 2.5) {
			cellW = 11.0;
			cellH = 5.4;
		} else if (vStyle > 2.5) {
			cellW = 2.35;
			cellH = 5.6;
		}
		vec2 wall = vec2(along, vWorld.y);
		vec2 cell = floor(wall / vec2(cellW, cellH));
		vec2 f = fract(wall / vec2(cellW, cellH));

		float shop = (1.0 - roof) * (1.0 - smoothstep(2.4, 4.2, vWorld.y));
		float wide = max(ribbon, shop);
		float frameX = mix(
			smoothstep(0.0, 0.09, f.x) * smoothstep(1.0, 0.84, f.x),
			smoothstep(0.0, 0.02, f.x) * smoothstep(1.0, 0.97, f.x),
			wide
		);
		float frameY = mix(
			smoothstep(0.0, 0.1, f.y) * smoothstep(1.0, 0.78, f.y),
			smoothstep(0.0, 0.05, f.y) * smoothstep(1.0, 0.72, f.y),
			shop
		);
		float pane = frameX * frameY;

		float rnd = hash21(cell + vSeed);
		float floorAsleep = step(0.7, hash11(cell.y * 1.7 + vSeed));
		float threshold = mix(0.8, 0.2, clamp(vLit, 0.0, 1.0));
		float on = step(threshold, rnd);
		on *= mix(1.0, step(0.9, rnd), floorAsleep);
		on = mix(on, step(0.18, rnd), shop);

		float flicker = 1.0;
		if (rnd > 0.965) flicker = 0.62 + 0.38 * sin(uTime * (2.4 + rnd * 4.0) + rnd * 40.0);

		vec3 warm = vec3(1.0, 0.58, 0.22);
		vec3 cool = vec3(0.55, 0.74, 1.0);
		vec3 tint = mix(warm, cool, clamp(vHue * 0.85 + (rnd - 0.5) * 0.2, 0.0, 1.0));
		tint = mix(tint, warm, shop);
		vec3 bulb = tint * (0.58 + 0.16 * rnd) * flicker;
		vec3 hot = tint * (0.42 + 0.1 * rnd) * flicker;

		vec3 facade = vec3(0.038, 0.03, 0.028);
		if (vStyle > 2.5) {
			facade = mix(vec3(0.04, 0.038, 0.034), vec3(0.09, 0.026, 0.018), smoothstep(1.2, 3.4, vWorld.y));
			pane *= 1.0 - step(0.86, fract(cell.x + vSeed));
		} else if (vStyle > 1.5) {
			facade = vec3(0.03, 0.027, 0.02);
			facade = mix(facade, vec3(0.012, 0.014, 0.016), step(0.5, fract(vSeed * 0.37)));
			on = max(step(0.84, rnd), shop * step(0.3, rnd));
			float clerestory = smoothstep(5.5, 8.5, vWorld.y) * (1.0 - smoothstep(11.5, 14.0, vWorld.y));
			on = max(on, clerestory * step(0.35, rnd));
		} else if (vStyle > 0.5) {
			facade = vec3(0.01, 0.014, 0.022);
			on = step(0.18, rnd);
			float crown = step(mix(42.0, 96.0, fract(vSeed * 1.7)), vWorld.y);
			on *= 1.0 - crown;
			pane *= 1.0 - step(0.94, fract(f.x + cell.x * 0.01));
		} else {
			float spandrel = step(0.74, fract(cell.y * 0.31 + vSeed));
			pane *= 1.0 - spandrel;
			float pier = step(0.92, fract(along * 0.047 + vSeed));
			pane *= 1.0 - pier;
			facade = mix(facade, vec3(0.02, 0.022, 0.03), step(0.6, fract(vSeed * 0.19)));
		}
		facade += vec3(0.1, 0.04, 0.014) * exp(-max(vWorld.y, 0.0) * 0.08) * (1.0 - step(0.5, vStyle) * step(vStyle, 1.5));
		facade += vec3(0.01, 0.016, 0.04) * smoothstep(18.0, 120.0, vWorld.y);

		vec3 glass = vec3(0.01, 0.014, 0.026);
		float spec = pow(clamp(dot(reflect(-moonDir, n), viewDir), 0.0, 1.0), 48.0);
		glass += vec3(0.55, 0.6, 0.75) * spec * 0.55;

		col = mix(facade, glass, pane);
		col = mix(col, bulb, pane * on);
		float core = exp(-dot(f - 0.5, f - 0.5) * 14.0);
		col += hot * core * on * (1.0 - roof);

		vec3 roofCol = vec3(0.016, 0.018, 0.024);
		col = mix(col, roofCol, roof);

		float facing = clamp(dot(n, moonDir), 0.0, 1.0);
		col += vec3(0.42, 0.48, 0.68) * rim * (0.12 + 0.7 * facing) * (1.0 - pane * on * 0.85);
	}

	float dist = distance(vWorld, cameraPosition);
	col = mix(col, uFog, clamp(1.0 - exp(-dist * 0.0035), 0.0, 1.0));
	gl_FragColor = vec4(col, 1.0);
}
`;

export const groundVert = /* glsl */ `
varying vec3 vWorld;
void main() {
	vec4 world = modelMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const groundFrag = /* glsl */ `
uniform vec3 uFog;
uniform float uTime;
uniform float uPitch;
uniform float uRoad;
uniform float uLampSpacing;
uniform float uSpacing;
uniform vec4 uOff;
uniform vec4 uDir;
uniform vec4 uSpd;
varying vec3 vWorld;

float distToGrid(float v) {
	float m = mod(v, uPitch);
	return min(m, uPitch - m);
}

float hash21(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

vec3 trafficAxis(float lateral, float along, float center) {
	vec3 glow = vec3(0.0);
	float off[4];
	float dir[4];
	float spd[4];
	off[0] = uOff.x; off[1] = uOff.y; off[2] = uOff.z; off[3] = uOff.w;
	dir[0] = uDir.x; dir[1] = uDir.y; dir[2] = uDir.z; dir[3] = uDir.w;
	spd[0] = uSpd.x; spd[1] = uSpd.y; spd[2] = uSpd.z; spd[3] = uSpd.w;
	for (int i = 0; i < 4; i++) {
		float lane = center + off[i];
		float delta = mod(dir[i] * along - (uTime * spd[i] + 2.0), uSpacing);
		float behind = uSpacing - delta;
		float across = exp(-abs(lateral - lane) * 1.35);
		float head = exp(-delta * delta / 7.0);
		float tailPool = exp(-behind * behind / 18.0);
		float tailLamp = exp(-behind * behind / 2.4);
		glow += vec3(1.15, 1.25, 1.45) * head * across * 0.72;
		glow += vec3(0.55, 0.7, 1.0) * tailPool * across * 0.22;
		glow += vec3(1.0, 0.1, 0.06) * tailLamp * across * 0.55;
	}
	return glow;
}

void main() {
	float dx = distToGrid(vWorld.x);
	float dz = distToGrid(vWorld.z);
	float halfR = uRoad * 0.5;
	float onX = 1.0 - smoothstep(halfR - 0.15, halfR + 0.35, dx);
	float onZ = 1.0 - smoothstep(halfR - 0.15, halfR + 0.35, dz);
	float road = max(onX, onZ);
	float crossing = onX * onZ;

	float ix = floor(vWorld.x / uPitch + 0.5);
	float iz = floor(vWorld.z / uPitch + 0.5);
	float toneX = hash21(vec2(ix, 3.0));
	float toneZ = hash21(vec2(iz, 5.0));
	float patchX = hash21(vec2(ix, floor(vWorld.z / 16.0)));
	float patchZ = hash21(vec2(iz, floor(vWorld.x / 16.0)));
	float grit = fract(sin(dot(floor(vWorld.xz * 0.7), vec2(127.1, 311.7))) * 43758.5);

	vec3 asphaltX = vec3(0.013, 0.014, 0.018) * mix(0.62, 1.28, toneX) * (0.86 + 0.2 * grit);
	vec3 asphaltZ = vec3(0.013, 0.014, 0.018) * mix(0.62, 1.28, toneZ) * (0.86 + 0.2 * grit);
	asphaltX = mix(asphaltX, asphaltX * vec3(1.25, 0.92, 0.72), step(0.74, toneX));
	asphaltZ = mix(asphaltZ, asphaltZ * vec3(0.78, 0.92, 1.18), step(0.8, toneZ));
	asphaltX *= mix(1.0, mix(0.5, 1.4, patchX), step(0.58, hash21(vec2(ix + 8.0, floor(vWorld.z / 16.0)))));
	asphaltZ *= mix(1.0, mix(0.5, 1.4, patchZ), step(0.58, hash21(vec2(iz + 3.0, floor(vWorld.x / 16.0)))));
	float wearX = exp(-pow((abs(dx) - 6.4) * 0.5, 2.0)) + exp(-pow((abs(dx) - 3.2) * 0.65, 2.0));
	float wearZ = exp(-pow((abs(dz) - 6.4) * 0.5, 2.0)) + exp(-pow((abs(dz) - 3.2) * 0.65, 2.0));
	asphaltX *= 1.0 - 0.32 * clamp(wearX, 0.0, 1.0);
	asphaltZ *= 1.0 - 0.32 * clamp(wearZ, 0.0, 1.0);

	vec3 lot = vec3(0.007, 0.008, 0.011);
	vec3 walk = vec3(0.03, 0.028, 0.026);
	walk *= 0.75 + 0.4 * hash21(floor(vWorld.xz / 4.5));

	float sideX = smoothstep(halfR - 0.15, halfR + 0.45, dx) * (1.0 - smoothstep(halfR + 1.5, halfR + 3.1, dx));
	float sideZ = smoothstep(halfR - 0.15, halfR + 0.45, dz) * (1.0 - smoothstep(halfR + 1.5, halfR + 3.1, dz));
	float side = clamp(max(sideX, sideZ), 0.0, 1.0) * (1.0 - crossing);

	vec3 col = mix(lot, walk, side);
	vec3 paved = mix(asphaltZ, asphaltX, onX / max(onX + onZ, 0.001));
	col = mix(col, paved, road);

	float styleX = hash21(vec2(ix, 1.7));
	float styleZ = hash21(vec2(iz, 2.3));
	float boulevardX = step(0.84, styleX);
	float boulevardZ = step(0.84, styleZ);
	float medianX = smoothstep(1.35, 0.15, dx) * boulevardX * onX * (1.0 - crossing);
	float medianZ = smoothstep(1.35, 0.15, dz) * boulevardZ * onZ * (1.0 - crossing);
	col = mix(col, vec3(0.008, 0.012, 0.009), max(medianX, medianZ));

	float dashX = step(0.46, fract(vWorld.z / mix(5.5, 12.0, hash21(vec2(ix, 8.0))) + styleX * 5.0));
	float dashZ = step(0.46, fract(vWorld.x / mix(5.5, 12.0, hash21(vec2(iz, 8.0))) + styleZ * 5.0));
	float centerX = smoothstep(0.16, 0.0, dx) * onX * (1.0 - crossing) * (1.0 - boulevardX);
	float centerZ = smoothstep(0.16, 0.0, dz) * onZ * (1.0 - crossing) * (1.0 - boulevardZ);
	vec3 markX = mix(vec3(0.58, 0.58, 0.62), vec3(0.75, 0.58, 0.16), step(0.55, styleX));
	vec3 markZ = mix(vec3(0.58, 0.58, 0.62), vec3(0.75, 0.58, 0.16), step(0.55, styleZ));
	float showX = mix(step(0.3, styleX) * dashX, 1.0, step(0.9, styleX));
	float showZ = mix(step(0.3, styleZ) * dashZ, 1.0, step(0.9, styleZ));
	col = mix(col, markX, centerX * showX * 0.72);
	col = mix(col, markZ, centerZ * showZ * 0.72);

	float edgeX = smoothstep(0.18, 0.0, abs(dx - (halfR - 0.9))) * onX * (1.0 - crossing);
	float edgeZ = smoothstep(0.18, 0.0, abs(dz - (halfR - 0.9))) * onZ * (1.0 - crossing);
	col = mix(col, vec3(0.42, 0.43, 0.46), edgeX * step(0.45, styleX) * 0.45);
	col = mix(col, vec3(0.42, 0.43, 0.46), edgeZ * step(0.45, styleZ) * 0.45);

	float crack = smoothstep(0.012, 0.0, abs(fract(vWorld.x * 0.061 + vWorld.z * 0.017) - 0.5));
	crack *= step(0.8, hash21(floor(vWorld.xz / 11.0) + vec2(ix, iz)));
	col *= 1.0 - crack * road * 0.5;

	float hasWalk = step(0.45, hash21(vec2(ix, iz)));
	float barX = smoothstep(0.16, 0.02, abs(fract(vWorld.x * 0.38) - 0.5));
	float barZ = smoothstep(0.16, 0.02, abs(fract(vWorld.z * 0.38) - 0.5));
	float mouthZ = smoothstep(halfR + 0.15, halfR + 0.9, dz) * (1.0 - smoothstep(halfR + 3.1, halfR + 3.9, dz));
	float mouthX = smoothstep(halfR + 0.15, halfR + 0.9, dx) * (1.0 - smoothstep(halfR + 3.1, halfR + 3.9, dx));
	float zebraZ = onX * mouthZ * barX * (1.0 - smoothstep(halfR * 0.72, halfR * 0.9, dx));
	float zebraX = onZ * mouthX * barZ * (1.0 - smoothstep(halfR * 0.72, halfR * 0.9, dz));
	col = mix(col, vec3(0.62, 0.63, 0.66), max(zebraZ, zebraX) * hasWalk * 0.8);

	vec3 sodium = vec3(1.0, 0.55, 0.2);
	float roadX = round(vWorld.x / uPitch) * uPitch;
	float roadZ = round(vWorld.z / uPitch) * uPitch;
	if (abs(vWorld.x - roadX) < halfR + 6.0) {
		for (int s = 0; s < 2; s++) {
			float sideSign = s == 0 ? -1.0 : 1.0;
			float lx = roadX + sideSign * (halfR + 0.85);
			float lz = round(vWorld.z / uLampSpacing) * uLampSpacing;
			vec2 d = vWorld.xz - vec2(lx, lz);
			float g = exp(-d.x * d.x * 0.42 - d.y * d.y * 0.0035);
			col += sodium * g * 0.95;
		}
		col += trafficAxis(vWorld.x, vWorld.z, roadX) * onX * mix(1.0, 0.35, crossing);
	}
	if (abs(vWorld.z - roadZ) < halfR + 6.0) {
		for (int s = 0; s < 2; s++) {
			float sideSign = s == 0 ? -1.0 : 1.0;
			float lz = roadZ + sideSign * (halfR + 0.85);
			float lx = round(vWorld.x / uLampSpacing) * uLampSpacing;
			vec2 d = vWorld.xz - vec2(lx, lz);
			float g = exp(-d.y * d.y * 0.42 - d.x * d.x * 0.0035);
			col += sodium * g * 0.95;
		}
		col += trafficAxis(vWorld.z, vWorld.x, roadZ) * onZ * mix(1.0, 0.35, crossing);
	}

	float dist = distance(vWorld, cameraPosition);
	col = mix(col, uFog, clamp(1.0 - exp(-dist * 0.0035), 0.0, 1.0));
	gl_FragColor = vec4(col, 1.0);
}
`;

export const carVert = /* glsl */ `
attribute vec3 aColor;
attribute float aAxis;
attribute float aDir;
attribute float aTaxi;
varying vec3 vNormalL;
varying vec3 vObject;
varying vec3 vWorld;
varying vec3 vColor;
varying float vAxis;
varying float vDir;
varying float vTaxi;

void main() {
	vObject = position;
	vNormalL = normal;
	vColor = aColor;
	vAxis = aAxis;
	vDir = aDir;
	vTaxi = aTaxi;
	vec4 world = instanceMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const carFrag = /* glsl */ `
uniform vec3 uFog;
varying vec3 vNormalL;
varying vec3 vObject;
varying vec3 vWorld;
varying vec3 vColor;
varying float vAxis;
varying float vDir;
varying float vTaxi;

void main() {
	float nose = vAxis < 0.5 ? vObject.z * vDir : vObject.x * vDir;
	float front = vAxis < 0.5 ? vNormalL.z * vDir : vNormalL.x * vDir;
	vec2 face = vAxis < 0.5 ? vObject.xy : vObject.zy;
	vec3 col = vColor;
	if (vNormalL.y > 0.65) {
		col += vec3(0.025);
		float glass = smoothstep(0.05, 0.2, nose);
		col = mix(col, vec3(0.015, 0.02, 0.03), glass * 0.85);
		if (vTaxi > 0.5) {
			float sign = step(abs(vObject.x), 0.16) * step(abs(vObject.z), 0.1);
			col = mix(col, vec3(0.98, 0.78, 0.18), sign);
		}
	}
	if (front > 0.5) {
		float lampL = 1.0 - smoothstep(0.07, 0.2, length(face - vec2(-0.28, 0.02)));
		float lampR = 1.0 - smoothstep(0.07, 0.2, length(face - vec2(0.28, 0.02)));
		col = mix(col, vec3(2.4, 2.2, 1.7), clamp(lampL + lampR, 0.0, 1.0));
	}
	if (front < -0.5) {
		float tailL = 1.0 - smoothstep(0.05, 0.16, length(face - vec2(-0.32, 0.06)));
		float tailR = 1.0 - smoothstep(0.05, 0.16, length(face - vec2(0.32, 0.06)));
		col = mix(col, vec3(2.0, 0.15, 0.06), clamp(tailL + tailR, 0.0, 1.0));
	}
	float dist = distance(vWorld, cameraPosition);
	col = mix(col, uFog, clamp(1.0 - exp(-dist * 0.0035), 0.0, 1.0));
	gl_FragColor = vec4(col, 1.0);
}
`;

export const skyVert = /* glsl */ `
varying vec3 vDir;
void main() {
	vec4 world = modelMatrix * vec4(position, 1.0);
	vDir = world.xyz - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const skyFrag = /* glsl */ `
varying vec3 vDir;
void main() {
	vec3 dir = normalize(vDir);
	float h = dir.y;
	vec3 col = vec3(0.078, 0.046, 0.068);
	col = mix(col, vec3(0.04, 0.038, 0.078), smoothstep(0.0, 0.16, h));
	col = mix(col, vec3(0.012, 0.016, 0.045), smoothstep(0.08, 0.42, h));
	col = mix(col, vec3(0.003, 0.005, 0.016), smoothstep(0.28, 0.95, h));
	float glow = smoothstep(0.0, 0.04, h) * exp(-h * 5.5);
	col += vec3(0.2, 0.07, 0.02) * glow;

	vec3 moonDir = normalize(vec3(0.62, 0.5, 0.22));
	float d = dot(dir, moonDir);
	float disc = smoothstep(0.9984, 0.99915, d);
	float halo = pow(clamp(d, 0.0, 1.0), 64.0);
	col += vec3(0.96, 0.94, 0.88) * disc;
	col += vec3(0.45, 0.5, 0.7) * halo * 0.5;
	gl_FragColor = vec4(col, 1.0);
}
`;

export const starVert = /* glsl */ `
attribute float aPhase;
attribute float aBright;
varying float vPhase;
varying float vBright;
uniform float uDpr;
void main() {
	vPhase = aPhase;
	vBright = aBright;
	vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
	gl_Position = projectionMatrix * mv;
	gl_PointSize = mix(1.15, 2.5, aBright) * uDpr;
}
`;

export const starFrag = /* glsl */ `
uniform float uTime;
varying float vPhase;
varying float vBright;
void main() {
	vec2 p = gl_PointCoord * 2.0 - 1.0;
	float d = dot(p, p);
	if (d > 1.0) discard;
	float tw = 0.7 + 0.3 * sin(uTime * (0.6 + vPhase * 1.4) + vPhase * 30.0);
	vec3 col = mix(vec3(0.72, 0.8, 1.0), vec3(1.0, 0.9, 0.72), vPhase);
	float alpha = (1.0 - smoothstep(0.15, 1.0, d)) * tw * (0.35 + 0.65 * vBright);
	gl_FragColor = vec4(col * alpha, alpha);
}
`;

export const beaconVert = /* glsl */ `
attribute float aPhase;
varying float vPhase;
varying vec3 vWorld;
uniform float uDpr;
void main() {
	vPhase = aPhase;
	vec4 world = modelMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	vec4 mv = viewMatrix * world;
	gl_Position = projectionMatrix * mv;
	gl_PointSize = clamp(280.0 / max(-mv.z, 1.0), 2.0, 9.0) * uDpr;
}
`;

export const beaconFrag = /* glsl */ `
uniform float uTime;
uniform vec3 uFog;
varying float vPhase;
varying vec3 vWorld;
void main() {
	vec2 p = gl_PointCoord * 2.0 - 1.0;
	float d = dot(p, p);
	if (d > 1.0) discard;
	float flash = 0.25 + 0.75 * step(0.78, fract(uTime * 0.7 + vPhase));
	vec3 col = mix(vec3(1.6, 0.28, 0.12), uFog, clamp(1.0 - exp(-distance(vWorld, cameraPosition) * 0.0035), 0.0, 1.0));
	float alpha = (1.0 - smoothstep(0.2, 1.0, d)) * flash;
	gl_FragColor = vec4(col, alpha);
}
`;

export const sparkVert = /* glsl */ `
uniform float uDpr;
varying vec3 vWorld;
void main() {
	vec4 world = modelMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	vec4 mv = viewMatrix * world;
	gl_Position = projectionMatrix * mv;
	gl_PointSize = clamp(420.0 / max(-mv.z, 1.0), 2.6, 11.0) * uDpr;
}
`;

export const sparkFrag = /* glsl */ `
uniform vec3 uFog;
varying vec3 vWorld;
void main() {
	vec2 p = gl_PointCoord * 2.0 - 1.0;
	float d = dot(p, p);
	if (d > 1.0) discard;
	float alpha = pow(1.0 - smoothstep(0.0, 1.0, d), 1.4);
	vec3 col = vec3(1.45, 0.78, 0.24);
	float dist = distance(vWorld, cameraPosition);
	col = mix(col, uFog, clamp(1.0 - exp(-dist * 0.0035), 0.0, 1.0));
	gl_FragColor = vec4(col, alpha);
}
`;

export const lampVert = /* glsl */ `
varying vec3 vWorld;
void main() {
	vec4 world = instanceMatrix * vec4(position, 1.0);
	vWorld = world.xyz;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

export const lampFrag = /* glsl */ `
uniform vec3 uFog;
uniform vec3 uColor;
varying vec3 vWorld;
void main() {
	float dist = distance(vWorld, cameraPosition);
	vec3 col = mix(uColor, uFog, clamp(1.0 - exp(-dist * 0.0035), 0.0, 1.0));
	gl_FragColor = vec4(col, 1.0);
}
`;
