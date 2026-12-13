<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { Sun, Moon, Database, ArrowLeft } from "lucide-vue-next";

import Starmap from "./components/Starmap.vue";
import SystemView from "./components/SystemView.vue";
import ControlPanel from "./components/ControlPanel.vue";
import SystemInspector from "./components/SystemInspector.vue";
import { findShortestPath, filterSystems } from "./utils/pathfinding.js";
import { DEFAULT_STAR_CLASS, getStarClassColor } from "./constants/stars.js";
import {
	parseRouteHash,
	formatRouteHash,
	resolveRoute,
	hashesMatch,
} from "./utils/router.js";

import systemsDataRaw from "./data/systems.json";
import connectionsDataRaw from "./data/connections.json";
import factionsDataRaw from "./data/factions.json";

import pkg from "../package.json";

// Draft persistence & unsaved-changes tracking
const DRAFT_STORAGE_KEY = "starmap_draft_v2";

const loadInitialData = () => {
	try {
		const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
		if (raw) {
			const parsed = JSON.parse(raw);
			if (
				Array.isArray(parsed?.systems) &&
				Array.isArray(parsed?.connections) &&
				Array.isArray(parsed?.factions)
			) {
				return {
					systems: parsed.systems.map((s) => ({ z: 0, ...s })),
					connections: parsed.connections,
					factions: parsed.factions.map((f) => ({ z: 0, ...f })),
					hasDraft: true,
				};
			}
		}
	} catch {
		// Ignore malformed draft in localStorage
	}
	return {
		systems: structuredClone(systemsDataRaw),
		connections: structuredClone(connectionsDataRaw),
		factions: structuredClone(factionsDataRaw),
		hasDraft: false,
	};
};

const initialData = loadInitialData();

// Reactive State
const version = pkg.version;
const systemsData = ref(initialData.systems);
const connectionsData = ref(initialData.connections);
const factionsData = ref(initialData.factions);
const hasUnsavedChanges = ref(initialData.hasDraft);

let draftSaveTimer = null;
const markDirty = () => {
	hasUnsavedChanges.value = true;
	if (draftSaveTimer !== null) clearTimeout(draftSaveTimer);
	draftSaveTimer = setTimeout(() => {
		try {
			localStorage.setItem(
				DRAFT_STORAGE_KEY,
				JSON.stringify({
					systems: systemsData.value,
					connections: connectionsData.value,
					factions: factionsData.value,
				}),
			);
		} catch {
			// Ignore quota errors
		}
	}, 300);
};

const discardDraft = () => {
	if (
		!confirm(
			"Discard all unsaved edits and restore the original map datasets?",
		)
	) {
		return;
	}
	if (draftSaveTimer !== null) clearTimeout(draftSaveTimer);
	localStorage.removeItem(DRAFT_STORAGE_KEY);
	systemsData.value = structuredClone(systemsDataRaw);
	connectionsData.value = structuredClone(connectionsDataRaw);
	factionsData.value = structuredClone(factionsDataRaw);
	hasUnsavedChanges.value = false;
	selectedSystemId.value = null;
	viewMode.value = "galaxy";
	selectedBodyKey.value = null;
	originId.value = null;
	destinationId.value = null;
};

const initialRoute = resolveRoute(parseRouteHash(window.location.hash), {
	systems: initialData.systems,
	connections: initialData.connections,
});

const searchQuery = ref("");
const selectedFactionId = ref("");
const selectedSystemId = ref(initialRoute.selectedSystemId);
const hoveredSystemId = ref(null);
const viewMode = ref(initialRoute.viewMode); // "galaxy" | "system"
const selectedBodyKey = ref(initialRoute.selectedBodyKey);
const originId = ref(null);
const destinationId = ref(null);
const theme = ref("dark");
const isEditMode = ref(false);
const jumpCoreLevel = ref(4);

// Hyperlane toggles
const activeLanes = ref({
	"class 1": true,
	"class 2": true,
	"class 3": true,
	"class 4": true,
});

// Compute connections based on active lane filters
const activeConnections = computed(() => {
	return connectionsData.value.filter((conn) => activeLanes.value[conn.type]);
});

// Search & Filter systems
const filteredSystems = computed(() => {
	return filterSystems(systemsData.value, {
		factionId: selectedFactionId.value,
		searchQuery: searchQuery.value,
	});
});

