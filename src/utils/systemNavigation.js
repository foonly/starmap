/**
 * Builds the 2D orrery keyboard-navigation model for a generated system:
 * - Primary axis (Left / Right): central star followed by its direct satellites
 *   (jump lanes when visible, star-orbiting bases, and planets) sorted inward -> outward
 *   by semi-major axis / orbit radius.
 * - Secondary axis (Up / Down): for each primary body, the body itself followed by its
 *   satellites (moons, orbital bases around the body, and bases orbiting its moons),
 *   sorted inward -> outward.
 */
export function buildSystemNavigation(model, { includeJumpLanes = true } = {}) {
	if (!model) {
		return { primaries: [], indexByKey: new Map() };
	}

	const basesByParent = new Map();
	for (const base of model.bases || []) {
		const parentKey = base.parentBodyKey || "star";
		if (!basesByParent.has(parentKey)) basesByParent.set(parentKey, []);
		basesByParent.get(parentKey).push(base);
	}

	const getOrbitDist = (item) => item.semiMajor ?? item.orbitRadius ?? 0;

	const starSatellites = [];

	if (includeJumpLanes) {
		for (const jData of model.jumpLanes || []) {
			starSatellites.push({
				bodyKey: jData.bodyKey,
				orbitDist: getOrbitDist(jData),
				stack: [jData.bodyKey],
			});
		}
	}

	for (const bData of basesByParent.get("star") || []) {
		starSatellites.push({
			bodyKey: bData.bodyKey,
			orbitDist: getOrbitDist(bData),
			stack: [bData.bodyKey],
		});
	}

	for (const pData of model.planets || []) {
		const planetSatItems = [];

		for (const mData of pData.moons || []) {
			planetSatItems.push({
				bodyKey: mData.bodyKey,
				orbitDist: getOrbitDist(mData),
				subBases: (basesByParent.get(mData.bodyKey) || [])
					.slice()
					.sort((a, b) => getOrbitDist(a) - getOrbitDist(b)),
			});
		}

		for (const bData of basesByParent.get(pData.bodyKey) || []) {
			planetSatItems.push({
				bodyKey: bData.bodyKey,
				orbitDist: getOrbitDist(bData),
				subBases: [],
			});
		}

		planetSatItems.sort((a, b) => a.orbitDist - b.orbitDist);

		const stack = [pData.bodyKey];
		for (const sat of planetSatItems) {
			stack.push(sat.bodyKey);
			for (const subBase of sat.subBases) {
				stack.push(subBase.bodyKey);
			}
		}

		starSatellites.push({
			bodyKey: pData.bodyKey,
			orbitDist: getOrbitDist(pData),
			stack,
		});
	}

	starSatellites.sort((a, b) => a.orbitDist - b.orbitDist);

	const primaries = [
		{ bodyKey: "star", stack: ["star"] },
		...starSatellites.map(({ bodyKey, stack }) => ({ bodyKey, stack })),
	];

	const indexByKey = new Map();
	primaries.forEach((primary, primaryIdx) => {
		primary.stack.forEach((key, subIdx) => {
			indexByKey.set(key, { primaryIdx, subIdx });
		});
	});

	return { primaries, indexByKey };
}

/**
 * Computes the next bodyKey given the current selection and arrow direction:
 * - "left": move inward along the primary axis (wraps around)
 * - "right": move outward along the primary axis (wraps around)
 * - "down": cycle forward through the current primary body's satellites (and back to host)
 * - "up": cycle backward through the current primary body's satellites (and back to host)
 */
export function getNextNavigationBodyKey(nav, currentBodyKey, direction) {
	if (!nav || nav.primaries.length === 0) return null;

	const count = nav.primaries.length;
	const loc = currentBodyKey ? nav.indexByKey.get(currentBodyKey) : null;

	if (!loc) {
		if (direction === "left") {
			return nav.primaries[count - 1].bodyKey;
		}
		return nav.primaries[0].bodyKey;
	}

	if (direction === "right") {
		return nav.primaries[(loc.primaryIdx + 1) % count].bodyKey;
	}
	if (direction === "left") {
		return nav.primaries[(loc.primaryIdx - 1 + count) % count].bodyKey;
	}

	const stack = nav.primaries[loc.primaryIdx].stack;
	if (stack.length <= 1) {
		return currentBodyKey;
	}

	if (direction === "down") {
		return stack[(loc.subIdx + 1) % stack.length];
	}
	if (direction === "up") {
		return stack[(loc.subIdx - 1 + stack.length) % stack.length];
	}

	return currentBodyKey;
}
