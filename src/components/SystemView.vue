<script setup>
import { ref, onMounted, onUnmounted, watch } from "vue";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
	CSS2DRenderer,
	CSS2DObject,
} from "three/examples/jsm/renderers/CSS2DRenderer.js";
import {
	Play,
	Pause,
	ZoomIn,
	ZoomOut,
	Compass,
	Minimize2,
	Tag,
	Orbit as OrbitIcon,
	FastForward,
	ArrowUpRight,
} from "lucide-vue-next";
import { getLaneColor } from "../constants/lanes.js";
import {
	createGlowTexture,
	createHaloMesh,
	createStarTexture,
	disposeObject3D,
} from "../utils/starmap3d.js";
import {
	generateSystemModel,
	solveKeplerPosition,
} from "../utils/systemGenerator.js";
import {
	buildSystemNavigation,
	getNextNavigationBodyKey,
} from "../utils/systemNavigation.js";
import {
	createPlanetTexture,
	createRingTexture,
} from "../utils/planetTextures.js";

const props = defineProps({
	system: {
		type: Object,
		required: true,
	},
	systems: {
		type: Array,
		default: () => [],
	},
	connections: {
		type: Array,
		default: () => [],
	},
	selectedBodyKey: {
		type: String,
		default: null,
	},
	theme: {
		type: String,
		default: "dark",
	},
});

const emit = defineEmits(["select-body", "back-to-galaxy"]);

const containerRef = ref(null);
const isPaused = ref(false);
const speedOptions = [0.5, 1, 3];
const speedIndex = ref(1);
const showLabels = ref(true);
const showOrbits = ref(true);
const showJumpLanes = ref(true);

const currentSpeed = () => speedOptions[speedIndex.value];
const cycleSpeed = () => {
	speedIndex.value = (speedIndex.value + 1) % speedOptions.length;
};
const togglePause = () => {
	isPaused.value = !isPaused.value;
};
const toggleLabels = () => {
	showLabels.value = !showLabels.value;
	updateLabelAndOrbitVisibility();
};
const toggleOrbits = () => {
	showOrbits.value = !showOrbits.value;
	updateLabelAndOrbitVisibility();
};
const toggleJumpLanes = () => {
	showJumpLanes.value = !showJumpLanes.value;
	updateLabelAndOrbitVisibility();
};

// Three.js core instances
let scene = null;
let camera = null;
let renderer = null;
let labelRenderer = null;
let controls = null;
let resizeObserver = null;
let animationFrameId = null;

// Render-only scale multipliers (keep underlying model/data untouched)
const BODY_RADIUS_SCALE = 0.5;
const JUMP_SURFACE_DISTANCE_SCALE = 0.5;

// Shared textures & geometries
let glowTexture = null;
let starTexture = null;
let haloGeo = null;
const sharedResources = new Set();

// Dynamic system scene root
let systemRoot = null;
let starfieldPoints = null;
let currentModel = null;

// Tracked animated & clickable entities
const bodyEntries = new Map(); // bodyKey -> { key, mesh, pivot, focusRadius, labelObj, labelEl, hitMesh, isProcedural, ... }
const orbitObjects = []; // orbit lines/loops for toggling
const jumpLaneGroups = []; // jump lane 3D groups for toggling
const orbitingJumpLanes = []; // { carrier, data, angle }
const orbitingPlanets = []; // { orbitGroup, mesh, data, angle }
const orbitingMoons = []; // { orbitGroup, mesh, data, angle }
const orbitingBases = []; // { orbitGroup, mesh, data, angle }
const beltObjects = []; // { points, speed }
let centralStarMesh = null;
let selectionRingMesh = null;

// Camera fly-to & body-follow state
let flyTarget = null; // { targetPos: Vector3, cameraPos: Vector3 }
let trackedBodyKey = null;
const lastTrackedPos = new THREE.Vector3();
let hasLastTrackedPos = false;
const _tmpWorldPos = new THREE.Vector3();
const _tmpDelta = new THREE.Vector3();

// Raycasting
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const DRAG_THRESHOLD = 4;
let pointerDownPos = { x: 0, y: 0 };
let didDrag = false;

const isDarkTheme = () => props.theme !== "light";
const getBgColor = () => (isDarkTheme() ? 0x020617 : 0x0b1120);

/**
 * Creates a circular or elliptical orbit line in the XZ plane with focus at (0, 0).
 */
function createOrbitLine(orbitOrRadius, isProcedural, isSubOrbit = false) {
	const a =
		typeof orbitOrRadius === "number"
			? orbitOrRadius
			: (orbitOrRadius.semiMajor ?? orbitOrRadius.orbitRadius);
	const b =
		typeof orbitOrRadius === "number"
			? orbitOrRadius
			: (orbitOrRadius.semiMinor ?? a);
	const c =
		typeof orbitOrRadius === "number"
			? 0
			: (orbitOrRadius.focusOffset ?? 0);

	const segments = Math.max(64, Math.min(200, Math.round(a * 2.4)));
	const points = [];
	for (let i = 0; i <= segments; i++) {
		const theta = (i / segments) * Math.PI * 2;
		points.push(
			new THREE.Vector3(Math.cos(theta) * a - c, 0, Math.sin(theta) * b),
		);
	}
	const geo = new THREE.BufferGeometry().setFromPoints(points);

	let mat;
	if (isProcedural) {
		mat = new THREE.LineDashedMaterial({
			color: 0x475569,
			dashSize: 2.5,
			gapSize: 2.5,
			transparent: true,
			opacity: 0.32,
			depthWrite: false,
		});
	} else {
		mat = new THREE.LineBasicMaterial({
			color: isSubOrbit ? 0x64748b : 0x38bdf8,
			transparent: true,
			opacity: isSubOrbit ? 0.25 : 0.28,
			depthWrite: false,
		});
	}

	const line = new THREE.Line(geo, mat);
	if (isProcedural) {
		line.computeLineDistances();
	}
	return line;
}

