export const VERT = /* glsl */ `
void main() {
	gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const FRAG = /* glsl */ `
uniform vec2 uResolution;
uniform vec3 uCamPos;
uniform vec3 uCamTarget;
uniform float uFormula;
uniform vec4 uShape;
uniform float uGap;
uniform vec4 uJulia;
uniform float uPalette;
uniform float uSteps;
uniform float uBound;
uniform float uRelax;
uniform float uFast;

float gTrap;

float mandelbulb(vec3 pos, float power, float iterations) {
	vec3 z = pos;
	float dr = 1.0;
	float r = 0.0;
	gTrap = 4.0;
	for (int i = 0; i < 9; i++) {
		if (float(i) >= iterations) break;
		r = max(length(z), 1e-4);
		if (r > 2.0) break;
		gTrap = min(gTrap, length(z.xy));
		float theta = acos(clamp(z.z / r, -1.0, 1.0));
		float phi = atan(z.y, z.x);
		dr = pow(r, power - 1.0) * power * dr + 1.0;
		dr = min(dr, 1e10);
		float zr = pow(r, power);
		theta *= power;
		phi *= power;
		z = zr * vec3(sin(theta) * cos(phi), sin(theta) * sin(phi), cos(theta));
		z += pos;
	}
	gTrap = smoothstep(0.02, 1.05, gTrap);
	return 0.5 * log(max(r, 1e-4)) * r / max(dr, 1e-4);
}

float mandelbox(vec3 pos, float scale, float fold, float iterations) {
	vec3 z = pos;
	float dr = 1.0;
	float minR2 = 0.25;
	float fixedR2 = 1.0;
	gTrap = 8.0;
	for (int i = 0; i < 14; i++) {
		if (float(i) >= iterations) break;
		z = clamp(z, -fold, fold) * 2.0 - z;
		float r2 = dot(z, z);
		if (r2 < minR2) {
			float temp = fixedR2 / minR2;
			z *= temp;
			dr *= temp;
		} else if (r2 < fixedR2) {
			float temp = fixedR2 / r2;
			z *= temp;
			dr *= temp;
		}
		z = z * scale + pos;
		dr = dr * abs(scale) + 1.0;
		gTrap = min(gTrap, length(z));
	}
	gTrap = smoothstep(0.2, 2.1, gTrap);
	return length(z) / max(abs(dr), 1e-4);
}

float julia(vec3 pos, vec4 c, float iterations) {
	vec4 z = vec4(pos, 0.0);
	float dr = 1.0;
	float r = 0.0;
	gTrap = 4.0;
	for (int i = 0; i < 16; i++) {
		if (float(i) >= iterations) break;
		r = length(z);
		if (r > 4.0) break;
		gTrap = min(gTrap, length(z.yzw));
		dr *= 2.0 * max(r, 1e-4);
		vec4 nz;
		nz.x = z.x * z.x - z.y * z.y - z.z * z.z - z.w * z.w;
		nz.y = 2.0 * z.x * z.y;
		nz.z = 2.0 * z.x * z.z;
		nz.w = 2.0 * z.x * z.w;
		z = nz + c;
	}
	gTrap = smoothstep(0.04, 1.2, gTrap);
	return 0.5 * log(max(r, 1e-4)) * r / max(dr, 1e-4);
}

