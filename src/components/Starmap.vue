<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
	CSS2DRenderer,
	CSS2DObject,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Minimize2, ZoomIn, ZoomOut, Compass } from "lucide-vue-next";
import { getLaneColor } from "../constants/lanes.js";
import { getGalaxyStarScale, getStarColor } from "../constants/stars.js";
import {
	GALAXY_CENTER,
	DEFAULT_CAMERA_POS,
	dataToWorld,
	worldToData,
	createGlowTexture,
	createHaloMesh,
	createStarTexture,
	createGalacticGrid,
	createIndicatorRing,
	disposeObject3D,
} from "../utils/starmap3d.js";

const props = defineProps({
	systems: {
		type: Array,
		required: true,
	},
	filteredSystems: {
		type: Array,
		required: true,
	},
	connections: {
		type: Array,
		required: true,
	},
	factions: {
		type: Array,
		required: true,
	},
	selectedSystemId: {
		type: String,
		default: null,
	},
	hoveredSystemId: {
		type: String,
		default: null,
	},
	shortestPath: {
		type: Array,
		default: null,
	},
	originId: {
		type: String,
		default: null,
	},
	destinationId: {
		type: String,
		default: null,
	},
	isEditMode: {
		type: Boolean,
		default: false,
	},
	theme: {
		type: String,
		default: "dark",
	},
});

const emit = defineEmits(["select-system", "hover-system", "update-system"]);

const containerRef = ref(null);
const isShiftDragging = ref(false);

// Precomputed O(1) lookup structures
const systemsById = computed(
	() => new Map(props.systems.map((s) => [s.id, s])),
);
const filteredSystemIds = computed(
	() => new Set(props.filteredSystems.map((s) => s.id)),
);
const routeEdgeKeys = computed(() => {
	const keys = new Set();
	const path = props.shortestPath;
	if (!path || path.length < 2) return keys;
	for (let i = 0; i < path.length - 1; i++) {
		const u = path[i];
		const v = path[i + 1];
		keys.add(u < v ? `${u}--${v}` : `${v}--${u}`);
	}
	return keys;
});

// Three.js core instances
let scene = null;
let camera = null;
let renderer = null;
let labelRenderer = null;
let controls = null;
let resizeObserver = null;
let animationFrameId = null;

// Shared resources (disposed once on unmount)
let glowTexture = null;
let starTexture = null;
let starGeo = null;
let blackHoleGeo = null;
let hitGeo = null;
let anchorGeo = null;
let accretionGeo = null;
let pulseGeo = null;
let haloGeo = null;
const sharedResources = new Set();

// Scene layer groups
let gridGroup = null;
let systemsGroup = null;
let lanesGroup = null;
let routeGroup = null;
let factionsGroup = null;
let indicatorsGroup = null;

// Tracked dynamic objects
const STAR_BASE_RADIUS = 2.8;
const BH_BASE_RADIUS = 6.5;
const STAR_BASE_HALO = 16;
const BH_BASE_HALO = 28;

const getHitScale = (isBH, sizeScale) =>
	isBH ? Math.max(1.5, sizeScale * 1.5) : Math.max(1.0, sizeScale * 0.9);

const getLabelYOffset = (isBH, sizeScale) =>
	isBH
		? Math.max(10, BH_BASE_RADIUS * sizeScale + 6.5)
		: Math.max(6.2, STAR_BASE_RADIUS * sizeScale + 5.2);

const systemEntries = new Map(); // id -> { group, hitMesh, coreMesh, haloSprite, accretionMesh, dropLine, anchorDot, labelObj, labelEl, worldPos, sizeScale }
const factionEntries = new Map(); // id -> { labelObj, labelEl, worldPos }
const laneEntries = []; // { line, conn, inRoute }
const routePulses = []; // { sprite, start, end, phase, speed }
let originRingOuter = null;
let originRingInner = null;
let destRingOuter = null;
let destRingInner = null;
let selectedRing = null;

// Raycasting & pointer interaction state
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const DRAG_THRESHOLD = 3;
let pointerDownPos = { x: 0, y: 0 };
let didDrag = false;
let draggedSystemId = null;
const dragPlane = new THREE.Plane();
const dragIntersect = new THREE.Vector3();
const dragOffset = new THREE.Vector3();
let lastDragShift = false;

// Smooth camera fly-to tween state
let flyTarget = null; // { targetPos: Vector3, cameraPos: Vector3 }

// Keyboard pan state (WASD + Arrow keys)
const pressedKeys = new Set();
const PAN_KEY_CODES = new Set([
	"KeyW",
	"KeyA",
	"KeyS",
	"KeyD",
	"ArrowUp",
	"ArrowDown",
	"ArrowLeft",
	"ArrowRight",
]);
const _panForward = new THREE.Vector3();
const _panRight = new THREE.Vector3();
const _panDelta = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

const isEditableTarget = (el) => {
	if (!el) return false;
	const tag = el.tagName;
	return (
		tag === "INPUT" ||
		tag === "TEXTAREA" ||
		tag === "SELECT" ||
		el.isContentEditable
	);
};