const systemsById = computed(() => {
	return new Map(systemsData.value.map((s) => [s.id, s]));
});

// Get system & faction record for the active inspector selection
const selectedSystem = computed(() => {
	return systemsById.value.get(selectedSystemId.value) || null;
});

const selectedSystemFaction = computed(() => {
	if (!selectedSystem.value) return null;
	return (
		factionsData.value.find((f) => f.id === selectedSystem.value.faction) ||
		null
	);
});

const shortestPath = computed(() => {
	return findShortestPath(
		systemsById.value,
		activeConnections.value,
		originId.value,
		destinationId.value,
		jumpCoreLevel.value,
	);
});

// Event Handlers
const handleSelectSystem = (sysId) => {
	selectedSystemId.value = sysId;
	selectedBodyKey.value = null;
	if (!sysId) {
		viewMode.value = "galaxy";
	}
};

const openSystemView = () => {
	if (!selectedSystem.value) return;
	selectedBodyKey.value = null;
	viewMode.value = "system";
};

const returnToGalaxy = () => {
	viewMode.value = "galaxy";
	selectedBodyKey.value = null;
};

const handleSelectBody = (bodyKey) => {
	selectedBodyKey.value = bodyKey;
};

const handleHoverSystem = (sysId) => {
	hoveredSystemId.value = sysId;
};

const toggleLaneType = (type) => {
	activeLanes.value[type] = !activeLanes.value[type];
};

const setRouteOrigin = (sysId) => {
	originId.value = sysId;
};

const setRouteDestination = (sysId) => {
	destinationId.value = sysId;
};

const swapRoutePoints = () => {
	const temp = originId.value;
	originId.value = destinationId.value;
	destinationId.value = temp;
};

const clearRouteSelection = () => {
	originId.value = null;
	destinationId.value = null;
};

const handleUpdateSystem = (updatedSystem) => {
	const index = systemsData.value.findIndex((s) => s.id === updatedSystem.id);
	if (index !== -1) {
		systemsData.value[index] = updatedSystem;
		markDirty();
	}
};

const handleDeleteSystem = (sysId) => {
	if (!confirm(`Are you sure you want to delete ${sysId}?`)) return;

	// Remove system
	systemsData.value = systemsData.value.filter((s) => s.id !== sysId);

	// Remove associated connections
	connectionsData.value = connectionsData.value.filter(
		(c) => c.from !== sysId && c.to !== sysId,
	);

	if (selectedSystemId.value === sysId) {
		selectedSystemId.value = null;
		viewMode.value = "galaxy";
		selectedBodyKey.value = null;
	}
	if (originId.value === sysId) originId.value = null;
	if (destinationId.value === sysId) destinationId.value = null;
	markDirty();
};

const handleAddSystem = () => {
	const newId = `new_system_${Date.now()}`;
	const newSystem = {
		id: newId,
		name: "New System",
		type: "star",
		starClass: DEFAULT_STAR_CLASS,
		color: getStarClassColor(DEFAULT_STAR_CLASS, "star"),
		x: 0,
		y: 0,
		z: 0,
		faction: "",
		planets: [],
		bases: [],
		description: "Newly discovered star system.",
	};
	systemsData.value.push(newSystem);
	selectedSystemId.value = newId;
	markDirty();
};

const handleAddConnection = ({ from, to, type }) => {
	const existing = connectionsData.value.find(
		(c) => (c.from === from && c.to === to) || (c.from === to && c.to === from),
	);

	if (existing) {
		existing.type = type;
	} else {
		connectionsData.value.push({ from, to, type });
	}
	markDirty();
};

const handleUpdateFaction = (updatedFaction) => {
	const index = factionsData.value.findIndex((f) => f.id === updatedFaction.id);
	if (index !== -1) {
		factionsData.value[index] = updatedFaction;
		markDirty();
	}
};

const handleRemoveConnection = ({ from, to }) => {
	connectionsData.value = connectionsData.value.filter(
		(c) =>
			!((c.from === from && c.to === to) || (c.from === to && c.to === from)),
	);
	markDirty();
};

const isDevServer = import.meta.env.DEV;
const saveStatus = ref("idle"); // "idle" | "saving" | "saved" | "error"
let saveStatusTimer = null;