float sdBox(vec3 p, vec3 b) {
	vec3 q = abs(p) - b;
	return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float menger(vec3 p, float gap, float iterations) {
	float d = sdBox(p, vec3(1.0));
	float s = 1.0;
	for (int i = 0; i < 4; i++) {
		if (float(i) >= iterations) break;
		vec3 a = mod(p * s, 2.0) - 1.0;
		s *= 3.0;
		vec3 r = abs(1.0 - 3.0 * abs(a));
		float da = max(r.x, r.y);
		float db = max(r.y, r.z);
		float dc = max(r.z, r.x);
		float c = (min(da, min(db, dc)) - gap) / s;
		d = max(d, c);
	}
	gTrap = clamp(0.38 + 0.42 * p.y + 0.16 * p.x, 0.0, 1.0);
	return d;
}

float map(vec3 p) {
	float iterations = uShape.y;
	if (uFormula < 0.5) return mandelbulb(p, uShape.x, iterations);
	if (uFormula < 1.5) return mandelbox(p, uShape.z, uShape.w, iterations);
	if (uFormula < 2.5) return julia(p, uJulia, iterations);
	return menger(p, uGap, iterations);
}

vec3 calcNormal(vec3 p, float travel) {
	float e = max(travel * mix(0.55, 1.15, uFast) / max(uResolution.y, 1.0), 0.00035);
	vec2 h = vec2(1.0, -1.0) * 0.57735027;
	return h.xyy * map(p + h.xyy * e) +
		h.yyx * map(p + h.yyx * e) +
		h.yxy * map(p + h.yxy * e) +
		h.xxx * map(p + h.xxx * e);
}

vec2 sphereHit(vec3 ro, vec3 rd, float rad) {
	float b = dot(ro, rd);
	float c = dot(ro, ro) - rad * rad;
	float h = b * b - c;
	if (h < 0.0) return vec2(-1.0);
	h = sqrt(h);
	return vec2(-b - h, -b + h);
}

vec3 paletteAt(float t, float id) {
	vec3 a;
	vec3 b;
	vec3 c;
	vec3 d;
	if (id < 0.5) {
		a = vec3(0.102, 0.094, 0.082);
		b = vec3(0.545, 0.510, 0.455);
		c = vec3(0.788, 0.749, 0.698);
		d = vec3(0.965, 0.953, 0.933);
	} else if (id < 1.5) {
		a = vec3(0.082, 0.153, 0.192);
		b = vec3(0.204, 0.290, 0.345);
		c = vec3(0.369, 0.498, 0.573);
		d = vec3(0.835, 0.878, 0.902);
	} else if (id < 2.5) {
		a = vec3(0.102, 0.063, 0.047);
		b = vec3(0.541, 0.227, 0.133);
		c = vec3(0.902, 0.690, 0.537);
		d = vec3(0.953, 0.937, 0.902);
	} else {
		a = vec3(0.055, 0.110, 0.102);
		b = vec3(0.122, 0.416, 0.384);
		c = vec3(0.561, 0.690, 0.725);
		d = vec3(0.773, 0.867, 0.839);
	}
	float u = clamp(t, 0.0, 1.0);
	vec3 lo = mix(a, b, smoothstep(0.0, 0.48, u));
	vec3 hi = mix(c, d, smoothstep(0.42, 1.0, u));
	return mix(lo, hi, smoothstep(0.22, 0.78, u));
}

vec3 background(vec2 uv) {
	float vign = dot(uv, uv);
	return mix(vec3(0.118, 0.165, 0.184), vec3(0.055, 0.086, 0.094), smoothstep(0.0, 0.9, vign));
}

void main() {
	vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
	vec3 bg = background(uv);
	vec3 ro = uCamPos;
	vec3 ww = normalize(uCamTarget - ro);
	vec3 upv = abs(ww.y) > 0.92 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
	vec3 uu = normalize(cross(ww, upv));
	vec3 vv = cross(uu, ww);
	vec3 rd = normalize(uv.x * uu + uv.y * vv + 1.42 * ww);

	vec2 bounds = sphereHit(ro, rd, uBound);
	vec3 col = bg;
	if (bounds.y > 0.0) {
		float eps = mix(0.00042, 0.0015, uFast) * max(length(ro) * 0.28, 0.28);
		float t = max(bounds.x, 0.0);
		float tmax = bounds.y;
		float hit = -1.0;
		float lastStep = 0.0;
		for (int i = 0; i < 96; i++) {
			if (float(i) >= uSteps) break;
			vec3 p = ro + rd * t;
			float dist = map(p);
			if (dist != dist) dist = eps;
			if (dist < eps) {
				float a = max(t - lastStep, 0.0);
				float b = t;
				for (int k = 0; k < 4; k++) {
					float mid = 0.5 * (a + b);
					if (map(ro + rd * mid) < eps) b = mid;
					else a = mid;
				}
				hit = b;
				break;
			}
			lastStep = max(dist * uRelax, eps);
			t += lastStep;
			if (t > tmax) break;
		}
		if (hit > 0.0) {
			vec3 p = ro + rd * hit;
			vec3 n = calcNormal(p, hit);
			float nLen = length(n);
			n = nLen > 1e-5 ? n / nLen : vec3(0.0, 1.0, 0.0);
			map(p);
			float trap = clamp(gTrap, 0.0, 1.0);
			vec3 albedo = paletteAt(trap, uPalette);
			vec3 light = normalize(vec3(0.46, 0.82, 0.34));
			vec3 fillDir = normalize(vec3(-0.55, 0.18, -0.45));
			float wrap = clamp(dot(n, light) * 0.55 + 0.45, 0.0, 1.0);
			float fill = clamp(dot(n, fillDir) * 0.5 + 0.5, 0.0, 1.0);
			float fres = pow(clamp(1.0 - abs(dot(n, -rd)), 0.0, 1.0), 2.3);
			float spec = pow(clamp(dot(reflect(-light, n), -rd), 0.0, 1.0), 42.0);
			col = albedo * vec3(1.0, 0.97, 0.93) * (0.2 + 0.82 * wrap);
			col += albedo * vec3(0.62, 0.72, 0.78) * fill * 0.22;
			col += vec3(0.96, 0.94, 0.9) * spec * 0.26;
			col += mix(albedo, vec3(1.0), 0.35) * fres * 0.2;
			if (uFast < 0.5) {
				float h = max(hit * 1.6 / max(uResolution.y, 1.0), 0.004);
				float occ = clamp(map(p + n * h) / h, 0.0, 1.0);
				col *= mix(0.62, 1.0, occ);
			}
			float fog = 1.0 - exp(-0.012 * hit * hit);
			col = mix(col, bg, fog);
		}
	}

	float frame = smoothstep(0.95, 0.28, length(uv));
	col *= mix(0.8, 1.0, frame);
	float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
	col += (grain - 0.5) * 0.012;
	gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