/**
 * Remaps RingGeometry UVs radially so a 1D horizontal texture wraps concentrically.
 */
function createPlanetaryRingMesh(innerR, outerR, ringColor) {
	const geo = new THREE.RingGeometry(innerR, outerR, 72, 1);
	const pos = geo.attributes.position;
	const uv = geo.attributes.uv;
	const v3 = new THREE.Vector3();
	const span = Math.max(0.001, outerR - innerR);
	for (let i = 0; i < pos.count; i++) {
		v3.fromBufferAttribute(pos, i);
		const r = v3.length();
		uv.setXY(i, (r - innerR) / span, 0.5);
	}
	uv.needsUpdate = true;

	const tex = createRingTexture(ringColor);
	const mat = new THREE.MeshBasicMaterial({
		map: tex,
		side: THREE.DoubleSide,
		transparent: true,
		opacity: 0.88,
		depthWrite: false,
	});
	const mesh = new THREE.Mesh(geo, mat);
	mesh.rotation.x = Math.PI / 2;
	return mesh;
}

/**
 * Creates a distant background starfield dome.
 */
function createStarfield() {
	const count = 1400;
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const palette = [
		new THREE.Color(0xffffff),
		new THREE.Color(0xbae6fd),
		new THREE.Color(0xfef08a),
		new THREE.Color(0xfed7aa),
	];

	for (let i = 0; i < count; i++) {
		const u = Math.random();
		const v = Math.random();
		const theta = u * Math.PI * 2;
		const phi = Math.acos(2 * v - 1);
		const r = 1200 + Math.random() * 900;

		positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
		positions[i * 3 + 1] = r * Math.cos(phi);
		positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

		const c = palette[i % palette.length];
		const brightness = 0.45 + Math.random() * 0.55;
		colors[i * 3] = c.r * brightness;
		colors[i * 3 + 1] = c.g * brightness;
		colors[i * 3 + 2] = c.b * brightness;
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

	const mat = new THREE.PointsMaterial({
		size: 2.2,
		vertexColors: true,
		transparent: true,
		opacity: 0.75,
		depthWrite: false,
	});

	return new THREE.Points(geo, mat);
}

/**
 * Creates an asteroid or debris belt using THREE.Points.
 */
function createAsteroidBelt(belt) {
	const count = belt.count || 420;
	const positions = new Float32Array(count * 3);
	const colors = new Float32Array(count * 3);
	const baseCol = new THREE.Color(belt.color || "#94a3b8");

	for (let i = 0; i < count; i++) {
		const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
		const spread = (Math.random() + Math.random() - 1) * (belt.width * 0.5);
		const r = belt.radius + spread;
		const y = (Math.random() - 0.5) * Math.min(3.5, belt.width * 0.25);

		positions[i * 3] = Math.cos(angle) * r;
		positions[i * 3 + 1] = y;
		positions[i * 3 + 2] = Math.sin(angle) * r;

		const shade = 0.55 + Math.random() * 0.45;
		colors[i * 3] = baseCol.r * shade;
		colors[i * 3 + 1] = baseCol.g * shade;
		colors[i * 3 + 2] = baseCol.b * shade;
	}

	const geo = new THREE.BufferGeometry();
	geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
	geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

	const mat = new THREE.PointsMaterial({
		size: 1.45,
		vertexColors: true,
		transparent: true,
		opacity: 0.72,
		depthWrite: false,
	});

	return new THREE.Points(geo, mat);
}

function createLabel(text, className, yOffset) {
	const el = document.createElement("div");
	el.className = className;
	el.textContent = text;
	const obj = new CSS2DObject(el);
	obj.position.set(0, yOffset, 0);
	obj.visible = showLabels.value;
	return { obj, el };
}

function updateLabelAndOrbitVisibility() {
	for (const entry of bodyEntries.values()) {
		if (entry.labelObj) {
			entry.labelObj.visible = entry.isJumpLane
				? showLabels.value && showJumpLanes.value
				: showLabels.value;
		}
	}
	for (const line of orbitObjects) {
		line.visible = showOrbits.value;
	}
	for (const grp of jumpLaneGroups) {
		grp.visible = showJumpLanes.value;
	}
}

function clearSystemScene() {
	for (const entry of bodyEntries.values()) {
		entry.labelEl?.remove();
	}
	if (systemRoot && scene) {
		scene.remove(systemRoot);
		disposeObject3D(systemRoot, sharedResources);
		systemRoot = null;
	}
	if (labelRenderer?.domElement) {
		labelRenderer.domElement.replaceChildren();
	}
	bodyEntries.clear();
	orbitObjects.length = 0;
	jumpLaneGroups.length = 0;
	orbitingJumpLanes.length = 0;
	orbitingPlanets.length = 0;
	orbitingMoons.length = 0;
	orbitingBases.length = 0;
	beltObjects.length = 0;
	centralStarMesh = null;
	selectionRingMesh = null;
	trackedBodyKey = null;
	hasLastTrackedPos = false;
	flyTarget = null;
}

function buildSystemScene(preserveCamera = false) {
	if (!scene || !props.system) return;
	const prevSystemId = currentModel?.systemId;
	const keepCam = preserveCamera && prevSystemId === props.system.id;
	clearSystemScene();

	currentModel = generateSystemModel(props.system, {
		systems: props.systems,
		connections: props.connections,
	});
	if (!currentModel) return;

	systemRoot = new THREE.Group();
	scene.add(systemRoot);

	// Lighting: central star light + soft ambient fill so night sides stay readable
	const ambient = new THREE.AmbientLight(0x94a3b8, 0.55);
	systemRoot.add(ambient);

	const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.35);
	systemRoot.add(hemi);

	const starLightColor = currentModel.star.isBlackHole
		? 0xcbd5e1
		: new THREE.Color(currentModel.star.color).lerp(
				new THREE.Color(0xffffff),
				0.55,
			);
	const starLight = new THREE.PointLight(starLightColor, 3.2, 0, 0.15);
	starLight.position.set(0, 0, 0);
	systemRoot.add(starLight);

	// 1. Central Star / Black Hole
	const starGroup = new THREE.Group();
	const starRadius = currentModel.star.radius * BODY_RADIUS_SCALE;
	const starGeo = new THREE.SphereGeometry(starRadius, 36, 36);
	const starMat = new THREE.MeshBasicMaterial({
		color: currentModel.star.isBlackHole
			? 0x020617
			: new THREE.Color(currentModel.star.color),
		map: currentModel.star.isBlackHole ? null : starTexture,
	});
	centralStarMesh = new THREE.Mesh(starGeo, starMat);
	starGroup.add(centralStarMesh);

	// Central corona / halo (spherical billboard so it never clips the star limb off-center)
	const coronaSize = starRadius * (currentModel.star.isBlackHole ? 4.2 : 4.5);
	const corona = createHaloMesh({
		map: glowTexture,
		color: currentModel.star.isBlackHole
			? 0xe2e8f0
			: new THREE.Color(currentModel.star.color),
		opacity: currentModel.star.isBlackHole ? 0.72 : 0.82,
		size: coronaSize,
		geometry: haloGeo,
	});
	starGroup.add(corona);

	if (currentModel.star.isBlackHole) {
		const accMesh = createPlanetaryRingMesh(
			starRadius * 1.35,
			starRadius * 2.85,
			"#f8fafc",
		);
		accMesh.rotation.x = Math.PI * 0.44;
		accMesh.rotation.y = 0.2;
		starGroup.add(accMesh);
	}

	// Hit sphere for central star
	const starHit = new THREE.Mesh(
		new THREE.SphereGeometry(Math.max(starRadius * 1.35, 2.5), 12, 12),
		new THREE.MeshBasicMaterial({ visible: false }),
	);
	starHit.userData.bodyKey = "star";
	starGroup.add(starHit);

	const starLabel = createLabel(
		currentModel.star.name,
		currentModel.star.isBlackHole
			? "sys-label sys-label-bh"
			: "sys-label sys-label-star",
		starRadius + 3.2,
	);
	starGroup.add(starLabel.obj);

	systemRoot.add(starGroup);
	bodyEntries.set("star", {
		key: "star",
		anchor: starGroup,
		hitMesh: starHit,
		focusRadius: starRadius,
		labelObj: starLabel.obj,
		labelEl: starLabel.el,
		isProcedural: false,
	});

	// 1b. Close-in Jump Lane Orbits (90° perpendicular to each destination's 3D vector)
	const localUp = new THREE.Vector3(0, 1, 0);
	for (const jData of currentModel.jumpLanes || []) {
		const laneColorHex = getLaneColor(jData.laneType);
		const laneColor = new THREE.Color(laneColorHex);

		// Orient orbital plane so local +Y aligns with destination vector,
		// placing the local XZ circular orbit strictly 90° off line of sight.
		const destDir = new THREE.Vector3(
			jData.direction.x,
			jData.direction.y,
			jData.direction.z,
		).normalize();
		const jumpPlane = new THREE.Group();
		jumpPlane.quaternion.setFromUnitVectors(localUp, destDir);
		jumpPlane.visible = showJumpLanes.value;
		systemRoot.add(jumpPlane);
		jumpLaneGroups.push(jumpPlane);

		// Close-in dashed jump orbit ring around the star's gravity well
		const jumpOrbitRadius =
			starRadius + (jData.orbitRadius - starRadius) * JUMP_SURFACE_DISTANCE_SCALE;
		const ringPts = [];
		const ringSegs = 72;
		for (let i = 0; i <= ringSegs; i++) {
			const theta = (i / ringSegs) * Math.PI * 2;
			ringPts.push(
				new THREE.Vector3(
					Math.cos(theta) * jumpOrbitRadius,
					0,
					Math.sin(theta) * jumpOrbitRadius,
				),
			);
		}
		const jumpOrbitLine = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints(ringPts),
			new THREE.LineDashedMaterial({
				color: laneColor,
				dashSize: 1.8,
				gapSize: 1.4,
				transparent: true,
				opacity: 0.55,
				depthWrite: false,
			}),
		);
		jumpOrbitLine.computeLineDistances();
		jumpPlane.add(jumpOrbitLine);

		// Orbiting Jump Aperture / Portal Node
		const jumpCarrier = new THREE.Group();
		jumpCarrier.position.set(
			Math.cos(jData.initialAngle) * jumpOrbitRadius,
			0,
			Math.sin(jData.initialAngle) * jumpOrbitRadius,
		);
		jumpPlane.add(jumpCarrier);

		// Portal torus aimed along local +Y (straight toward destination system)
		const gateRing = new THREE.Mesh(
			new THREE.TorusGeometry(
				1.15 * BODY_RADIUS_SCALE,
				0.16 * BODY_RADIUS_SCALE,
				10,
				28,
			),
			new THREE.MeshBasicMaterial({ color: laneColor }),
		);
		gateRing.rotation.x = Math.PI / 2;
		jumpCarrier.add(gateRing);

		// Subtle additive glow inside the jump aperture
		const gateGlow = new THREE.Sprite(
			new THREE.SpriteMaterial({
				map: glowTexture,
				color: laneColor,
				transparent: true,
				opacity: 0.75,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			}),
		);
		const gateGlowSize = 4.2 * BODY_RADIUS_SCALE;
		gateGlow.scale.set(gateGlowSize, gateGlowSize, 1);
		jumpCarrier.add(gateGlow);

		// Outward line-of-sight exit vector pointing toward destination (local +Y)
		const exitRay = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints([
				new THREE.Vector3(0, 0, 0),
				new THREE.Vector3(0, 24, 0),
			]),
			new THREE.LineDashedMaterial({
				color: laneColor,
				dashSize: 2.2,
				gapSize: 1.6,
				transparent: true,
				opacity: 0.75,
				depthWrite: false,
			}),
		);
		exitRay.computeLineDistances();
		jumpCarrier.add(exitRay);

		const jHit = new THREE.Mesh(
			new THREE.SphereGeometry(2.0, 8, 8),
			new THREE.MeshBasicMaterial({ visible: false }),
		);
		jHit.userData.bodyKey = jData.bodyKey;
		jumpCarrier.add(jHit);

		const jLabel = createLabel(
			`→ ${jData.targetSystemName}`,
			"sys-label sys-label-jump",
			0,
		);
		jLabel.obj.position.set(0, 14, 0);
		jLabel.el.style.color = laneColorHex;
		jLabel.obj.visible = showLabels.value && showJumpLanes.value;
		jumpCarrier.add(jLabel.obj);

		bodyEntries.set(jData.bodyKey, {
			key: jData.bodyKey,
			anchor: jumpCarrier,
			hitMesh: jHit,
			focusRadius: 2.0,
			labelObj: jLabel.obj,
			labelEl: jLabel.el,
			isProcedural: false,
			isJumpLane: true,
		});

		orbitingJumpLanes.push({
			carrier: jumpCarrier,
			data: jData,
			orbitRadius: jumpOrbitRadius,
			angle: jData.initialAngle,
		});
	}

	// 2. Planets & Moons
	for (const pData of currentModel.planets) {
		const planeGroup = new THREE.Group();
		planeGroup.rotation.y = pData.orbitOrientation || 0;
		planeGroup.rotation.x = pData.inclination;
		systemRoot.add(planeGroup);

		// Orbit path (circular or elliptical)
		const orbitLine = createOrbitLine(pData, pData.isProcedural);
		orbitLine.visible = showOrbits.value;
		planeGroup.add(orbitLine);
		orbitObjects.push(orbitLine);

		// Planet carrier positioned along orbit
		const planetCarrier = new THREE.Group();
		const pInit = solveKeplerPosition(pData.initialAngle, pData);
		planetCarrier.position.set(pInit.x, 0, pInit.z);
		planeGroup.add(planetCarrier);

		// Axial tilt container so planet spin axis and equatorial rings tilt together
		const tiltGroup = new THREE.Group();
		tiltGroup.rotation.z = pData.axialTilt;
		planetCarrier.add(tiltGroup);

		// Planet body (spins cleanly around tiltGroup's local Y polar axis)
		const planetTex = createPlanetTexture(pData.biome, pData.seed, pData.color);
		const planetMat = new THREE.MeshStandardMaterial({
			map: planetTex,
			roughness: pData.roughness ?? 0.82,
			metalness: 0.05,
			emissive: pData.biome === "molten" ? new THREE.Color(0x4a1506) : new THREE.Color(0x000000),
			emissiveIntensity: pData.biome === "molten" ? 0.6 : 0,
		});
		const planetRadius = pData.radius * BODY_RADIUS_SCALE;
		const planetMesh = new THREE.Mesh(
			new THREE.SphereGeometry(planetRadius, 28, 28),
			planetMat,
		);
		tiltGroup.add(planetMesh);

		// Subtle atmosphere glow for inhabited / atmospheric worlds
		if (pData.atmosphereColor) {
			const atmoScale = planetRadius * 2.85;
			const atmo = createHaloMesh({
				map: glowTexture,
				color: new THREE.Color(pData.atmosphereColor),
				opacity: 0.28,
				size: atmoScale,
				geometry: haloGeo,
			});
			planetCarrier.add(atmo);
		}

		// Planetary rings (lie in tiltGroup's equatorial XZ plane)
		if (pData.hasRings) {
			const ringMesh = createPlanetaryRingMesh(
				pData.ringInnerRadius * BODY_RADIUS_SCALE,
				pData.ringOuterRadius * BODY_RADIUS_SCALE,
				pData.ringColor,
			);
			tiltGroup.add(ringMesh);
		}

		// Comfortable hit sphere
		const hitMesh = new THREE.Mesh(
			new THREE.SphereGeometry(Math.max(planetRadius * 1.6, 2.4), 10, 10),
			new THREE.MeshBasicMaterial({ visible: false }),
		);
		hitMesh.userData.bodyKey = pData.bodyKey;
		planetCarrier.add(hitMesh);

		const pLabel = createLabel(
			pData.isProcedural ? `${pData.name} · UNCHARTED` : pData.name,
			pData.isProcedural
				? "sys-label sys-label-procedural"
				: "sys-label sys-label-planet",
			planetRadius + 1.8,
		);
		planetCarrier.add(pLabel.obj);

		bodyEntries.set(pData.bodyKey, {
			key: pData.bodyKey,
			anchor: planetCarrier,
			hitMesh,
			focusRadius: Math.max(
				planetRadius,
				pData.ringOuterRadius * BODY_RADIUS_SCALE * 0.65,
			),
			labelObj: pLabel.obj,
			labelEl: pLabel.el,
			isProcedural: pData.isProcedural,
		});

		orbitingPlanets.push({
			carrier: planetCarrier,
			mesh: planetMesh,
			data: pData,
			angle: pData.initialAngle,
		});

		// Moons (orbit in host planet's equatorial tilt plane alongside rings)
		for (const mData of pData.moons) {
			const moonPlane = new THREE.Group();
			moonPlane.rotation.x = mData.inclination;
			tiltGroup.add(moonPlane);

			const moonOrbitLine = createOrbitLine(mData.orbitRadius, false, true);
			moonOrbitLine.visible = showOrbits.value;
			moonPlane.add(moonOrbitLine);
			orbitObjects.push(moonOrbitLine);

			const moonCarrier = new THREE.Group();
			moonCarrier.position.set(
				Math.cos(mData.initialAngle) * mData.orbitRadius,
				0,
				Math.sin(mData.initialAngle) * mData.orbitRadius,
			);
			moonPlane.add(moonCarrier);

			const moonTex = createPlanetTexture(mData.biome, mData.seed, mData.color);
			const moonMat = new THREE.MeshStandardMaterial({
				map: moonTex,
				roughness: 0.92,
				metalness: 0.04,
			});
			const moonRadius = mData.radius * BODY_RADIUS_SCALE;
			const moonMesh = new THREE.Mesh(
				new THREE.SphereGeometry(moonRadius, 18, 18),
				moonMat,
			);
			moonCarrier.add(moonMesh);

			const mHit = new THREE.Mesh(
				new THREE.SphereGeometry(Math.max(moonRadius * 2.4, 1.5), 8, 8),
				new THREE.MeshBasicMaterial({ visible: false }),
			);
			mHit.userData.bodyKey = mData.bodyKey;
			moonCarrier.add(mHit);

			const mLabel = createLabel(
				mData.name,
				"sys-label sys-label-moon",
				moonRadius + 1.0,
			);
			moonCarrier.add(mLabel.obj);

			bodyEntries.set(mData.bodyKey, {
				key: mData.bodyKey,
				anchor: moonCarrier,
				hitMesh: mHit,
				focusRadius: Math.max(moonRadius * 2.4, 1.4),
				labelObj: mLabel.obj,
				labelEl: mLabel.el,
				isProcedural: false,
			});

			orbitingMoons.push({
				carrier: moonCarrier,
				mesh: moonMesh,
				data: mData,
				angle: mData.initialAngle,
			});
		}
	}

	// 3. Asteroid / Debris Belts
	for (const belt of currentModel.belts) {
		const points = createAsteroidBelt(belt);
		systemRoot.add(points);
		beltObjects.push({ points, speed: belt.speed });
	}

	// 4. Orbital Bases / Stations
	for (const bData of currentModel.bases) {
		const parentEntry = bodyEntries.get(bData.parentBodyKey);
		const parentAnchor = parentEntry ? parentEntry.anchor : systemRoot;

		const basePlane = new THREE.Group();
		basePlane.rotation.y = bData.orbitOrientation || 0;
		basePlane.rotation.x = bData.inclination;
		parentAnchor.add(basePlane);

		if (bData.parentBodyKey === "star" || (bData.eccentricity || 0) > 0.01) {
			const stationOrbitLine = createOrbitLine(
				bData,
				bData.parentBodyKey === "star",
				bData.parentBodyKey !== "star",
			);
			stationOrbitLine.visible = showOrbits.value;
			basePlane.add(stationOrbitLine);
			orbitObjects.push(stationOrbitLine);
		}

		const baseCarrier = new THREE.Group();
		const bInit = solveKeplerPosition(bData.initialAngle, bData);
		baseCarrier.position.set(bInit.x, 0, bInit.z);
		basePlane.add(baseCarrier);

		const stationMesh = new THREE.Mesh(
			new THREE.OctahedronGeometry(0.75 * BODY_RADIUS_SCALE, 0),
			new THREE.MeshBasicMaterial({ color: 0x34d399 }),
		);
		baseCarrier.add(stationMesh);

		const beaconRing = new THREE.Mesh(
			new THREE.RingGeometry(
				1.05 * BODY_RADIUS_SCALE,
				1.3 * BODY_RADIUS_SCALE,
				18,
			),
			new THREE.MeshBasicMaterial({
				color: 0x10b981,
				side: THREE.DoubleSide,
				transparent: true,
				opacity: 0.75,
			}),
		);
		beaconRing.rotation.x = Math.PI / 2;
		baseCarrier.add(beaconRing);

		const bHit = new THREE.Mesh(
			new THREE.SphereGeometry(1.8, 8, 8),
			new THREE.MeshBasicMaterial({ visible: false }),
		);
		bHit.userData.bodyKey = bData.bodyKey;
		baseCarrier.add(bHit);

		const bLabel = createLabel(
			bData.name,
			"sys-label sys-label-base",
			1.2,
		);
		baseCarrier.add(bLabel.obj);

		bodyEntries.set(bData.bodyKey, {
			key: bData.bodyKey,
			anchor: baseCarrier,
			hitMesh: bHit,
			focusRadius: 1.5,
			labelObj: bLabel.obj,
			labelEl: bLabel.el,
			isProcedural: false,
		});

		orbitingBases.push({
			carrier: baseCarrier,
			mesh: stationMesh,
			data: bData,
			angle: bData.initialAngle,
		});
	}

	// 5. Selection highlight ring (follows selected body)
	const selPts = [];
	for (let i = 0; i <= 48; i++) {
		const t = (i / 48) * Math.PI * 2;
		selPts.push(new THREE.Vector3(Math.cos(t), 0, Math.sin(t)));
	}
	selectionRingMesh = new THREE.Line(
		new THREE.BufferGeometry().setFromPoints(selPts),
		new THREE.LineBasicMaterial({
			color: 0x38bdf8,
			transparent: true,
			opacity: 0.9,
		}),
	);
	selectionRingMesh.visible = false;
	systemRoot.add(selectionRingMesh);

	// Frame initial overview camera unless live-editing the same system
	if (!keepCam) {
		resetView(true);
	}
}