const saveDataToProject = async () => {
	if (saveStatus.value === "saving") return;
	saveStatus.value = "saving";
	if (saveStatusTimer !== null) clearTimeout(saveStatusTimer);

	try {
		const res = await fetch("/__save-data", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				systems: systemsData.value,
				connections: connectionsData.value,
				factions: factionsData.value,
			}),
		});
		if (!res.ok) {
			throw new Error(`HTTP ${res.status}`);
		}
		hasUnsavedChanges.value = false;
		if (draftSaveTimer !== null) clearTimeout(draftSaveTimer);
		localStorage.removeItem(DRAFT_STORAGE_KEY);
		saveStatus.value = "saved";
		saveStatusTimer = setTimeout(() => {
			saveStatus.value = "idle";
		}, 2000);
	} catch {
		saveStatus.value = "error";
		saveStatusTimer = setTimeout(() => {
			saveStatus.value = "idle";
		}, 3000);
	}
};

const downloadData = () => {
	const data = {
		systems: systemsData.value,
		connections: connectionsData.value,
		factions: factionsData.value,
	};

	Object.entries(data).forEach(([key, value], idx) => {
		setTimeout(() => {
			const blob = new Blob([JSON.stringify(value, null, "\t")], {
				type: "application/json",
			});
			const url = URL.createObjectURL(blob);
			const a = document.createElement("a");
			a.href = url;
			a.download = `${key}.json`;
			document.body.appendChild(a);
			a.click();
			document.body.removeChild(a);
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		}, idx * 150);
	});

	hasUnsavedChanges.value = false;
	localStorage.removeItem(DRAFT_STORAGE_KEY);
};

const toggleEditMode = () => {
	isEditMode.value = !isEditMode.value;
};

// Class-based Theme Toggler
const toggleTheme = () => {
	theme.value = theme.value === "dark" ? "light" : "dark";
	applyTheme();
};

const applyTheme = () => {
	if (theme.value === "dark") {
		document.documentElement.classList.add("dark");
		localStorage.setItem("theme", "dark");
	} else {
		document.documentElement.classList.remove("dark");
		localStorage.setItem("theme", "light");
	}
};

const handleKeyDown = (e) => {
	if (e.altKey && e.shiftKey && e.code === "KeyE") {
		toggleEditMode();
		return;
	}
	if (e.code === "Escape" && viewMode.value === "system") {
		const tag = e.target?.tagName;
		if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
		if (selectedBodyKey.value) {
			selectedBodyKey.value = null;
		} else {
			returnToGalaxy();
		}
	}
};

const handleBeforeUnload = (e) => {
	if (!hasUnsavedChanges.value) return;
	e.preventDefault();
	e.returnValue = "";
};

const syncStateFromHash = () => {
	const resolved = resolveRoute(parseRouteHash(window.location.hash), {
		systemsById: systemsById.value,
		systems: systemsData.value,
		connections: connectionsData.value,
	});
	const canonicalHash = formatRouteHash(resolved);
	if (
		window.location.hash &&
		!hashesMatch(window.location.hash, canonicalHash)
	) {
		window.history.replaceState(null, "", canonicalHash);
	}
	selectedSystemId.value = resolved.selectedSystemId;
	viewMode.value = resolved.viewMode;
	selectedBodyKey.value = resolved.selectedBodyKey;
};

watch([viewMode, selectedSystemId, selectedBodyKey], ([mode, sysId, bodyKey]) => {
	const targetHash = formatRouteHash({
		viewMode: mode,
		selectedSystemId: sysId,
		selectedBodyKey: bodyKey,
	});
	if (!hashesMatch(window.location.hash, targetHash)) {
		window.location.hash = targetHash;
	}
});

// Run on init
onMounted(() => {
	const savedTheme = localStorage.getItem("theme");
	theme.value = savedTheme ? savedTheme : "dark";
	applyTheme();

	// Normalize non-canonical or invalid initial hash without adding a history entry
	const initialCanonicalHash = formatRouteHash({
		viewMode: viewMode.value,
		selectedSystemId: selectedSystemId.value,
		selectedBodyKey: selectedBodyKey.value,
	});
	if (
		window.location.hash &&
		!hashesMatch(window.location.hash, initialCanonicalHash)
	) {
		window.history.replaceState(null, "", initialCanonicalHash);
	}

	// Hidden shortcut to toggle edit mode: Alt + Shift + E
	window.addEventListener("keydown", handleKeyDown);
	window.addEventListener("beforeunload", handleBeforeUnload);
	window.addEventListener("hashchange", syncStateFromHash);
});

