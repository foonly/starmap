import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
	VALID_STAR_CLASSES,
	getStarClassColor,
} from "../src/constants/stars.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const loadJson = (name) =>
	JSON.parse(readFileSync(join(__dirname, "../src/data", name), "utf8"));

const systems = loadJson("systems.json");
const connections = loadJson("connections.json");
const factions = loadJson("factions.json");

const VALID_LANE_TYPES = new Set(["class 1", "class 2", "class 3", "class 4"]);
const VALID_SYSTEM_TYPES = new Set(["star", "black_hole"]);

describe("dataset integrity", () => {
	it("has unique faction IDs and valid coordinates", () => {
		const ids = new Set();
		for (const f of factions) {
			assert.ok(f.id && typeof f.id === "string", "Faction must have string id");
			assert.ok(!ids.has(f.id), `Duplicate faction id: ${f.id}`);
			ids.add(f.id);
			assert.ok(f.name && typeof f.name === "string", `Faction ${f.id} missing name`);
			assert.equal(typeof f.x, "number", `Faction ${f.id} x must be a number`);
			assert.equal(typeof f.y, "number", `Faction ${f.id} y must be a number`);
			assert.ok(
				typeof f.z === "number" && !Number.isNaN(f.z),
				`Faction ${f.id} z must be a number`,
			);
			assert.equal(
				typeof f.fontSize,
				"number",
				`Faction ${f.id} fontSize must be a number`,
			);
		}
	});

	it("has unique system IDs, valid coordinates, and valid faction references", () => {
		const factionIds = new Set(factions.map((f) => f.id));
		const sysIds = new Set();

		for (const s of systems) {
			assert.ok(s.id && typeof s.id === "string", "System must have string id");
			assert.ok(!sysIds.has(s.id), `Duplicate system id: ${s.id}`);
			sysIds.add(s.id);

			assert.ok(s.name && typeof s.name === "string", `System ${s.id} missing name`);
			assert.ok(
				VALID_SYSTEM_TYPES.has(s.type),
				`System ${s.id} has invalid type: ${s.type}`,
			);
			assert.ok(
				VALID_STAR_CLASSES.has(s.starClass),
				`System ${s.id} has invalid starClass: ${s.starClass}`,
			);
			if (s.type === "black_hole") {
				assert.equal(
					s.starClass,
					"BH",
					`Black hole ${s.id} must have starClass 'BH'`,
				);
			} else {
				assert.notEqual(
					s.starClass,
					"BH",
					`Star ${s.id} must not have starClass 'BH'`,
				);
			}
			assert.equal(
				s.color,
				getStarClassColor(s.starClass, s.type),
				`System ${s.id} color (${s.color}) must match class ${s.starClass}`,
			);
			assert.ok(
				typeof s.x === "number" && !Number.isNaN(s.x),
				`System ${s.id} has invalid x`,
			);
			assert.ok(
				typeof s.y === "number" && !Number.isNaN(s.y),
				`System ${s.id} has invalid y`,
			);
			assert.ok(
				typeof s.z === "number" && !Number.isNaN(s.z),
				`System ${s.id} has invalid z`,
			);
			if (s.faction) {
				assert.ok(
					factionIds.has(s.faction),
					`System ${s.id} references unknown faction: ${s.faction}`,
				);
			}
		}
	});

	it("has valid, non-duplicate connections referencing existing systems", () => {
		const sysIds = new Set(systems.map((s) => s.id));
		const seenEdges = new Set();

		for (const c of connections) {
			assert.ok(
				sysIds.has(c.from),
				`Connection references unknown 'from' system: ${c.from}`,
			);
			assert.ok(
				sysIds.has(c.to),
				`Connection references unknown 'to' system: ${c.to}`,
			);
			assert.notEqual(c.from, c.to, `Self-loop connection on system: ${c.from}`);
			assert.ok(
				VALID_LANE_TYPES.has(c.type),
				`Invalid lane type '${c.type}' on ${c.from} -> ${c.to}`,
			);

			const key = [c.from, c.to].sort().join("--");
			assert.ok(!seenEdges.has(key), `Duplicate connection between ${c.from} and ${c.to}`);
			seenEdges.add(key);
		}
	});
});
