import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
	buildSystemNavigation,
	getNextNavigationBodyKey,
} from "../src/utils/systemNavigation.js";

const mockModel = {
	star: { bodyKey: "star", name: "Sol" },
	jumpLanes: [
		{ bodyKey: "jump:alpha", orbitRadius: 12 },
		{ bodyKey: "jump:beta", orbitRadius: 10 },
	],
	planets: [
		{
			bodyKey: "planet:1",
			semiMajor: 65,
			orbitRadius: 70,
			moons: [
				{ bodyKey: "moon:1:1", orbitRadius: 9 },
				{ bodyKey: "moon:1:0", orbitRadius: 5 },
			],
		},
		{
			bodyKey: "planet:0",
			semiMajor: 32,
			orbitRadius: 32,
			moons: [],
		},
	],
	bases: [
		{ bodyKey: "base:0", parentBodyKey: "star", orbitRadius: 20 },
		{ bodyKey: "base:1", parentBodyKey: "planet:1", orbitRadius: 7 },
		{ bodyKey: "base:2", parentBodyKey: "moon:1:0", orbitRadius: 2.2 },
	],
};

describe("systemNavigation", () => {
	it("orders primary bodies inward-to-outward and nests satellites under each host", () => {
		const nav = buildSystemNavigation(mockModel, { includeJumpLanes: true });
		assert.deepEqual(
			nav.primaries.map((p) => p.bodyKey),
			["star", "jump:beta", "jump:alpha", "base:0", "planet:0", "planet:1"],
		);

		const planet1 = nav.primaries.find((p) => p.bodyKey === "planet:1");
		assert.deepEqual(planet1.stack, [
			"planet:1",
			"moon:1:0",
			"base:2",
			"base:1",
			"moon:1:1",
		]);
	});

	it("omits jump lanes when includeJumpLanes is false", () => {
		const nav = buildSystemNavigation(mockModel, { includeJumpLanes: false });
		assert.deepEqual(
			nav.primaries.map((p) => p.bodyKey),
			["star", "base:0", "planet:0", "planet:1"],
		);
	});

	it("moves inward/outward with left/right and cycles satellites with up/down", () => {
		const nav = buildSystemNavigation(mockModel, { includeJumpLanes: false });

		// From no selection
		assert.equal(getNextNavigationBodyKey(nav, null, "right"), "star");
		assert.equal(getNextNavigationBodyKey(nav, null, "left"), "planet:1");

		// Left / Right along primary axis with wrapping
		assert.equal(getNextNavigationBodyKey(nav, "star", "right"), "base:0");
		assert.equal(getNextNavigationBodyKey(nav, "planet:1", "right"), "star");
		assert.equal(getNextNavigationBodyKey(nav, "star", "left"), "planet:1");

		// Up / Down on a body with no satellites stays put
		assert.equal(getNextNavigationBodyKey(nav, "planet:0", "down"), "planet:0");
		assert.equal(getNextNavigationBodyKey(nav, "planet:0", "up"), "planet:0");

		// Up / Down cycles through planet:1's satellites and back to planet:1
		assert.equal(getNextNavigationBodyKey(nav, "planet:1", "down"), "moon:1:0");
		assert.equal(getNextNavigationBodyKey(nav, "moon:1:0", "down"), "base:2");
		assert.equal(getNextNavigationBodyKey(nav, "base:2", "down"), "base:1");
		assert.equal(getNextNavigationBodyKey(nav, "base:1", "down"), "moon:1:1");
		assert.equal(getNextNavigationBodyKey(nav, "moon:1:1", "down"), "planet:1");
		assert.equal(getNextNavigationBodyKey(nav, "planet:1", "up"), "moon:1:1");

		// Left / Right from a satellite jumps to adjacent primary bodies
		assert.equal(getNextNavigationBodyKey(nav, "moon:1:0", "left"), "planet:0");
		assert.equal(getNextNavigationBodyKey(nav, "moon:1:0", "right"), "star");
	});
});