function getDefaultOverviewCameraPos() {
	const extent = currentModel?.maxExtent || 120;
	const dist = Math.max(95, extent * 1.45);
	return new THREE.Vector3(0, dist * 0.62, dist * 0.92);
}

function resetView(immediate = false) {
	if (!camera || !controls) return;
	trackedBodyKey = null;
	hasLastTrackedPos = false;
	const targetPos = new THREE.Vector3(0, 0, 0);
	const cameraPos = getDefaultOverviewCameraPos();

	if (immediate) {
		flyTarget = null;
		controls.target.copy(targetPos);
		camera.position.copy(cameraPos);
		controls.update();
	} else {
		flyTarget = { targetPos, cameraPos };
	}
}

function setTopDownView() {
	if (!camera || !controls) return;
	trackedBodyKey = null;
	hasLastTrackedPos = false;
	const extent = currentModel?.maxExtent || 120;
	const dist = Math.max(110, extent * 1.65);
	flyTarget = {
		targetPos: new THREE.Vector3(0, 0, 0),
		cameraPos: new THREE.Vector3(0, dist, 1),
	};
}

function zoomBy(factor) {
	if (!camera || !controls) return;
	flyTarget = null;
	const offset = new THREE.Vector3().subVectors(
		camera.position,
		controls.target,
	);
	const nextLen = THREE.MathUtils.clamp(offset.length() * factor, 4, 1200);
	offset.setLength(nextLen);
	camera.position.copy(controls.target).add(offset);
	controls.update();
}

