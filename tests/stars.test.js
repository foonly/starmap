import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
	STAR_CLASSES,
	GALAXY_STAR_MIN_SCALE,
	GALAXY_STAR_MAX_SCALE,
	getStarColor,
	getGalaxyStarScale,
} from "../src/constants/stars.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const systems = JSON.parse(
	readFileSync(join(__dirname, "../src/data/systems.json"), "utf8"),
);

describe("getStarColor", () => {
	it("derives star and black hole colors from spectral classification", () => {
		assert.equal(
			getStarColor({ type: "star", starClass: "O" }),
			STAR_CLASSES.O.color,
		);
		assert.equal(
			getStarColor({ type: "star", starClass: "M" }),
			STAR_CLASSES.M.color,
		);
		assert.equal(
			getStarColor({ type: "black_hole", starClass: "BH" }),
			STAR_CLASSES.BH.color,
		);
		assert.equal(getStarColor({ type: "star" }), STAR_CLASSES.G.color);
		assert.equal(getStarColor(null), STAR_CLASSES.G.color);
	});
});

describe("getGalaxyStarScale", () => {
	it("returns 1 for default Class G stars and default black holes", () => {
		assert.equal(getGalaxyStarScale({ type: "star", starClass: "G" }), 1);
		assert.equal(
			getGalaxyStarScale({ type: "black_hole", starClass: "BH" }),
			1,
		);
		assert.equal(getGalaxyStarScale(null), 1);
	});

	it("scales monotonically from Class O giants down to Class D white dwarfs", () => {
		const order = ["O", "B", "A", "F", "G", "K", "M", "L", "D"];
		const scales = order.map((starClass) =>
			getGalaxyStarScale({ type: "star", starClass }),
		);

		for (let i = 1; i < scales.length; i++) {
			assert.ok(
				scales[i - 1] > scales[i],
				`Expected ${order[i - 1]} (${scales[i - 1]}) > ${order[i]} (${scales[i]})`,
			);
		}
		assert.ok(scales[0] > 1.4 && scales[0] <= GALAXY_STAR_MAX_SCALE);
		assert.ok(scales[scales.length - 1] < 0.6 && scales[scales.length - 1] >= GALAXY_STAR_MIN_SCALE);
	});

	it("honors explicit systemModel.starRadius overrides and clamps extreme values", () => {
		const largerG = getGalaxyStarScale({
			type: "star",
			starClass: "G",
			systemModel: { starRadius: STAR_CLASSES.O.radius },
		});
		const defaultO = getGalaxyStarScale({ type: "star", starClass: "O" });
		assert.equal(largerG, defaultO);

		const customBH = getGalaxyStarScale({
			type: "black_hole",
			starClass: "BH",
			systemModel: { starRadius: STAR_CLASSES.BH.radius * 1.5 },
		});
		assert.ok(customBH > 1);

		assert.equal(
			getGalaxyStarScale({
				type: "star",
				starClass: "G",
				systemModel: { starRadius: 0.1 },
			}),
			GALAXY_STAR_MIN_SCALE,
		);
		assert.equal(
			getGalaxyStarScale({
				type: "star",
				starClass: "G",
				systemModel: { starRadius: 500 },
			}),
			GALAXY_STAR_MAX_SCALE,
		);
	});

	it("produces valid bounded scales for every system in systems.json", () => {
		for (const sys of systems) {
			const scale = getGalaxyStarScale(sys);
			assert.ok(
				Number.isFinite(scale) &&
					scale >= GALAXY_STAR_MIN_SCALE &&
					scale <= GALAXY_STAR_MAX_SCALE,
				`Invalid galaxy scale (${scale}) for ${sys.id}`,
			);
		}
	});
});
