// Calibration: 10 coordinate units = 1 light year (Ethife Prime <-> Tangra ≈ 4.8 ly)
export const LIGHT_YEARS_PER_UNIT = 0.1;

/**
 * 3D Euclidean distance in raw map coordinate units.
 */
export function calculateDistanceUnits(a, b) {
	return Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
}

/**
 * 3D Euclidean distance in light years.
 */
export function calculateDistanceLY(a, b) {
	return calculateDistanceUnits(a, b) * LIGHT_YEARS_PER_UNIT;
}

/**
 * Computes summary statistics for a solved route (ordered list of system objects):
 * jump count, total hyperlane travel distance, direct straight-line distance between
 * origin and destination, and black-hole hazard count.
 */
export function calculateRouteStats(routeSteps) {
	if (!routeSteps || routeSteps.length < 2) return null;
	let distanceLy = 0;
	for (let i = 0; i < routeSteps.length - 1; i++) {
		distanceLy += calculateDistanceLY(routeSteps[i], routeSteps[i + 1]);
	}
	const directDistanceLy = calculateDistanceLY(
		routeSteps[0],
		routeSteps[routeSteps.length - 1],
	);
	return {
		jumps: routeSteps.length - 1,
		distanceLy,
		directDistanceLy,
		hazards: routeSteps.filter((s) => s.type === "black_hole").length,
	};
}

/**
 * Validates a hyperlane's class against distance and black-hole rules:
 * - Black hole <-> Black hole: class 4
 * - Star <-> Black hole: class 3
 * - Star <-> Star under 7 ly: class 1
 * - Star <-> Star over 10 ly: class 2
 * - Star <-> Star between 7 and 10 ly: class 1 or class 2 both valid
 *
 * Returns null if valid, or { expected, reason, distanceLy } if misclassified.
 */
export function validateLaneClass(fromSys, toSys, currentType) {
	if (!fromSys || !toSys) return null;
	const distanceLy = calculateDistanceLY(fromSys, toSys);
	const bhCount =
		(fromSys.type === "black_hole" ? 1 : 0) +
		(toSys.type === "black_hole" ? 1 : 0);

	if (bhCount === 2) {
		return currentType === "class 4"
			? null
			: { expected: "class 4", reason: "Black hole corridor", distanceLy };
	}

	if (bhCount === 1) {
		return currentType === "class 3"
			? null
			: { expected: "class 3", reason: "Black hole approach", distanceLy };
	}

	if (distanceLy < 7 && currentType !== "class 1") {
		return { expected: "class 1", reason: "Under 7 ly", distanceLy };
	}

	if (distanceLy > 10 && currentType !== "class 2") {
		return { expected: "class 2", reason: "Over 10 ly", distanceLy };
	}

	return null;
}

/**
 * Filters star systems by faction alignment and free-text search query.
 */
export function filterSystems(systems, { factionId = "", searchQuery = "" } = {}) {
	const q = searchQuery.trim().toLowerCase();

	return systems.filter((sys) => {
		if (factionId === "independent") {
			if (sys.faction && sys.faction !== "") return false;
		} else if (factionId && sys.faction !== factionId) {
			return false;
		}

		if (q) {
			const matchName = sys.name?.toLowerCase().includes(q);
			const matchDesc = sys.description?.toLowerCase().includes(q);
			const matchPlanets = sys.planets?.some(
				(p) =>
					p.name?.toLowerCase().includes(q) ||
					p.description?.toLowerCase().includes(q),
			);
			const matchBases = sys.bases?.some(
				(b) =>
					b.name?.toLowerCase().includes(q) ||
					b.type?.toLowerCase().includes(q) ||
					b.description?.toLowerCase().includes(q),
			);
			return Boolean(matchName || matchDesc || matchPlanets || matchBases);
		}

		return true;
	});
}

/**
 * Computes the shortest Euclidean path between two systems using Dijkstra's algorithm,
 * restricted to the provided active connections and maximum jump core level.
 */
export function findShortestPath(
	systemsById,
	connections,
	startId,
	endId,
	jumpCoreLevel = 4,
) {
	if (!startId || !endId) return null;
	if (!systemsById.has(startId) || !systemsById.has(endId)) return null;
	if (startId === endId) return [startId];

	// Build adjacency list utilizing only active hyperlanes within jumpCoreLevel
	const adj = new Map();
	for (const id of systemsById.keys()) {
		adj.set(id, []);
	}

	for (const conn of connections) {
		const laneLevel = parseInt(conn.type?.split(" ")[1], 10);
		if (Number.isNaN(laneLevel) || laneLevel > jumpCoreLevel) continue;

		const fromSys = systemsById.get(conn.from);
		const toSys = systemsById.get(conn.to);

		if (fromSys && toSys) {
			const weight = calculateDistanceUnits(fromSys, toSys);
			adj.get(conn.from).push({ node: conn.to, weight });
			adj.get(conn.to).push({ node: conn.from, weight });
		}
	}

	const distances = new Map();
	const previous = new Map();
	for (const id of systemsById.keys()) {
		distances.set(id, Infinity);
		previous.set(id, null);
	}

	distances.set(startId, 0);
	const queue = [{ id: startId, dist: 0 }];

	while (queue.length > 0) {
		let minIdx = 0;
		for (let i = 1; i < queue.length; i++) {
			if (queue[i].dist < queue[minIdx].dist) minIdx = i;
		}
		const { id: u, dist } = queue.splice(minIdx, 1)[0];

		if (dist > distances.get(u)) continue;
		if (u === endId) break;

		const neighbors = adj.get(u) || [];
		for (const edge of neighbors) {
			const v = edge.node;
			const alt = dist + edge.weight;
			if (alt < distances.get(v)) {
				distances.set(v, alt);
				previous.set(v, u);
				queue.push({ id: v, dist: alt });
			}
		}
	}

	if (distances.get(endId) === Infinity) return null;

	const path = [];
	let curr = endId;
	while (curr !== null) {
		path.push(curr);
		curr = previous.get(curr);
	}
	return path.reverse();
}
