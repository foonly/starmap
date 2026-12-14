<script setup>
import { computed } from "vue";
import { X, AlertTriangle, Sparkles } from "lucide-vue-next";
import { bakeSystemModel } from "../utils/systemGenerator.js";
import {
	DEFAULT_STAR_CLASS,
	STAR_CLASS_OPTIONS,
	getStarClassColor,
	getStarClassRadius,
} from "../constants/stars.js";

const props = defineProps({
	system: {
		type: Object,
		required: true,
	},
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
	adjacentLanes: {
		type: Array,
		required: true,
	},
});

const emit = defineEmits([
	"update-system",
	"delete-system",
	"add-connection",
	"remove-connection",
]);

const handleInputChange = (field, value) => {
	emit("update-system", {
		...props.system,
		[field]: value,
	});
};

const handleTypeChange = (nextType) => {
	const nextStarClass =
		nextType === "black_hole"
			? "BH"
			: props.system.starClass && props.system.starClass !== "BH"
				? props.system.starClass
				: DEFAULT_STAR_CLASS;
	emit("update-system", {
		...props.system,
		type: nextType,
		starClass: nextStarClass,
		color: getStarClassColor(nextStarClass, nextType),
	});
};

const handleStarClassChange = (nextClass) => {
	emit("update-system", {
		...props.system,
		starClass: nextClass,
		color: getStarClassColor(nextClass, "star"),
	});
};

// Ignore transient non-numeric input (e.g. a cleared field) instead of storing NaN
const handleNumberChange = (field, raw) => {
	const value = parseInt(raw, 10);
	if (Number.isNaN(value)) return;
	handleInputChange(field, value);
};

const handleNestedInputChange = (index, field, value, listName) => {
	const newList = [...props.system[listName]];
	newList[index] = { ...newList[index], [field]: value };
	emit("update-system", {
		...props.system,
		[listName]: newList,
	});
};

const handleSubNestedInputChange = (
	planetIdx,
	subIdx,
	subListName,
	field,
	value,
) => {
	const newPlanets = [...props.system.planets];
	const planet = { ...newPlanets[planetIdx] };
	const subList = [...(planet[subListName] || [])];
	subList[subIdx] = { ...subList[subIdx], [field]: value };
	planet[subListName] = subList;
	newPlanets[planetIdx] = planet;
	emit("update-system", {
		...props.system,
		planets: newPlanets,
	});
};

const addSubNestedItem = (planetIdx, subListName) => {
	const newPlanets = [...props.system.planets];
	const planet = { ...newPlanets[planetIdx] };
	const newItem =
		subListName === "moons"
			? { name: "New Moon", type: "Natural Satellite", description: "" }
			: { name: "New POI", description: "" };
	planet[subListName] = [...(planet[subListName] || []), newItem];
	newPlanets[planetIdx] = planet;
	emit("update-system", {
		...props.system,
		planets: newPlanets,
	});
};

const removeSubNestedItem = (planetIdx, subIdx, subListName) => {
	const newPlanets = [...props.system.planets];
	const planet = { ...newPlanets[planetIdx] };
	const subList = [...(planet[subListName] || [])];
	subList.splice(subIdx, 1);
	planet[subListName] = subList;
	newPlanets[planetIdx] = planet;
	emit("update-system", {
		...props.system,
		planets: newPlanets,
	});
};

const addItem = (listName) => {
	const newItem =
		listName === "planets"
			? { name: "New Planet", type: "Terrestrial", description: "" }
			: { name: "New Base", type: "Orbital Port" };
	emit("update-system", {
		...props.system,
		[listName]: [...(props.system[listName] || []), newItem],
	});
};

const removeItem = (index, listName) => {
	const newList = [...props.system[listName]];
	newList.splice(index, 1);
	emit("update-system", {
		...props.system,
		[listName]: newList,
	});
};

