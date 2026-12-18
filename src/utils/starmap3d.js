import * as THREE from "three";

// World-space origin centered on The Cradle (0, 0, 0)
export const GALAXY_CENTER = new THREE.Vector3(0, 0, 0);
export const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 620, 660);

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

// Scratch objects reused by spherical halo billboards (zero per-frame allocations)
const _haloPos = new THREE.Vector3();
const _haloScale = new THREE.Vector3();
const _haloCamPos = new THREE.Vector3();
const _haloCamUp = new THREE.Vector3();
const _haloX = new THREE.Vector3();
const _haloY = new THREE.Vector3();
const _haloZ = new THREE.Vector3();
const _haloRot = new THREE.Matrix4();
const _haloQuat = new THREE.Quaternion();

/**
 * Creates a spherical-billboard halo mesh oriented perpendicular to the vector
 * from the object to the camera (rather than parallel to the camera's view plane).
 * Unlike THREE.Sprite, this ensures the halo plane stays strictly behind a
 * co-centered sphere's visible silhouette even near the edges of the viewport.
 */
export function createHaloMesh({
	map,
	color,
	opacity = 0.8,
	size = 1,
	geometry = null,
}) {
	const geo = geometry ?? new THREE.PlaneGeometry(1, 1);
	const mat = new THREE.MeshBasicMaterial({
		map,
		color,
		transparent: true,
		opacity,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
	});
	const mesh = new THREE.Mesh(geo, mat);
	mesh.scale.set(size, size, 1);
	mesh.onBeforeRender = function (_renderer, _scene, camera) {
		_haloPos.setFromMatrixPosition(this.matrixWorld);
		_haloScale.setFromMatrixScale(this.matrixWorld);
		_haloCamPos.setFromMatrixPosition(camera.matrixWorld);

		_haloZ.subVectors(_haloCamPos, _haloPos);
		if (_haloZ.lengthSq() < 1e-12) return;
		_haloZ.normalize();

		_haloCamUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
		_haloX.crossVectors(_haloCamUp, _haloZ);
		if (_haloX.lengthSq() < 1e-8) {
			_haloX.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
		} else {
			_haloX.normalize();
		}
		_haloY.crossVectors(_haloZ, _haloX);

		_haloRot.makeBasis(_haloX, _haloY, _haloZ);
		_haloQuat.setFromRotationMatrix(_haloRot);
		this.matrixWorld.compose(_haloPos, _haloQuat, _haloScale);
	};
	return mesh;
}

