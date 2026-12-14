export const STAR_CLASSES = {
	O: {
		code: "O",
		name: "Blue Giant",
		label: "Class O — Blue Giant",
		badge: "CLASS O · BLUE GIANT",
		color: "#6e9bff",
		radius: 18,
		type: "star",
	},
	B: {
		code: "B",
		name: "Blue-White Star",
		label: "Class B — Blue-White Star",
		badge: "CLASS B · BLUE-WHITE",
		color: "#9bb8ff",
		radius: 15.5,
		type: "star",
	},
	A: {
		code: "A",
		name: "White-Blue Star",
		label: "Class A — White-Blue Star",
		badge: "CLASS A · WHITE-BLUE",
		color: "#cddcff",
		radius: 13.2,
		type: "star",
	},
	F: {
		code: "F",
		name: "Yellow-White Star",
		label: "Class F — Yellow-White Star",
		badge: "CLASS F · YELLOW-WHITE",
		color: "#f5f6ff",
		radius: 11.8,
		type: "star",
	},
	G: {
		code: "G",
		name: "Yellow Dwarf",
		label: "Class G — Yellow Dwarf",
		badge: "CLASS G · YELLOW DWARF",
		color: "#ffe082",
		radius: 10.5,
		type: "star",
	},
	K: {
		code: "K",
		name: "Orange Dwarf",
		label: "Class K — Orange Dwarf",
		badge: "CLASS K · ORANGE DWARF",
		color: "#ffa95c",
		radius: 9,
		type: "star",
	},
	M: {
		code: "M",
		name: "Red Dwarf",
		label: "Class M — Red Dwarf",
		badge: "CLASS M · RED DWARF",
		color: "#ff6b4a",
		radius: 7.2,
		type: "star",
	},
	L: {
		code: "L",
		name: "Brown Dwarf",
		label: "Class L — Brown Dwarf",
		badge: "CLASS L · BROWN DWARF",
		color: "#a35547",
		radius: 5.6,
		type: "star",
	},
	D: {
		code: "D",
		name: "White Dwarf",
		label: "Class D — White Dwarf",
		badge: "CLASS D · WHITE DWARF",
		color: "#d8ecff",
		radius: 4.2,
		type: "star",
	},
	BH: {
		code: "BH",
		name: "Black Hole",
		label: "Black Hole",
		badge: "GRAVITATIONAL ANOMALY · BH",
		color: "#000000",
		radius: 11.5,
		type: "black_hole",
	},
};

export const DEFAULT_STAR_CLASS = "G";

export const STAR_CLASS_OPTIONS = [
	"O",
	"B",
	"A",
	"F",
	"G",
	"K",
	"M",
	"L",
	"D",
].map((code) => STAR_CLASSES[code]);

export const VALID_STAR_CLASSES = new Set(Object.keys(STAR_CLASSES));

export function getStarClassInfo(starClass, type = "star") {
	if (type === "black_hole") return STAR_CLASSES.BH;
	return STAR_CLASSES[starClass] || null;
}

export function getStarClassColor(starClass, type = "star") {
	const info = getStarClassInfo(starClass, type);
	return info ? info.color : STAR_CLASSES[DEFAULT_STAR_CLASS].color;
}

export function getStarColor(system) {
	if (!system) return STAR_CLASSES[DEFAULT_STAR_CLASS].color;
	return getStarClassColor(system.starClass, system.type);
}

export function getStarClassRadius(starClass, type = "star") {
	const info = getStarClassInfo(starClass, type);
	return info ? info.radius : STAR_CLASSES[DEFAULT_STAR_CLASS].radius;
}

export const GALAXY_STAR_SCALE_EXPONENT = 0.75;
export const GALAXY_STAR_MIN_SCALE = 0.42;
export const GALAXY_STAR_MAX_SCALE = 2.0;

/**
 * Returns a relative visual scale multiplier for rendering a system's star or
 * black hole on the 3D galaxy map (1.0 for a Class G yellow dwarf or default
 * black hole). Honors an explicit `systemModel.starRadius` override when set,
 * otherwise uses the spectral class default radius.
 */
export function getGalaxyStarScale(system) {
	if (!system) return 1;
	const isBH = system.type === "black_hole";
	const referenceRadius = isBH
		? STAR_CLASSES.BH.radius
		: STAR_CLASSES[DEFAULT_STAR_CLASS].radius;
	const overrideRadius = system.systemModel?.starRadius;
	const effectiveRadius =
		typeof overrideRadius === "number" &&
		Number.isFinite(overrideRadius) &&
		overrideRadius > 0
			? overrideRadius
			: getStarClassRadius(system.starClass, system.type);

	const rawScale = Math.pow(
		effectiveRadius / referenceRadius,
		GALAXY_STAR_SCALE_EXPONENT,
	);
	return Math.min(
		GALAXY_STAR_MAX_SCALE,
		Math.max(GALAXY_STAR_MIN_SCALE, rawScale),
	);
}