const onKeyDown = (e) => {
	if (!PAN_KEY_CODES.has(e.code)) return;
	if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
	e.preventDefault();
	pressedKeys.add(e.code);
};

const onKeyUp = (e) => {
	pressedKeys.delete(e.code);
};

const onWindowBlur = () => {
	pressedKeys.clear();
};

const isDarkTheme = () => props.theme !== "light";

const getSceneBgColor = () => (isDarkTheme() ? 0x030712 : 0x0b1120);

const updatePointerNDC = (e) => {
	if (!containerRef.value) return false;
	const rect = containerRef.value.getBoundingClientRect();
	pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
	pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
	return true;
};

const getHitMeshes = () => {
	const meshes = [];
	for (const entry of systemEntries.values()) {
		meshes.push(entry.hitMesh);
	}
	return meshes;
};

const setupDragPlane = (starWorldPos, isVertical) => {
	if (isVertical) {
		// Vertical plane facing the camera horizontally so dragging up/down changes Y (data.z)
		const camDir = new THREE.Vector3();
		camera.getWorldDirection(camDir);
		camDir.y = 0;
		if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, 1);
		camDir.normalize();
		dragPlane.setFromNormalAndCoplanarPoint(camDir, starWorldPos);
	} else {
		// Horizontal plane at the star's current elevation
		dragPlane.setFromNormalAndCoplanarPoint(
			new THREE.Vector3(0, 1, 0),
			starWorldPos,
		);
	}
};

// Camera controls
const flyToPoint = (targetVec, distance = 360) => {
	if (!camera || !controls) return;
	const dir = new THREE.Vector3()
		.subVectors(camera.position, controls.target)
		.normalize();
	if (dir.lengthSq() < 1e-4) dir.set(0, 0.55, 0.83).normalize();
	const desiredDist = Math.min(
		Math.max(camera.position.distanceTo(controls.target), 220),
		distance,
	);
	flyTarget = {
		targetPos: targetVec.clone(),
		cameraPos: targetVec.clone().addScaledVector(dir, desiredDist),
	};
};

const resetView = () => {
	if (!camera || !controls) return;
	flyTarget = {
		targetPos: GALAXY_CENTER.clone(),
		cameraPos: DEFAULT_CAMERA_POS.clone(),
	};
};

const setTopDownView = () => {
	if (!camera || !controls) return;
	flyTarget = {
		targetPos: GALAXY_CENTER.clone(),
		cameraPos: new THREE.Vector3(GALAXY_CENTER.x, 1280, GALAXY_CENTER.z + 10),
	};
};

const zoomBy = (factor) => {
	if (!camera || !controls) return;
	flyTarget = null;
	const offset = new THREE.Vector3().subVectors(
		camera.position,
		controls.target,
	);
	const nextLen = THREE.MathUtils.clamp(offset.length() * factor, 90, 2600);
	offset.setLength(nextLen);
	camera.position.copy(controls.target).add(offset);
	controls.update();
};

const zoomIn = () => zoomBy(0.78);
const zoomOut = () => zoomBy(1.28);

// Rebuild / Sync Scene Layers
const rebuildGrid = () => {
	if (!scene) return;
	if (gridGroup) {
		scene.remove(gridGroup);
		disposeObject3D(gridGroup, sharedResources);
	}
	gridGroup = createGalacticGrid(isDarkTheme());
	scene.add(gridGroup);
};

