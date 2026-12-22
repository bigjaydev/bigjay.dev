import * as THREE from "three";
import {
	AIR,
	BLOCK_COLOR,
	WORLD_D,
	WORLD_H,
	WORLD_W,
	type VoxelWorld,
} from "./world";

const FACES: {
	n: [number, number, number];
	corners: [number, number, number][];
	shade: number;
}[] = [
	{
		n: [1, 0, 0],
		shade: 0.88,
		corners: [
			[1, 0, 0],
			[1, 1, 0],
			[1, 1, 1],
			[1, 0, 1],
		],
	},
	{
		n: [-1, 0, 0],
		shade: 0.78,
		corners: [
			[0, 0, 1],
			[0, 1, 1],
			[0, 1, 0],
			[0, 0, 0],
		],
	},
	{
		n: [0, 1, 0],
		shade: 1,
		corners: [
			[0, 1, 1],
			[1, 1, 1],
			[1, 1, 0],
			[0, 1, 0],
		],
	},
	{
		n: [0, -1, 0],
		shade: 0.58,
		corners: [
			[0, 0, 0],
			[1, 0, 0],
			[1, 0, 1],
			[0, 0, 1],
		],
	},
	{
		n: [0, 0, 1],
		shade: 0.9,
		corners: [
			[1, 0, 1],
			[1, 1, 1],
			[0, 1, 1],
			[0, 0, 1],
		],
	},
	{
		n: [0, 0, -1],
		shade: 0.74,
		corners: [
			[0, 0, 0],
			[0, 1, 0],
			[1, 1, 0],
			[1, 0, 0],
		],
	},
];

export function buildWorldGeometry(world: VoxelWorld) {
	const positions: number[] = [];
	const normals: number[] = [];
	const colors: number[] = [];

	for (let y = 0; y < WORLD_H; y++) {
		for (let z = 0; z < WORLD_D; z++) {
			for (let x = 0; x < WORLD_W; x++) {
				const block = world.get(x, y, z);
				if (block === AIR) continue;
				const base = BLOCK_COLOR[block] ?? [1, 0, 1];
				const tint = 0.92 + ((x * 13 + z * 7 + y * 3) % 9) * 0.01;
				for (const face of FACES) {
					const nx = x + face.n[0];
					const ny = y + face.n[1];
					const nz = z + face.n[2];
					if (world.get(nx, ny, nz) !== AIR) continue;
					const c = face.shade * tint;
					const r = Math.min(1, base[0] * c);
					const g = Math.min(1, base[1] * c);
					const b = Math.min(1, base[2] * c);
					const [a, b1, c1, d] = face.corners;
					const verts = [a, b1, c1, a, c1, d];
					for (const v of verts) {
						positions.push(x + v[0], y + v[1], z + v[2]);
						normals.push(face.n[0], face.n[1], face.n[2]);
						colors.push(r, g, b);
					}
				}
			}
		}
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
	geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
	geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
	return geo;
}
