import * as THREE from "three";

// World-space center of the 86-system galactic network (X: 30..1174, Y: 70..818)
export const GALAXY_CENTER = new THREE.Vector3(602, 0, 444);
export const DEFAULT_CAMERA_POS = new THREE.Vector3(602, 620, 1100);

/**
 * Maps JSON data coordinates (x, y, z) to Three.js Y-up world coordinates:
 * - world.x = data.x (West <-> East)
 * - world.z = data.y (North <-> South)
 * - world.y = data.z (Vertical elevation above/below galactic plane Y = 0)
 */
export function dataToWorld(x, y, z = 0) {
	return new THREE.Vector3(x, z ?? 0, y);
}

/**
 * Maps Three.js Y-up world coordinates back to rounded integer data coordinates.
 */
export function worldToData(vec) {
	return {
		x: Math.round(vec.x),
		y: Math.round(vec.z),
		z: Math.round(vec.y),
	};
}

/**
 * Generates a soft radial gradient sprite texture on an offscreen canvas
 * so stars and black holes have smooth GPU-cheap glows with zero external assets.
 */
export function createGlowTexture() {
	const size = 128;
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");

	const half = size / 2;
	const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
	gradient.addColorStop(0.0, "rgba(255, 255, 255, 1)");
	gradient.addColorStop(0.22, "rgba(255, 255, 255, 0.7)");
	gradient.addColorStop(0.5, "rgba(255, 255, 255, 0.2)");
	gradient.addColorStop(1.0, "rgba(255, 255, 255, 0)");

	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, size, size);

	const texture = new THREE.CanvasTexture(canvas);
	texture.needsUpdate = true;
	return texture;
}

/**
 * Builds the translucent galactic reference plane (Y = 0) with minor & major grid lines.
 */
export function createGalacticGrid(isDark) {
	const group = new THREE.Group();
	const width = 1400;
	const depth = 1000;
	const step = 50;
	const majorEvery = 200;

	const minorPositions = [];
	const majorPositions = [];

	const halfW = width / 2;
	const halfD = depth / 2;

	for (let x = -halfW; x <= halfW; x += step) {
		const target = x % majorEvery === 0 ? majorPositions : minorPositions;
		target.push(x, 0, -halfD, x, 0, halfD);
	}
	for (let z = -halfD; z <= halfD; z += step) {
		const target = z % majorEvery === 0 ? majorPositions : minorPositions;
		target.push(-halfW, 0, z, halfW, 0, z);
	}

	const minorGeo = new THREE.BufferGeometry();
	minorGeo.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(minorPositions, 3),
	);
	const minorMat = new THREE.LineBasicMaterial({
		color: isDark ? 0x1e293b : 0x94a3b8,
		transparent: true,
		opacity: isDark ? 0.35 : 0.25,
		depthWrite: false,
	});
	group.add(new THREE.LineSegments(minorGeo, minorMat));

	const majorGeo = new THREE.BufferGeometry();
	majorGeo.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(majorPositions, 3),
	);
	const majorMat = new THREE.LineBasicMaterial({
		color: isDark ? 0x334155 : 0x64748b,
		transparent: true,
		opacity: isDark ? 0.55 : 0.4,
		depthWrite: false,
	});
	group.add(new THREE.LineSegments(majorGeo, majorMat));

	// Subtle translucent plane fill
	const planeGeo = new THREE.PlaneGeometry(width, depth);
	planeGeo.rotateX(-Math.PI / 2);
	const planeMat = new THREE.MeshBasicMaterial({
		color: isDark ? 0x0f172a : 0xcbd5e1,
		transparent: true,
		opacity: isDark ? 0.22 : 0.14,
		side: THREE.DoubleSide,
		depthWrite: false,
	});
	const planeMesh = new THREE.Mesh(planeGeo, planeMat);
	planeMesh.position.y = -0.3;
	group.add(planeMesh);

	group.position.copy(GALAXY_CENTER);
	return group;
}

/**
 * Builds an animated 3D indicator ring (Origin = green, Destination = rose, Selected = cyan).
 */
export function createIndicatorRing(colorHex, radius, dashed = false) {
	const points = [];
	const segments = 64;
	for (let i = 0; i <= segments; i++) {
		const theta = (i / segments) * Math.PI * 2;
		points.push(
			new THREE.Vector3(Math.cos(theta) * radius, 0, Math.sin(theta) * radius),
		);
	}
	const geo = new THREE.BufferGeometry().setFromPoints(points);
	const mat = dashed
		? new THREE.LineDashedMaterial({
				color: colorHex,
				dashSize: 4,
				gapSize: 3,
				transparent: true,
				opacity: 0.9,
			})
		: new THREE.LineBasicMaterial({
				color: colorHex,
				transparent: true,
				opacity: 0.85,
			});

	const line = new THREE.Line(geo, mat);
	if (dashed) {
		line.computeLineDistances();
	}
	return line;
}

/**
 * Recursively disposes geometries & materials on a Three.js Object3D,
 * skipping any shared resources listed in `sharedResources`.
 */
export function disposeObject3D(obj, sharedResources = new Set()) {
	obj.traverse((child) => {
		if (child.geometry && !sharedResources.has(child.geometry)) {
			child.geometry.dispose();
		}
		if (child.material) {
			const mats = Array.isArray(child.material)
				? child.material
				: [child.material];
			for (const mat of mats) {
				if (sharedResources.has(mat)) continue;
				if (mat.map && !sharedResources.has(mat.map)) {
					mat.map.dispose();
				}
				mat.dispose();
			}
		}
	});
}
