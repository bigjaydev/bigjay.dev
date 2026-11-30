/** Procedural bark + leaf CanvasTextures for Grove. */

import * as THREE from "three";

function canvas(size: number) {
	const c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	const ctx = c.getContext("2d")!;
	return { c, ctx };
}

function hash(x: number, y: number) {
	const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
	return n - Math.floor(n);
}

function valueNoise(x: number, y: number) {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const u = fx * fx * (3 - 2 * fx);
	const v = fy * fy * (3 - 2 * fy);
	const a = hash(x0, y0);
	const b = hash(x0 + 1, y0);
	const c = hash(x0, y0 + 1);
	const d = hash(x0 + 1, y0 + 1);
	return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, u), THREE.MathUtils.lerp(c, d, u), v);
}

function fbm(x: number, y: number, octaves = 4) {
	let amp = 0.5;
	let freq = 1;
	let sum = 0;
	let norm = 0;
	for (let i = 0; i < octaves; i++) {
		sum += amp * valueNoise(x * freq, y * freq);
		norm += amp;
		amp *= 0.5;
		freq *= 2;
	}
	return sum / norm;
}

export function createBarkTexture(seed = 1): THREE.CanvasTexture {
	const size = 512;
	const { c, ctx } = canvas(size);
	const img = ctx.createImageData(size, size);
	const data = img.data;
	const ox = seed * 17.3;
	const oy = seed * 9.1;

	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const u = x / size;
			const v = y / size;
			// Vertical furrows + warty noise
			const furrow = Math.pow(Math.abs(Math.sin((u * 14 + fbm(u * 3 + ox, v * 0.4 + oy) * 1.8) * Math.PI)), 0.65);
			const grain = fbm(u * 6 + ox, v * 18 + oy, 5);
			const cracks = Math.pow(fbm(u * 2 + ox, v * 10 + oy, 3), 2.2);
			const tone = 0.28 + furrow * 0.22 + grain * 0.18 - cracks * 0.2;
			const r = Math.floor(THREE.MathUtils.clamp(tone * 210 + 28, 0, 255));
			const g = Math.floor(THREE.MathUtils.clamp(tone * 160 + 22, 0, 255));
			const b = Math.floor(THREE.MathUtils.clamp(tone * 110 + 16, 0, 255));
			const i = (y * size + x) * 4;
			data[i] = r;
			data[i + 1] = g;
			data[i + 2] = b;
			data[i + 3] = 255;
		}
	}

	ctx.putImageData(img, 0, 0);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = THREE.RepeatWrapping;
	tex.wrapT = THREE.RepeatWrapping;
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	return tex;
}

/** Leaf albedo+alpha. Shape 0 round, 1 broad/lobed, 2 willow. */
export function createLeafTexture(shape = 0): THREE.CanvasTexture {
	const size = 256;
	const { c, ctx } = canvas(size);
	ctx.clearRect(0, 0, size, size);

	const s = THREE.MathUtils.clamp(shape, 0, 2);
	const cx = size * 0.5;
	const stemY = size * 0.92;
	const tipY = size * 0.08;

	ctx.beginPath();
	if (s < 0.5) {
		// Ovate
		ctx.moveTo(cx, stemY);
		ctx.bezierCurveTo(size * 0.18, size * 0.7, size * 0.12, size * 0.35, cx, tipY);
		ctx.bezierCurveTo(size * 0.88, size * 0.35, size * 0.82, size * 0.7, cx, stemY);
	} else if (s < 1.5) {
		// Broad / maple-ish lobes
		const lobes = [
			[0.5, 0.08],
			[0.72, 0.22],
			[0.9, 0.38],
			[0.72, 0.48],
			[0.88, 0.62],
			[0.68, 0.7],
			[0.5, 0.92],
			[0.32, 0.7],
			[0.12, 0.62],
			[0.28, 0.48],
			[0.1, 0.38],
			[0.28, 0.22],
		];
		ctx.moveTo(lobes[0]![0]! * size, lobes[0]![1]! * size);
		for (let i = 1; i < lobes.length; i++) {
			ctx.lineTo(lobes[i]![0]! * size, lobes[i]![1]! * size);
		}
		ctx.closePath();
	} else {
		// Willow lanceolate
		ctx.moveTo(cx, stemY);
		ctx.bezierCurveTo(size * 0.38, size * 0.7, size * 0.4, size * 0.35, cx, tipY);
		ctx.bezierCurveTo(size * 0.6, size * 0.35, size * 0.62, size * 0.7, cx, stemY);
	}

	const grad = ctx.createLinearGradient(cx, tipY, cx, stemY);
	grad.addColorStop(0, "#8fbf4a");
	grad.addColorStop(0.55, "#4f8a32");
	grad.addColorStop(1, "#2f5c24");
	ctx.fillStyle = grad;
	ctx.fill();

	// Midrib + veins
	ctx.strokeStyle = "rgba(40, 70, 30, 0.45)";
	ctx.lineWidth = size * 0.015;
	ctx.beginPath();
	ctx.moveTo(cx, stemY - 4);
	ctx.lineTo(cx, tipY + 8);
	ctx.stroke();

	ctx.lineWidth = size * 0.008;
	for (let i = 1; i <= 4; i++) {
		const t = i / 5;
		const y = THREE.MathUtils.lerp(stemY, tipY, t);
		const spread = (0.18 + (1 - t) * 0.12) * size * (s < 1.5 ? 1 : 0.45);
		ctx.beginPath();
		ctx.moveTo(cx, y);
		ctx.quadraticCurveTo(cx + spread * 0.4, y - size * 0.04, cx + spread, y - size * 0.08);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(cx, y);
		ctx.quadraticCurveTo(cx - spread * 0.4, y - size * 0.04, cx - spread, y - size * 0.08);
		ctx.stroke();
	}

	// Soft edge darkening
	ctx.globalCompositeOperation = "source-atop";
	const rim = ctx.createRadialGradient(cx, size * 0.45, size * 0.1, cx, size * 0.45, size * 0.48);
	rim.addColorStop(0, "rgba(255,255,255,0)");
	rim.addColorStop(1, "rgba(20,40,10,0.25)");
	ctx.fillStyle = rim;
	ctx.fillRect(0, 0, size, size);
	ctx.globalCompositeOperation = "source-over";

	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.anisotropy = 4;
	tex.needsUpdate = true;
	return tex;
}

export function createGroundTexture(): THREE.CanvasTexture {
	const size = 256;
	const { c, ctx } = canvas(size);
	const img = ctx.createImageData(size, size);
	const data = img.data;
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const n = fbm(x * 0.07, y * 0.07, 4);
			const tone = 0.35 + n * 0.35;
			const i = (y * size + x) * 4;
			data[i] = Math.floor(tone * 90 + 40);
			data[i + 1] = Math.floor(tone * 120 + 55);
			data[i + 2] = Math.floor(tone * 55 + 25);
			data[i + 3] = 255;
		}
	}
	ctx.putImageData(img, 0, 0);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	tex.wrapS = THREE.RepeatWrapping;
	tex.wrapT = THREE.RepeatWrapping;
	tex.repeat.set(8, 8);
	tex.needsUpdate = true;
	return tex;
}
