import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
	parseRouteHash,
	formatRouteHash,
	resolveRoute,
	isValidBodyKey,
	encodeBodyKeyToSegments,
	decodeBodySegments,
	hashesMatch,
} from "../src/utils/router.js";

const systems = JSON.parse(
	readFileSync(new URL("../src/data/systems.json", import.meta.url), "utf8"),
);
const connections = JSON.parse(
	readFileSync(
		new URL("../src/data/connections.json", import.meta.url),
		"utf8",
	),
);
const systemsById = new Map(systems.map((s) => [s.id, s]));

describe("parseRouteHash & formatRouteHash", () => {
	it("parses empty and root hashes as galaxy view with no selection", () => {
		for (const input of ["", "#", "#/", "  #/  "]) {
			assert.deepEqual(parseRouteHash(input), {
				viewMode: "galaxy",
				selectedSystemId: null,
				selectedBodyKey: null,
			});
		}
		assert.equal(formatRouteHash(), "#/");
		assert.equal(
			formatRouteHash({
				viewMode: "galaxy",
				selectedSystemId: null,
				selectedBodyKey: null,
			}),
			"#/",
		);
	});

	it("parses and formats a selected system route", () => {
		const route = parseRouteHash("#/system/sol");
		assert.deepEqual(route, {
			viewMode: "galaxy",
			selectedSystemId: "sol",
			selectedBodyKey: null,
		});
		assert.equal(formatRouteHash(route), "#/system/sol");
	});

	it("parses and formats a 3D system view route", () => {
		const route = parseRouteHash("#/system/sol/view");
		assert.deepEqual(route, {
			viewMode: "system",
			selectedSystemId: "sol",
			selectedBodyKey: null,
		});
		assert.equal(formatRouteHash(route), "#/system/sol/view");
	});

	it("round-trips all system view object bodyKey types", () => {
		const cases = [
			["star", "#/system/sol/view/star"],
			["planet:2", "#/system/sol/view/planet/2"],
			["moon:2:0", "#/system/sol/view/moon/2/0"],
			["base:0", "#/system/sol/view/base/0"],
			["jump:alpha_centauri", "#/system/sol/view/jump/alpha_centauri"],
			["proc:0", "#/system/sol/view/proc/0"],
		];

		for (const [bodyKey, expectedHash] of cases) {
			const formatted = formatRouteHash({
				viewMode: "system",
				selectedSystemId: "sol",
				selectedBodyKey: bodyKey,
			});
			assert.equal(formatted, expectedHash);
			assert.deepEqual(parseRouteHash(formatted), {
				viewMode: "system",
				selectedSystemId: "sol",
				selectedBodyKey: bodyKey,
			});
		}
	});

	it("accepts colon-delimited bodyKeys in URLs as a fallback", () => {
		assert.deepEqual(parseRouteHash("#/system/sol/view/planet:2"), {
			viewMode: "system",
			selectedSystemId: "sol",
			selectedBodyKey: "planet:2",
		});
		assert.deepEqual(parseRouteHash("#/system/sol/view/moon:2:0"), {
			viewMode: "system",
			selectedSystemId: "sol",
			selectedBodyKey: "moon:2:0",
		});
	});

	it("URL-encodes and decodes special characters in system and jump IDs", () => {
		const hash = formatRouteHash({
			viewMode: "system",
			selectedSystemId: "sector 7/alpha",
			selectedBodyKey: "jump:beta/2",
		});
		assert.equal(hash, "#/system/sector%207%2Falpha/view/jump/beta%2F2");
		assert.deepEqual(parseRouteHash(hash), {
			viewMode: "system",
			selectedSystemId: "sector 7/alpha",
			selectedBodyKey: "jump:beta/2",
		});
	});

	it("falls back to galaxy root on unrecognized paths", () => {
		assert.deepEqual(parseRouteHash("#/unknown/path"), {
			viewMode: "galaxy",
			selectedSystemId: null,
			selectedBodyKey: null,
		});
	});

	it("returns null selectedBodyKey on malformed body segments", () => {
		assert.deepEqual(parseRouteHash("#/system/sol/view/planet/notanumber"), {
			viewMode: "system",
			selectedSystemId: "sol",
			selectedBodyKey: null,
		});
		assert.equal(decodeBodySegments(["moon", "1"]), null);
		assert.deepEqual(encodeBodyKeyToSegments(null), []);
	});
});

describe("resolveRoute & isValidBodyKey", () => {
	it("resolves valid system, system view, and object routes against real data", () => {
		const sol = systemsById.get("sol");
		assert.ok(sol, "sol system should exist in systems.json");

		assert.equal(isValidBodyKey(sol, "star", { systems, connections }), true);
		assert.equal(
			isValidBodyKey(sol, "planet:2", { systems, connections }),
			true,
		);
		assert.equal(
			isValidBodyKey(sol, "moon:2:0", { systems, connections }),
			true,
		);
		assert.equal(
			isValidBodyKey(sol, "planet:999", { systems, connections }),
			false,
		);

		assert.deepEqual(
			resolveRoute(parseRouteHash("#/system/sol/view/moon/2/0"), {
				systemsById,
				systems,
				connections,
			}),
			{
				viewMode: "system",
				selectedSystemId: "sol",
				selectedBodyKey: "moon:2:0",
			},
		);
	});

	it("falls back to galaxy view when system does not exist", () => {
		assert.deepEqual(
			resolveRoute(parseRouteHash("#/system/does_not_exist/view/star"), {
				systemsById,
				systems,
				connections,
			}),
			{
				viewMode: "galaxy",
				selectedSystemId: null,
				selectedBodyKey: null,
			},
		);
	});

	it("falls back to system view without selection when bodyKey is invalid", () => {
		assert.deepEqual(
			resolveRoute(parseRouteHash("#/system/sol/view/planet/999"), {
				systemsById,
				systems,
				connections,
			}),
			{
				viewMode: "system",
				selectedSystemId: "sol",
				selectedBodyKey: null,
			},
		);
	});
});

describe("hashesMatch", () => {
	it("treats empty, #, and #/ as equivalent and ignores trailing slashes", () => {
		assert.equal(hashesMatch("", "#/"), true);
		assert.equal(hashesMatch("#", "#/"), true);
		assert.equal(hashesMatch("#/system/sol/", "#/system/sol"), true);
		assert.equal(hashesMatch("#/system/sol", "#/system/sol/view"), false);
	});
});