export function hash3(ix, iy, iz) {
	let n =
		Math.imul(ix, 374761393) +
		Math.imul(iy, 668265263) +
		Math.imul(iz, 1274126177);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1274126177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function valueNoise3D(x, y, z) {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const iz = Math.floor(z);
	const fx = x - ix;
	const fy = y - iy;
	const fz = z - iz;

	const ux = fx * fx * (3 - 2 * fx);
	const uy = fy * fy * (3 - 2 * fy);
	const uz = fz * fz * (3 - 2 * fz);

	const c000 = hash3(ix, iy, iz);
	const c100 = hash3(ix + 1, iy, iz);
	const c010 = hash3(ix, iy + 1, iz);
	const c110 = hash3(ix + 1, iy + 1, iz);
	const c001 = hash3(ix, iy, iz + 1);
	const c101 = hash3(ix + 1, iy, iz + 1);
	const c011 = hash3(ix, iy + 1, iz + 1);
	const c111 = hash3(ix + 1, iy + 1, iz + 1);

	const x00 = c000 + (c100 - c000) * ux;
	const x10 = c010 + (c110 - c010) * ux;
	const x01 = c001 + (c101 - c001) * ux;
	const x11 = c011 + (c111 - c011) * ux;

	const y0 = x00 + (x10 - x00) * uy;
	const y1 = x01 + (x11 - x01) * uy;

	return y0 + (y1 - y0) * uz;
}

export function fbm3D(x, y, z, octaves = 4) {
	let value = 0;
	let amp = 0.5;
	let freq = 1;
	let norm = 0;
	for (let i = 0; i < octaves; i++) {
		value += amp * valueNoise3D(x * freq, y * freq, z * freq);
		norm += amp;
		freq *= 2.05;
		amp *= 0.5;
	}
	return value / norm;
}

export function ridged3D(x, y, z, octaves = 3) {
	let value = 0;
	let amp = 0.5;
	let freq = 1;
	let norm = 0;
	for (let i = 0; i < octaves; i++) {
		const n = 1 - Math.abs(valueNoise3D(x * freq, y * freq, z * freq) * 2 - 1);
		value += amp * n * n;
		norm += amp;
		freq *= 2.1;
		amp *= 0.5;
	}
	return value / norm;
}

/**
 * Generates a seamless equirectangular procedural solar photosphere texture
 * using domain-warped 3D noise sampled on the unit sphere (zero seams or polar pinching).
 * Grayscale luminance values allow per-star color tinting via MeshBasicMaterial.color.
 */
export function createStarTexture() {
	const width = 256;
	const height = 128;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	const imgData = ctx.createImageData(width, height);
	const data = imgData.data;

	const freq = 3.2;
	for (let py = 0; py < height; py++) {
		const lat = ((py + 0.5) / height) * Math.PI;
		const sinLat = Math.sin(lat);
		const ny = Math.cos(lat);

		for (let px = 0; px < width; px++) {
			const lon = (px / width) * Math.PI * 2;
			const nx = sinLat * Math.cos(lon);
			const nz = sinLat * Math.sin(lon);

			// Domain warping for swirling solar plasma currents
			const wx = fbm3D(nx * 2.4 + 5.2, ny * 2.4 + 1.3, nz * 2.4 + 8.7, 3) - 0.5;
			const wy =
				fbm3D(nx * 2.4 + 12.1, ny * 2.4 + 7.4, nz * 2.4 + 3.2, 3) - 0.5;
			const wz =
				fbm3D(nx * 2.4 + 2.8, ny * 2.4 + 15.6, nz * 2.4 + 9.1, 3) - 0.5;

			const qx = nx * freq + wx * 1.15;
			const qy = ny * freq + wy * 1.15;
			const qz = nz * freq + wz * 1.15;

			const plasma = fbm3D(qx, qy, qz, 4);
			const granules = ridged3D(qx * 2.2, qy * 2.2, qz * 2.2, 3);

			let intensity = plasma * 0.5 + granules * 0.5;

			// Subtle darker sunspots with bright faculae rims
			const spot = fbm3D(nx * 2.2 + 31.4, ny * 2.2 + 17.8, nz * 2.2 + 4.9, 3);
			if (spot < 0.3) {
				const t = (0.3 - spot) / 0.3;
				intensity -= t * 0.38;
			} else if (spot < 0.38) {
				const t = 1 - Math.abs(spot - 0.34) / 0.04;
				intensity += t * 0.12;
			}

			// Contrast curve keeping stars bright and luminous while showing crisp surface detail
			const clamped = Math.max(0, Math.min(1, intensity));
			const lum = 0.38 + Math.pow(clamped, 1.15) * 0.62;
			const byte = Math.round(Math.max(0, Math.min(1, lum)) * 255);

			const idx = (py * width + px) * 4;
			data[idx] = byte;
			data[idx + 1] = byte;
			data[idx + 2] = byte;
			data[idx + 3] = 255;
		}
	}

	ctx.putImageData(imgData, 0, 0);

	const texture = new THREE.CanvasTexture(canvas);
	texture.wrapS = THREE.RepeatWrapping;
	texture.wrapT = THREE.ClampToEdgeWrapping;
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.needsUpdate = true;
	return texture;
}

/**
 * Builds the translucent galactic reference plane (Y = 0) with minor & major grid lines.
 */
export function createGalacticGrid(isDark) {
	const group = new THREE.Group();
	const width = 1600;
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
		color: isDark ? 0x1e293b : 0x334155,
		transparent: true,
		opacity: isDark ? 0.35 : 0.32,
		depthWrite: false,
	});
	group.add(new THREE.LineSegments(minorGeo, minorMat));

	const majorGeo = new THREE.BufferGeometry();
	majorGeo.setAttribute(
		"position",
		new THREE.Float32BufferAttribute(majorPositions, 3),
	);
	const majorMat = new THREE.LineBasicMaterial({
		color: isDark ? 0x334155 : 0x475569,
		transparent: true,
		opacity: isDark ? 0.55 : 0.5,
		depthWrite: false,
	});
	group.add(new THREE.LineSegments(majorGeo, majorMat));

	// Subtle translucent plane fill
	const planeGeo = new THREE.PlaneGeometry(width, depth);
	planeGeo.rotateX(-Math.PI / 2);
	const planeMat = new THREE.MeshBasicMaterial({
		color: isDark ? 0x0f172a : 0x1e293b,
		transparent: true,
		opacity: 0.22,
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
		if (child.isCSS2DObject && child.element) {
			child.element.remove();
		}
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
