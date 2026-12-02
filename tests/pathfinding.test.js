import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findShortestPath, filterSystems } from "../src/utils/pathfinding.js";

const mockSystems = [
	{
		id: "a",
		name: "Alpha",
		x: 0,
		y: 0,
		faction: "alliance",
		description: "Home system",
		planets: [{ name: "Prime", description: "Lush world" }],
		bases: [{ name: "Alpha Dock", type: "Shipyard" }],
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
