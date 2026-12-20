import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	findShortestPath,
	filterSystems,
	calculateDistanceLY,
	calculateRouteStats,
	validateLaneClass,
	LIGHT_YEARS_PER_UNIT,
} from "../src/utils/pathfinding.js";

const mockSystems = [
	{
		id: "a",
		name: "Alpha",
		x: 0,
		y: 0,
		faction: "alliance",
		description: "Home system",
		planets: [{ name: "Prime", description: "Lush world" }],
		bases: [
			{
				name: "Alpha Dock",
				type: "Shipyard",
				description: "Deep-space drydock and refueling hub",
			},
		],
	},
	{
		id: "b",
		name: "Beta",
		x: 10,
		y: 0,
		faction: "federation",
		description: "Border outpost",
		planets: [{ name: "Dust" }], // intentionally missing description
		bases: [{ name: "Relay" }], // intentionally missing type
	},
	{
		id: "c",
		name: "Gamma",
		x: 20,
		y: 0,
		faction: "",
		description: "Independent trade hub",
		planets: [],
		bases: [],
	},
	{
		id: "d",
		name: "Delta",
		x: 10,
		y: 100,
		faction: "alliance",
		description: "Distant detour",
		planets: [],
		bases: [],
	},
	{
		id: "isolated",
		name: "Isolated",
		x: 500,
		y: 500,
		faction: "",
		description: "No lanes",
		planets: [],
		bases: [],
	},
];

const byId = new Map(mockSystems.map((s) => [s.id, s]));

const mockConnections = [
	{ from: "a", to: "b", type: "class 2" },
	{ from: "b", to: "c", type: "class 1" },
	{ from: "a", to: "d", type: "class 1" },
	{ from: "d", to: "c", type: "class 1" },
	{ from: "a", to: "isolated", type: "invalid" },
];

describe("findShortestPath", () => {
	it("returns null for missing or unknown endpoints", () => {
		assert.equal(findShortestPath(byId, mockConnections, null, "c", 4), null);
		assert.equal(findShortestPath(byId, mockConnections, "a", null, 4), null);
		assert.equal(
			findShortestPath(byId, mockConnections, "unknown", "c", 4),
			null,
		);
	});

	it("returns single-element path when start equals end", () => {
		assert.deepEqual(findShortestPath(byId, mockConnections, "a", "a", 4), [
			"a",
		]);
	});

	it("picks the shorter Euclidean route when jump core allows it", () => {
		assert.deepEqual(findShortestPath(byId, mockConnections, "a", "c", 2), [
			"a",
			"b",
			"c",
		]);
	});

	it("detours around lanes exceeding jumpCoreLevel", () => {
		assert.deepEqual(findShortestPath(byId, mockConnections, "a", "c", 1), [
			"a",
			"d",
			"c",
		]);
	});

	it("traverses connections bidirectionally", () => {
		assert.deepEqual(findShortestPath(byId, mockConnections, "c", "a", 2), [
			"c",
			"b",
			"a",
		]);
	});

	it("ignores malformed lane types instead of treating NaN as passable", () => {
		assert.equal(
			findShortestPath(byId, mockConnections, "a", "isolated", 4),
			null,
		);
	});

	it("incorporates 3D Z elevation into Euclidean shortest-path weights", () => {
		const systems3d = new Map([
			["start", { id: "start", x: 0, y: 0, z: 0 }],
			["high", { id: "high", x: 10, y: 0, z: 100 }],
			["flat", { id: "flat", x: 10, y: 15, z: 0 }],
			["end", { id: "end", x: 20, y: 0, z: 0 }],
		]);
		const conns3d = [
			{ from: "start", to: "high", type: "class 1" },
			{ from: "high", to: "end", type: "class 1" },
			{ from: "start", to: "flat", type: "class 1" },
			{ from: "flat", to: "end", type: "class 1" },
		];
		// In 2D, "high" would be shorter (20 vs ~36), but in 3D "high" is ~201 vs ~36
		assert.deepEqual(findShortestPath(systems3d, conns3d, "start", "end", 4), [
			"start",
			"flat",
			"end",
		]);
	});
});

