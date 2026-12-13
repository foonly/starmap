import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
	classifyPlanetType,
	generateSystemModel,
	bakeSystemModel,
	computeEllipseParams,
	solveKeplerPosition,
	resolveBaseHosts,
	formatBaseOrbitLabel,
} from "../src/utils/systemGenerator.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const systems = JSON.parse(
	readFileSync(join(__dirname, "../src/data/systems.json"), "utf8"),
);
const connections = JSON.parse(
	readFileSync(join(__dirname, "../src/data/connections.json"), "utf8"),
);

describe("classifyPlanetType", () => {
	it("maps descriptive planet types to expected biome archetypes", () => {
		assert.equal(classifyPlanetType("Gas Giant (Ringed)"), "gas_giant");
		assert.equal(classifyPlanetType("Ice Giant"), "ice_giant");
		assert.equal(classifyPlanetType("Terrestrial (Garden)"), "garden");
		assert.equal(classifyPlanetType("Terrestrial (Oceanic)"), "oceanic");
		assert.equal(classifyPlanetType("Terraformed Desert"), "desert");
		assert.equal(classifyPlanetType("Terrestrial (Scorched Basalt)"), "molten");
		assert.equal(classifyPlanetType("Super-rotation Acidic"), "acidic");
		assert.equal(classifyPlanetType("Terrestrial (Frozen Methane)"), "frozen");
		assert.equal(classifyPlanetType("Dwarf Planet"), "dwarf");
		assert.equal(classifyPlanetType("Barren"), "barren");
	});
});

