<script setup>
import { computed, ref } from "vue";
import {
	Search,
	Compass,
	Shield,
	Route,
	ArrowRight,
	X,
	RefreshCw,
	Layers,
	SlidersHorizontal,
	AlertTriangle,
} from "lucide-vue-next";
import { getLaneColor } from "../constants/lanes.js";
import { getStarColor } from "../constants/stars.js";
import {
	calculateDistanceLY,
	calculateRouteStats,
	validateLaneClass,
} from "../utils/pathfinding.js";

const isMobileOpen = ref(false);

const props = defineProps({
	systems: {
		type: Array,
		required: true,
	},
	connections: {
		type: Array,
		default: () => [],
	},
	factions: {
		type: Array,
		required: true,
	},
	searchQuery: {
		type: String,
		required: true,
	},
	selectedFactionId: {
		type: String,
		required: true,
	},
	activeLanes: {
		type: Object,
		required: true,
	},
	originId: {
		type: String,
		default: null,
	},
	destinationId: {
		type: String,
		default: null,
	},
	shortestPath: {
		type: Array,
		default: null,
	},
	isEditMode: {
		type: Boolean,
		default: false,
	},
	version: {
		type: String,
		default: "1.0.0",
	},
	jumpCoreLevel: {
		type: Number,
		default: 4,
	},
});

const emit = defineEmits([
	"update:searchQuery",
	"update:selectedFactionId",
	"update:jumpCoreLevel",
	"toggle-lane",
	"swap-route",
	"clear-route",
	"select-system",
	"add-system",
	"add-connection",
	"update-faction",
]);

// Ignore transient non-numeric input (e.g. a cleared field) instead of storing NaN
const updateFactionNumber = (fac, field, raw) => {
	const value = parseInt(raw);
	if (Number.isNaN(value)) return;
	emit("update-faction", { ...fac, [field]: value });
};

const systemsById = computed(
	() => new Map(props.systems.map((s) => [s.id, s])),
);

// Only list factions that have at least one system assigned (exclude label-only factions)
const factionsWithSystems = computed(() => {
	const assignedFactionIds = new Set(
		props.systems.map((s) => s.faction).filter(Boolean),
	);
	return props.factions.filter((f) => assignedFactionIds.has(f.id));
});

// Find actual system records for origin/destination
const originSystem = computed(() => systemsById.value.get(props.originId));
const destinationSystem = computed(() =>
	systemsById.value.get(props.destinationId),
);

// Generate path steps list with transit details
const routeSteps = computed(() => {
	if (!props.shortestPath || props.shortestPath.length === 0) return [];
	const byId = systemsById.value;
	return props.shortestPath.map((id) => byId.get(id)).filter(Boolean);
});

// Straight-line distance between selected origin and destination (even if no path exists)
const directDistanceLy = computed(() => {
	if (!originSystem.value || !destinationSystem.value) return null;
	return calculateDistanceLY(originSystem.value, destinationSystem.value);
});

// Calculate statistics for the solved path
const routeStats = computed(() => calculateRouteStats(routeSteps.value));

// Audit all connections against distance & black-hole class rules (Edit Mode)
const laneWarnings = computed(() => {
	if (!props.isEditMode) return [];
	const byId = systemsById.value;
	const warnings = [];
	for (const conn of props.connections) {
		const fromSys = byId.get(conn.from);
		const toSys = byId.get(conn.to);
		const validation = validateLaneClass(fromSys, toSys, conn.type);
		if (validation) {
			warnings.push({
				key: `${conn.from}-${conn.to}`,
				from: fromSys,
				to: toSys,
				currentType: conn.type,
				...validation,
			});
		}
	}
	return warnings;
});

const fixAllLaneWarnings = () => {
	for (const w of laneWarnings.value) {
		emit("add-connection", {
			from: w.from.id,
			to: w.to.id,
			type: w.expected,
		});
	}
};
</script>