// Optional numeric override helper on nested planet/base items (empty clears override)
const handleOptionalNestedNumber = (index, field, raw, listName) => {
	const newList = [...props.system[listName]];
	const item = { ...newList[index] };
	if (raw === "" || raw === null || raw === undefined) {
		delete item[field];
	} else {
		const num = parseFloat(raw);
		if (Number.isNaN(num)) return;
		item[field] = num;
	}
	newList[index] = item;
	emit("update-system", {
		...props.system,
		[listName]: newList,
	});
};

const formatTiltDeg = (rad) => {
	if (typeof rad !== "number" || Number.isNaN(rad)) return "";
	return Math.round((rad * 180) / Math.PI);
};

const handlePlanetTiltDegrees = (index, raw) => {
	const newList = [...props.system.planets];
	const item = { ...newList[index] };
	if (raw === "" || raw === null || raw === undefined) {
		delete item.tilt;
	} else {
		const deg = parseFloat(raw);
		if (Number.isNaN(deg)) return;
		item.tilt = Math.round(((deg * Math.PI) / 180) * 100) / 100;
	}
	newList[index] = item;
	emit("update-system", {
		...props.system,
		planets: newList,
	});
};

const handleOptionalNestedField = (index, field, value, listName) => {
	const newList = [...props.system[listName]];
	const item = { ...newList[index] };
	if (value === "" || value === null || value === undefined) {
		delete item[field];
	} else {
		item[field] = value;
	}
	newList[index] = item;
	emit("update-system", {
		...props.system,
		[listName]: newList,
	});
};

// System Orrery & Asteroid Belt helpers
const updateSystemModel = (patch) => {
	emit("update-system", {
		...props.system,
		systemModel: {
			...(props.system.systemModel || {}),
			...patch,
		},
	});
};

const defaultStarRadius = computed(() =>
	getStarClassRadius(props.system.starClass, props.system.type),
);

const handleStarRadiusChange = (raw) => {
	const next = { ...(props.system.systemModel || {}) };
	if (raw === "") {
		delete next.starRadius;
	} else {
		const num = parseFloat(raw);
		if (Number.isNaN(num)) return;
		next.starRadius = num;
	}
	emit("update-system", { ...props.system, systemModel: next });
};

const addAsteroidBelt = () => {
	const existing = Array.isArray(props.system.systemModel?.belts)
		? props.system.systemModel.belts
		: [];
	const lastRadius =
		existing.length > 0 ? existing[existing.length - 1].radius : 75;
	const nextBelts = [
		...existing,
		{
			name: `Asteroid Belt ${existing.length + 1}`,
			radius: Math.round(lastRadius + 28),
			width: 12,
			count: 420,
			color: "#94a3b8",
		},
	];
	updateSystemModel({ belts: nextBelts });
};

const updateAsteroidBelt = (bIdx, field, raw, isNumber = false) => {
	const existing = Array.isArray(props.system.systemModel?.belts)
		? [...props.system.systemModel.belts]
		: [];
	if (!existing[bIdx]) return;
	const belt = { ...existing[bIdx] };
	if (isNumber) {
		const num = parseFloat(raw);
		if (Number.isNaN(num)) return;
		belt[field] = num;
	} else {
		belt[field] = raw;
	}
	existing[bIdx] = belt;
	updateSystemModel({ belts: existing });
};

const removeAsteroidBelt = (bIdx) => {
	const existing = Array.isArray(props.system.systemModel?.belts)
		? [...props.system.systemModel.belts]
		: [];
	existing.splice(bIdx, 1);
	updateSystemModel({ belts: existing });
};

const handleBakeProcedural = () => {
	const baked = bakeSystemModel(props.system, {
		systems: props.systems,
		connections: props.connections,
	});
	emit("update-system", baked);
};

// All valid orbit host names (planets & moons) for the base `orbits` selector
const orbitHostOptions = computed(() => {
	const opts = [];
	for (const p of props.system.planets || []) {
		if (p.name) opts.push({ label: `Planet: ${p.name}`, value: p.name });
		for (const m of p.moons || []) {
			if (m.name) opts.push({ label: `Moon: ${m.name} (${p.name})`, value: m.name });
		}
	}
	return opts;
});