const createSystemEntry = (star) => {
	const group = new THREE.Group();
	const worldPos = dataToWorld(star.x, star.y, star.z);
	group.position.copy(worldPos);

	const isBH = star.type === "black_hole";
	const starColor = getStarColor(star);
	const sizeScale = getGalaxyStarScale(star);

	// Invisible hit sphere for comfortable raycast picking
	const hitMat = new THREE.MeshBasicMaterial({ visible: false });
	const hitMesh = new THREE.Mesh(hitGeo, hitMat);
	hitMesh.userData.systemId = star.id;
	hitMesh.scale.setScalar(getHitScale(isBH, sizeScale));
	group.add(hitMesh);

	// Central celestial body
	const coreMat = new THREE.MeshBasicMaterial({
		color: isBH ? 0x020617 : new THREE.Color(starColor),
		map: isBH ? null : starTexture,
		transparent: true,
		opacity: 1,
	});
	const coreMesh = new THREE.Mesh(isBH ? blackHoleGeo : starGeo, coreMat);
	coreMesh.scale.setScalar(sizeScale);
	let spinSpeed = 0;
	if (!isBH) {
		let hash = 0;
		for (let i = 0; i < star.id.length; i++) {
			hash = (Math.imul(hash, 31) + star.id.charCodeAt(i)) | 0;
		}
		const seed = (hash >>> 0) / 4294967295;
		coreMesh.rotation.set(
			(seed * 2 - 1) * 0.6,
			seed * Math.PI * 2,
			(((seed * 13.7) % 1) * 2 - 1) * 0.4,
		);
		spinSpeed = 0.14 + ((seed * 7.3) % 1) * 0.18;
	}
	group.add(coreMesh);

	// Additive radial glow halo (spherical billboard so it never clips the star limb off-center)
	const haloSize = (isBH ? BH_BASE_HALO : STAR_BASE_HALO) * sizeScale;
	const haloSprite = createHaloMesh({
		map: glowTexture,
		color: isBH ? 0xffffff : new THREE.Color(starColor),
		opacity: isBH ? 0.85 : 0.75,
		size: haloSize,
		geometry: haloGeo,
	});
	group.add(haloSprite);

	// Black hole accretion ring
	let accretionMesh = null;
	if (isBH) {
		const accMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0.75,
			side: THREE.DoubleSide,
		});
		accretionMesh = new THREE.Mesh(accretionGeo, accMat);
		accretionMesh.rotation.x = Math.PI * 0.42;
		accretionMesh.rotation.y = 0.25;
		accretionMesh.scale.setScalar(sizeScale);
		group.add(accretionMesh);
	}

	// Vertical drop-line from star down/up to galactic plane (Y = 0)
	const dropGeo = new THREE.BufferGeometry().setFromPoints([
		new THREE.Vector3(0, 0, 0),
		new THREE.Vector3(0, -worldPos.y, 0),
	]);
	const dropMat = new THREE.LineBasicMaterial({
		color: isDarkTheme() ? 0x475569 : 0x64748b,
		transparent: true,
		opacity: 0.4,
		depthWrite: false,
	});
	const dropLine = new THREE.Line(dropGeo, dropMat);
	group.add(dropLine);

	// Small anchor ring lying flat on the galactic reference plane
	const anchorMat = new THREE.MeshBasicMaterial({
		color: isBH ? 0xffffff : new THREE.Color(starColor),
		transparent: true,
		opacity: 0.28,
		side: THREE.DoubleSide,
		depthWrite: false,
	});
	const anchorDot = new THREE.Mesh(anchorGeo, anchorMat);
	anchorDot.position.set(0, -worldPos.y, 0);
	group.add(anchorDot);

	// Crisp HTML/CSS2D label
	const labelEl = document.createElement("div");
	labelEl.className = isBH
		? "starmap-label starmap-label-bh"
		: "starmap-label starmap-label-star";
	labelEl.textContent = star.name;
	const labelObj = new CSS2DObject(labelEl);
	labelObj.position.set(0, getLabelYOffset(isBH, sizeScale), 0);
	group.add(labelObj);

	systemsGroup.add(group);
	return {
		id: star.id,
		type: star.type,
		color: starColor,
		sizeScale,
		spinSpeed,
		group,
		hitMesh,
		coreMesh,
		haloSprite,
		accretionMesh,
		dropLine,
		anchorDot,
		labelObj,
		labelEl,
		worldPos,
	};
};

const syncSystems = () => {
	if (!systemsGroup) return;
	const currentIds = new Set();

	for (const star of props.systems) {
		currentIds.add(star.id);
		const existing = systemEntries.get(star.id);

		// Recreate if type changed (star <-> black_hole)
		if (existing && existing.type !== star.type) {
			systemsGroup.remove(existing.group);
			disposeObject3D(existing.group, sharedResources);
			systemEntries.delete(star.id);
		}

		const entry = systemEntries.get(star.id);
		if (!entry) {
			systemEntries.set(star.id, createSystemEntry(star));
		} else {
			const worldPos = dataToWorld(star.x, star.y, star.z);
			entry.worldPos.copy(worldPos);
			entry.group.position.copy(worldPos);

			// Update vertical drop-line & anchor dot
			const posAttr = entry.dropLine.geometry.attributes.position;
			posAttr.setXYZ(1, 0, -worldPos.y, 0);
			posAttr.needsUpdate = true;
			entry.anchorDot.position.set(0, -worldPos.y, 0);

			// Update color if spectral class changed
			const nextColor = getStarColor(star);
			if (entry.color !== nextColor && star.type !== "black_hole") {
				entry.color = nextColor;
				const col = new THREE.Color(nextColor);
				entry.coreMesh.material.color.copy(col);
				entry.haloSprite.material.color.copy(col);
				entry.anchorDot.material.color.copy(col);
			}

			// Update visual size if spectral class or custom starRadius changed
			const nextSizeScale = getGalaxyStarScale(star);
			if (entry.sizeScale !== nextSizeScale) {
				const isBH = star.type === "black_hole";
				entry.sizeScale = nextSizeScale;
				entry.hitMesh.scale.setScalar(getHitScale(isBH, nextSizeScale));
				entry.labelObj.position.y = getLabelYOffset(isBH, nextSizeScale);
				if (entry.accretionMesh) {
					entry.accretionMesh.scale.setScalar(nextSizeScale);
				}
			}

			if (entry.labelEl.textContent !== star.name) {
				entry.labelEl.textContent = star.name;
			}
		}
	}

	// Remove deleted systems
	for (const [id, entry] of systemEntries.entries()) {
		if (!currentIds.has(id)) {
			systemsGroup.remove(entry.group);
			disposeObject3D(entry.group, sharedResources);
			systemEntries.delete(id);
		}
	}

	updateSystemVisualStates();
};