const zoomIn = () => zoomBy(0.75);
const zoomOut = () => zoomBy(1.32);

function focusBody(bodyKey) {
	if (!bodyKey || !camera || !controls) {
		trackedBodyKey = null;
		hasLastTrackedPos = false;
		if (selectionRingMesh) selectionRingMesh.visible = false;
		return;
	}
	const entry = bodyEntries.get(bodyKey);
	if (!entry) return;

	entry.anchor.getWorldPosition(_tmpWorldPos);
	trackedBodyKey = bodyKey;
	lastTrackedPos.copy(_tmpWorldPos);
	hasLastTrackedPos = true;

	const dir = new THREE.Vector3()
		.subVectors(camera.position, controls.target)
		.normalize();
	if (dir.lengthSq() < 1e-4) dir.set(0.3, 0.45, 0.84).normalize();
	const desiredDist = Math.max(7, entry.focusRadius * 5.2);

	flyTarget = {
		targetPos: _tmpWorldPos.clone(),
		cameraPos: _tmpWorldPos.clone().addScaledVector(dir, desiredDist),
	};
}

// Pointer handlers
function updatePointerNDC(e) {
	if (!containerRef.value) return false;
	const rect = containerRef.value.getBoundingClientRect();
	pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
	pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
	return true;
}

