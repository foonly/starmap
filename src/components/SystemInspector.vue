<script setup>
import { computed, ref, watch } from "vue";
import {
	X,
	MapPin,
	Orbit,
	Shield,
	Radio,
	ArrowRight,
	ArrowLeft,
	Star,
	Disc,
	ChevronDown,
	ChevronUp,
} from "lucide-vue-next";
import { getLaneColor } from "../constants/lanes.js";
import { getStarClassInfo } from "../constants/stars.js";
import {
	calculateDistanceLY,
	validateLaneClass,
} from "../utils/pathfinding.js";
import {
	generateSystemModel,
	resolveBaseHosts,
	formatBaseOrbitLabel,
} from "../utils/systemGenerator.js";
import SystemInspectorEditor from "./SystemInspectorEditor.vue";

const props = defineProps({
	system: {
		type: Object,
		default: null,
	},
	faction: {
		type: Object,
		default: null,
	},
	systems: {
		type: Array,
		required: true,
	},
	connections: {
		type: Array,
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
	factions: {
		type: Array,
		required: true,
	},
	isEditMode: {
		type: Boolean,
		default: false,
	},
	viewMode: {
		type: String,
		default: "galaxy",
	},
	selectedBodyKey: {
		type: String,
		default: null,
	},
});

const emit = defineEmits([
	"close",
	"select-system",
	"set-origin",
	"set-destination",
	"update-system",
	"delete-system",
	"add-connection",
	"remove-connection",
	"open-system-view",
	"back-to-galaxy",
	"select-body",
]);

const systemsById = computed(() => {
	return new Map(props.systems.map((s) => [s.id, s]));
});

// Find all systems directly connected to the active system
const adjacentLanes = computed(() => {
	if (!props.system) return [];
	const byId = systemsById.value;
	return props.connections
		.filter((c) => c.from === props.system.id || c.to === props.system.id)
		.map((c) => {
			const neighborId = c.from === props.system.id ? c.to : c.from;
			const neighbor = byId.get(neighborId);
			return {
				system: neighbor,
				type: c.type,
				color: getLaneColor(c.type),
				distanceLy: neighbor ? calculateDistanceLY(props.system, neighbor) : 0,
				validation: neighbor
					? validateLaneClass(props.system, neighbor, c.type)
					: null,
			};
		})
		.filter((item) => item.system !== undefined)
		.sort((a, b) => a.system.name.localeCompare(b.system.name));
});

const isOrigin = computed(
	() => props.system && props.originId === props.system.id,
);
const isDestination = computed(
	() => props.system && props.destinationId === props.system.id,
);

const expandedMoons = ref({});
const expandedPOIs = ref({});

const starClassBadge = computed(() => {
	if (!props.system) return "";
	const info = getStarClassInfo(props.system.starClass, props.system.type);
	if (info) return info.badge;
	return props.system.type === "black_hole"
		? "GRAVITATIONAL ANOMALY"
		: "STELLAR BODY";
});

const baseOrbitLabels = computed(() => {
	if (!props.system) return [];
	return resolveBaseHosts(props.system).map(formatBaseOrbitLabel);
});

const selectedProceduralBody = computed(() => {
	if (
		props.viewMode !== "system" ||
		!props.system ||
		!props.selectedBodyKey?.startsWith("proc:")
	) {
		return null;
	}
	const model = generateSystemModel(props.system);
	return (
		model?.planets.find((p) => p.bodyKey === props.selectedBodyKey) || null
	);
});

watch(
	() => props.system?.id,
	() => {
		expandedMoons.value = {};
		expandedPOIs.value = {};
	},
);

watch(
	() => props.selectedBodyKey,
	(key) => {
		if (!key) return;
		const moonMatch = /^moon:(\d+):(\d+)$/.exec(key);
		if (moonMatch) {
			expandedMoons.value[Number(moonMatch[1])] = true;
		}
	},
	{ immediate: true },
);

const focusBodyInSystem = (bodyKey) => {
	if (props.viewMode !== "system") return;
	emit("select-body", bodyKey);
};

const toggleMoons = (planetIdx) => {
	expandedMoons.value[planetIdx] = !expandedMoons.value[planetIdx];
};

const togglePOIs = (planetIdx) => {
	expandedPOIs.value[planetIdx] = !expandedPOIs.value[planetIdx];
};
</script>

<template>
	<Transition
		enter-active-class="transform transition ease-in-out duration-300"
		enter-from-class="translate-x-full opacity-0"
		enter-to-class="translate-x-0 opacity-100"
		leave-active-class="transform transition ease-in-out duration-300"
		leave-from-class="translate-x-0 opacity-100"
		leave-to-class="translate-x-full opacity-0"
	>
		<aside
			v-if="system"
			aria-label="System Inspector"
			class="fixed right-2 sm:right-4 left-2 sm:left-auto top-16 sm:top-20 bottom-2 sm:bottom-4 sm:w-96 z-40 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/50 backdrop-blur-md rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-800 dark:text-slate-100 font-sans select-text"
		>
			<!-- Technical Grid Header Background -->
			<div
				class="absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px] opacity-10 pointer-events-none"
			></div>

			<!-- Header -->
			<div
				class="p-5 border-b border-slate-200 dark:border-slate-800/80 flex items-start justify-between relative z-10 bg-slate-50 dark:bg-slate-950/40"
			>
				<div>
					<div class="flex items-center gap-2 mb-1">
						<span
							class="w-3 h-3 rounded-full inline-block animate-pulse shrink-0 ring-1 ring-slate-900/15 dark:ring-0"
							:style="{ backgroundColor: system.color }"
						></span>
						<span
							class="text-[10px] tracking-widest font-mono text-slate-500 dark:text-slate-400 uppercase font-bold"
						>
							{{ starClassBadge }}
						</span>
					</div>
					<h2
						class="text-xl font-display font-black text-slate-900 dark:text-slate-50 tracking-wide uppercase"
					>
						{{ system.name }}
					</h2>
					<p class="text-xs font-mono text-slate-500 mt-0.5">
						COORD: [X: {{ system.x.toFixed(0) }}, Y: {{ system.y.toFixed(0) }},
						Z: {{ (system.z ?? 0).toFixed(0) }}]
					</p>
				</div>
				<button
					type="button"
					@click="emit('close')"
					aria-label="Close system inspector"
					class="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-200 dark:border-slate-700/50 transition-colors"
				>
					<X class="w-4 h-4" />
				</button>
			</div>

			<!-- Content -->
			<div
				class="flex-1 overflow-y-auto p-5 space-y-6 relative z-10 custom-scrollbar"
			>
				<!-- EDIT MODE FORM -->
				<SystemInspectorEditor
					v-if="isEditMode"
					:system="system"
					:systems="systems"
					:connections="connections"
					:factions="factions"
					:adjacent-lanes="adjacentLanes"
					@update-system="emit('update-system', $event)"
					@delete-system="emit('delete-system', $event)"
					@add-connection="emit('add-connection', $event)"
					@remove-connection="emit('remove-connection', $event)"
				/>

				<!-- VIEW MODE DISPLAY -->
				<div v-else class="space-y-6">
					<!-- Faction Badge -->
					<div
						v-if="faction"
						class="p-3 rounded-lg border flex items-center gap-3 bg-slate-50/60 dark:bg-slate-950/20 border-slate-200 dark:border-[color:var(--sys-color-faint)]"
						:style="{
							'--sys-color': system.color,
							'--sys-color-faint': `color-mix(in srgb, ${system.color} 20%, transparent)`,
						}"
					>
						<Shield
							class="w-5 h-5 shrink-0 text-slate-500 dark:text-[color:var(--sys-color)]"
						/>
						<div>
							<div
								class="text-[9px] font-mono tracking-widest text-slate-500 uppercase"
							>
								CONTROLLING REGIME
							</div>
							<div
								class="text-sm font-bold tracking-wide text-slate-800 dark:text-[color:var(--sys-color)]"
							>
								{{ faction.name }}
							</div>
						</div>
					</div>

					<div
						v-else
						class="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50/60 dark:bg-slate-950/20"
					>
						<Shield
							class="w-5 h-5 shrink-0 text-slate-400 dark:text-slate-600"
						/>
						<div>
							<div
								class="text-[9px] font-mono tracking-widest text-slate-500 uppercase"
							>
								POLITICAL STATUS
							</div>
							<div
								class="text-sm font-bold tracking-wide text-slate-500 dark:text-slate-400"
							>
								INDEPENDENT / NEUTRAL
							</div>
						</div>
					</div>

					<!-- System View Mode Switch -->
					<button
						v-if="viewMode === 'galaxy'"
						type="button"
						@click="emit('open-system-view')"
						class="w-full py-2.5 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500/70 text-xs font-mono font-bold tracking-wider flex items-center justify-center gap-2 shadow-md shadow-indigo-500/20 transition-all"
					>
						<Orbit class="w-4 h-4" />
						OPEN 3D SYSTEM VIEW
					</button>
					<button
						v-else
						type="button"
						@click="emit('back-to-galaxy')"
						class="w-full py-2 px-3 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold tracking-wider flex items-center justify-center gap-2 transition-all"
					>
						<ArrowLeft class="w-3.5 h-3.5" />
						RETURN TO GALAXY MAP
					</button>

					<!-- Selected Procedural / Uncharted Body Telemetry Card -->
					<div
						v-if="selectedProceduralBody"
						class="p-3 rounded-lg border border-cyan-500/50 bg-cyan-50/60 dark:bg-cyan-950/30 space-y-1.5"
					>
						<div class="flex items-center justify-between gap-2">
							<span
								class="text-xs font-bold text-slate-900 dark:text-cyan-200"
							>
								{{ selectedProceduralBody.name }}
							</span>
							<span
								class="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30"
							>
								UNCHARTED
							</span>
						</div>
						<div
							class="text-[10px] font-mono text-slate-500 dark:text-slate-400"
						>
							{{ selectedProceduralBody.type }} · ORBIT
							{{ selectedProceduralBody.orbitRadius.toFixed(0) }} AU-EQ
						</div>
						<p class="text-xs text-slate-600 dark:text-slate-300 leading-snug">
							{{ selectedProceduralBody.description }}
						</p>
					</div>

					<!-- Navigation Pathfinder Controls -->
					<div class="grid grid-cols-2 gap-2">
						<button
							type="button"
							@click="emit('set-origin', system.id)"
							:class="[
								'py-2 px-3 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all',
								isOrigin
									? 'bg-green-50 dark:bg-green-950/50 text-green-600 dark:text-green-400 border-green-500/50 shadow-[0_0_10px_rgba(34,197,94,0.15)]'
									: 'bg-slate-50 dark:bg-slate-950/40 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
							]"
						>
							<MapPin
								class="w-3.5 h-3.5"
								:class="
									isOrigin
										? 'text-green-600 dark:text-green-400'
										: 'text-slate-500 dark:text-slate-400'
								"
							/>
							{{ isOrigin ? "ORIGIN" : "SET ORIGIN" }}
						</button>

						<button
							type="button"
							@click="emit('set-destination', system.id)"
							:class="[
								'py-2 px-3 rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all',
								isDestination
									? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-500/50 shadow-[0_0_10px_rgba(244,63,94,0.15)]'
									: 'bg-slate-50 dark:bg-slate-950/40 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700',
							]"
						>
							<MapPin
								class="w-3.5 h-3.5"
								:class="
									isDestination
										? 'text-rose-600 dark:text-rose-400'
										: 'text-slate-500 dark:text-slate-400'
								"
							/>
							{{ isDestination ? "DESTINATION" : "SET DEST" }}
						</button>
					</div>

					<!-- Description / Lore -->
					<div class="space-y-2">
						<h3
							class="text-xs font-mono tracking-widest text-slate-500 dark:text-slate-400 uppercase font-bold flex items-center gap-1.5"
						>
							<Radio class="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
							Galactic Lore Database
						</h3>
						<p
							class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950/30 p-3 rounded-lg border border-slate-200 dark:border-slate-800/40"
						>
							{{
								system.description ||
								"Stellar body cataloged. Detailed geological and strategic documentation is restricted to local system administrations."
							}}
						</p>
					</div>

					<!-- Planets List -->
					<div
						class="space-y-3"
						v-if="system.planets && system.planets.length > 0"
					>
						<h3
							class="text-xs font-mono tracking-widest text-slate-500 dark:text-slate-400 uppercase font-bold flex items-center gap-1.5"
						>
							<Orbit
								class="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400"
							/>
							Planetary Survey ({{ system.planets.length }})
						</h3>

						<div class="space-y-2.5">
							<div
								v-for="(planet, pIdx) in system.planets"
								:key="`${planet.name}-${pIdx}`"
								@click="focusBodyInSystem(`planet:${pIdx}`)"
								:class="[
									'bg-slate-50 dark:bg-slate-950/40 p-3 rounded-lg border transition-colors',
									viewMode === 'system' ? 'cursor-pointer' : '',
									viewMode === 'system' &&
									selectedBodyKey === `planet:${pIdx}`
										? 'border-cyan-500/80 ring-1 ring-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/20'
										: 'border-slate-200 dark:border-slate-800/50 hover:border-slate-300 dark:hover:border-slate-700/50',
								]"
							>
								<div class="flex items-center justify-between mb-1">
									<span
										class="font-semibold text-sm text-slate-800 dark:text-slate-100 flex items-center gap-1.5"
									>
										<Disc class="w-3 h-3 text-slate-500 shrink-0" />
										{{ planet.name }}
									</span>
									<span
										class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
									>
										{{ planet.type }}
									</span>
								</div>
								<p
									class="text-xs text-slate-500 dark:text-slate-400 leading-normal mb-2"
								>
									{{ planet.description }}
								</p>
								<div
									v-if="planet.gravity || planet.population"
									class="flex gap-3 border-t border-slate-200 dark:border-slate-800/50 pt-2"
								>
									<div v-if="planet.gravity">
										<span class="text-[9px] font-mono text-slate-500 block"
											>GRAVITY</span
										>
										<span
											class="text-[10px] font-bold text-slate-600 dark:text-slate-300"
											>{{ planet.gravity }}</span
										>
									</div>
									<div v-if="planet.population">
										<span class="text-[9px] font-mono text-slate-500 block"
											>POPULATION</span
										>
										<span
											class="text-[10px] font-bold text-slate-600 dark:text-slate-300"
											>{{ planet.population }}</span
										>
									</div>
								</div>

								<!-- Moons & POIs Expandable Buttons Section -->
								<div
									v-if="
										(planet.moons && planet.moons.length > 0) ||
										(planet.points_of_interest &&
											planet.points_of_interest.length > 0)
									"
									class="flex flex-wrap gap-2 mt-2 pt-2 border-t border-slate-200 dark:border-slate-800/30 text-[10px] font-mono"
								>
									<button
										type="button"
										v-if="planet.moons && planet.moons.length > 0"
										@click.stop="toggleMoons(pIdx)"
										:aria-expanded="Boolean(expandedMoons[pIdx])"
										class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/40 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
									>
										<Orbit
											class="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0"
										/>
										Moons ({{ planet.moons.length }})
										<ChevronDown
											v-if="!expandedMoons[pIdx]"
											class="w-3 h-3 text-slate-500"
										/>
										<ChevronUp v-else class="w-3 h-3 text-slate-500" />
									</button>
									<button
										type="button"
										v-if="
											planet.points_of_interest &&
											planet.points_of_interest.length > 0
										"
										@click.stop="togglePOIs(pIdx)"
										:aria-expanded="Boolean(expandedPOIs[pIdx])"
										class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800/40 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
									>
										<MapPin
											class="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
										/>
										Points of Interest ({{ planet.points_of_interest.length }})
										<ChevronDown
											v-if="!expandedPOIs[pIdx]"
											class="w-3 h-3 text-slate-500"
										/>
										<ChevronUp v-else class="w-3 h-3 text-slate-500" />
									</button>
								</div>

								<!-- Expanded Moons List -->
								<div
									v-if="
										planet.moons &&
										planet.moons.length > 0 &&
										expandedMoons[pIdx]
									"
									class="mt-2 pl-3 border-l-2 border-indigo-500/30 space-y-2 bg-slate-50/60 dark:bg-slate-950/20 p-2 rounded-r-lg"
								>
									<div
										v-for="(moon, mIdx) in planet.moons"
										:key="`${moon.name}-${mIdx}`"
										@click.stop="focusBodyInSystem(`moon:${pIdx}:${mIdx}`)"
										:class="[
											'text-xs rounded px-1.5 py-1 transition-colors',
											viewMode === 'system'
												? 'cursor-pointer hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
												: '',
											viewMode === 'system' &&
											selectedBodyKey === `moon:${pIdx}:${mIdx}`
												? 'bg-cyan-500/15 ring-1 ring-cyan-500/50'
												: '',
										]"
									>
										<div class="flex items-center justify-between">
											<span
												class="font-semibold text-slate-700 dark:text-slate-200"
												>{{ moon.name }}</span
											>
											<span
												v-if="moon.type"
												class="text-[9px] font-mono text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-1.5 py-0.5 rounded"
											>
												{{ moon.type }}
											</span>
										</div>
										<p
											v-if="moon.description"
											class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-normal"
										>
											{{ moon.description }}
										</p>
									</div>
								</div>

								<!-- Expanded POIs List -->
								<div
									v-if="
										planet.points_of_interest &&
										planet.points_of_interest.length > 0 &&
										expandedPOIs[pIdx]
									"
									class="mt-2 pl-3 border-l-2 border-amber-500/30 space-y-2 bg-slate-50/60 dark:bg-slate-950/20 p-2 rounded-r-lg"
								>
									<div
										v-for="(poi, poiIdx) in planet.points_of_interest"
										:key="`${poi.name}-${poiIdx}`"
										class="text-xs"
									>
										<span
											class="font-semibold text-slate-700 dark:text-slate-200 block"
											>{{ poi.name }}</span
										>
										<p
											class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-normal"
										>
											{{ poi.description }}
										</p>
									</div>
								</div>
							</div>
						</div>
					</div>

					<!-- Bases / Outposts List -->
					<div class="space-y-3" v-if="system.bases && system.bases.length > 0">
						<h3
							class="text-xs font-mono tracking-widest text-slate-500 dark:text-slate-400 uppercase font-bold flex items-center gap-1.5"
						>
							<Shield
								class="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
							/>
							Orbital Infrastructure ({{ system.bases.length }})
						</h3>

						<div class="space-y-2.5">
							<div
								v-for="(base, bIdx) in system.bases"
								:key="`${base.name}-${bIdx}`"
								@click="focusBodyInSystem(`base:${bIdx}`)"
								:class="[
									'bg-slate-50 dark:bg-slate-950/40 p-3 rounded-lg border space-y-2 transition-colors',
									viewMode === 'system' ? 'cursor-pointer' : '',
									viewMode === 'system' && selectedBodyKey === `base:${bIdx}`
										? 'border-cyan-500/80 ring-1 ring-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/20'
										: 'border-slate-200 dark:border-slate-800/50 hover:border-slate-300 dark:hover:border-slate-700/50',
								]"
							>
								<div class="flex items-start justify-between gap-2">
									<div>
										<div
											class="font-semibold text-sm text-slate-800 dark:text-slate-100"
										>
											{{ base.name }}
										</div>
										<div
											class="text-[10px] font-mono text-slate-500 uppercase mt-0.5"
										>
											{{ base.type }}
										</div>
									</div>
									<Star
										class="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 fill-amber-400/20 shrink-0 mt-0.5"
									/>
								</div>

								<p
									v-if="base.description"
									class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line"
								>
									{{ base.description }}
								</p>

								<div
									v-if="baseOrbitLabels[bIdx]"
									class="flex items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-800/50 text-[10px] font-mono text-slate-500 dark:text-slate-400"
								>
									<Orbit
										class="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0"
									/>
									<span class="uppercase text-slate-400 dark:text-slate-500"
										>Orbits</span
									>
									<span class="font-semibold text-slate-700 dark:text-slate-300">
										{{ baseOrbitLabels[bIdx] }}
									</span>
								</div>
							</div>
						</div>
					</div>

					<!-- Connected Adjacent Jump Lanes -->
					<div class="space-y-3">
						<h3
							class="text-xs font-mono tracking-widest text-slate-500 dark:text-slate-400 uppercase font-bold flex items-center gap-1.5"
						>
							<ArrowRight
								class="w-3.5 h-3.5 text-purple-600 dark:text-purple-400"
							/>
							Active Jump Corridors ({{ adjacentLanes.length }})
						</h3>

						<div class="space-y-1.5">
							<button
								type="button"
								v-for="lane in adjacentLanes"
								:key="lane.system.id + '-' + lane.type"
								@click="emit('select-system', lane.system.id)"
								:class="[
									'w-full text-left bg-slate-50 dark:bg-slate-950/40 hover:bg-slate-100 dark:hover:bg-slate-800/80 p-3 rounded-lg border transition-all flex items-center justify-between group',
									viewMode === 'system' &&
									selectedBodyKey === `jump:${lane.system.id}`
										? 'border-cyan-500/80 ring-1 ring-cyan-500/40 bg-cyan-50/40 dark:bg-cyan-950/20'
										: 'border-slate-200 dark:border-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700/80',
								]"
							>
								<div class="flex items-center gap-2.5">
									<span
										class="w-2 h-2 rounded-full inline-block shrink-0 ring-1 ring-slate-900/15 dark:ring-0"
										:style="{ backgroundColor: lane.system.color }"
									></span>
									<span
										class="text-sm font-medium text-slate-700 dark:text-slate-200 group-hover:text-slate-900 dark:group-hover:text-white transition-colors"
									>
										{{ lane.system.name }}
									</span>
								</div>
								<div class="flex items-center gap-2 shrink-0">
									<span
										class="text-[10px] font-mono text-slate-500 dark:text-slate-400"
									>
										{{ lane.distanceLy.toFixed(1) }} ly
									</span>
									<span
										class="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded tracking-wider text-white"
										:style="{ backgroundColor: `${lane.color}cc` }"
									>
										{{ lane.type }}
									</span>
									<ArrowRight
										class="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 group-hover:translate-x-0.5 transition-all"
									/>
								</div>
							</button>
						</div>
					</div>
				</div>
			</div>
		</aside>
	</Transition>
</template>
