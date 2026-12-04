import * as THREE from "three";
import { fbm3D, ridged3D } from "./starmap3d.js";

function lerp(a, b, t) {
	return a + (b - a) * t;
}

function clamp01(v) {
	return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mixRGB(c1, c2, t) {
	const k = clamp01(t);
	return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function hexToRGB(hex) {
	const c = new THREE.Color(hex);
	return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

const GAS_PALETTES = [
	[
		[194, 152, 108],
		[228, 204, 168],
		[162, 108, 72],
		[210, 178, 134],
	],
	[
		[168, 146, 124],
		[222, 210, 190],
		[128, 106, 92],
		[198, 174, 142],
	],
	[
		[196, 124, 88],
		[234, 188, 144],
		[142, 74, 54],
		[216, 156, 110],
	],
];

const ICE_GIANT_PALETTES = [
	[
		[96, 172, 218],
		[154, 214, 240],
		[58, 126, 184],
		[186, 230, 248],
	],
	[
		[118, 188, 206],
		[176, 226, 236],
		[72, 142, 168],
		[206, 240, 246],
	],
];

/**
 * Generates a seamless equirectangular procedural planet texture (256x128)
 * tailored to the planet's biome archetype and deterministic seed.
 */
export function createPlanetTexture(biome = "barren", seed = 1, customColor = null) {
	const width = 256;
	const height = 128;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	const imgData = ctx.createImageData(width, height);
	const data = imgData.data;

	const s = (seed >>> 0) % 1000;
	const ox = (s * 1.37) % 47;
	const oy = (s * 2.13) % 53;
	const oz = (s * 3.07) % 59;

	const gasPalette = GAS_PALETTES[s % GAS_PALETTES.length];
	const icePalette = ICE_GIANT_PALETTES[s % ICE_GIANT_PALETTES.length];
	const tintRGB = customColor ? hexToRGB(customColor) : null;

	for (let py = 0; py < height; py++) {
		const lat = ((py + 0.5) / height) * Math.PI;
		const sinLat = Math.sin(lat);
		const ny = Math.cos(lat);
		const absLat = Math.abs(ny);

		for (let px = 0; px < width; px++) {
			const lon = (px / width) * Math.PI * 2;
			const nx = sinLat * Math.cos(lon);
			const nz = sinLat * Math.sin(lon);

			let rgb;

			if (biome === "gas_giant" || biome === "ice_giant") {
				const pal = biome === "gas_giant" ? gasPalette : icePalette;
				const turb =
					fbm3D(nx * 2.8 + ox, ny * 6.5 + oy, nz * 2.8 + oz, 4) - 0.5;
				const bandCoord = ny * 5.2 + turb * 1.35;
				const bandWave = Math.sin(bandCoord * Math.PI) * 0.5 + 0.5;
				const fineBand =
					Math.sin(bandCoord * Math.PI * 2.7 + turb * 4.0) * 0.5 + 0.5;

				const base = mixRGB(pal[0], pal[1], bandWave);
				rgb = mixRGB(base, pal[2], fineBand * 0.45);
				// Subtle polar darkening
				if (absLat > 0.72) {
					const pt = (absLat - 0.72) / 0.28;
					rgb = mixRGB(rgb, pal[2], pt * 0.45);
				}
			} else if (biome === "garden" || biome === "oceanic") {
				const elev = fbm3D(nx * 2.6 + ox, ny * 2.6 + oy, nz * 2.6 + oz, 4);
				const detail = fbm3D(
					nx * 6.2 + ox + 11,
					ny * 6.2 + oy + 7,
					nz * 6.2 + oz + 3,
					3,
				);
				const seaLevel = biome === "oceanic" ? 0.66 : 0.49;

				if (absLat + (detail - 0.5) * 0.14 > 0.86) {
					// Polar ice caps
					rgb = [232, 240, 248];
				} else if (elev < seaLevel) {
					const depth = clamp01(elev / seaLevel);
					rgb = mixRGB([12, 42, 92], [32, 118, 178], depth * depth);
				} else {
					const landT = clamp01((elev - seaLevel) / (1 - seaLevel));
					const coast = [184, 174, 128];
					const forest = [46, 114, 62];
					const highland = [118, 108, 92];
					const peak = [212, 216, 222];
					if (landT < 0.08) {
						rgb = mixRGB(coast, forest, landT / 0.08);
					} else if (landT < 0.62) {
						rgb = mixRGB(forest, highland, (landT - 0.08) / 0.54);
					} else {
						rgb = mixRGB(highland, peak, (landT - 0.62) / 0.38);
					}
				}

				// Subtle wispy clouds
				const clouds = fbm3D(
					nx * 3.4 + ox + 21,
					ny * 4.2 + oy + 13,
					nz * 3.4 + oz + 17,
					3,
				);
				if (clouds > 0.58) {
					const ct = clamp01((clouds - 0.58) / 0.28) * 0.55;
					rgb = mixRGB(rgb, [244, 248, 255], ct);
				}
			} else if (biome === "molten") {
				const crust = fbm3D(nx * 3.2 + ox, ny * 3.2 + oy, nz * 3.2 + oz, 4);
				const cracks = ridged3D(
					nx * 4.2 + ox + 5,
					ny * 4.2 + oy + 9,
					nz * 4.2 + oz + 13,
					3,
				);
				const basalt = mixRGB([34, 26, 28], [76, 56, 52], crust);
				if (cracks > 0.68) {
					const lt = clamp01((cracks - 0.68) / 0.25);
					const lava = mixRGB([214, 64, 18], [255, 206, 86], lt);
					rgb = mixRGB(basalt, lava, clamp01(lt * 1.4));
				} else {
					rgb = basalt;
				}
			} else if (biome === "acidic") {
				const swirl =
					fbm3D(nx * 3.0 + ox, ny * 5.0 + oy, nz * 3.0 + oz, 4) - 0.5;
				const haze = fbm3D(
					nx * 4.0 + swirl * 1.5 + ox,
					ny * 4.0 + swirl * 1.5 + oy,
					nz * 4.0 + swirl * 1.5 + oz,
					3,
				);
				rgb = mixRGB([164, 126, 48], [238, 212, 124], haze);
			} else if (biome === "desert") {
				const dune = fbm3D(nx * 3.4 + ox, ny * 3.4 + oy, nz * 3.4 + oz, 4);
				const ridge = ridged3D(
					nx * 5.0 + ox + 4,
					ny * 5.0 + oy + 8,
					nz * 5.0 + oz + 2,
					3,
				);
				const sand = mixRGB([154, 88, 52], [218, 162, 106], dune);
				rgb = mixRGB(sand, [112, 62, 42], ridge * 0.35);
				if (absLat > 0.88) {
					rgb = mixRGB(rgb, [224, 216, 206], (absLat - 0.88) / 0.12);
				}
			} else if (biome === "frozen") {
				const ice = fbm3D(nx * 3.0 + ox, ny * 3.0 + oy, nz * 3.0 + oz, 4);
				const cracks = ridged3D(
					nx * 5.4 + ox + 9,
					ny * 5.4 + oy + 3,
					nz * 5.4 + oz + 11,
					3,
				);
				const base = mixRGB([132, 168, 198], [224, 240, 250], ice);
				rgb = mixRGB(base, [92, 134, 168], cracks * 0.32);
			} else {
				// barren / dwarf / rocky moon
				const rock = fbm3D(nx * 3.6 + ox, ny * 3.6 + oy, nz * 3.6 + oz, 4);
				const craters = ridged3D(
					nx * 6.5 + ox + 7,
					ny * 6.5 + oy + 14,
					nz * 6.5 + oz + 5,
					3,
				);
				const base = mixRGB([84, 86, 94], [164, 162, 158], rock);
				rgb = mixRGB(base, [56, 58, 64], craters * 0.35);
			}

			if (tintRGB) {
				rgb = mixRGB(rgb, tintRGB, 0.45);
			}

			const idx = (py * width + px) * 4;
			data[idx] = Math.round(rgb[0]);
			data[idx + 1] = Math.round(rgb[1]);
			data[idx + 2] = Math.round(rgb[2]);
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
 * Generates a radial translucent ring texture with concentric bands and Cassini-style gaps.
 */
export function createRingTexture(colorHex = "#d6c3a5") {
	const width = 256;
	const height = 8;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");

	const [r, g, b] = hexToRGB(colorHex);

	for (let x = 0; x < width; x++) {
		const t = x / (width - 1); // 0 = inner edge, 1 = outer edge
		// Smooth fade at inner & outer edges
		const edgeFade = Math.sin(t * Math.PI);
		const bands =
			0.55 +
			0.25 * Math.sin(t * 36) +
			0.15 * Math.cos(t * 82) +
			0.1 * Math.sin(t * 140);
		// Subtle Cassini-like division near t = 0.62
		const gap = t > 0.58 && t < 0.66 ? 0.12 : 1.0;
		const alpha = clamp01(edgeFade * bands * gap * 0.85);
		const shade = 0.78 + 0.22 * Math.sin(t * 54);

		ctx.fillStyle = `rgba(${Math.round(r * shade)}, ${Math.round(g * shade)}, ${Math.round(b * shade)}, ${alpha.toFixed(3)})`;
		ctx.fillRect(x, 0, 1, height);
	}

	const texture = new THREE.CanvasTexture(canvas);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.needsUpdate = true;
	return texture;
}