function getHitMeshes() {
	const list = [];
	for (const entry of bodyEntries.values()) {
		if (entry.hitMesh) list.push(entry.hitMesh);
	}
	return list;
}

const onPointerDown = (e) => {
	if (e.button !== 0) return;
	pointerDownPos = { x: e.clientX, y: e.clientY };
	didDrag = false;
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
	const hits = raycaster.intersectObjects(getHitMeshes(), false);
	if (containerRef.value) {
		containerRef.value.style.cursor = hits.length > 0 ? "pointer" : "grab";
	}
};

const onPointerUp = (e) => {
	if (didDrag || e.button !== 0 || !camera) return;
	if (!updatePointerNDC(e)) return;

	raycaster.setFromCamera(pointerNDC, camera);
	const hits = raycaster.intersectObjects(getHitMeshes(), false);
	if (hits.length > 0) {
		const key = hits[0].object.userData.bodyKey;
		emit("select-body", key);
	} else {
		emit("select-body", null);
	}
};

// Keyboard navigation (ArrowLeft / ArrowRight: inward/outward from star; ArrowUp / ArrowDown: satellites)
const ARROW_DIRECTIONS = {
	ArrowLeft: "left",
	ArrowRight: "right",
	ArrowUp: "up",
	ArrowDown: "down",
};