describe("generateSystemModel", () => {
	it("is deterministic across repeated calls", () => {
		const sol = systems.find((s) => s.id === "sol");
		const m1 = generateSystemModel(sol);
		const m2 = generateSystemModel(sol);
		assert.deepEqual(m1, m2);
	});

	it("generates valid non-overlapping layouts for all systems in systems.json", () => {
		for (const sys of systems) {
			const model = generateSystemModel(sys);
			assert.ok(model, `Expected model for ${sys.id}`);
			assert.ok(
				Number.isFinite(model.star.radius) && model.star.radius > 0,
				`${sys.id} star radius invalid`,
			);
			assert.ok(
				Number.isFinite(model.maxExtent) && model.maxExtent > model.star.radius,
				`${sys.id} maxExtent invalid`,
			);

			let prevOrbit = model.star.radius;
			for (const p of model.planets) {
				assert.ok(
					Number.isFinite(p.orbitRadius) && p.orbitRadius > prevOrbit,
					`${sys.id} planet ${p.name} orbit (${p.orbitRadius}) overlaps previous (${prevOrbit})`,
				);
				assert.ok(
					Number.isFinite(p.radius) && p.radius > 0,
					`${sys.id} planet ${p.name} radius invalid`,
				);
				prevOrbit = p.orbitRadius;
			}
		}
	});

	it("smart-matches Sol bases to their host moons when orbits is omitted", () => {
		const sol = systems.find((s) => s.id === "sol");
		const model = generateSystemModel(sol);

		const lunaStation = model.bases.find((b) => b.name === "Luna Station");
		const phobosCmd = model.bases.find((b) => b.name === "Phobos Command");

		assert.ok(lunaStation, "Expected Luna Station in Sol");
		assert.ok(phobosCmd, "Expected Phobos Command in Sol");

		const earth = model.planets.find((p) => p.name === "Earth");
		const mars = model.planets.find((p) => p.name === "Mars");
		const luna = earth.moons.find((m) => m.name === "Luna");
		const phobos = mars.moons.find((m) => m.name === "Phobos");

		assert.equal(lunaStation.parentBodyKey, luna.bodyKey);
		assert.equal(phobosCmd.parentBodyKey, phobos.bodyKey);
	});

	it("generates procedural uncharted bodies and belts for empty systems", () => {
		const emptyStar = {
			id: "uncharted_test_star",
			name: "Uncharted Test",
			type: "star",
			color: "#ffffff",
			planets: [],
			bases: [],
		};
		const model = generateSystemModel(emptyStar);
		assert.ok(model.planets.length >= 2, "Should synthesize uncharted planets");
		assert.ok(
			model.planets.every((p) => p.isProcedural === true),
			"Synthesized bodies must be marked isProcedural",
		);
		assert.ok(model.belts.length >= 1, "Should synthesize at least one belt");

		const suppressed = generateSystemModel({
			...emptyStar,
			systemModel: { suppressProceduralBodies: true },
		});
		assert.equal(suppressed.planets.length, 0);
		assert.equal(suppressed.belts.length, 0);
	});

	it("generates debris belts for black hole systems", () => {
		const bh = systems.find((s) => s.type === "black_hole");
		assert.ok(bh, "Dataset should include a black hole");
		const model = generateSystemModel(bh);
		assert.equal(model.star.isBlackHole, true);
		assert.ok(model.belts.length >= 1, "Black hole should have debris belts");
	});

	it("honors explicit override fields on system, planets, and bases", () => {
		const custom = {
			id: "override_test",
			name: "Override Prime",
			type: "star",
			color: "#ffaa00",
			systemModel: {
				starRadius: 15,
				suppressProceduralBodies: true,
				belts: [{ name: "Main Belt", radius: 95, width: 14, count: 300 }],
			},
			planets: [
				{
					name: "Alpha",
					type: "Barren",
					orbitRadius: 48,
					radius: 3.5,
					hasRings: true,
					ringColor: "#ff00ff",
					color: "#123456",
				},
			],
			bases: [{ name: "Outpost Nine", type: "Trading Hub", orbits: "Alpha" }],
		};

		const model = generateSystemModel(custom);
		assert.equal(model.star.radius, 15);
		assert.equal(model.planets.length, 1);
		assert.equal(model.planets[0].orbitRadius, 48);
		assert.equal(model.planets[0].radius, 3.5);
		assert.equal(model.planets[0].hasRings, true);
		assert.equal(model.planets[0].ringColor, "#ff00ff");
		assert.equal(model.planets[0].color, "#123456");
		assert.equal(model.belts.length, 1);
		assert.equal(model.belts[0].radius, 95);
		assert.equal(model.bases[0].parentBodyKey, "planet:0");
	});

	it("scales default star radius by spectral class from O giants down to D white dwarfs", () => {
		const order = ["O", "B", "A", "F", "G", "K", "M", "L", "D"];
		const radii = order.map(
			(starClass) =>
				generateSystemModel({
					id: `size_test_${starClass}`,
					name: `Test ${starClass}`,
					type: "star",
					starClass,
					planets: [],
					bases: [],
				}).star.radius,
		);
		for (let i = 1; i < radii.length; i++) {
			assert.ok(
				radii[i - 1] > radii[i],
				`Expected ${order[i - 1]} (${radii[i - 1]}) > ${order[i]} (${radii[i]})`,
			);
		}
	});

	it("places jump lanes in close-in orbits inside the innermost planet with unit direction vectors", () => {
		const sol = systems.find((s) => s.id === "sol");
		const model = generateSystemModel(sol, { systems, connections });

		const expectedConns = connections.filter(
			(c) => c.from === "sol" || c.to === "sol",
		);
		assert.equal(model.jumpLanes.length, expectedConns.length);
		assert.ok(model.jumpLanes.length > 0, "Sol should have jump lanes");

		const innerPlanetOrbit = model.planets[0].orbitRadius;
		for (const j of model.jumpLanes) {
			assert.ok(
				j.orbitRadius > model.star.radius && j.orbitRadius < innerPlanetOrbit,
				`Jump lane to ${j.targetSystemName} (${j.orbitRadius}) should sit between star (${model.star.radius}) and innermost planet (${innerPlanetOrbit})`,
			);
			const len = Math.hypot(j.direction.x, j.direction.y, j.direction.z);
			assert.ok(
				Math.abs(len - 1) < 1e-6,
				`Direction vector must be normalized (got ${len})`,
			);
		}
	});

	it("places independent star-orbiting bases inside the innermost planet near the jump lanes", () => {
		const sol = systems.find((s) => s.id === "sol");
		const customSol = {
			...sol,
			bases: [
				...(sol.bases || []),
				{ name: "Sol Customs Gate", type: "Customs Station" },
			],
		};
		const model = generateSystemModel(customSol, { systems, connections });
		const customs = model.bases.find((b) => b.name === "Sol Customs Gate");
		assert.ok(customs, "Expected Sol Customs Gate");
		assert.equal(customs.parentBodyKey, "star");

		const maxJump = Math.max(...model.jumpLanes.map((j) => j.orbitRadius));
		const innerPlanet = model.planets[0].orbitRadius;
		assert.ok(
			customs.orbitRadius > maxJump && customs.orbitRadius < innerPlanet,
			`Inner station (${customs.orbitRadius}) should sit between jump lanes (${maxJump}) and innermost planet (${innerPlanet})`,
		);
	});

	it("respects explicit empty belts array and multiple custom asteroid belts", () => {
		const baseSys = {
			id: "belt_test",
			name: "Belt Test",
			type: "star",
			color: "#ffffff",
			planets: [{ name: "P1", type: "Terrestrial" }],
			bases: [],
		};

		const noBelts = generateSystemModel({
			...baseSys,
			systemModel: { belts: [] },
		});
		assert.equal(noBelts.belts.length, 0);

		const multiBelts = generateSystemModel({
			...baseSys,
			systemModel: {
				belts: [
					{ name: "Inner Belt", radius: 55, width: 8, count: 250, color: "#cbd5e1" },
					{ name: "Outer Kuiper", radius: 130, width: 20, count: 600, color: "#94a3b8" },
				],
			},
		});
		assert.equal(multiBelts.belts.length, 2);
		assert.equal(multiBelts.belts[0].radius, 55);
		assert.equal(multiBelts.belts[1].radius, 130);
	});

	it("bakeSystemModel materializes procedural planets, bases, and belts into editable system data", () => {
		const emptyStar = {
			id: "bake_test_star",
			name: "Bake Test",
			type: "star",
			color: "#ffdd88",
			x: 10,
			y: 20,
			z: 0,
			planets: [],
			bases: [{ name: "Gate Customs", type: "Customs Station" }],
		};

		const baked = bakeSystemModel(emptyStar, { systems: [emptyStar], connections: [] });
		assert.equal(baked.systemModel.suppressProceduralBodies, true);
		assert.ok(baked.planets.length >= 2, "Procedural planets should be saved into planets[]");
		assert.ok(Array.isArray(baked.systemModel.belts), "Belts should be saved into systemModel.belts");
		assert.ok(typeof baked.planets[0].orbitRadius === "number");
		assert.equal(baked.bases[0].orbits, "star");
		assert.ok(typeof baked.bases[0].orbitRadius === "number");

		// Re-generating from baked data should produce no extra procedural bodies
		const regenerated = generateSystemModel(baked, { systems: [baked], connections: [] });
		assert.equal(regenerated.planets.length, baked.planets.length);
		assert.ok(regenerated.planets.every((p) => p.isProcedural === false));
	});

	it("computes elliptical orbits using orbitRadius as apoapsis and optional clamped periapsis", () => {
		const ellipse = computeEllipseParams(90, 30);
		assert.equal(ellipse.periapsis, 30);
		assert.equal(ellipse.apoapsis, 90);
		assert.equal(ellipse.semiMajor, 60);
		assert.equal(ellipse.focusOffset, 30);
		assert.ok(Math.abs(ellipse.eccentricity - 0.5) < 1e-6);

		// Periapsis larger than orbitRadius clamps to circular
		const clamped = computeEllipseParams(50, 80);
		assert.equal(clamped.periapsis, 50);
		assert.equal(clamped.apoapsis, 50);
		assert.equal(clamped.eccentricity, 0);

		const atPeri = solveKeplerPosition(0, ellipse);
		assert.ok(Math.abs(atPeri.x - 30) < 1e-5 && Math.abs(atPeri.z) < 1e-5);

		const atApo = solveKeplerPosition(Math.PI, ellipse);
		assert.ok(Math.abs(atApo.x - -90) < 1e-5 && Math.abs(atApo.z) < 1e-5);

		// Kepler's 2nd law: displacement for equal dM is larger at periapsis than apoapsis
		const dM = 0.05;
		const nearPeri = solveKeplerPosition(dM, ellipse);
		const nearApo = solveKeplerPosition(Math.PI + dM, ellipse);
		const distPeri = Math.hypot(nearPeri.x - atPeri.x, nearPeri.z - atPeri.z);
		const distApo = Math.hypot(nearApo.x - atApo.x, nearApo.z - atApo.z);
		assert.ok(
			distPeri > distApo * 2,
			`Expected faster motion near periapsis (${distPeri}) than apoapsis (${distApo})`,
		);
	});

	it("resolves and formats base orbit hosts for moons, planets, stars, and black holes", () => {
		const sol = systems.find((s) => s.id === "sol");
		const solHosts = resolveBaseHosts(sol);
		const solLabels = solHosts.map(formatBaseOrbitLabel);

		assert.equal(solLabels[0], "Luna (Earth)");
		assert.equal(solLabels[1], "Phobos (Mars)");
		assert.equal(solLabels[2], "Sol (Star)");
		assert.equal(solLabels[3], "Sol (Star)");

		const aerith = systems.find((s) => s.id === "aerith");
		const aerithLabels = resolveBaseHosts(aerith).map(formatBaseOrbitLabel);
		const agriIdx = aerith.bases.findIndex(
			(b) => b.name === "Fenrisil Agri-Transit",
		);
		assert.equal(aerithLabels[agriIdx], "Aerith II");

		const bh = systems.find((s) => s.type === "black_hole");
		const bhHosts = resolveBaseHosts(bh);
		assert.ok(bhHosts.length > 0);
		assert.equal(formatBaseOrbitLabel(bhHosts[0]), bh.name);
	});

	it("carries and bakes optional base descriptions", () => {
		const sys = {
			id: "desc_test",
			name: "Desc Star",
			type: "star",
			color: "#ffffff",
			x: 0,
			y: 0,
			z: 0,
			planets: [{ name: "Halo", type: "Terrestrial" }],
			bases: [
				{
					name: "Halo Dock",
					type: "Orbital Port",
					orbits: "Halo",
					description: "Longer operational history.\n\nSecond paragraph.",
				},
			],
		};

		const model = generateSystemModel(sys);
		assert.equal(
			model.bases[0].description,
			"Longer operational history.\n\nSecond paragraph.",
		);

		const baked = bakeSystemModel(sys, { systems: [sys], connections: [] });
		assert.equal(
			baked.bases[0].description,
			"Longer operational history.\n\nSecond paragraph.",
		);
	});
});