describe("filterSystems", () => {
	it("filters by faction ID", () => {
		const res = filterSystems(mockSystems, { factionId: "alliance" });
		assert.deepEqual(
			res.map((s) => s.id),
			["a", "d"],
		);
	});

	it("filters independent systems", () => {
		const res = filterSystems(mockSystems, { factionId: "independent" });
		assert.deepEqual(
			res.map((s) => s.id),
			["c", "isolated"],
		);
	});

	it("matches system name, description, planets, and bases case-insensitively", () => {
		assert.deepEqual(
			filterSystems(mockSystems, { searchQuery: "lush" }).map((s) => s.id),
			["a"],
		);
		assert.deepEqual(
			filterSystems(mockSystems, { searchQuery: "SHIPYARD" }).map((s) => s.id),
			["a"],
		);
		assert.deepEqual(
			filterSystems(mockSystems, { searchQuery: "drydock" }).map((s) => s.id),
			["a"],
		);
		assert.deepEqual(
			filterSystems(mockSystems, { searchQuery: "outpost" }).map((s) => s.id),
			["b"],
		);
	});

	it("handles missing optional planet/base fields without throwing", () => {
		const res = filterSystems(mockSystems, { searchQuery: "dust" });
		assert.deepEqual(
			res.map((s) => s.id),
			["b"],
		);
	});
});

describe("calculateDistanceLY", () => {
	it("converts 3D coordinate distance to light years using LIGHT_YEARS_PER_UNIT", () => {
		const ly = calculateDistanceLY(
			{ x: 0, y: 0, z: 0 },
			{ x: 30, y: 40, z: 0 },
		);
		assert.equal(ly, 50 * LIGHT_YEARS_PER_UNIT);
	});
});

describe("calculateRouteStats", () => {
	it("returns null for empty or single-system routes", () => {
		assert.equal(calculateRouteStats(null), null);
		assert.equal(calculateRouteStats([]), null);
		assert.equal(calculateRouteStats([{ id: "a", x: 0, y: 0, z: 0 }]), null);
	});

	it("computes jumps, travel distance, direct distance, and black-hole hazards", () => {
		const steps = [
			{ id: "a", type: "star", x: 0, y: 0, z: 0 },
			{ id: "b", type: "black_hole", x: 30, y: 40, z: 0 }, // 5 ly from a
			{ id: "c", type: "star", x: 60, y: 0, z: 0 }, // 5 ly from b, 6 ly direct from a
		];
		const stats = calculateRouteStats(steps);
		assert.equal(stats.jumps, 2);
		assert.equal(stats.distanceLy, 100 * LIGHT_YEARS_PER_UNIT);
		assert.equal(stats.directDistanceLy, 60 * LIGHT_YEARS_PER_UNIT);
		assert.equal(stats.hazards, 1);
	});

	it("incorporates 3D Z coordinates into direct and travel distances", () => {
		const steps = [
			{ id: "a", type: "star", x: 0, y: 0, z: 0 },
			{ id: "b", type: "star", x: 0, y: 0, z: 30 },
			{ id: "c", type: "star", x: 40, y: 0, z: 30 },
		];
		const stats = calculateRouteStats(steps);
		assert.equal(stats.jumps, 2);
		assert.equal(stats.distanceLy, 70 * LIGHT_YEARS_PER_UNIT);
		assert.equal(stats.directDistanceLy, 50 * LIGHT_YEARS_PER_UNIT);
		assert.equal(stats.hazards, 0);
	});
});

describe("validateLaneClass", () => {
	const starA = { id: "a", type: "star", x: 0, y: 0, z: 0 };
	const starNear = { id: "near", type: "star", x: 50, y: 0, z: 0 }; // 5 ly
	const starMid = { id: "mid", type: "star", x: 85, y: 0, z: 0 }; // 8.5 ly
	const starFar = { id: "far", type: "star", x: 120, y: 0, z: 0 }; // 12 ly
	const bh1 = { id: "bh1", type: "black_hole", x: 50, y: 0, z: 0 };
	const bh2 = { id: "bh2", type: "black_hole", x: 150, y: 0, z: 0 };

	it("flags star-to-star lanes under 7 ly that are not class 1", () => {
		assert.equal(validateLaneClass(starA, starNear, "class 1"), null);
		const warn = validateLaneClass(starA, starNear, "class 2");
		assert.equal(warn?.expected, "class 1");
	});

	it("flags star-to-star lanes over 10 ly that are not class 2", () => {
		assert.equal(validateLaneClass(starA, starFar, "class 2"), null);
		const warn = validateLaneClass(starA, starFar, "class 1");
		assert.equal(warn?.expected, "class 2");
	});

	it("allows both class 1 and class 2 between 7 and 10 ly", () => {
		assert.equal(validateLaneClass(starA, starMid, "class 1"), null);
		assert.equal(validateLaneClass(starA, starMid, "class 2"), null);
	});

	it("requires class 3 for lanes to a black hole and class 4 between black holes", () => {
		assert.equal(validateLaneClass(starA, bh1, "class 3"), null);
		assert.equal(validateLaneClass(starA, bh1, "class 1")?.expected, "class 3");
		assert.equal(validateLaneClass(bh1, bh2, "class 4"), null);
		assert.equal(validateLaneClass(bh1, bh2, "class 3")?.expected, "class 4");
	});
});