const onKeyDown = (e) => {
	const dir = ARROW_DIRECTIONS[e.key];
	if (!dir || e.altKey || e.ctrlKey || e.metaKey) return;

	const target = e.target;
	const tag = target?.tagName;
	if (
		tag === "INPUT" ||
		tag === "TEXTAREA" ||
		tag === "SELECT" ||
		target?.isContentEditable
	) {
		return;
	}

	if (!currentModel) return;
	e.preventDefault();

	const nav = buildSystemNavigation(currentModel, {
		includeJumpLanes: showJumpLanes.value,
	});
	const nextKey = getNextNavigationBodyKey(nav, props.selectedBodyKey, dir);
	if (nextKey && nextKey !== props.selectedBodyKey) {
		emit("select-body", nextKey);
	}
};

// Animation Loop
let lastTime = 0;
const animate = (now) => {
	animationFrameId = requestAnimationFrame(animate);
	const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
	lastTime = now;

	const simDt = isPaused.value ? 0 : dt * currentSpeed();

	// Rotate central star
	if (centralStarMesh) {
		centralStarMesh.rotation.y += dt * 0.14;
	}

	// Orbit close-in jump apertures along their 90°-perpendicular rings
	for (const j of orbitingJumpLanes) {
		j.angle += simDt * j.data.orbitSpeed;
		j.carrier.position.set(
			Math.cos(j.angle) * j.orbitRadius,
			0,
			Math.sin(j.angle) * j.orbitRadius,
		);
	}

	// Orbit & spin planets (Keplerian motion for elliptical orbits)
	for (const p of orbitingPlanets) {
		p.angle += simDt * p.data.orbitSpeed;
		const pos = solveKeplerPosition(p.angle, p.data);
		p.carrier.position.set(pos.x, 0, pos.z);
		p.mesh.rotation.y += dt * p.data.rotationSpeed;
	}

	// Orbit & spin moons
	for (const m of orbitingMoons) {
		m.angle += simDt * m.data.orbitSpeed;
		m.carrier.position.set(
			Math.cos(m.angle) * m.data.orbitRadius,
			0,
			Math.sin(m.angle) * m.data.orbitRadius,
		);
		m.mesh.rotation.y += dt * 0.35;
	}

	// Orbit & spin bases (Keplerian motion for elliptical orbits)
	for (const b of orbitingBases) {
		b.angle += simDt * b.data.orbitSpeed;
		const pos = solveKeplerPosition(b.angle, b.data);
		b.carrier.position.set(pos.x, 0, pos.z);
		b.mesh.rotation.y += dt * 0.9;
	}

	// Slowly rotate asteroid belts
	for (const belt of beltObjects) {
		belt.points.rotation.y += simDt * belt.speed;
	}

	// Follow currently tracked moving body
	if (trackedBodyKey && controls && camera) {
		const entry = bodyEntries.get(trackedBodyKey);
		if (entry) {
			entry.anchor.getWorldPosition(_tmpWorldPos);
			if (hasLastTrackedPos) {
				_tmpDelta.subVectors(_tmpWorldPos, lastTrackedPos);
				controls.target.add(_tmpDelta);
				camera.position.add(_tmpDelta);
				if (flyTarget) {
					flyTarget.targetPos.add(_tmpDelta);
					flyTarget.cameraPos.add(_tmpDelta);
				}
			}
			lastTrackedPos.copy(_tmpWorldPos);
			hasLastTrackedPos = true;

			if (selectionRingMesh) {
				selectionRingMesh.visible = true;
				selectionRingMesh.position.copy(_tmpWorldPos);
				const pulse = 1 + 0.08 * Math.sin(now * 0.005);
				selectionRingMesh.scale.setScalar(
					Math.max(1.2, entry.focusRadius * 1.45) * pulse,
				);
				selectionRingMesh.rotation.y += dt * 0.5;
			}
		}
	} else if (selectionRingMesh) {
		selectionRingMesh.visible = false;
	}

	// Smooth fly-to tween
	if (flyTarget && camera && controls) {
		const alpha = 1 - Math.exp(-6.0 * dt);
		controls.target.lerp(flyTarget.targetPos, alpha);
		camera.position.lerp(flyTarget.cameraPos, alpha);
		if (
			controls.target.distanceTo(flyTarget.targetPos) < 0.35 &&
			camera.position.distanceTo(flyTarget.cameraPos) < 0.6
		) {
			controls.target.copy(flyTarget.targetPos);
			camera.position.copy(flyTarget.cameraPos);
			flyTarget = null;
		}
	}

	if (controls) controls.update();

	renderer.render(scene, camera);
	labelRenderer.render(scene, camera);
};

