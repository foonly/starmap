<script setup>
import { computed } from "vue";
import { X, AlertTriangle } from "lucide-vue-next";

const props = defineProps({
	system: {
		type: Object,
		required: true,
	},
	systems: {
		type: Array,
		required: true,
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
							@change="handleInputChange('type', $event.target.value)"
							class="w-full bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-sm focus:border-blue-500 outline-none transition-colors"
						>
							<option value="star">Star</option>
							<option value="black_hole">Black Hole</option>
						</select>
					</div>
					<div>
						<label
							class="text-[10px] font-mono text-slate-500 uppercase block mb-1"
							>Color</label
						>
						<div class="flex gap-2">
							<input
								type="color"
								:value="system.color"
								@input="handleInputChange('color', $event.target.value)"
								aria-label="System color picker"
								class="w-10 h-9 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded cursor-pointer"
							/>
							<input
								type="text"
								:value="system.color"
								@input="handleInputChange('color', $event.target.value)"
								aria-label="System color hex"
								class="flex-1 bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded p-2 text-[10px] font-mono focus:border-blue-500 outline-none transition-colors uppercase"
							/>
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
				</div>
			</div>
		</div>
	</div>
</template>