const updateSystemVisualStates = () => {
	const filtered = filteredSystemIds.value;
	const dark = isDarkTheme();

	for (const [id, entry] of systemEntries.entries()) {
		const isMatched = filtered.has(id);
		const isSelected = props.selectedSystemId === id;
		const isHovered = props.hoveredSystemId === id;
		const isBeingDragged = draggedSystemId === id;
		const isBH = entry.type === "black_hole";

		const sizeScale = entry.sizeScale ?? 1.0;
		const interactionScale = isSelected ? 1.35 : isHovered ? 1.2 : 1.0;
		entry.coreMesh.scale.setScalar(sizeScale * interactionScale);
		entry.coreMesh.material.opacity = isMatched ? 1.0 : 0.16;

		const haloSize =
			(isBH ? BH_BASE_HALO : STAR_BASE_HALO) *
			sizeScale *
			(isSelected || isHovered ? 1.3 : 1.0);
		entry.haloSprite.scale.set(haloSize, haloSize, 1);
		entry.haloSprite.material.opacity = isMatched
			? isBH
				? 0.9
				: 0.78
			: 0.08;

		if (entry.accretionMesh) {
			entry.accretionMesh.material.opacity = isMatched ? 0.8 : 0.12;
		}

		// Highlight vertical drop-line in amber when Shift-dragging elevation
		if (isBeingDragged && isShiftDragging.value) {
			entry.dropLine.material.color.setHex(0xf59e0b);
			entry.dropLine.material.opacity = 0.95;
		} else {
			entry.dropLine.material.color.setHex(
				isSelected || isHovered ? 0x38bdf8 : dark ? 0x475569 : 0x64748b,
			);
			entry.dropLine.material.opacity = isMatched
				? isSelected || isHovered
					? 0.8
					: 0.35
				: 0.06;
		}

		entry.anchorDot.material.opacity = isMatched
			? isSelected || isHovered
				? 0.5
				: 0.28
			: 0.05;
	}
};

const syncFactions = () => {
	if (!factionsGroup) return;
	const currentIds = new Set();

	for (const fac of props.factions) {
		currentIds.add(fac.id);
		const worldPos = dataToWorld(fac.x, fac.y, fac.z ?? 0);
		const existing = factionEntries.get(fac.id);

		if (!existing) {
			const el = document.createElement("div");
			el.className = "starmap-faction-label";
			el.textContent = fac.name;
			el.style.fontSize = `${Math.max(11, Math.round((fac.fontSize || 18) * 0.75))}px`;
			const labelObj = new CSS2DObject(el);
			labelObj.position.copy(worldPos);
			factionsGroup.add(labelObj);
			factionEntries.set(fac.id, { labelObj, labelEl: el, worldPos });
		} else {
			existing.worldPos.copy(worldPos);
			existing.labelObj.position.copy(worldPos);
			existing.labelEl.textContent = fac.name;
			existing.labelEl.style.fontSize = `${Math.max(11, Math.round((fac.fontSize || 18) * 0.75))}px`;
		}
	}

	for (const [id, entry] of factionEntries.entries()) {
		if (!currentIds.has(id)) {
			factionsGroup.remove(entry.labelObj);
			factionEntries.delete(id);
		}
	}
};

const syncLanes = () => {
	if (!lanesGroup) return;

	// Dispose previous lane lines
	while (lanesGroup.children.length > 0) {
		const child = lanesGroup.children[0];
		lanesGroup.remove(child);
		disposeObject3D(child, sharedResources);
	}
	laneEntries.length = 0;

	const byId = systemsById.value;
	const routeKeys = routeEdgeKeys.value;
	const dark = isDarkTheme();

	for (const conn of props.connections) {
		const fromSys = byId.get(conn.from);
		const toSys = byId.get(conn.to);
		if (!fromSys || !toSys) continue;

		const edgeKey =
			conn.from < conn.to
				? `${conn.from}--${conn.to}`
				: `${conn.to}--${conn.from}`;
		const inRoute = routeKeys.has(edgeKey);

		const p1 = dataToWorld(fromSys.x, fromSys.y, fromSys.z);
		const p2 = dataToWorld(toSys.x, toSys.y, toSys.z);
		const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);

		const colorHex =
			conn.type === "class 3"
				? dark
					? "#cbd5e1"
					: "#e2e8f0"
				: getLaneColor(conn.type);

		const mat = new THREE.LineBasicMaterial({
			color: new THREE.Color(colorHex),
			transparent: true,
			opacity: inRoute ? 1.0 : dark ? 0.72 : 0.76,
			depthWrite: false,
		});

		const line = new THREE.Line(geo, mat);
		lanesGroup.add(line);
		laneEntries.push({ line, conn, inRoute });
	}

	updateLaneHoverStates();
};