onMounted(() => {
	const container = containerRef.value;
	if (!container) return;

	const width = container.clientWidth || window.innerWidth;
	const height = container.clientHeight || window.innerHeight;

	scene = new THREE.Scene();
	scene.background = new THREE.Color(getBgColor());

	camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 4500);

	renderer = new THREE.WebGLRenderer({
		antialias: true,
		powerPreference: "high-performance",
	});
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
	controls.enableDamping = true;
	controls.dampingFactor = 0.08;
	controls.minDistance = 4;
	controls.maxDistance = 1200;
	controls.addEventListener("start", () => {
		flyTarget = null;
	});

	glowTexture = createGlowTexture();
	starTexture = createStarTexture();
	haloGeo = new THREE.PlaneGeometry(1, 1);
	sharedResources.add(glowTexture);
	sharedResources.add(starTexture);
	sharedResources.add(haloGeo);

	starfieldPoints = createStarfield();
	scene.add(starfieldPoints);

	buildSystemScene();

	if (props.selectedBodyKey) {
		focusBody(props.selectedBodyKey);
	}

	renderer.domElement.addEventListener("pointerdown", onPointerDown);
	window.addEventListener("pointermove", onPointerMove);
	window.addEventListener("pointerup", onPointerUp);
	window.addEventListener("keydown", onKeyDown);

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

watch(
	() => [props.system, props.connections],
	() => {
		buildSystemScene(true);
		if (props.selectedBodyKey) {
			focusBody(props.selectedBodyKey);
		}
	},
	{ deep: true },
);

watch(
	() => props.selectedBodyKey,
	(nextKey) => {
		if (nextKey) {
			focusBody(nextKey);
		} else {
			trackedBodyKey = null;
			hasLastTrackedPos = false;
			if (selectionRingMesh) selectionRingMesh.visible = false;
		}
	},
);

watch(
	() => props.theme,
	() => {
		if (scene) {
			scene.background = new THREE.Color(getBgColor());
		}
	},
);
</script>

<template>
	<div
		ref="containerRef"
		class="w-full h-full z-0 isolate select-none outline-none relative bg-slate-950 dark:bg-space-950 transition-colors duration-200 overflow-hidden"
	>
		<!-- Orrery Controls Toolbar -->
		<div
			class="absolute bottom-6 left-6 z-10 flex items-center gap-1.5 bg-white/85 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 backdrop-blur p-2 rounded-xl shadow-lg transition-all"
		>
			<button
				type="button"
				@click="togglePause"
				:aria-label="isPaused ? 'Resume orbital motion' : 'Pause orbital motion'"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
				:title="isPaused ? 'Play Orbits' : 'Pause Orbits'"
			>
				<Play v-if="isPaused" class="w-4 h-4" />
				<Pause v-else class="w-4 h-4" />
			</button>

			<button
				type="button"
				@click="cycleSpeed"
				aria-label="Cycle orbital speed"
				class="px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1 text-xs font-mono font-bold"
				title="Orbital Speed Multiplier"
			>
				<FastForward class="w-3.5 h-3.5" />
				{{ speedOptions[speedIndex] }}×
			</button>

			<div class="h-4 w-px bg-slate-200 dark:bg-slate-800"></div>

			<button
				type="button"
				@click="toggleLabels"
				:aria-pressed="showLabels"
				aria-label="Toggle body labels"
				:class="[
					'p-2 rounded-lg transition-colors',
					showLabels
						? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
						: 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400',
				]"
				title="Toggle Labels"
			>
				<Tag class="w-4 h-4" />
			</button>

			<button
				type="button"
				@click="toggleOrbits"
				:aria-pressed="showOrbits"
				aria-label="Toggle orbit lines"
				:class="[
					'p-2 rounded-lg transition-colors',
					showOrbits
						? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
						: 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400',
				]"
				title="Toggle Orbit Paths"
			>
				<OrbitIcon class="w-4 h-4" />
			</button>

			<button
				type="button"
				@click="toggleJumpLanes"
				:aria-pressed="showJumpLanes"
				aria-label="Toggle jump lane orbits"
				:class="[
					'p-2 rounded-lg transition-colors',
					showJumpLanes
						? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
						: 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400',
				]"
				title="Toggle Jump Lane Orbits"
			>
				<ArrowUpRight class="w-4 h-4" />
			</button>

			<div class="h-4 w-px bg-slate-200 dark:bg-slate-800"></div>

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
			<button
				type="button"
				@click="setTopDownView"
				aria-label="Top-down view"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1.5 text-xs font-mono font-bold"
				title="Top-Down Orbital Plane"
			>
				<Compass class="w-4 h-4" />
				TOP
			</button>
			<button
				type="button"
				@click="resetView(false)"
				aria-label="Re-center system view"
				class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors flex items-center gap-1.5 text-xs font-mono font-bold"
				title="Re-center System"
			>
				<Minimize2 class="w-4 h-4" />
				RESET
			</button>
		</div>
	</div>
</template>

<style>
.sys-label {
	font-family: "JetBrains Mono", monospace;
	letter-spacing: 0.05em;
	white-space: nowrap;
	pointer-events: none;
	user-select: none;
	text-shadow: 0 1px 4px rgba(2, 6, 23, 0.95);
}

.sys-label-star {
	font-family: "Orbitron", sans-serif;
	font-size: 11px;
	font-weight: 800;
	color: #f8fafc;
}

.sys-label-bh {
	font-family: "Orbitron", sans-serif;
	font-size: 11px;
	font-weight: 800;
	color: #e2e8f0;
}

.sys-label-planet {
	font-size: 10px;
	font-weight: 600;
	color: #e2e8f0;
}

.sys-label-procedural {
	font-size: 9px;
	font-weight: 500;
	color: #94a3b8;
	opacity: 0.78;
}

.sys-label-moon {
	font-size: 9px;
	font-weight: 500;
	color: #a5b4fc;
}

.sys-label-base {
	font-size: 9px;
	font-weight: 600;
	color: #6ee7b7;
}

.sys-label-jump {
	font-size: 9px;
	font-weight: 700;
	letter-spacing: 0.08em;
}
</style>