const availableSystemsToConnect = computed(() => {
	const connectedIds = new Set(props.adjacentLanes.map((l) => l.system.id));
	return props.systems
		.filter((s) => s.id !== props.system.id && !connectedIds.has(s.id))
		.sort((a, b) => a.name.localeCompare(b.name));
});
</script>

<template>
	<div class="space-y-6">
		<div class="space-y-4">
			<h3
				class="text-[10px] tracking-widest font-mono text-amber-600 dark:text-amber-500 uppercase font-black border-b border-amber-500/20 pb-2"
			>
				CORE SYSTEM DATA
			</h3>

			<div class="space-y-3">
				<div>
					<label
						class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
						>System Name</label
					>
					<input
						type="text"
						:value="system.name"
						@input="handleInputChange('name', $event.target.value)"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
					/>
				</div>

				<div class="grid grid-cols-2 gap-3">
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Type</label
						>
						<select
							:value="system.type"
							@change="handleTypeChange($event.target.value)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
						>
							<option value="star">Star</option>
							<option value="black_hole">Black Hole</option>
						</select>
					</div>
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Star Class</label
						>
						<div class="flex items-center gap-2">
							<span
								class="w-4 h-4 rounded-full shrink-0 border border-slate-300 dark:border-slate-600"
								:style="{ backgroundColor: system.color }"
								:title="system.color"
							></span>
							<select
								v-if="system.type !== 'black_hole'"
								:value="system.starClass || DEFAULT_STAR_CLASS"
								@change="handleStarClassChange($event.target.value)"
								aria-label="Star classification"
								class="flex-1 min-w-0 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-xs focus:border-blue-500 outline-none transition-colors"
							>
								<option
									v-for="opt in STAR_CLASS_OPTIONS"
									:key="opt.code"
									:value="opt.code"
								>
									{{ opt.label }}
								</option>
							</select>
							<div
								v-else
								class="flex-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-2 text-xs font-mono text-slate-500 dark:text-slate-400"
							>
								BH — Black Hole
							</div>
						</div>
					</div>
				</div>

				<div>
					<label
						class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
						>Controlling Faction</label
					>
					<select
						:value="system.faction"
						@change="handleInputChange('faction', $event.target.value)"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
					>
						<option value="">None / Independent</option>
						<option v-for="fac in factions" :key="fac.id" :value="fac.id">
							{{ fac.name }}
						</option>
					</select>
				</div>

				<div class="grid grid-cols-3 gap-2">
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Coord X</label
						>
						<input
							type="number"
							:value="system.x"
							@input="handleNumberChange('x', $event.target.value)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
						/>
					</div>
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Coord Y</label
						>
						<input
							type="number"
							:value="system.y"
							@input="handleNumberChange('y', $event.target.value)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
						/>
					</div>
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Coord Z</label
						>
						<input
							type="number"
							:value="system.z ?? 0"
							@input="handleNumberChange('z', $event.target.value)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
						/>
					</div>
				</div>

				<div>
					<label
						class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
						>Description / Lore</label
					>
					<textarea
						:value="system.description"
						@input="handleInputChange('description', $event.target.value)"
						rows="4"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors resize-none"
					></textarea>
				</div>

				<div class="pt-2">
					<button
						type="button"
						@click="emit('delete-system', system.id)"
						class="w-full py-2 bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/30 rounded text-[10px] font-mono font-bold transition-colors"
					>
						DELETE SYSTEM FROM DATABASE
					</button>
				</div>
			</div>
		</div>

		<!-- SYSTEM ORRERY & ASTEROID BELTS -->
		<div class="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
			<div class="flex items-center justify-between">
				<h3
					class="text-[10px] tracking-widest font-mono text-cyan-600 dark:text-cyan-400 uppercase font-black"
				>
					SYSTEM ORRERY &amp; BELTS
				</h3>
				<button
					type="button"
					@click="addAsteroidBelt"
					class="text-[10px] font-mono bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 px-2 py-1 rounded border border-cyan-500/30 hover:bg-cyan-500/25 transition-colors"
				>
					+ ADD BELT
				</button>
			</div>

			<button
				type="button"
				@click="handleBakeProcedural"
				class="w-full py-2 px-3 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-300 border border-indigo-500/35 text-[10px] font-mono font-bold tracking-wider flex items-center justify-center gap-1.5 transition-colors"
				title="Copy procedurally generated uncharted bodies, orbits, and asteroid belts into editable system data"
			>
				<Sparkles class="w-3.5 h-3.5" />
				SAVE PROCEDURAL DATA TO SYSTEM
			</button>

			<div class="grid grid-cols-2 gap-2 items-center">
				<div>
					<label
						class="text-[9px] font-mono text-slate-500 uppercase block mb-0.5"
						>Star Radius</label
					>
					<input
						type="number"
						step="0.5"
						min="3"
						:value="system.systemModel?.starRadius ?? ''"
						@input="handleStarRadiusChange($event.target.value)"
						:placeholder="`Auto (${defaultStarRadius})`"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-[10px] focus:border-cyan-500 outline-none"
					/>
				</div>
				<label
					class="flex items-center gap-2 pt-3 text-[10px] font-mono text-slate-600 dark:text-slate-300 cursor-pointer select-none"
				>
					<input
						type="checkbox"
						:checked="Boolean(system.systemModel?.suppressProceduralBodies)"
						@change="
							updateSystemModel({
								suppressProceduralBodies: $event.target.checked,
							})
						"
						class="rounded border-slate-400 dark:border-slate-600 accent-cyan-500"
					/>
					Disable Auto-Fill
				</label>
			</div>

			<div
				v-if="
					Array.isArray(system.systemModel?.belts) &&
					system.systemModel.belts.length > 0
				"
				class="space-y-2"
			>
				<div
					v-for="(belt, bIdx) in system.systemModel.belts"
					:key="bIdx"
					class="p-2.5 bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 relative"
				>
					<button
						type="button"
						:aria-label="`Remove belt ${belt.name || bIdx + 1}`"
						@click="removeAsteroidBelt(bIdx)"
						class="absolute top-2 right-2 text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
					>
						<X class="w-3.5 h-3.5" />
					</button>
					<div class="flex gap-2 pr-5">
						<input
							type="text"
							:value="belt.name"
							@input="updateAsteroidBelt(bIdx, 'name', $event.target.value)"
							placeholder="Belt Name"
							class="flex-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
						/>
						<input
							type="color"
							:value="belt.color || '#94a3b8'"
							@input="updateAsteroidBelt(bIdx, 'color', $event.target.value)"
							title="Belt Color"
							class="w-7 h-6 p-0.5 rounded bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 cursor-pointer"
						/>
					</div>
					<div class="grid grid-cols-3 gap-1.5">
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Orbit</label
							>
							<input
								type="number"
								step="1"
								min="15"
								:value="belt.radius"
								@input="
									updateAsteroidBelt(bIdx, 'radius', $event.target.value, true)
								"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Width</label
							>
							<input
								type="number"
								step="1"
								min="2"
								:value="belt.width ?? 12"
								@input="
									updateAsteroidBelt(bIdx, 'width', $event.target.value, true)
								"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Density</label
							>
							<input
								type="number"
								step="50"
								min="50"
								max="2000"
								:value="belt.count ?? 420"
								@input="
									updateAsteroidBelt(bIdx, 'count', $event.target.value, true)
								"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
					</div>
				</div>
			</div>
			<p
				v-else-if="Array.isArray(system.systemModel?.belts)"
				class="text-[10px] font-mono text-slate-500 italic"
			>
				No asteroid belts defined (0 belts). Click + ADD BELT to place one.
			</p>
		</div>

		<div class="space-y-4">
			<div class="flex items-center justify-between">
				<h3
					class="text-[10px] tracking-widest font-mono text-amber-600 dark:text-amber-500 uppercase font-black"
				>
					HYPERLANE CONNECTIONS
				</h3>
			</div>

			<div class="space-y-2">
				<div
					v-for="lane in adjacentLanes"
					:key="lane.system.id"
					:class="[
						'p-2 rounded border space-y-1.5',
						lane.validation
							? 'bg-amber-500/10 dark:bg-amber-950/30 border-amber-500/50'
							: 'bg-slate-50 dark:bg-slate-950/50 border-slate-200 dark:border-slate-800',
					]"
				>
					<div class="flex items-center justify-between gap-2">
						<div class="flex items-center gap-2 min-w-0">
							<span
								class="w-1.5 h-1.5 rounded-full shrink-0 ring-1 ring-slate-900/15 dark:ring-0"
								:style="{ backgroundColor: lane.system.color }"
							></span>
							<span class="text-xs font-mono truncate">{{
								lane.system.name
							}}</span>
							<span class="text-[10px] font-mono text-slate-500 shrink-0">
								{{ lane.distanceLy.toFixed(1) }} ly
							</span>
						</div>
						<div class="flex items-center gap-2 shrink-0">
							<select
								:value="lane.type"
								:aria-label="`Hyperlane class to ${lane.system.name}`"
								@change="
									emit('add-connection', {
										from: system.id,
										to: lane.system.id,
										type: $event.target.value,
									})
								"
								class="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[9px] font-mono rounded px-1 py-0.5"
							>
								<option value="class 1">Class 1</option>
								<option value="class 2">Class 2</option>
								<option value="class 3">Class 3</option>
								<option value="class 4">Class 4</option>
							</select>
							<button
								type="button"
								:aria-label="`Remove connection to ${lane.system.name}`"
								@click="
									emit('remove-connection', {
										from: system.id,
										to: lane.system.id,
									})
								"
								class="text-slate-500 hover:text-red-500 dark:hover:text-red-400"
							>
								<X class="w-3.5 h-3.5" />
							</button>
						</div>
					</div>
					<div
						v-if="lane.validation"
						class="flex items-center justify-between gap-2 pt-1 border-t border-amber-500/20"
					>
						<span
							class="text-[9px] font-mono text-amber-700 dark:text-amber-400 flex items-center gap-1"
						>
							<AlertTriangle class="w-3 h-3 shrink-0" />
							{{ lane.validation.reason }} — should be
							{{ lane.validation.expected }}
						</span>
						<button
							type="button"
							@click="
								emit('add-connection', {
									from: system.id,
									to: lane.system.id,
									type: lane.validation.expected,
								})
							"
							class="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 shrink-0 transition-colors"
						>
							SET {{ lane.validation.expected }}
						</button>
					</div>
				</div>

				<div class="pt-2">
					<select
						aria-label="Connect to system"
						@change="
							if ($event.target.value) {
								emit('add-connection', {
									from: system.id,
									to: $event.target.value,
									type: 'class 1',
								});
								$event.target.value = '';
							}
						"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-xs focus:border-blue-500 outline-none transition-colors"
					>
						<option value="">+ CONNECT TO SYSTEM...</option>
						<option
							v-for="s in availableSystemsToConnect"
							:key="s.id"
							:value="s.id"
						>
							{{ s.name }}
						</option>
					</select>
				</div>
			</div>
		</div>

		<div class="space-y-4">
			<div class="flex items-center justify-between">
				<h3
					class="text-[10px] tracking-widest font-mono text-amber-600 dark:text-amber-500 uppercase font-black"
				>
					PLANETARY SURVEY
				</h3>
				<button
					type="button"
					@click="addItem('planets')"
					class="text-[10px] font-mono bg-blue-500/20 text-blue-600 dark:text-blue-400 px-2 py-1 rounded border border-blue-500/30 hover:bg-blue-500/30 transition-colors"
				>
					+ ADD PLANET
				</button>
			</div>

			<div class="space-y-3">
				<div
					v-for="(planet, idx) in system.planets"
					:key="idx"
					class="p-3 bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 relative"
				>
					<button
						type="button"
						:aria-label="`Remove planet ${planet.name || idx + 1}`"
						@click="removeItem(idx, 'planets')"
						class="absolute top-2 right-2 text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
					>
						<X class="w-3.5 h-3.5" />
					</button>
					<input
						type="text"
						:value="planet.name"
						@input="
							handleNestedInputChange(
								idx,
								'name',
								$event.target.value,
								'planets',
							)
						"
						placeholder="Planet Name"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none"
					/>
					<input
						type="text"
						:value="planet.type"
						@input="
							handleNestedInputChange(
								idx,
								'type',
								$event.target.value,
								'planets',
							)
						"
						placeholder="Planet Type"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none"
					/>
					<textarea
						:value="planet.description"
						@input="
							handleNestedInputChange(
								idx,
								'description',
								$event.target.value,
								'planets',
							)
						"
						placeholder="Description"
						rows="2"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none resize-none"
					></textarea>

					<div class="grid grid-cols-2 gap-2">
						<input
							type="text"
							:value="planet.gravity"
							@input="
								handleNestedInputChange(
									idx,
									'gravity',
									$event.target.value,
									'planets',
								)
							"
							placeholder="Gravity (e.g. 1.0g)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-[10px] focus:border-blue-500 outline-none"
						/>
						<input
							type="text"
							:value="planet.population"
							@input="
								handleNestedInputChange(
									idx,
									'population',
									$event.target.value,
									'planets',
								)
							"
							placeholder="Population"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-[10px] focus:border-blue-500 outline-none"
						/>
					</div>

					<!-- Planet Orrery Overrides -->
					<div class="grid grid-cols-4 gap-1.5 pt-1 items-center">
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Orbit</label
							>
							<input
								type="number"
								step="1"
								min="15"
								:value="planet.orbitRadius ?? ''"
								@input="
									handleOptionalNestedNumber(
										idx,
										'orbitRadius',
										$event.target.value,
										'planets',
									)
								"
								placeholder="Auto"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Size</label
							>
							<input
								type="number"
								step="0.2"
								min="0.6"
								max="12"
								:value="planet.radius ?? ''"
								@input="
									handleOptionalNestedNumber(
										idx,
										'radius',
										$event.target.value,
										'planets',
									)
								"
								placeholder="Auto"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Tilt (°)</label
							>
							<input
								type="number"
								step="1"
								min="-180"
								max="180"
								:value="formatTiltDeg(planet.tilt)"
								@input="handlePlanetTiltDegrees(idx, $event.target.value)"
								placeholder="Auto"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
						<label
							class="flex items-center gap-1 pt-3 text-[10px] font-mono text-slate-600 dark:text-slate-300 cursor-pointer select-none"
						>
							<input
								type="checkbox"
								:checked="Boolean(planet.hasRings)"
								@change="
									handleNestedInputChange(
										idx,
										'hasRings',
										$event.target.checked,
										'planets',
									)
								"
								class="rounded border-slate-400 dark:border-slate-600 accent-cyan-500"
							/>
							Rings
						</label>
					</div>

					<!-- Optional Elliptical Periapsis (<= Orbit Radius) -->
					<div>
						<label class="text-[8px] font-mono text-slate-500 uppercase block"
							>Periapsis (Optional, &le; Orbit)</label
						>
						<input
							type="number"
							step="1"
							min="15"
							:max="planet.orbitRadius || undefined"
							:value="planet.periapsis ?? ''"
							@input="
								handleOptionalNestedNumber(
									idx,
									'periapsis',
									$event.target.value,
									'planets',
								)
							"
							placeholder="Circular (same as Orbit)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
						/>
					</div>

					<!-- Moons Edit Section -->
					<div
						class="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2"
					>
						<div class="flex items-center justify-between">
							<span
								class="text-[9px] font-mono text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-wider"
								>Moons ({{ (planet.moons || []).length }})</span
							>
							<button
								type="button"
								@click="addSubNestedItem(idx, 'moons')"
								class="text-[9px] font-mono bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded border border-indigo-500/20 hover:bg-indigo-500/20 transition-colors"
							>
								+ ADD MOON
							</button>
						</div>
						<div
							v-if="planet.moons && planet.moons.length > 0"
							class="space-y-2 pl-2 border-l border-indigo-500/20"
						>
							<div
								v-for="(moon, mIdx) in planet.moons"
								:key="mIdx"
								class="space-y-1.5 relative bg-white dark:bg-slate-900/30 p-2 rounded border border-slate-200 dark:border-slate-800/60"
							>
								<button
									type="button"
									:aria-label="`Remove moon ${moon.name || mIdx + 1}`"
									@click="removeSubNestedItem(idx, mIdx, 'moons')"
									class="absolute top-1.5 right-1.5 text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
								>
									<X class="w-3 h-3" />
								</button>
								<input
									type="text"
									:value="moon.name"
									@input="
										handleSubNestedInputChange(
											idx,
											mIdx,
											'moons',
											'name',
											$event.target.value,
										)
									"
									placeholder="Moon Name"
									class="w-[calc(100%-16px)] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-1 text-[10px] focus:border-indigo-500 outline-none"
								/>
								<div class="grid grid-cols-2 gap-1.5">
									<input
										type="text"
										:value="moon.type"
										@input="
											handleSubNestedInputChange(
												idx,
												mIdx,
												'moons',
												'type',
												$event.target.value,
											)
										"
										placeholder="Moon Type"
										class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-1 text-[10px] focus:border-indigo-500 outline-none"
									/>
									<input
										type="text"
										:value="moon.description"
										@input="
											handleSubNestedInputChange(
												idx,
												mIdx,
												'moons',
												'description',
												$event.target.value,
											)
										"
										placeholder="Moon Description"
										class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-1 text-[10px] focus:border-indigo-500 outline-none"
									/>
								</div>
							</div>
						</div>
					</div>

					<!-- POIs Edit Section -->
					<div
						class="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-2"
					>
						<div class="flex items-center justify-between">
							<span
								class="text-[9px] font-mono text-amber-600 dark:text-amber-500 font-bold uppercase tracking-wider"
								>Points of Interest ({{
									(planet.points_of_interest || []).length
								}})</span
							>
							<button
								type="button"
								@click="addSubNestedItem(idx, 'points_of_interest')"
								class="text-[9px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 px-1.5 py-0.5 rounded border border-amber-500/20 hover:bg-amber-500/20 transition-colors"
							>
								+ ADD POI
							</button>
						</div>
						<div
							v-if="
								planet.points_of_interest &&
								planet.points_of_interest.length > 0
							"
							class="space-y-2 pl-2 border-l border-amber-500/20"
						>
							<div
								v-for="(poi, pIdx) in planet.points_of_interest"
								:key="pIdx"
								class="space-y-1.5 relative bg-white dark:bg-slate-900/30 p-2 rounded border border-slate-200 dark:border-slate-800/60"
							>
								<button
									type="button"
									:aria-label="`Remove point of interest ${poi.name || pIdx + 1}`"
									@click="
										removeSubNestedItem(idx, pIdx, 'points_of_interest')
									"
									class="absolute top-1.5 right-1.5 text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
								>
									<X class="w-3 h-3" />
								</button>
								<input
									type="text"
									:value="poi.name"
									@input="
										handleSubNestedInputChange(
											idx,
											pIdx,
											'points_of_interest',
											'name',
											$event.target.value,
										)
									"
									placeholder="POI Name"
									class="w-[calc(100%-16px)] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-1 text-[10px] focus:border-amber-500 outline-none"
								/>
								<input
									type="text"
									:value="poi.description"
									@input="
										handleSubNestedInputChange(
											idx,
											pIdx,
											'points_of_interest',
											'description',
											$event.target.value,
										)
									"
									placeholder="POI Description"
									class="w-full bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-1 text-[10px] focus:border-amber-500 outline-none"
								/>
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>

		<div class="space-y-4">
			<div class="flex items-center justify-between">
				<h3
					class="text-[10px] tracking-widest font-mono text-amber-600 dark:text-amber-500 uppercase font-black"
				>
					ORBITAL INFRASTRUCTURE
				</h3>
				<button
					type="button"
					@click="addItem('bases')"
					class="text-[10px] font-mono bg-blue-500/20 text-blue-600 dark:text-blue-400 px-2 py-1 rounded border border-blue-500/30 hover:bg-blue-500/30 transition-colors"
				>
					+ ADD BASE
				</button>
			</div>

			<div class="space-y-3">
				<div
					v-for="(base, idx) in system.bases"
					:key="idx"
					class="p-3 bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 relative"
				>
					<button
						type="button"
						:aria-label="`Remove base ${base.name || idx + 1}`"
						@click="removeItem(idx, 'bases')"
						class="absolute top-2 right-2 text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
					>
						<X class="w-3.5 h-3.5" />
					</button>
					<input
						type="text"
						:value="base.name"
						@input="
							handleNestedInputChange(
								idx,
								'name',
								$event.target.value,
								'bases',
							)
						"
						placeholder="Base Name"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none"
					/>
					<input
						type="text"
						:value="base.type"
						@input="
							handleNestedInputChange(
								idx,
								'type',
								$event.target.value,
								'bases',
							)
						"
						placeholder="Base Type"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none"
					/>
					<textarea
						:value="base.description || ''"
						@input="
							handleOptionalNestedField(
								idx,
								'description',
								$event.target.value,
								'bases',
							)
						"
						placeholder="Description / Lore"
						rows="3"
						class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1.5 text-xs focus:border-blue-500 outline-none resize-y"
					></textarea>
					<div class="grid grid-cols-3 gap-1.5">
						<div class="col-span-2">
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Orbits</label
							>
							<select
								:value="base.orbits || ''"
								@change="
									handleOptionalNestedField(
										idx,
										'orbits',
										$event.target.value,
										'bases',
									)
								"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							>
								<option value="">Auto (Smart Match)</option>
								<option value="star">Star (Inner Jump Zone)</option>
								<option
									v-for="opt in orbitHostOptions"
									:key="opt.value"
									:value="opt.value"
								>
									{{ opt.label }}
								</option>
							</select>
						</div>
						<div>
							<label class="text-[8px] font-mono text-slate-500 uppercase block"
								>Orbit R</label
							>
							<input
								type="number"
								step="1"
								min="2"
								:value="base.orbitRadius ?? ''"
								@input="
									handleOptionalNestedNumber(
										idx,
										'orbitRadius',
										$event.target.value,
										'bases',
									)
								"
								placeholder="Auto"
								class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
							/>
						</div>
					</div>
					<div>
						<label class="text-[8px] font-mono text-slate-500 uppercase block"
							>Periapsis (Optional, &le; Orbit R)</label
						>
						<input
							type="number"
							step="1"
							min="2"
							:max="base.orbitRadius || undefined"
							:value="base.periapsis ?? ''"
							@input="
								handleOptionalNestedNumber(
									idx,
									'periapsis',
									$event.target.value,
									'bases',
								)
							"
							placeholder="Circular (same as Orbit R)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-1 text-[10px] focus:border-cyan-500 outline-none"
						/>
					</div>
				</div>
			</div>
		</div>
	</div>
</template>