const updateLaneHoverStates = () => {
	const hoverId = props.hoveredSystemId;
	const dark = isDarkTheme();

	for (const entry of laneEntries) {
		if (entry.inRoute) {
			entry.line.material.opacity = 1.0;
			continue;
		}
		if (!hoverId) {
			entry.line.material.opacity = dark ? 0.72 : 0.76;
		} else if (entry.conn.from === hoverId || entry.conn.to === hoverId) {
			entry.line.material.opacity = 1.0;
		} else {
			entry.line.material.opacity = dark ? 0.1 : 0.12;
		}
	}
};

const syncRoute = () => {
	if (!routeGroup) return;

	while (routeGroup.children.length > 0) {
		const child = routeGroup.children[0];
		routeGroup.remove(child);
		disposeObject3D(child, sharedResources);
	}
	routePulses.length = 0;

	const path = props.shortestPath;
	if (!path || path.length < 2) return;

	const byId = systemsById.value;
	const pts = [];
	for (const id of path) {
		const sys = byId.get(id);
		if (sys) pts.push(dataToWorld(sys.x, sys.y, sys.z));
	}
	if (pts.length < 2) return;

	// Glowing cyan core route line
	const routeGeo = new THREE.BufferGeometry().setFromPoints(pts);
	const routeMat = new THREE.LineBasicMaterial({
		color: 0x38bdf8,
		transparent: true,
		opacity: 0.95,
	});
	routeGroup.add(new THREE.Line(routeGeo, routeMat));

	// Animated energy pulse orbs flowing along each route segment
	for (let i = 0; i < pts.length - 1; i++) {
		const start = pts[i];
		const end = pts[i + 1];
		const dist = start.distanceTo(end);
		const orbCount = Math.max(1, Math.min(3, Math.ceil(dist / 120)));

		for (let k = 0; k < orbCount; k++) {
			const mat = new THREE.SpriteMaterial({
				map: glowTexture,
				color: 0x38bdf8,
				transparent: true,
				opacity: 0.95,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			});
			const sprite = new THREE.Sprite(mat);
			sprite.scale.set(16, 16, 1);
			sprite.position.copy(start);
			routeGroup.add(sprite);

			routePulses.push({
				sprite,
				start,
				end,
				phase: k / orbCount,
				speed: Math.max(0.35, 110 / Math.max(dist, 40)),
			});
		}
	}
};

const syncIndicators = () => {
	const setRingPos = (ring, sysId) => {
		if (!ring) return;
		const entry = sysId ? systemEntries.get(sysId) : null;
		if (entry) {
			ring.visible = true;
			ring.position.copy(entry.worldPos);
		} else {
			ring.visible = false;
		}
	};

	setRingPos(originRingOuter, props.originId);
	setRingPos(originRingInner, props.originId);
	setRingPos(destRingOuter, props.destinationId);
	setRingPos(destRingInner, props.destinationId);

	const showSelected =
		props.selectedSystemId &&
		props.selectedSystemId !== props.originId &&
		props.selectedSystemId !== props.destinationId;
	setRingPos(selectedRing, showSelected ? props.selectedSystemId : null);
};

// Pointer & Raycast Handlers
const onPointerDown = (e) => {
	if (e.button !== 0 || !camera) return;
	pointerDownPos = { x: e.clientX, y: e.clientY };
	didDrag = false;

	if (!props.isEditMode) return;
	if (!updatePointerNDC(e)) return;

	raycaster.setFromCamera(pointerNDC, camera);
	const hits = raycaster.intersectObjects(getHitMeshes(), false);
	if (hits.length > 0) {
		const sysId = hits[0].object.userData.systemId;
		const entry = systemEntries.get(sysId);
		if (!entry) return;

		draggedSystemId = sysId;
		lastDragShift = e.shiftKey;
		isShiftDragging.value = e.shiftKey;
		controls.enabled = false;
		flyTarget = null;

		setupDragPlane(entry.worldPos, e.shiftKey);
		if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
			dragOffset.subVectors(entry.worldPos, dragIntersect);
		} else {
			dragOffset.set(0, 0, 0);
		}
		updateSystemVisualStates();
	}
};

const onPointerMove = (e) => {
	if (!camera) return;
	if (
		Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) >
		DRAG_THRESHOLD
	) {
		didDrag = true;
	}

	if (!updatePointerNDC(e)) return;
	raycaster.setFromCamera(pointerNDC, camera);

	// Edit Mode 3D Star Dragging
	if (props.isEditMode && draggedSystemId) {
		const entry = systemEntries.get(draggedSystemId);
		const star = systemsById.value.get(draggedSystemId);
		if (!entry || !star) return;

		// Re-anchor plane cleanly if user toggles Shift mid-drag
		if (e.shiftKey !== lastDragShift) {
			lastDragShift = e.shiftKey;
			isShiftDragging.value = e.shiftKey;
			setupDragPlane(entry.worldPos, e.shiftKey);
			if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
				dragOffset.subVectors(entry.worldPos, dragIntersect);
			}
			updateSystemVisualStates();
		}

		if (raycaster.ray.intersectPlane(dragPlane, dragIntersect)) {
			const nextWorld = dragIntersect.clone().add(dragOffset);
			const nextData = worldToData(nextWorld);

			if (e.shiftKey) {
				// Lock X/Y and only update vertical Z elevation
				emit("update-system", {
					...star,
					z: nextData.z,
				});
			} else {
				// Lock Z and update horizontal X/Y
				emit("update-system", {
					...star,
					x: nextData.x,
					y: nextData.y,
				});
			}
		}
		return;
	}

	// Standard hover raycasting
	const hits = raycaster.intersectObjects(getHitMeshes(), false);
	const hoveredId = hits.length > 0 ? hits[0].object.userData.systemId : null;
	if (hoveredId !== props.hoveredSystemId) {
		emit("hover-system", hoveredId);
	}
	if (containerRef.value) {
		containerRef.value.style.cursor = hoveredId
			? props.isEditMode
				? "grab"
				: "pointer"
			: "grab";
	}
};

