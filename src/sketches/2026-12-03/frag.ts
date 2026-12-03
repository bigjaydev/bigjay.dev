// Effect index matches the EFFECTS array in Halation.tsx.
export const FRAG = `
precision highp float;
uniform sampler2D uTex;
uniform sampler2D uImage;
uniform float uTime;
uniform vec2 uPointer;
uniform vec2 uResolution;
uniform float uAim;
uniform float uPass;
uniform float uEffect;
uniform float uAmount;
uniform vec4 uKnob;
uniform vec3 uInk;
uniform vec3 uPaper;
uniform vec3 uFlare;
varying vec2 vUv;

float lerp01(float t, float a, float b) {
	return mix(a, b, clamp(t, 0.0, 1.0));
}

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

float maskAt(vec2 p) {
	vec2 c = clamp(p, 0.0, 1.0);
	float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
	return texture2D(uTex, c).a * inside;
}

vec3 imageAt(vec2 p) {
	vec2 c = clamp(p, 0.0, 1.0);
	float inside = step(0.0, p.x) * step(p.x, 1.0) * step(0.0, p.y) * step(p.y, 1.0);
	return texture2D(uImage, c).rgb * inside + uPaper * (1.0 - inside);
}

void main() {
	if (uPass > 1.5) {
		gl_FragColor = vec4(imageAt(vUv), 1.0);
		return;
	}
	if (uPass < 0.5) {
		float glyph = maskAt(vUv);
		gl_FragColor = vec4(mix(uPaper, uInk, glyph), 1.0);
		return;
	}

	float amt = uAmount;
	vec4 k = uKnob;
	float t = uTime;
	float id = floor(uEffect + 0.5);
	vec2 uv = vUv;
	float aimAng = uAim * 6.2831853;
	vec2 aimUp = vec2(sin(aimAng), cos(aimAng));
	vec2 aimSide = vec2(aimUp.y, -aimUp.x);
	vec2 aimAspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
	vec2 aimP = (vUv - 0.5) * aimAspect;
	float aimReachUp = aimAspect.x * 0.5 * abs(aimUp.x) + 0.5 * abs(aimUp.y);
	float aimReachSide = aimAspect.x * 0.5 * abs(aimSide.x) + 0.5 * abs(aimSide.y);
	float along = dot(aimP, aimUp) / max(aimReachUp * 2.0, 0.0001) + 0.5;
	float across = dot(aimP, aimSide) / max(aimReachSide * 2.0, 0.0001) + 0.5;

	if (id < 0.5) {
		float waveFreq = lerp01(k.x, 2.0, 40.0);
		float waveSpeed = lerp01(k.y, 0.0, 6.0);
		uv += aimSide * sin(along * waveFreq + t * waveSpeed) * amt * 0.06;
		uv += aimUp * cos(across * lerp01(k.x, 2.0, 18.0) - t * waveSpeed * 0.7) * amt * lerp01(k.z, 0.0, 0.045);
		gl_FragColor = vec4(imageAt(uv), 1.0);
		return;
	}
	if (id < 1.5) {
		vec2 pd = uv - uPointer;
		float pd2 = dot(pd, pd);
		uv += pd * sin(sqrt(pd2) * lerp01(k.x, 8.0, 90.0) - t * lerp01(k.y, 0.0, 10.0)) * amt * 0.045 * exp(-pd2 * lerp01(k.z, 0.4, 8.0));
		gl_FragColor = vec4(imageAt(uv), 1.0);
		return;
	}
	if (id < 2.5) {
		vec2 centered = uv - 0.5;
		float radius = lerp01(k.x, 0.4, 6.0);
		float spin = lerp01(k.y, 0.0, 1.8);
		float ang = amt * (2.6 + spin) * exp(-dot(centered, centered) * radius);
		float sn = sin(ang + t * spin * amt);
		float cs = cos(ang + t * spin * amt);
		uv = vec2(cs * centered.x - sn * centered.y, sn * centered.x + cs * centered.y) + 0.5;
		gl_FragColor = vec4(imageAt(uv), 1.0);
		return;
	}
	if (id < 3.5) {
		float meltSpeed = lerp01(k.y, 0.0, 2.2);
		float drip = noise(vec2(across * 46.0, t * meltSpeed));
		float dripFine = noise(vec2(across * 110.0 + 4.0, t * meltSpeed * 1.7));
		float cover = lerp01(k.x, 0.3, 0.9);
		uv += aimUp * smoothstep(cover, min(cover + 0.32, 1.0), drip) * dripFine * amt * 0.32;
		gl_FragColor = vec4(imageAt(uv), 1.0);
		return;
	}
	if (id < 4.5) {
		float flameSpeed = lerp01(k.x, 0.0, 2.6);
		float detail = lerp01(k.y, 1.5, 16.0);
		float heatPush = amt * lerp01(k.z, 0.0, 0.14);
		float lick = lerp01(k.w, 0.05, 0.55);
		float heat = 1.0 - smoothstep(0.15, 1.0, along);
		float shoveSide = (noise(vec2(across * (4.0 + detail), along * 3.0 - t * (0.15 + flameSpeed))) - 0.5) * heat * heatPush;
		float shoveUp = (noise(vec2(across * 14.0, t * max(flameSpeed, 0.05))) - 0.5) * heat * heatPush * 0.45;
		vec3 color = imageAt(uv + aimSide * shoveSide + aimUp * shoveUp);
		float tongues = fbm(vec2(across * detail, along * detail * 0.38 - t * flameSpeed));
		tongues += fbm(vec2(across * detail * 2.0 + 3.0, along * detail * 0.7 - t * flameSpeed * 1.6)) * 0.45;
		float cutoff = mix(-0.25, 1.05, amt);
		float field = along + (tongues - 0.55) * amt * 0.95;
		float keep = smoothstep(cutoff, cutoff + lick * 0.55, field);
		float burn = smoothstep(cutoff - 0.02, cutoff + lick * 0.12, field);
		burn *= 1.0 - smoothstep(cutoff + lick * 0.12, cutoff + lick, field);
		burn *= step(0.001, amt);
		float ink = smoothstep(0.02, 0.35, distance(color, uPaper));
		color = mix(uPaper, color, keep);
		color = mix(color, mix(vec3(1.0, 0.9, 0.4), uFlare, 0.35), burn * ink);
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 5.5) {
		float shakeTick = floor(t * lerp01(k.x, 1.0, 48.0));
		vec2 jitter = vec2(hash(vec2(shakeTick, 1.2)), hash(vec2(shakeTick, 8.4))) - 0.5;
		jitter.x *= mix(0.3, 1.0, k.y);
		jitter.y *= mix(1.0, 0.3, k.y);
		gl_FragColor = vec4(imageAt(uv + jitter * amt * 0.05), 1.0);
		return;
	}
	if (id < 6.5) {
		float rate = lerp01(k.x, 0.5, 36.0);
		float bands = lerp01(k.y, 3.0, 90.0);
		float shift = lerp01(k.z, 0.02, 0.55);
		float chance = lerp01(k.w, 0.0, 1.0);
		float tick = floor(t * rate);
		float slice = floor(along * bands);
		float sliceOn = step(1.0 - chance, hash(vec2(slice, tick))) * step(0.001, amt);
		uv += aimSide * (hash(vec2(slice, tick + 4.0)) - 0.5) * sliceOn * shift * amt;
		vec3 color = imageAt(uv);
		float split = sliceOn * shift * amt * 0.35;
		color.r = imageAt(uv + aimSide * split).r;
		color.b = imageAt(uv - aimSide * split).b;
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 7.5) {
		float blockSize = lerp01(k.x, 4.0, 48.0);
		float blockTick = floor(t * lerp01(k.y, 0.4, 24.0));
		float blockShift = lerp01(k.z, 0.02, 0.45);
		float blockChance = lerp01(k.w, 0.0, 1.0);
		vec2 block = floor(uv * vec2(blockSize, blockSize * 1.45));
		float blockOn = step(1.0 - blockChance, hash(block + blockTick)) * step(0.001, amt);
		uv.x += (hash(block + blockTick + 2.0) - 0.5) * blockOn * blockShift * amt;
		uv.y += (hash(block + blockTick + 5.0) - 0.5) * blockOn * blockShift * 0.35 * amt;
		gl_FragColor = vec4(imageAt(uv), 1.0);
		return;
	}
	if (id < 8.5) {
		vec2 axis = vec2(cos(lerp01(k.x, -1.2, 1.2)), sin(lerp01(k.x, -1.2, 1.2))) * amt * 0.03;
		vec3 color = imageAt(uv);
		color.r = imageAt(uv + axis).r;
		color.b = imageAt(uv - axis).b;
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 9.5) {
		vec3 color = imageAt(uv);
		float flickTick = floor(t * lerp01(k.x, 1.0, 40.0));
		float flick = 1.0 - step(1.0 - lerp01(k.y, 0.02, 0.95), hash(vec2(flickTick, 3.0))) * amt * lerp01(k.z, 0.15, 1.0);
		gl_FragColor = vec4(color * flick, 1.0);
		return;
	}
	if (id < 10.5) {
		float dist = lerp01(k.x, 0.004, 0.14);
		float echoAngle = lerp01(k.y, 0.0, 6.28318);
		vec2 dir = vec2(cos(echoAngle), sin(echoAngle));
		float fade = lerp01(k.z, 0.1, 1.0);
		vec3 color = imageAt(uv);
		color = mix(color, imageAt(uv - dir * dist), amt * fade * 0.45);
		color = mix(color, imageAt(uv - dir * dist * 2.15), amt * fade * 0.22);
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 11.5) {
		float cells = lerp01(k.x, 8.0, 220.0);
		vec2 quant = (floor(uv * cells) + 0.5) / cells;
		gl_FragColor = vec4(imageAt(mix(uv, quant, amt)), 1.0);
		return;
	}
	if (id < 12.5) {
		vec3 color = imageAt(uv);
		float bar = step(lerp01(k.z, 0.45, 0.97), hash(vec2(floor(along * lerp01(k.x, 4.0, 80.0) - t * lerp01(k.y, 0.0, 20.0)), 7.0)));
		color *= 1.0 - bar * amt * lerp01(k.w, 0.15, 1.0);
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 13.5) {
		float rad = lerp01(k.x, 0.002, 0.06);
		vec3 color = imageAt(uv);
		vec3 blur = imageAt(uv + vec2(rad, 0.0));
		blur += imageAt(uv + vec2(-rad, 0.0));
		blur += imageAt(uv + vec2(0.0, rad));
		blur += imageAt(uv + vec2(0.0, -rad));
		blur += imageAt(uv + vec2(rad, rad) * 0.7);
		blur += imageAt(uv + vec2(-rad, -rad) * 0.7);
		blur *= 0.1667;
		float body = smoothstep(0.02, 0.25, distance(color, uPaper));
		float halo = smoothstep(0.02, 0.25, distance(blur, uPaper));
		color += uFlare * halo * amt * (1.0 - body);
		gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
		return;
	}
	if (id < 14.5) {
		float width = lerp01(k.x, 0.002, 0.03);
		vec3 color = imageAt(uv);
		float here = distance(color, uPaper);
		float around = distance(imageAt(uv + vec2(width, 0.0)), uPaper);
		around += distance(imageAt(uv + vec2(-width, 0.0)), uPaper);
		around += distance(imageAt(uv + vec2(0.0, width)), uPaper);
		around += distance(imageAt(uv + vec2(0.0, -width)), uPaper);
		color = mix(color, uFlare, clamp(around * 0.25 - here, 0.0, 1.0) * amt);
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 15.5) {
		vec3 color = imageAt(uv);
		float scale = lerp01(k.x, 1.0, 28.0);
		float grain = hash(floor(gl_FragCoord.xy / scale) + fract(t * lerp01(k.y, 0.0, 30.0)));
		color += (grain - 0.5) * amt * 0.3;
		gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
		return;
	}
	if (id < 16.5) {
		vec3 color = imageAt(uv);
		float scan = 0.5 + 0.5 * sin(dot(gl_FragCoord.xy, aimUp) * lerp01(k.x, 0.4, 6.0));
		color *= 1.0 - amt * scan * lerp01(k.y, 0.05, 0.85);
		gl_FragColor = vec4(color, 1.0);
		return;
	}
	if (id < 17.5) {
		vec3 color = imageAt(uv);
		float scale = lerp01(k.x, 20.0, 400.0);
		float soft = lerp01(k.z, 0.01, 0.4);
		float speckle = hash(vec2(floor(uv.x * scale), floor(uv.y * scale * 0.62)) + floor(t * lerp01(k.y, 0.0, 6.0)));
		float eat = amt * (0.15 + 0.85 * speckle);
		float keep = smoothstep(eat, eat + soft, distance(color, uPaper));
		gl_FragColor = vec4(mix(uPaper, color, keep), 1.0);
		return;
	}
	if (id < 18.5) {
		vec3 color = imageAt(uv);
		float levels = lerp01(k.x, 2.0, 16.0);
		vec3 posted = floor(color * levels + 0.5) / levels;
		gl_FragColor = vec4(mix(color, posted, amt), 1.0);
		return;
	}
	if (id < 19.5) {
		vec3 color = imageAt(uv);
		vec3 inverted = 1.0 - color;
		float glyph = smoothstep(0.02, 0.25, distance(color, uPaper));
		vec3 target = mix(inverted, mix(color, inverted, glyph), k.x);
		gl_FragColor = vec4(mix(color, target, amt), 1.0);
		return;
	}
	if (id < 20.5) {
		vec3 color = imageAt(uv);
		float hueAmt = amt;
		if (k.x > 0.001) hueAmt = fract(amt + t * lerp01(k.x, 0.0, 1.2));
		float glyph = smoothstep(0.02, 0.3, distance(color, uPaper));
		color = mix(color, color.gbr, hueAmt * glyph);
		gl_FragColor = vec4(color, 1.0);
		return;
	}

	if (id < 21.5) {
		vec3 color = imageAt(uv);
		float reach = lerp01(k.x, 0.35, 1.35);
		float roundness = lerp01(k.y, 0.65, 1.8);
		float vig = smoothstep(reach, reach * 0.22, length((uv - 0.5) * vec2(roundness, 1.0)));
		gl_FragColor = vec4(color * mix(1.0, vig, amt), 1.0);
		return;
	}

	vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
	vec2 p = (uv - 0.5) * aspect;
	float ang = k.x * 3.14159265;
	vec2 n = vec2(cos(ang), sin(ang));
	vec2 flipped = (p - 2.0 * dot(p, n) * n) / aspect + 0.5;
	gl_FragColor = vec4(imageAt(mix(uv, flipped, amt)), 1.0);
}
`;