onUnmounted(() => {
	window.removeEventListener("keydown", handleKeyDown);
	window.removeEventListener("beforeunload", handleBeforeUnload);
	window.removeEventListener("hashchange", syncStateFromHash);
	if (draftSaveTimer !== null) clearTimeout(draftSaveTimer);
	if (saveStatusTimer !== null) clearTimeout(saveStatusTimer);
});
</script>

<template>
	<div
		class="h-screen w-screen flex flex-col relative overflow-hidden bg-slate-50 dark:bg-space-950 text-slate-800 dark:text-slate-100 transition-colors duration-200"
	>
		<!-- TOP APPLICATION HEADBAR -->
		<header
			class="h-14 w-full px-6 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-space-900/60 backdrop-blur z-20 select-none"
		>
			<!-- Title & Branding -->
			<div class="flex items-center gap-3">
				<div
					class="p-1.5 rounded-lg bg-blue-500/10 border border-blue-500/30 flex items-center justify-center"
				>
					<Database class="w-[18px] h-[18px] text-blue-500" />
				</div>
				<div>
					<h1
						class="text-sm font-display font-black tracking-widest text-slate-900 dark:text-white uppercase flex items-center gap-2"
					>
						🌌 STARNAV
						<button
							type="button"
							@click="toggleEditMode"
							:aria-pressed="isEditMode"
							aria-label="Toggle edit mode"
							class="cursor-pointer select-none text-blue-500 text-xs font-bold font-mono px-1.5 py-0.5 bg-blue-500/10 rounded-md border border-blue-500/20 hover:bg-blue-500/20 transition-colors"
							title="System Version (Click to toggle Edit Mode)"
						>
							V{{ version }}
						</button>
					</h1>
				</div>

				<!-- Back to Galaxy Map button when inside System View -->
				<button
					v-if="viewMode === 'system'"
					type="button"
					@click="returnToGalaxy"
					class="ml-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold flex items-center gap-1.5 transition-colors"
				>
					<ArrowLeft class="w-3.5 h-3.5" />
					GALAXY MAP
				</button>
			</div>

			<!-- Live Sentry Banner / System Breadcrumb -->
			<div
				class="hidden md:flex items-center gap-2 text-[10px] font-mono tracking-widest text-slate-400 dark:text-slate-500 uppercase"
			>
				<span
					class="w-1.5 h-1.5 rounded-full animate-pulse"
					:class="viewMode === 'system' ? 'bg-cyan-400' : 'bg-emerald-500'"
				></span>
				<template v-if="viewMode === 'system' && selectedSystem">
					SYSTEM ORRERY // {{ selectedSystem.name }}
				</template>
				<template v-else>
					TRANSIT ARRAYS OPERATIONAL // GRID LOAD STABLE
				</template>
			</div>

			<!-- Quick Actions (Theme Switch) -->
			<div class="flex items-center gap-2">
				<button
					v-if="isEditMode && hasUnsavedChanges"
					@click="discardDraft"
					class="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/40 text-red-600 dark:text-red-400 text-xs font-bold font-mono hover:bg-red-500/20 transition-colors"
					title="Discard Unsaved Draft"
				>
					DISCARD DRAFT
				</button>

				<button
					v-if="isEditMode && isDevServer"
					type="button"
					@click="saveDataToProject"
					:disabled="saveStatus === 'saving'"
					:class="[
						'px-3 py-2 rounded-lg text-white border transition-colors flex items-center gap-2 text-xs font-bold font-mono',
						saveStatus === 'saved'
							? 'bg-emerald-600 border-emerald-500'
							: saveStatus === 'error'
								? 'bg-red-600 border-red-500'
								: hasUnsavedChanges
									? 'bg-blue-500 hover:bg-blue-600 border-blue-600 animate-pulse'
									: 'bg-blue-500/80 hover:bg-blue-600 border-blue-600',
					]"
					title="Write JSON directly to src/data/"
				>
					{{
						saveStatus === "saving"
							? "SAVING..."
							: saveStatus === "saved"
								? "SAVED TO SRC/DATA"
								: saveStatus === "error"
									? "SAVE FAILED"
									: "SAVE DATA"
					}}
				</button>

				<button
					v-else-if="isEditMode"
					type="button"
					@click="downloadData"
					class="px-3 py-2 rounded-lg bg-blue-500 hover:bg-blue-600 text-white border border-blue-600 transition-colors flex items-center gap-2 text-xs font-bold font-mono animate-pulse"
					title="Download JSON Data"
				>
					DOWNLOAD DATA
				</button>

				<button
					v-if="isEditMode"
					@click="toggleEditMode"
					class="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/50 text-amber-600 dark:text-amber-400 text-xs font-bold font-mono hover:bg-amber-500/20 transition-colors"
					title="Exit Edit Mode"
				>
					EXIT EDITING
				</button>

				<div class="w-px h-6 bg-slate-200 dark:bg-slate-800 mx-1"></div>

				<button
					type="button"
					@click="toggleTheme"
					aria-label="Toggle color theme"
					class="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/50 transition-colors flex items-center justify-center"
					title="Toggle Color Theme"
				>
					<Sun v-if="theme === 'dark'" class="w-[18px] h-[18px]" />
					<Moon v-else class="w-[18px] h-[18px]" />
				</button>
			</div>
		</header>

		<!-- CONTENT WORKSPACE AREA -->
		<main class="flex-1 w-full relative overflow-hidden">
			<!-- Interactive 3D Galaxy Starmap -->
			<Starmap
				v-if="viewMode === 'galaxy'"
				:systems="systemsData"
				:filtered-systems="filteredSystems"
				:connections="activeConnections"
				:factions="factionsData"
				:selected-system-id="selectedSystemId"
				:hovered-system-id="hoveredSystemId"
				:shortest-path="shortestPath"
				:origin-id="originId"
				:destination-id="destinationId"
				:is-edit-mode="isEditMode"
				:theme="theme"
				@select-system="handleSelectSystem"
				@hover-system="handleHoverSystem"
				@update-system="handleUpdateSystem"
			/>

			<!-- Interactive 3D Individual Star System Orrery -->
			<SystemView
				v-else-if="viewMode === 'system' && selectedSystem"
				:system="selectedSystem"
				:systems="systemsData"
				:connections="connectionsData"
				:selected-body-key="selectedBodyKey"
				:theme="theme"
				@select-body="handleSelectBody"
				@back-to-galaxy="returnToGalaxy"
			/>

			<!-- Left Console Control Panel (Galaxy View only) -->
			<ControlPanel
				v-if="viewMode === 'galaxy'"
				:systems="systemsData"
				:connections="connectionsData"
				:factions="factionsData"
				v-model:searchQuery="searchQuery"
				v-model:selectedFactionId="selectedFactionId"
				:active-lanes="activeLanes"
				:origin-id="originId"
				:destination-id="destinationId"
				:shortest-path="shortestPath"
				:is-edit-mode="isEditMode"
				:version="version"
				v-model:jumpCoreLevel="jumpCoreLevel"
				@toggle-lane="toggleLaneType"
				@swap-route="swapRoutePoints"
				@clear-route="clearRouteSelection"
				@select-system="handleSelectSystem"
				@add-system="handleAddSystem"
				@add-connection="handleAddConnection"
				@update-faction="handleUpdateFaction"
			/>

			<!-- Right Slideway Inspector Sidebar -->
			<SystemInspector
				:system="selectedSystem"
				:faction="selectedSystemFaction"
				:systems="systemsData"
				:connections="connectionsData"
				:factions="factionsData"
				:origin-id="originId"
				:destination-id="destinationId"
				:is-edit-mode="isEditMode"
				:view-mode="viewMode"
				:selected-body-key="selectedBodyKey"
				@close="handleSelectSystem(null)"
				@select-system="handleSelectSystem"
				@set-origin="setRouteOrigin"
				@set-destination="setRouteDestination"
				@update-system="handleUpdateSystem"
				@delete-system="handleDeleteSystem"
				@add-connection="handleAddConnection"
				@remove-connection="handleRemoveConnection"
				@open-system-view="openSystemView"
				@back-to-galaxy="returnToGalaxy"
				@select-body="handleSelectBody"
			/>
		</main>
	</div>
</template>