const onPointerUp = (e) => {
	if (draggedSystemId) {
		draggedSystemId = null;
		isShiftDragging.value = false;
		if (controls) controls.enabled = true;
		updateSystemVisualStates();
		if (didDrag) return;
	}

	if (didDrag || e.button !== 0 || !camera) return;
	if (!updatePointerNDC(e)) return;

	raycaster.setFromCamera(pointerNDC, camera);
	const hits = raycaster.intersectObjects(getHitMeshes(), false);
	if (hits.length > 0) {
		emit("select-system", hits[0].object.userData.systemId);
	}
};

// Animation Loop
let lastTime = 0;
const animate = (now) => {
	animationFrameId = requestAnimationFrame(animate);
	const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
	lastTime = now;

	// Smooth fly-to camera tween
	if (flyTarget && camera && controls) {
		const alpha = 1 - Math.exp(-6.5 * dt);
		controls.target.lerp(flyTarget.targetPos, alpha);
		camera.position.lerp(flyTarget.cameraPos, alpha);
		if (
			controls.target.distanceTo(flyTarget.targetPos) < 0.8 &&
			camera.position.distanceTo(flyTarget.cameraPos) < 1.2
		) {
			controls.target.copy(flyTarget.targetPos);
			camera.position.copy(flyTarget.cameraPos);
			flyTarget = null;
		}
	}

	// Keyboard panning (WASD + Arrow keys), scaled by camera distance
	if (pressedKeys.size > 0 && camera && controls) {
		const forwardInput =
			(pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp") ? 1 : 0) -
			(pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown") ? 1 : 0);
		const rightInput =
			(pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight") ? 1 : 0) -
			(pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft") ? 1 : 0);

		if (forwardInput !== 0 || rightInput !== 0) {
			flyTarget = null;
			camera.getWorldDirection(_panForward);
			_panForward.y = 0;
			if (_panForward.lengthSq() < 1e-6) {
				// Top-down fallback: use camera up projected onto XZ plane
				_panForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
				_panForward.y = 0;
			}
			_panForward.normalize();
			_panRight.crossVectors(_panForward, _worldUp).normalize();

			_panDelta
				.set(0, 0, 0)
				.addScaledVector(_panForward, forwardInput)
				.addScaledVector(_panRight, rightInput);

			if (_panDelta.lengthSq() > 0) {
				const dist = camera.position.distanceTo(controls.target);
				const panSpeed = Math.max(140, dist * 0.85) * dt;
				_panDelta.normalize().multiplyScalar(panSpeed);
				camera.position.add(_panDelta);
				controls.target.add(_panDelta);
			}
		}
	}

	if (controls) controls.update();

	// Animate origin/destination/selected 3D rings
	const pulse = 1 + 0.18 * Math.sin(now * 0.004);
	if (originRingOuter?.visible) {
		originRingOuter.rotation.y += dt * 0.6;
		originRingInner.scale.setScalar(pulse);
	}
	if (destRingOuter?.visible) {
		destRingOuter.rotation.y -= dt * 0.6;
		destRingInner.scale.setScalar(pulse);
	}
	if (selectedRing?.visible) {
		selectedRing.rotation.y += dt * 0.45;
		selectedRing.scale.setScalar(1 + 0.1 * Math.sin(now * 0.0045));
	}

	// Animate 3D pathfinder energy pulses
	for (const orb of routePulses) {
		orb.phase = (orb.phase + dt * orb.speed) % 1;
		orb.sprite.position.lerpVectors(orb.start, orb.end, orb.phase);
	}

	// Gently rotate star photospheres & update distance-based label fading
	const filtered = filteredSystemIds.value;
	for (const [id, entry] of systemEntries.entries()) {
		if (entry.spinSpeed) {
			entry.coreMesh.rotation.y += dt * entry.spinSpeed;
		}
		const isHighlighted =
			id === props.selectedSystemId ||
			id === props.hoveredSystemId ||
			id === props.originId ||
			id === props.destinationId;

		if (!filtered.has(id)) {
			entry.labelEl.style.opacity = "0.12";
			continue;
		}
		if (isHighlighted) {
			entry.labelEl.style.opacity = "1";
			continue;
		}

		const dist = camera.position.distanceTo(entry.worldPos);
		const fade = THREE.MathUtils.clamp(1 - (dist - 850) / 1400, 0.25, 1);
		entry.labelEl.style.opacity = fade.toFixed(2);
	}

	for (const entry of factionEntries.values()) {
		const dist = camera.position.distanceTo(entry.worldPos);
		const fade = THREE.MathUtils.clamp(1 - (dist - 1100) / 1600, 0.18, 0.65);
		entry.labelEl.style.opacity = fade.toFixed(2);
	}

	renderer.render(scene, camera);
	labelRenderer.render(scene, camera);
};

// Lifecycle
onMounted(() => {
	const container = containerRef.value;
	if (!container) return;

	const width = container.clientWidth || window.innerWidth;
	const height = container.clientHeight || window.innerHeight;

	scene = new THREE.Scene();
	scene.background = new THREE.Color(getSceneBgColor());

	camera = new THREE.PerspectiveCamera(45, width / height, 1, 6000);
	camera.position.copy(DEFAULT_CAMERA_POS);

	renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.setSize(width, height);
	renderer.domElement.style.display = "block";
	container.appendChild(renderer.domElement);

	labelRenderer = new CSS2DRenderer();
	labelRenderer.setSize(width, height);
	labelRenderer.domElement.style.position = "absolute";
	labelRenderer.domElement.style.top = "0";
	labelRenderer.domElement.style.left = "0";
	labelRenderer.domElement.style.zIndex = "0";
	labelRenderer.domElement.style.pointerEvents = "none";
	container.appendChild(labelRenderer.domElement);

	controls = new OrbitControls(camera, renderer.domElement);
	controls.target.copy(GALAXY_CENTER);
	controls.enableDamping = true;
	controls.dampingFactor = 0.08;
	controls.minDistance = 80;
	controls.maxDistance = 2600;
	controls.maxPolarAngle = Math.PI * 0.92;
	controls.addEventListener("start", () => {
		flyTarget = null;
	});
	controls.update();

	// Create shared geometries & textures
	glowTexture = createGlowTexture();
	starTexture = createStarTexture();
	starGeo = new THREE.SphereGeometry(STAR_BASE_RADIUS, 24, 24);
	blackHoleGeo = new THREE.SphereGeometry(BH_BASE_RADIUS, 20, 20);
	hitGeo = new THREE.SphereGeometry(12, 10, 10);
	anchorGeo = new THREE.RingGeometry(1.6, 2.5, 20);
	anchorGeo.rotateX(-Math.PI / 2);
	accretionGeo = new THREE.RingGeometry(8, 11.5, 32);
	pulseGeo = new THREE.SphereGeometry(3, 8, 8);
	haloGeo = new THREE.PlaneGeometry(1, 1);
	[
		glowTexture,
		starTexture,
		starGeo,
		blackHoleGeo,
		hitGeo,
		anchorGeo,
		accretionGeo,
		pulseGeo,
		haloGeo,
	].forEach((r) => sharedResources.add(r));

	// Scene layers
	rebuildGrid();
	lanesGroup = new THREE.Group();
	routeGroup = new THREE.Group();
	systemsGroup = new THREE.Group();
	factionsGroup = new THREE.Group();
	indicatorsGroup = new THREE.Group();

	scene.add(lanesGroup, routeGroup, systemsGroup, factionsGroup, indicatorsGroup);

	// Indicator rings
	originRingOuter = createIndicatorRing(0x22c55e, 22, true);
	originRingInner = createIndicatorRing(0x22c55e, 16, false);
	destRingOuter = createIndicatorRing(0xf43f5e, 22, true);
	destRingInner = createIndicatorRing(0xf43f5e, 16, false);
	selectedRing = createIndicatorRing(0x06b6d4, 18, true);
	[
		originRingOuter,
		originRingInner,
		destRingOuter,
		destRingInner,
		selectedRing,
	].forEach((r) => {
		r.visible = false;
		indicatorsGroup.add(r);
	});

	// Populate initial scene
	syncSystems();
	syncFactions();
	syncLanes();
	syncRoute();
	syncIndicators();

	if (props.selectedSystemId) {
		const entry = systemEntries.get(props.selectedSystemId);
		if (entry) {
			flyToPoint(entry.worldPos);
		}
	}

	// Pointer & keyboard listeners
	renderer.domElement.addEventListener("pointerdown", onPointerDown);
	window.addEventListener("pointermove", onPointerMove);
	window.addEventListener("pointerup", onPointerUp);
	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("blur", onWindowBlur);

	// Resize observer
	resizeObserver = new ResizeObserver((entries) => {
		const { width: w, height: h } = entries[0].contentRect;
		if (!w || !h || !camera || !renderer || !labelRenderer) return;
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		renderer.setSize(w, h);
		labelRenderer.setSize(w, h);
	});
	resizeObserver.observe(container);

	animationFrameId = requestAnimationFrame(animate);
});

onUnmounted(() => {
	if (animationFrameId !== null) cancelAnimationFrame(animationFrameId);
	if (resizeObserver) resizeObserver.disconnect();
	window.removeEventListener("pointermove", onPointerMove);
	window.removeEventListener("pointerup", onPointerUp);
	window.removeEventListener("keydown", onKeyDown);
	window.removeEventListener("keyup", onKeyUp);
	window.removeEventListener("blur", onWindowBlur);
	if (renderer?.domElement) {
		renderer.domElement.removeEventListener("pointerdown", onPointerDown);
	}
	if (controls) controls.dispose();

	if (scene) {
		disposeObject3D(scene, sharedResources);
	}
	for (const res of sharedResources) {
		res.dispose?.();
	}
	sharedResources.clear();

	if (renderer) {
		renderer.dispose();
		renderer.domElement.remove();
	}
	if (labelRenderer) {
		labelRenderer.domElement.remove();
	}
});

// Reactive Watchers
watch(
	() => props.systems,
	() => {
		syncSystems();
		syncLanes();
		syncRoute();
		syncIndicators();
	},
	{ deep: true },
);

watch(
	() => props.connections,
	() => {
		syncLanes();
	},
	{ deep: true },
);

watch(
	() => props.factions,
	() => {
		syncFactions();
	},
	{ deep: true },
);

watch(
	() => props.filteredSystems,
	() => {
		updateSystemVisualStates();
	},
);

watch(
	() => props.hoveredSystemId,
	() => {
		updateSystemVisualStates();
		updateLaneHoverStates();
	},
);

watch(
	() => props.selectedSystemId,
	(newId) => {
		updateSystemVisualStates();
		syncIndicators();
		if (newId && !draggedSystemId) {
			const entry = systemEntries.get(newId);
			if (entry) {
				flyToPoint(entry.worldPos);
			}
		}
	},
);

watch(
	() => [props.originId, props.destinationId, props.shortestPath],
	() => {
		syncLanes();
		syncRoute();
		syncIndicators();
	},
	{ deep: true },
);

watch(
	() => props.theme,
	() => {
		if (!scene) return;
		scene.background = new THREE.Color(getSceneBgColor());
		rebuildGrid();
		syncLanes();
		updateSystemVisualStates();
	},
);
</script>

<template>
	<div
		ref="containerRef"
		class="w-full h-full z-0 isolate select-none outline-none relative bg-slate-950 dark:bg-space-950 transition-colors duration-200 overflow-hidden"
	>
		<!-- Edit Mode 3D Hint -->
		<div
			v-if="isEditMode"
			class="absolute top-4 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 backdrop-blur text-[11px] font-mono text-amber-300 pointer-events-none select-none shadow-lg"
		>
			DRAG STAR: X / Y PLANE &nbsp;•&nbsp;
			<span :class="isShiftDragging ? 'font-bold text-amber-200 underline' : ''"
				>SHIFT + DRAG: Z ELEVATION</span
			>
		</div>

		<!-- Map UI Toolbar -->
		<div
			class="absolute bottom-6 left-6 z-10 flex items-center gap-2 bg-white/85 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 backdrop-blur p-2 rounded-xl shadow-lg transition-all"
		>
			<button
				type="button"
				@click="zoomIn"
				aria-label="Zoom in"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
				title="Zoom In"
			>
				<ZoomIn class="w-4 h-4" />
			</button>
			<button
				type="button"
				@click="zoomOut"
				aria-label="Zoom out"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
				title="Zoom Out"
			>
				<ZoomOut class="w-4 h-4" />
			</button>
			<div class="h-4 w-px bg-slate-200 dark:bg-slate-800"></div>
			<button
				type="button"
				@click="setTopDownView"
				aria-label="Top-down view"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1.5 text-xs font-mono font-bold"
				title="Top-Down Galactic Plane View"
			>
				<Compass class="w-4 h-4" />
				TOP
			</button>
			<button
				type="button"
				@click="resetView"
				aria-label="Reset map view"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1.5 text-xs font-mono font-bold"
				title="Reset 3D Map View"
			>
				<Minimize2 class="w-4 h-4" />
				RE-CENTER
			</button>
		</div>
	</div>
</template>

<style>
.starmap-label {
	font-family: "JetBrains Mono", monospace;
	letter-spacing: 0.05em;
	white-space: nowrap;
	pointer-events: none;
	user-select: none;
	text-shadow: 0 1px 4px rgba(2, 6, 23, 0.9);
	transition: opacity 0.12s linear;
}

.starmap-label-star {
	font-size: 10px;
	font-weight: 600;
	color: #e2e8f0;
}

.starmap-label-bh {
	font-family: "Orbitron", sans-serif;
	font-size: 11px;
	font-weight: 800;
	color: #ffffff;
}

.starmap-faction-label {
	font-family: "Orbitron", sans-serif;
	font-weight: 900;
	letter-spacing: 0.25em;
	text-transform: uppercase;
	white-space: nowrap;
	pointer-events: none;
	user-select: none;
	color: rgba(148, 163, 184, 0.26);
}

.dark .starmap-faction-label {
	color: rgba(148, 163, 184, 0.22);
}
</style>
