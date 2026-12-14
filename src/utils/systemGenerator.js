/**
 * Deterministic procedural star-system model generator.
 * Converts a system entry from `systems.json` into a complete 3D orrery layout
 * while honoring optional override fields on the system, planets, moons, and bases.
 */

import { getStarClassRadius, getStarColor } from "../constants/stars.js";

export function hashString(str = "") {
	let h = 2166136261 >>> 0;
	for (let i = 0; i < str.length; i++) {
		h ^= str.charCodeAt(i);
		h = Math.imul(h, 16777619) >>> 0;
	}
	return h >>> 0;
}

export function mulberry32(seed) {
	let a = seed >>> 0;
	return function next() {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const BIOME_CONFIGS = {
	gas_giant: {
		minRadius: 4.8,
		maxRadius: 6.8,
		ringChance: 0.42,
		ringColors: ["#d6c3a5", "#c2b280", "#b8c7d9", "#d4a373"],
		atmosphereColor: "#f3d5a5",
		roughness: 0.78,
	},
	ice_giant: {
		minRadius: 3.6,
		maxRadius: 4.8,
		ringChance: 0.35,
		ringColors: ["#bae6fd", "#cbd5e1", "#93c5fd"],
		atmosphereColor: "#7dd3fc",
		roughness: 0.72,
	},
	garden: {
		minRadius: 2.2,
		maxRadius: 2.9,
		ringChance: 0.04,
		ringColors: ["#cbd5e1"],
		atmosphereColor: "#60a5fa",
		roughness: 0.76,
	},
	oceanic: {
		minRadius: 2.2,
		maxRadius: 2.9,
		ringChance: 0.05,
		ringColors: ["#bae6fd"],
		atmosphereColor: "#38bdf8",
		roughness: 0.62,
	},
	desert: {
		minRadius: 1.8,
		maxRadius: 2.5,
		ringChance: 0.04,
		ringColors: ["#d6b38c"],
		atmosphereColor: "#f59e0b",
		roughness: 0.9,
	},
	molten: {
		minRadius: 1.6,
		maxRadius: 2.4,
		ringChance: 0.0,
		ringColors: ["#f97316"],
		atmosphereColor: "#fb923c",
		roughness: 0.85,
	},
	acidic: {
		minRadius: 1.9,
		maxRadius: 2.6,
		ringChance: 0.05,
		ringColors: ["#fde68a"],
		atmosphereColor: "#facc15",
		roughness: 0.7,
	},
	frozen: {
		minRadius: 1.6,
		maxRadius: 2.5,
		ringChance: 0.12,
		ringColors: ["#e2e8f0", "#bae6fd"],
		atmosphereColor: "#bae6fd",
		roughness: 0.65,
	},
	dwarf: {
		minRadius: 1.0,
		maxRadius: 1.4,
		ringChance: 0.0,
		ringColors: ["#94a3b8"],
		atmosphereColor: null,
		roughness: 0.95,
	},
	barren: {
		minRadius: 1.5,
		maxRadius: 2.2,
		ringChance: 0.03,
		ringColors: ["#cbd5e1"],
		atmosphereColor: null,
		roughness: 0.94,
	},
};

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

const UNCHARTED_ARCHETYPES = [
	{ type: "Uncharted Rocky Body", biome: "barren" },
	{ type: "Minor Ice Planetoid", biome: "frozen" },
	{ type: "Uncharted Dwarf World", biome: "dwarf" },
	{ type: "Scorched Planetesimal", biome: "molten" },
	{ type: "Uncharted Arid World", biome: "desert" },
];

/**
 * Classifies a free-text planet/moon type string into a visual biome archetype.
 */
export function classifyPlanetType(typeStr = "") {
	const t = String(typeStr).toLowerCase();

	if (t.includes("gas giant") || t.includes("jovian")) return "gas_giant";
	if (t.includes("ice giant")) return "ice_giant";
	if (
		t.includes("molten") ||
		t.includes("volcanic") ||
		t.includes("lava") ||
		t.includes("magma") ||
		t.includes("scorched")
	) {
		return "molten";
	}
	if (
		t.includes("acidic") ||
		t.includes("toxic") ||
		t.includes("super-rotation") ||
		t.includes("sulfur") ||
		t.includes("greenhouse")
	) {
		return "acidic";
	}
	if (
		t.includes("ocean") ||
		t.includes("water") ||
		t.includes("aquatic") ||
		t.includes("pelagic")
	) {
		return "oceanic";
	}
	if (
		t.includes("garden") ||
		t.includes("temperate") ||
		t.includes("jungle") ||
		t.includes("forest") ||
		t.includes("habitable") ||
		t.includes("paradise") ||
		t.includes("earth")
	) {
		return "garden";
	}
	if (
		t.includes("desert") ||
		t.includes("arid") ||
		t.includes("dune") ||
		t.includes("dust")
	) {
		return "desert";
	}
	if (
		t.includes("frozen") ||
		t.includes("cryo") ||
		t.includes("ice") ||
		t.includes("tundra") ||
		t.includes("glaci") ||
		t.includes("methane") ||
		t.includes("snow")
	) {
		return "frozen";
	}
	if (
		t.includes("dwarf") ||
		t.includes("asteroid") ||
		t.includes("planetoid") ||
		t.includes("moonlet")
	) {
		return "dwarf";
	}
	return "barren";
}

function pick(rng, list) {
	return list[Math.floor(rng() * list.length)];
}

function randRange(rng, min, max) {
	return min + rng() * (max - min);
}

function keplerSpeed(orbitRadius) {
	// Pleasant visual angular velocity (rad/sec) scaled inversely with orbit radius
	return 18 / Math.pow(Math.max(orbitRadius, 12), 1.35);
}

/**
 * Computes ellipse parameters with the primary body at the focus (0, 0).
 * Uses `orbitRadius` as the apoapsis and an optional `rawPeriapsis` clamped
 * to `<= orbitRadius`. Collapses to a circle when periapsis is omitted or >= orbitRadius.
 */
export function computeEllipseParams(orbitRadius, rawPeriapsis) {
	const apoapsis = orbitRadius;
	const hasPeri =
		typeof rawPeriapsis === "number" &&
		Number.isFinite(rawPeriapsis) &&
		rawPeriapsis > 0;
	const periapsis = hasPeri ? Math.min(rawPeriapsis, apoapsis) : apoapsis;

	const semiMajor = (periapsis + apoapsis) / 2;
	const focusOffset = (apoapsis - periapsis) / 2;
	const semiMinor = Math.sqrt(periapsis * apoapsis);
	const eccentricity = semiMajor > 0 ? focusOffset / semiMajor : 0;

	return {
		periapsis,
		apoapsis,
		semiMajor,
		semiMinor,
		focusOffset,
		eccentricity,
	};
}

/**
 * Solves Kepler's equation M = E - e * sin(E) via Newton-Raphson and returns
 * the 2D orbital plane coordinates (x, z) with the focus at (0, 0).
 */
export function solveKeplerPosition(meanAnomaly, orbit) {
	const a = orbit.semiMajor ?? orbit.orbitRadius;
	const b = orbit.semiMinor ?? a;
	const c = orbit.focusOffset ?? 0;
	const e = orbit.eccentricity ?? 0;

	if (e < 1e-5) {
		return {
			x: Math.cos(meanAnomaly) * a,
			z: Math.sin(meanAnomaly) * a,
		};
	}

	let E = meanAnomaly;
	for (let i = 0; i < 4; i++) {
		const f = E - e * Math.sin(E) - meanAnomaly;
		const fPrime = 1 - e * Math.cos(E);
		E -= f / fPrime;
	}

	return {
		x: a * Math.cos(E) - c,
		z: b * Math.sin(E),
	};
}

/**
 * Resolves the orbital host body (planet, moon, or central star/black hole)
 * for every base in a system. Matches explicit `base.orbits` first, then
 * falls back to smart-matching against defined planet/moon names, and
 * defaults to the central star/black hole.
 */
export function resolveBaseHosts(system) {
	if (!system) return [];

	const rawPlanets = Array.isArray(system.planets) ? system.planets : [];
	const rawBases = Array.isArray(system.bases) ? system.bases : [];

	const definedPlanetNames = new Map();
	const definedMoonNames = new Map();

	rawPlanets.forEach((rawPlanet, pIdx) => {
		if (rawPlanet.name) {
			definedPlanetNames.set(rawPlanet.name.toLowerCase(), {
				bodyKey: `planet:${pIdx}`,
				hostName: rawPlanet.name,
				hostType: "planet",
				parentPlanetName: null,
			});
		}
		(rawPlanet.moons || []).forEach((rawMoon, mIdx) => {
			if (rawMoon.name) {
				definedMoonNames.set(rawMoon.name.toLowerCase(), {
					bodyKey: `moon:${pIdx}:${mIdx}`,
					hostName: rawMoon.name,
					hostType: "moon",
					parentPlanetName: rawPlanet.name || null,
				});
			}
		});
	});

	const starHost = {
		bodyKey: "star",
		hostName: system.name || "Unknown Star",
		hostType: system.type === "black_hole" ? "black_hole" : "star",
		parentPlanetName: null,
	};

	return rawBases.map((rawBase) => {
		if (rawBase.orbits) {
			const q = String(rawBase.orbits).toLowerCase();
			if (q === "star") return starHost;
			if (definedMoonNames.has(q)) return definedMoonNames.get(q);
			if (definedPlanetNames.has(q)) return definedPlanetNames.get(q);
		}
		if (rawBase.name) {
			const baseLower = rawBase.name.toLowerCase();
			for (const [mName, info] of definedMoonNames.entries()) {
				if (mName.length >= 3 && baseLower.includes(mName)) return info;
			}
			for (const [pName, info] of definedPlanetNames.entries()) {
				if (pName.length >= 3 && baseLower.includes(pName)) return info;
			}
		}
		return starHost;
	});
}

/**
 * Formats a resolved base host entry into a human-readable label for display.
 */
export function formatBaseOrbitLabel(host) {
	if (!host) return "";
	if (host.hostType === "moon") {
		return host.parentPlanetName
			? `${host.hostName} (${host.parentPlanetName})`
			: host.hostName;
	}
	if (host.hostType === "planet" || host.hostType === "black_hole") {
		return host.hostName;
	}
	return `${host.hostName} (Star)`;
}

/**
 * Generates a complete, deterministic 3D orrery model for a star system.
 * Optionally accepts `{ systems, connections }` to place close-in jump lanes
 * in orbits 90° off each destination's 3D direction vector.
 */
export function generateSystemModel(system, options = {}) {
	if (!system) return null;

	const rng = mulberry32(hashString(system.id || system.name || "system"));
	const isBlackHole = system.type === "black_hole";
	const overrides = system.systemModel || {};

	const baseStarRadius = getStarClassRadius(system.starClass, system.type);
	const starRadius =
		typeof overrides.starRadius === "number"
			? overrides.starRadius
			: isBlackHole
				? baseStarRadius
				: Math.round(baseStarRadius * randRange(rng, 0.95, 1.05) * 10) / 10;

	const star = {
		bodyKey: "star",
		name: system.name || "Unknown Star",
		type: isBlackHole ? "black_hole" : "star",
		color: isBlackHole ? "#020617" : getStarColor(system),
		radius: starRadius,
		isBlackHole,
	};

	// Build close-in jump lane orbits perpendicular (90°) to each destination's 3D vector
	const allSystems = Array.isArray(options.systems) ? options.systems : [];
	const allConnections = Array.isArray(options.connections)
		? options.connections
		: [];
	const jumpLanes = [];

	if (allConnections.length > 0 && allSystems.length > 0) {
		const byId = new Map(allSystems.map((s) => [s.id, s]));
		const adjacent = allConnections
			.filter((c) => c.from === system.id || c.to === system.id)
			.map((c) => {
				const targetId = c.from === system.id ? c.to : c.from;
				return { target: byId.get(targetId), type: c.type };
			})
			.filter((item) => item.target !== undefined)
			.sort((a, b) => a.target.name.localeCompare(b.target.name));

		const baseJumpRadius = isBlackHole ? starRadius * 1.6 : starRadius * 1.42;

		adjacent.forEach(({ target, type }, jIdx) => {
			const jRng = mulberry32(
				hashString(`${system.id}:jump:${target.id}`),
			);
			// Direction vector in Three.js Y-up world space (matching dataToWorld)
			const dx = target.x - system.x;
			const dy = (target.z ?? 0) - (system.z ?? 0);
			const dz = target.y - system.y;
			const len = Math.hypot(dx, dy, dz) || 1;

			const orbitRadius = baseJumpRadius + jIdx * 0.85;
			jumpLanes.push({
				bodyKey: `jump:${target.id}`,
				targetSystemId: target.id,
				targetSystemName: target.name,
				laneType: type,
				direction: {
					x: dx / len,
					y: dy / len,
					z: dz / len,
				},
				orbitRadius,
				orbitSpeed: 0.36 + jRng() * 0.2,
				initialAngle: jRng() * Math.PI * 2,
			});
		});
	}

	const maxJumpOrbit =
		jumpLanes.length > 0
			? jumpLanes[jumpLanes.length - 1].orbitRadius
			: starRadius;

	const rawPlanets = Array.isArray(system.planets) ? system.planets : [];
	const rawBases = Array.isArray(system.bases) ? system.bases : [];

	// Pre-classify bases so independent star-orbiting stations (customs, trade ports,
	// jump-gate complexes) sit in the inner system near the jump lanes rather than
	// outside the outer planets.
	const baseHostKeys = resolveBaseHosts(system).map((h) => h.bodyKey);

	// Place star-orbiting bases in a tight inner ring right outside the jump lanes
	let innerBaseCursor = maxJumpOrbit + 3.2;
	const starBaseOrbits = new Map(); // bIdx -> orbitRadius
	let maxInnerBaseOrbit = maxJumpOrbit;
	rawBases.forEach((rawBase, bIdx) => {
		if (baseHostKeys[bIdx] !== "star") return;
		if (typeof rawBase.orbitRadius === "number") {
			starBaseOrbits.set(bIdx, rawBase.orbitRadius);
		} else {
			starBaseOrbits.set(bIdx, innerBaseCursor);
			maxInnerBaseOrbit = Math.max(maxInnerBaseOrbit, innerBaseCursor);
			innerBaseCursor += 2.4;
		}
	});

	const planets = [];

	// Track orbital cursor safely outside the star corona, jump lanes, and inner stations
	let orbitCursor = Math.max(
		isBlackHole ? starRadius + 24 : starRadius + 16,
		maxInnerBaseOrbit + 6.5,
	);

	rawPlanets.forEach((raw, pIdx) => {
		const pRng = mulberry32(
			hashString(`${system.id}:planet:${pIdx}:${raw.name || ""}`),
		);
		const biome = classifyPlanetType(raw.type);
		const cfg = BIOME_CONFIGS[biome] || BIOME_CONFIGS.barren;

		const radius =
			typeof raw.radius === "number"
				? raw.radius
				: randRange(pRng, cfg.minRadius, cfg.maxRadius);

		const typeLower = String(raw.type || "").toLowerCase();
		const hasRings =
			typeof raw.hasRings === "boolean"
				? raw.hasRings
				: typeLower.includes("ring") || pRng() < cfg.ringChance;

		const ringInnerRadius = hasRings ? radius * 1.38 : 0;
		const ringOuterRadius = hasRings ? radius * randRange(pRng, 2.05, 2.45) : 0;
		const ringColor = raw.ringColor || pick(pRng, cfg.ringColors);

		// Build moons first so we know total clearance needed for this planet's orbit
		const rawMoons = Array.isArray(raw.moons) ? raw.moons : [];
		const moons = [];
		let moonCursor = Math.max(radius * 1.75, ringOuterRadius + 1.8);

		rawMoons.forEach((rawMoon, mIdx) => {
			const mRng = mulberry32(
				hashString(`${system.id}:moon:${pIdx}:${mIdx}:${rawMoon.name || ""}`),
			);
			const moonBiome = classifyPlanetType(rawMoon.type || "Barren");
			const moonRadius =
				typeof rawMoon.radius === "number"
					? rawMoon.radius
					: Math.min(radius * 0.34, randRange(mRng, 0.42, 0.78));

			const moonOrbit =
				typeof rawMoon.orbitRadius === "number"
					? rawMoon.orbitRadius
					: moonCursor + moonRadius;

			moonCursor = moonOrbit + moonRadius + 2.2;

			moons.push({
				bodyKey: `moon:${pIdx}:${mIdx}`,
				planetIndex: pIdx,
				moonIndex: mIdx,
				parentBodyKey: `planet:${pIdx}`,
				name: rawMoon.name || `Moon ${mIdx + 1}`,
				type: rawMoon.type || "Natural Satellite",
				description: rawMoon.description || "",
				biome: moonBiome,
				radius: moonRadius,
				orbitRadius: moonOrbit,
				orbitSpeed: 0.45 + mRng() * 0.55,
				initialAngle: mRng() * Math.PI * 2,
				inclination: (mRng() * 2 - 1) * 0.14,
				color: rawMoon.color || null,
				seed: hashString(`${system.id}:moon:${pIdx}:${mIdx}:${rawMoon.name}`),
				isProcedural: false,
			});
		});

		const systemFootprint = Math.max(
			radius * 1.6,
			ringOuterRadius,
			moons.length > 0 ? moonCursor : 0,
		);

		const defaultOrbit = orbitCursor + systemFootprint + randRange(pRng, 4, 8);
		const orbitRadius =
			typeof raw.orbitRadius === "number" ? raw.orbitRadius : defaultOrbit;
		const ellipse = computeEllipseParams(orbitRadius, raw.periapsis);

		orbitCursor = Math.max(orbitCursor, ellipse.apoapsis) + systemFootprint + 10;

		planets.push({
			bodyKey: `planet:${pIdx}`,
			planetIndex: pIdx,
			name: raw.name || `Planet ${pIdx + 1}`,
			type: raw.type || "Terrestrial",
			description: raw.description || "",
			gravity: raw.gravity || null,
			population: raw.population || null,
			points_of_interest: raw.points_of_interest || [],
			biome,
			radius,
			orbitRadius,
			...ellipse,
			orbitOrientation:
				typeof raw.orbitOrientation === "number"
					? raw.orbitOrientation
					: pRng() * Math.PI * 2,
			orbitSpeed:
				typeof raw.orbitSpeed === "number"
					? raw.orbitSpeed
					: keplerSpeed(ellipse.semiMajor),
			initialAngle:
				typeof raw.initialAngle === "number"
					? raw.initialAngle
					: pRng() * Math.PI * 2,
			inclination: (pRng() * 2 - 1) * 0.035,
			axialTilt:
				typeof raw.tilt === "number"
					? raw.tilt
					: (pRng() * 2 - 1) * 0.42,
			rotationSpeed: randRange(pRng, 0.18, 0.55),
			hasRings,
			ringInnerRadius,
			ringOuterRadius,
			ringColor,
			atmosphereColor: cfg.atmosphereColor,
			roughness: cfg.roughness,
			color: raw.color || null,
			seed: hashString(`${system.id}:planet:${pIdx}:${raw.name}`),
			moons,
			isProcedural: false,
		});
	});

	// Procedural fill for sparse / empty systems (unless suppressed)
	const belts = [];
	if (Array.isArray(overrides.belts)) {
		overrides.belts.forEach((b, idx) => {
			belts.push({
				name: b.name || `Asteroid Belt ${idx + 1}`,
				radius: b.radius,
				width: b.width ?? 10,
				count: b.count ?? 420,
				color: b.color || "#94a3b8",
				speed: 0.018 / Math.max(1, b.radius / 60),
			});
		});
	}

	if (!overrides.suppressProceduralBodies) {
		if (!isBlackHole && rawPlanets.length < 3) {
			const needed = Math.max(2, 3 - rawPlanets.length) + Math.floor(rng() * 2);
			for (let i = 0; i < needed; i++) {
				const archetype =
					i === 0 && rawPlanets.length === 0
						? UNCHARTED_ARCHETYPES[3] // inner scorched planetesimal
						: pick(rng, UNCHARTED_ARCHETYPES);
				const cfg = BIOME_CONFIGS[archetype.biome];
				const radius = randRange(
					rng,
					cfg.minRadius * 0.78,
					cfg.maxRadius * 0.88,
				);
				const orbitRadius = orbitCursor + radius + randRange(rng, 6, 13);
				orbitCursor = orbitRadius + radius + 10;

				const numeral = ROMAN_NUMERALS[planets.length] || `${planets.length + 1}`;
				planets.push({
					bodyKey: `proc:${i}`,
					planetIndex: -1,
					name: `${system.name} ${numeral}`,
					type: archetype.type,
					description:
						"Uncharted minor celestial body detected by long-range stellar telemetry.",
					gravity: null,
					population: null,
					points_of_interest: [],
					biome: archetype.biome,
					radius,
					orbitRadius,
					orbitSpeed: keplerSpeed(orbitRadius),
					initialAngle: rng() * Math.PI * 2,
					inclination: (rng() * 2 - 1) * 0.055,
					axialTilt: (rng() * 2 - 1) * 0.4,
					rotationSpeed: randRange(rng, 0.2, 0.6),
					hasRings: false,
					ringInnerRadius: 0,
					ringOuterRadius: 0,
					ringColor: null,
					atmosphereColor: null,
					roughness: cfg.roughness,
					color: null,
					seed: hashString(`${system.id}:proc:${i}`),
					moons: [],
					isProcedural: true,
				});
			}
		}

		// Add procedural asteroid / debris belts only when `systemModel.belts` is not explicitly defined
		if (!Array.isArray(overrides.belts)) {
			if (isBlackHole) {
				const innerDebris = Math.max(orbitCursor + 10, 44);
				belts.push({
					name: "Gravitational Debris Ring",
					radius: innerDebris,
					width: 12,
					count: 520,
					color: "#cbd5e1",
					speed: 0.04,
				});
				belts.push({
					name: "Outer Accretion Dust",
					radius: innerDebris + 34,
					width: 18,
					count: 420,
					color: "#64748b",
					speed: 0.018,
				});
				orbitCursor = innerDebris + 52;
			} else if (rawPlanets.length <= 2 || rng() < 0.65) {
				const beltRadius = orbitCursor + 12;
				belts.push({
					name: "Outer Asteroid Belt",
					radius: beltRadius,
					width: 12,
					count: 460,
					color: "#94a3b8",
					speed: 0.016,
				});
				orbitCursor = beltRadius + 18;
			}
		}
	}

	// Build lookup map by bodyKey for planet/moon-orbiting bases
	const bodyByKey = new Map();
	for (const p of planets) {
		if (!p.isProcedural) {
			bodyByKey.set(p.bodyKey, p);
			for (const m of p.moons) {
				bodyByKey.set(m.bodyKey, m);
			}
		}
	}

	const bases = [];
	const hostCounts = new Map();

	rawBases.forEach((rawBase, bIdx) => {
		const bRng = mulberry32(
			hashString(`${system.id}:base:${bIdx}:${rawBase.name || ""}`),
		);
		const parentBodyKey = baseHostKeys[bIdx];
		const host = parentBodyKey !== "star" ? bodyByKey.get(parentBodyKey) : null;

		if (host) {
			const idxOnHost = hostCounts.get(parentBodyKey) || 0;
			hostCounts.set(parentBodyKey, idxOnHost + 1);

			const defaultLocalOrbit =
				typeof rawBase.orbitRadius === "number"
					? rawBase.orbitRadius
					: Math.max(
							host.radius * 1.7 + idxOnHost * 1.15,
							(host.ringOuterRadius || 0) + 1.4 + idxOnHost * 1.15,
						);
			const ellipse = computeEllipseParams(
				defaultLocalOrbit,
				rawBase.periapsis,
			);

			bases.push({
				bodyKey: `base:${bIdx}`,
				baseIndex: bIdx,
				name: rawBase.name || `Station ${bIdx + 1}`,
				type: rawBase.type || "Orbital Station",
				description: rawBase.description || "",
				parentBodyKey,
				parentBodyName: host.name,
				orbitRadius: ellipse.apoapsis,
				...ellipse,
				orbitOrientation:
					typeof rawBase.orbitOrientation === "number"
						? rawBase.orbitOrientation
						: bRng() * Math.PI * 2,
				orbitSpeed: 0.7 + bRng() * 0.5,
				initialAngle: bRng() * Math.PI * 2,
				inclination: (bRng() * 2 - 1) * 0.22,
			});
		} else {
			// Inner-system orbital station near the star & jump lanes (or explicit orbitRadius/periapsis)
			const defaultStarOrbit = starBaseOrbits.get(bIdx) ?? maxJumpOrbit + 4;
			const ellipse = computeEllipseParams(
				defaultStarOrbit,
				rawBase.periapsis,
			);

			bases.push({
				bodyKey: `base:${bIdx}`,
				baseIndex: bIdx,
				name: rawBase.name || `Station ${bIdx + 1}`,
				type: rawBase.type || "Orbital Station",
				description: rawBase.description || "",
				parentBodyKey: "star",
				parentBodyName: null,
				orbitRadius: ellipse.apoapsis,
				...ellipse,
				orbitOrientation:
					typeof rawBase.orbitOrientation === "number"
						? rawBase.orbitOrientation
						: bRng() * Math.PI * 2,
				orbitSpeed: keplerSpeed(ellipse.semiMajor),
				initialAngle: bRng() * Math.PI * 2,
				inclination: (bRng() * 2 - 1) * 0.04,
			});
		}
	});

	// Compute outer system extent for camera framing
	let maxExtent = starRadius + 40;
	for (const p of planets) {
		maxExtent = Math.max(maxExtent, (p.apoapsis ?? p.orbitRadius) + p.radius + 8);
	}
	for (const b of belts) {
		maxExtent = Math.max(maxExtent, b.radius + b.width);
	}
	for (const st of bases) {
		if (st.parentBodyKey === "star") {
			maxExtent = Math.max(maxExtent, (st.apoapsis ?? st.orbitRadius) + 6);
		}
	}

	return {
		systemId: system.id,
		systemName: system.name,
		star,
		jumpLanes,
		planets,
		belts,
		bases,
		maxExtent,
	};
}

function round1(n) {
	return Math.round(n * 10) / 10;
}

/**
 * Materializes the currently generated procedural layout (uncharted planets,
 * orbital radii, planet sizes, rings, base orbits, and asteroid belts) directly
 * into a serializable copy of `system` so it can be edited and saved to JSON.
 */
export function bakeSystemModel(system, options = {}) {
	const model = generateSystemModel(system, options);
	if (!model) return system;

	const rawPlanets = Array.isArray(system.planets) ? system.planets : [];
	const rawBases = Array.isArray(system.bases) ? system.bases : [];

	const bakedPlanets = model.planets.map((p) => {
		const orig = !p.isProcedural && p.planetIndex >= 0 ? rawPlanets[p.planetIndex] : null;
		const next = orig
			? { ...orig }
			: {
					name: p.name,
					type: p.type,
					description: p.description,
				};

		next.orbitRadius = round1(p.orbitRadius);
		next.radius = round1(p.radius);
		if (p.hasRings) {
			next.hasRings = true;
			if (p.ringColor) next.ringColor = p.ringColor;
		} else if (orig?.hasRings !== undefined) {
			next.hasRings = false;
		}
		if (p.color) next.color = p.color;

		return next;
	});

	const bakedBases = model.bases.map((b) => {
		const orig = rawBases[b.baseIndex] ? { ...rawBases[b.baseIndex] } : { name: b.name, type: b.type };
		if (b.parentBodyName) {
			orig.orbits = b.parentBodyName;
		} else {
			orig.orbits = "star";
			orig.orbitRadius = round1(b.orbitRadius);
		}
		return orig;
	});

	const bakedBelts = model.belts.map((belt) => ({
		name: belt.name,
		radius: round1(belt.radius),
		width: round1(belt.width),
		count: belt.count,
		color: belt.color,
	}));

	return {
		...system,
		planets: bakedPlanets,
		bases: bakedBases,
		systemModel: {
			...(system.systemModel || {}),
			starRadius: round1(model.star.radius),
			suppressProceduralBodies: true,
			belts: bakedBelts,
		},
	};
}