<template>
	<!-- Mobile Console Toggle Button -->
	<button
		v-if="!isMobileOpen"
		type="button"
		@click="isMobileOpen = true"
		aria-label="Open navigation console"
		class="md:hidden fixed top-16 left-3 z-30 p-2.5 rounded-xl bg-white/90 dark:bg-space-900/90 border border-slate-200 dark:border-slate-800 backdrop-blur shadow-lg text-slate-700 dark:text-slate-200 flex items-center gap-2 text-xs font-mono font-bold"
	>
		<SlidersHorizontal class="w-4 h-4 text-blue-500" />
		CONSOLE
	</button>

	<aside
		aria-label="Navigation Console"
		:class="[
			'fixed top-16 md:top-20 left-2 md:left-4 bottom-2 md:bottom-4 w-[calc(100vw-1rem)] max-w-80 z-30 bg-white/90 dark:bg-space-900/90 border border-slate-200 dark:border-slate-800/80 backdrop-blur rounded-xl shadow-2xl flex-col overflow-hidden text-slate-800 dark:text-slate-100 font-sans',
			isMobileOpen ? 'flex' : 'hidden md:flex',
		]"
	>
		<!-- Title Header -->
		<div
			class="p-4 border-b border-slate-200 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-950/40 flex items-center justify-between"
		>
			<div class="flex items-center gap-2">
				<Compass class="w-5 h-5 text-blue-500 animate-pulse" />
				<h2
					class="text-sm font-display font-bold tracking-widest text-slate-700 dark:text-slate-200 uppercase"
				>
					Navigation Console
				</h2>
			</div>
			<button
				type="button"
				@click="isMobileOpen = false"
				aria-label="Close navigation console"
				class="md:hidden p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
			>
				<X class="w-4 h-4" />
			</button>
		</div>

		<!-- Scrollable Control Content -->
		<div class="flex-1 overflow-y-auto p-4 space-y-5 custom-scrollbar">
			<!-- 0. Add System (Edit Mode Only) -->
			<div v-if="isEditMode" class="pb-2">
				<button
					@click="emit('add-system')"
					class="w-full py-2 px-3 bg-amber-500 hover:bg-amber-600 text-slate-900 rounded-lg text-xs font-mono font-bold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20"
				>
					+ REGISTER NEW SYSTEM
				</button>
			</div>

			<!-- Lane Class Warnings (Edit Mode Only) -->
			<div
				v-if="isEditMode && laneWarnings.length > 0"
				class="space-y-2.5 bg-amber-500/10 dark:bg-amber-950/30 p-3 rounded-lg border border-amber-500/40"
			>
				<div class="flex items-center justify-between gap-2">
					<span
						class="text-[10px] font-mono tracking-widest text-amber-700 dark:text-amber-400 font-bold uppercase flex items-center gap-1.5"
					>
						<AlertTriangle class="w-3.5 h-3.5 shrink-0" />
						Lane Warnings ({{ laneWarnings.length }})
					</span>
					<button
						type="button"
						@click="fixAllLaneWarnings"
						class="text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 transition-colors"
					>
						FIX ALL
					</button>
				</div>
				<div class="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-0.5">
					<div
						v-for="w in laneWarnings"
						:key="w.key"
						class="p-2 rounded bg-white/80 dark:bg-slate-950/60 border border-amber-500/30 space-y-1.5 text-[10px]"
					>
						<div class="flex items-center justify-between gap-1">
							<button
								type="button"
								@click="emit('select-system', w.from.id)"
								class="font-semibold text-slate-800 dark:text-slate-100 hover:text-blue-500 dark:hover:text-blue-400 truncate text-left"
								:title="`Inspect ${w.from.name}`"
							>
								{{ w.from.name }} ↔ {{ w.to.name }}
							</button>
							<span class="font-mono text-slate-500 shrink-0">
								{{ w.distanceLy.toFixed(1) }} ly
							</span>
						</div>
						<div class="flex items-center justify-between gap-2">
							<span class="font-mono text-[9px] text-amber-700 dark:text-amber-400">
								{{ w.reason }} ({{ w.currentType }})
							</span>
							<button
								type="button"
								@click="
									emit('add-connection', {
										from: w.from.id,
										to: w.to.id,
										type: w.expected,
									})
								"
								class="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 dark:text-amber-300 border border-amber-500/40 shrink-0 transition-colors"
							>
								→ {{ w.expected }}
							</button>
						</div>
					</div>
				</div>
			</div>

			<!-- Faction Editor (Edit Mode Only) -->
			<div
				v-if="isEditMode"
				class="space-y-3 bg-slate-100/50 dark:bg-slate-950/30 p-3 rounded-lg border border-slate-200/50 dark:border-slate-800/40"
			>
				<label
					class="text-[10px] font-mono tracking-widest text-slate-500 dark:text-slate-400 font-bold uppercase block"
				>
					Faction Labels Editor
				</label>
				<div class="space-y-4">
					<div
						v-for="fac in factions"
						:key="fac.id"
						class="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800 last:border-0 last:pb-0"
					>
						<div class="flex items-center justify-between">
							<input
								type="text"
								:value="fac.name"
								@input="
									emit('update-faction', { ...fac, name: $event.target.value })
								"
								class="bg-transparent border-b border-slate-300 dark:border-slate-700 text-xs font-bold outline-none focus:border-blue-500 w-32"
							/>
							<span class="text-[9px] font-mono text-slate-500"
								>ID: {{ fac.id }}</span
							>
						</div>
						<div class="grid grid-cols-2 gap-2">
							<div class="flex items-center gap-1">
								<span class="text-[8px] font-mono text-slate-500">X:</span>
								<input
									type="number"
									:value="fac.x"
									@input="updateFactionNumber(fac, 'x', $event.target.value)"
									class="bg-slate-200 dark:bg-slate-900 text-[10px] rounded px-1 w-full outline-none"
								/>
							</div>
							<div class="flex items-center gap-1">
								<span class="text-[8px] font-mono text-slate-500">Y:</span>
								<input
									type="number"
									:value="fac.y"
									@input="updateFactionNumber(fac, 'y', $event.target.value)"
									class="bg-slate-200 dark:bg-slate-900 text-[10px] rounded px-1 w-full outline-none"
								/>
							</div>
							<div class="flex items-center gap-1">
								<span class="text-[8px] font-mono text-slate-500">Z:</span>
								<input
									type="number"
									:value="fac.z ?? 0"
									@input="updateFactionNumber(fac, 'z', $event.target.value)"
									class="bg-slate-200 dark:bg-slate-900 text-[10px] rounded px-1 w-full outline-none"
								/>
							</div>
							<div class="flex items-center gap-1">
								<span class="text-[8px] font-mono text-slate-500">S:</span>
								<input
									type="number"
									:value="fac.fontSize"
									@input="updateFactionNumber(fac, 'fontSize', $event.target.value)"
									class="bg-slate-200 dark:bg-slate-900 text-[10px] rounded px-1 w-full outline-none"
								/>
							</div>
							<div class="flex items-center gap-1">
								<span class="text-[8px] font-mono text-slate-500">R:</span>
								<input
									type="number"
									:value="fac.rotate"
									@input="updateFactionNumber(fac, 'rotate', $event.target.value)"
									class="bg-slate-200 dark:bg-slate-900 text-[10px] rounded px-1 w-full outline-none"
								/>
							</div>
						</div>
					</div>
				</div>
			</div>

			<!-- 1. Search Bar -->
			<div class="space-y-1.5">
				<label
					class="text-[10px] font-mono tracking-widest text-slate-500 dark:text-slate-400 font-bold uppercase block"
				>
					Stellar Search
				</label>
				<div class="relative">
					<input
						:value="searchQuery"
						@input="emit('update:searchQuery', $event.target.value)"
						type="text"
						placeholder="Search system, planets, bases..."
						class="w-full bg-white dark:bg-slate-950/60 text-sm py-2 pl-9 pr-8 border border-slate-200 dark:border-slate-800 rounded-lg outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all font-sans placeholder-slate-400 dark:placeholder-slate-600 text-slate-900 dark:text-slate-100"
					/>
					<Search
						class="w-4 h-4 text-slate-400 dark:text-slate-600 absolute left-3 top-2.5"
					/>
					<button
						type="button"
						v-if="searchQuery"
						@click="emit('update:searchQuery', '')"
						aria-label="Clear search query"
						class="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 absolute right-2 top-2 text-slate-400 dark:text-slate-600"
					>
						<X class="w-3 h-3" />
					</button>
				</div>
			</div>

			<!-- 2. Faction Filtering -->
			<div class="space-y-1.5">
				<label
					class="text-[10px] font-mono tracking-widest text-slate-500 dark:text-slate-400 font-bold uppercase block flex items-center gap-1"
				>
					<Shield class="w-3 h-3" /> Territorial Focus
				</label>
				<select
					:value="selectedFactionId"
					@change="emit('update:selectedFactionId', $event.target.value)"
					class="w-full text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950/60 text-sm py-2 px-2.5 border border-slate-200 dark:border-slate-800 rounded-lg outline-none focus:border-blue-500 transition-all font-sans cursor-pointer"
				>
					<option value="">-- ALL SECTORS --</option>
					<option value="independent">-- INDEPENDENT --</option>
					<option
						v-for="faction in factionsWithSystems"
						:key="faction.id"
						:value="faction.id"
					>
						{{ faction.name.replace(/^the\s+/i, "") }}
					</option>
				</select>
			</div>

			<!-- 3. Lane Filter Toggles -->
			<div
				class="space-y-2 bg-slate-100/50 dark:bg-slate-950/30 p-3 rounded-lg border border-slate-200/50 dark:border-slate-800/40"
			>
				<label
					class="text-[10px] font-mono tracking-widest text-slate-500 dark:text-slate-400 font-bold uppercase block flex items-center gap-1.5"
				>
					<Layers class="w-3 h-3" /> Lane Filters
				</label>
				<div class="space-y-1.5">
					<label
						v-for="(active, type) in activeLanes"
						:key="type"
						class="flex items-center gap-2.5 text-xs font-mono text-slate-600 dark:text-slate-300 cursor-pointer select-none py-0.5"
					>
						<input
							type="checkbox"
							:checked="active"
							@change="emit('toggle-lane', type)"
							class="rounded border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 text-blue-500 focus:ring-0 focus:ring-offset-0 cursor-pointer w-3.5 h-3.5"
						/>
						<span class="capitalize flex items-center gap-1.5">
							<span
								class="w-2 h-2 rounded-full inline-block"
								:style="{ backgroundColor: getLaneColor(type) }"
							></span>
							{{ type }} Lanes
						</span>
					</label>
				</div>
			</div>

			<!-- 4. Jump Pathfinder Controller -->
			<div class="space-y-3 pt-1">
				<label
					class="text-[10px] font-mono tracking-widest text-slate-500 dark:text-slate-400 font-bold uppercase block flex items-center gap-1.5"
				>
					<Route class="w-3.5 h-3.5" /> Jump Route Planner
				</label>

				<!-- Jump Core Level Selector -->
				<div class="space-y-1.5">
					<div class="flex items-center justify-between">
						<label class="text-[9px] font-mono text-slate-500 uppercase"
							>Jump Core Class</label
						>
						<span class="text-[9px] font-mono font-bold text-blue-500"
							>LVL {{ jumpCoreLevel }}</span
						>
					</div>
					<input
						type="range"
						min="1"
						max="4"
						step="1"
						:value="jumpCoreLevel"
						@input="emit('update:jumpCoreLevel', parseInt($event.target.value))"
						class="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500"
					/>
					<div class="flex justify-between px-0.5">
						<span class="text-[8px] font-mono text-slate-500">1</span>
						<span class="text-[8px] font-mono text-slate-500">2</span>
						<span class="text-[8px] font-mono text-slate-500">3</span>
						<span class="text-[8px] font-mono text-slate-500">4</span>
					</div>
				</div>

				<!-- Unsolved Route Selection Blocks -->
				<div class="space-y-2">
					<!-- Origin Selection -->
					<div
						:class="[
							'p-2.5 rounded-lg border text-xs flex items-center justify-between transition-all',
							originSystem
								? 'bg-green-500/10 dark:bg-green-950/30 border-green-500/40 text-slate-800 dark:text-green-300'
								: 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500',
						]"
					>
						<div class="flex items-center gap-2 truncate">
							<span class="w-2 h-2 rounded-full bg-green-500 shrink-0"></span>
							<div class="truncate">
								<div
									class="text-[8px] font-mono uppercase text-slate-400 dark:text-slate-500"
								>
									ORIGIN
								</div>
								<div
									class="font-bold text-sm truncate"
									:class="{
										'text-slate-800 dark:text-slate-100': originSystem,
									}"
								>
									{{
										originSystem
											? originSystem.name
											: "Select starting system..."
									}}
								</div>
							</div>
						</div>
						<button
							type="button"
							v-if="originId"
							@click="emit('swap-route')"
							aria-label="Swap origin and destination"
							class="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
							title="Swap Origin & Destination"
						>
							<RefreshCw class="w-3.5 h-3.5" />
						</button>
					</div>

					<!-- Destination Selection -->
					<div
						:class="[
							'p-2.5 rounded-lg border text-xs flex items-center justify-between transition-all',
							destinationSystem
								? 'bg-rose-500/10 dark:bg-rose-950/30 border-rose-500/40 text-slate-800 dark:text-rose-300'
								: 'bg-white dark:bg-slate-950/40 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500',
						]"
					>
						<div class="flex items-center gap-2 truncate">
							<span class="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>
							<div class="truncate">
								<div
									class="text-[8px] font-mono uppercase text-slate-400 dark:text-slate-500"
								>
									DESTINATION
								</div>
								<div
									class="font-bold text-sm truncate"
									:class="{
										'text-slate-800 dark:text-slate-100': destinationSystem,
									}"
								>
									{{
										destinationSystem
											? destinationSystem.name
											: "Select target system..."
									}}
								</div>
							</div>
						</div>
						<button
							type="button"
							v-if="originId || destinationId"
							@click="emit('clear-route')"
							aria-label="Clear pathfinder selection"
							class="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-rose-400"
							title="Clear Pathfinder Selection"
						>
							<X class="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				<!-- Solved Route Feedback -->
				<div
					v-if="shortestPath && shortestPath.length > 0"
					class="space-y-3 border-t border-slate-200 dark:border-slate-800/80 pt-3"
				>
					<!-- Path Stats -->
					<div v-if="routeStats" class="grid grid-cols-2 gap-1.5 text-center">
						<div
							class="bg-slate-100 dark:bg-slate-950/40 p-2 rounded border border-slate-200 dark:border-slate-800/50"
						>
							<div class="text-[8px] font-mono text-slate-400">TRANSITS</div>
							<div
								class="text-sm font-display font-bold text-blue-500 dark:text-blue-400"
							>
								{{ routeStats.jumps }}
								{{ routeStats.jumps === 1 ? "Jump" : "Jumps" }}
							</div>
						</div>
						<div
							class="bg-slate-100 dark:bg-slate-950/40 p-2 rounded border border-slate-200 dark:border-slate-800/50"
						>
							<div class="text-[8px] font-mono text-slate-400">HAZARDS</div>
							<div
								class="text-sm font-display font-bold text-amber-500 dark:text-amber-400"
							>
								{{ routeStats.hazards }}
							</div>
						</div>
						<div
							class="bg-slate-100 dark:bg-slate-950/40 p-2 rounded border border-slate-200 dark:border-slate-800/50"
							title="Total travel distance along hyperlanes"
						>
							<div class="text-[8px] font-mono text-slate-400">
								TRAVEL DISTANCE
							</div>
							<div
								class="text-sm font-display font-bold text-cyan-600 dark:text-cyan-400"
							>
								{{ routeStats.distanceLy.toFixed(1) }} ly
							</div>
						</div>
						<div
							class="bg-slate-100 dark:bg-slate-950/40 p-2 rounded border border-slate-200 dark:border-slate-800/50"
							title="Direct straight-line distance between origin and destination"
						>
							<div class="text-[8px] font-mono text-slate-400">
								DIRECT DISTANCE
							</div>
							<div
								class="text-sm font-display font-bold text-emerald-600 dark:text-emerald-400"
							>
								{{ routeStats.directDistanceLy.toFixed(1) }} ly
							</div>
						</div>
					</div>

					<!-- Step-by-Step Pathway Listing -->
					<div
						class="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar bg-slate-100/50 dark:bg-slate-950/30 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800/30"
					>
						<div
							v-for="(step, idx) in routeSteps"
							:key="`step-${idx}`"
							class="flex items-center gap-2 group"
						>
							<!-- Index stamp -->
							<span class="text-[9px] font-mono text-slate-400 w-3 shrink-0"
								>{{ idx + 1 }}.</span
							>

							<!-- System Link Button -->
							<button
								@click="emit('select-system', step.id)"
								class="text-left text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-500 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5 truncate flex-1"
							>
								<span
									class="w-1.5 h-1.5 rounded-full inline-block shrink-0"
									:style="{ backgroundColor: getStarColor(step) }"
								></span>
								<span class="truncate">{{ step.name }}</span>
							</button>

							<ArrowRight
								v-if="idx < routeSteps.length - 1"
								class="w-3 h-3 text-slate-400 shrink-0"
							/>
						</div>
					</div>

					<button
						@click="emit('clear-route')"
						class="w-full text-xs font-mono font-bold tracking-wider py-2 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800/80 dark:hover:bg-slate-700 rounded-lg text-slate-700 dark:text-slate-300 transition-colors"
					>
						CLEAR ACTIVE ROUTE
					</button>
				</div>

				<div
					v-else-if="originId && destinationId"
					class="p-3 bg-red-500/10 dark:bg-red-950/20 border border-red-500/30 rounded-lg text-center"
				>
					<p class="text-xs text-red-600 dark:text-red-400 font-medium">
						NO JUMP PATH FOUND
					</p>
					<p
						v-if="directDistanceLy !== null"
						class="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-1"
					>
						Direct distance: {{ directDistanceLy.toFixed(1) }} ly
					</p>
					<p class="text-[10px] text-slate-400 mt-1">
						The hyperlanes between these coordinates are severed. Try another
						jump combination.
					</p>
				</div>

				<div
					v-else
					class="p-3 bg-slate-100 dark:bg-slate-950/25 border border-slate-200 dark:border-slate-800/30 rounded-lg text-center"
				>
					<p
						class="text-[11px] text-slate-400 dark:text-slate-500 leading-normal"
					>
						Select an origin and a destination system from the map or system
						details panel to plot a route.
					</p>
				</div>
			</div>
		</div>

		<!-- Credit Footer -->
		<div
			class="p-3 border-t border-slate-200 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-950/40 text-center"
		>
			<div
				class="text-[9px] font-mono tracking-widest text-slate-400 uppercase"
			>
				STARMAP V{{ version }}
			</div>
		</div>
	</aside>
</template>
