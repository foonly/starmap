import { generateSystemModel } from "./systemGenerator.js";

function safeDecode(segment) {
	try {
		return decodeURIComponent(segment);
	} catch {
		return segment;
	}
}

/**
 * Converts an internal system bodyKey (e.g. "planet:2", "moon:2:0", "star",
 * "base:0", "jump:alpha_centauri", "proc:0") into clean URL path segments.
 */
export function encodeBodyKeyToSegments(bodyKey) {
	if (!bodyKey || typeof bodyKey !== "string") return [];
	if (bodyKey === "star") return ["star"];

	const singleIndexMatch = /^(planet|base|proc):(\d+)$/.exec(bodyKey);
	if (singleIndexMatch) {
		return [singleIndexMatch[1], singleIndexMatch[2]];
	}

	const moonMatch = /^moon:(\d+):(\d+)$/.exec(bodyKey);
	if (moonMatch) {
		return ["moon", moonMatch[1], moonMatch[2]];
	}

	const jumpMatch = /^jump:(.+)$/.exec(bodyKey);
	if (jumpMatch) {
		return ["jump", encodeURIComponent(jumpMatch[1])];
	}

	return [encodeURIComponent(bodyKey)];
}

/**
 * Converts URL path segments following `/system/:id/view/` back into a bodyKey.
 * Accepts both slash-delimited segments (e.g. `["planet", "2"]`) and raw
 * colon-delimited keys (e.g. `["planet:2"]`).
 */
export function decodeBodySegments(segments) {
	if (!Array.isArray(segments) || segments.length === 0) return null;

	const [first, second, third] = segments;

	if (segments.length === 1) {
		if (first === "star") return "star";
		if (
			/^(planet|base|proc):\d+$/.test(first) ||
			/^moon:\d+:\d+$/.test(first) ||
			/^jump:.+$/.test(first)
		) {
			return first;
		}
		return null;
	}

	if (segments.length === 2) {
		if (
			(first === "planet" || first === "base" || first === "proc") &&
			/^\d+$/.test(second)
		) {
			return `${first}:${second}`;
		}
		if (first === "jump" && second) {
			return `jump:${second}`;
		}
		return null;
	}

	if (segments.length === 3) {
		if (first === "moon" && /^\d+$/.test(second) && /^\d+$/.test(third)) {
			return `moon:${second}:${third}`;
		}
		return null;
	}

	return null;
}

/**
 * Parses a URL hash (e.g. "#/system/sol/view/planet/2") into route state.
 */
export function parseRouteHash(hash) {
	const raw = typeof hash === "string" ? hash.trim() : "";
	const withoutHash = raw.startsWith("#") ? raw.slice(1) : raw;
	const segments = withoutHash
		.split("/")
		.filter((seg) => seg.length > 0)
		.map(safeDecode);

	if (segments.length === 0) {
		return {
			viewMode: "galaxy",
			selectedSystemId: null,
			selectedBodyKey: null,
		};
	}

	if (segments[0] === "system" && segments[1]) {
		const selectedSystemId = segments[1];
		if (segments.length === 2) {
			return {
				viewMode: "galaxy",
				selectedSystemId,
				selectedBodyKey: null,
			};
		}
		if (segments[2] === "view") {
			const bodySegments = segments.slice(3);
			const selectedBodyKey =
				bodySegments.length > 0 ? decodeBodySegments(bodySegments) : null;
			return {
				viewMode: "system",
				selectedSystemId,
				selectedBodyKey,
			};
		}
	}

	return {
		viewMode: "galaxy",
		selectedSystemId: null,
		selectedBodyKey: null,
	};
}

/**
 * Formats application view state into a canonical hash route string.
 */
export function formatRouteHash({
	viewMode = "galaxy",
	selectedSystemId = null,
	selectedBodyKey = null,
} = {}) {
	if (!selectedSystemId) {
		return "#/";
	}

	const encodedSystemId = encodeURIComponent(selectedSystemId);
	if (viewMode !== "system") {
		return `#/system/${encodedSystemId}`;
	}

	if (!selectedBodyKey) {
		return `#/system/${encodedSystemId}/view`;
	}

	const bodySegments = encodeBodyKeyToSegments(selectedBodyKey);
	if (bodySegments.length === 0) {
		return `#/system/${encodedSystemId}/view`;
	}

	return `#/system/${encodedSystemId}/view/${bodySegments.join("/")}`;
}

/**
 * Checks whether a bodyKey exists within the generated 3D model for a system.
 */
export function isValidBodyKey(
	system,
	bodyKey,
	{ systems = [], connections = [] } = {},
) {
	if (!system || !bodyKey) return false;
	if (bodyKey === "star") return true;

	const model = generateSystemModel(system, { systems, connections });
	if (!model) return false;

	for (const planet of model.planets || []) {
		if (planet.bodyKey === bodyKey) return true;
		for (const moon of planet.moons || []) {
			if (moon.bodyKey === bodyKey) return true;
		}
	}

	for (const base of model.bases || []) {
		if (base.bodyKey === bodyKey) return true;
	}

	for (const lane of model.jumpLanes || []) {
		if (lane.bodyKey === bodyKey) return true;
	}

	return false;
}

/**
 * Validates parsed route state against the current dataset, falling back
 * gracefully when a referenced system or body does not exist.
 */
export function resolveRoute(
	route,
	{ systemsById, systems = [], connections = [] } = {},
) {
	const systemId = route?.selectedSystemId || null;
	if (!systemId) {
		return {
			viewMode: "galaxy",
			selectedSystemId: null,
			selectedBodyKey: null,
		};
	}

	const lookup =
		systemsById instanceof Map
			? systemsById
			: new Map(systems.map((s) => [s.id, s]));
	const system = lookup.get(systemId);
	if (!system) {
		return {
			viewMode: "galaxy",
			selectedSystemId: null,
			selectedBodyKey: null,
		};
	}

	if (route.viewMode !== "system") {
		return {
			viewMode: "galaxy",
			selectedSystemId: system.id,
			selectedBodyKey: null,
		};
	}

	const bodyKey = route.selectedBodyKey || null;
	if (
		bodyKey &&
		isValidBodyKey(system, bodyKey, { systems, connections })
	) {
		return {
			viewMode: "system",
			selectedSystemId: system.id,
			selectedBodyKey: bodyKey,
		};
	}

	return {
		viewMode: "system",
		selectedSystemId: system.id,
		selectedBodyKey: null,
	};
}

/**
 * Normalizes hash strings for equality comparison, treating "", "#", and "#/"
 * as the same root route and ignoring trailing slashes.
 */
export function normalizeHashForCompare(hash) {
	const raw = typeof hash === "string" ? hash.trim() : "";
	if (!raw || raw === "#" || raw === "#/") return "#/";
	const withHash = raw.startsWith("#") ? raw : `#${raw}`;
	return withHash.replace(/\/+$/, "") || "#/";
}

export function hashesMatch(a, b) {
	return normalizeHashForCompare(a) === normalizeHashForCompare(b);
}
