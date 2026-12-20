<script setup lang="ts">
/* The list view of the measurements of a dataset: a compact table with a row
   per measurement (thumbnail, name, size, data points, what is amiss) instead
   of a card with every field. More fields can be shown as columns, chosen
   above the table. In the edit mode of the dataset's measurements, the ones
   the user may change are edited in place, for one measurement or for all
   selected ones at once (from the column header), and so is the order. The
   changes go into a draft, which the page saves or discards as a whole.

   Only the first rows are rendered, more on request. The rows are cheap, so
   the limit matters for datasets of many hundreds of measurements. */

import axios from "axios";
import {computed, onBeforeUnmount, reactive, ref, watch} from "vue";

import {useToast} from "@/composables/toast";
import {formatPercentage} from "@/utils/formatting";
import {
    batchTargets,
    columnByKey,
    isBatchEditable,
    isCellEditable,
    type MeasurementColumn,
    PAGE_SIZE,
    shownCount
} from "@/utils/measurementColumns";
import {draftValue, isChanged, type MeasurementDraft} from "@/utils/measurementDraft";
import ShowMore from "@/components/ui/ShowMore.vue";
import {needsStateCheck} from "@/utils/topographyState";

const props = defineProps<{
    topographies: any[],
    selected: boolean[],
    // The rows, as indices into `topographies`, in order
    indices: number[],
    columns: string[],
    // The user may change the measurements: delete them, and edit them
    editable: boolean,
    // The edit mode is on: cells, selection and order can be changed
    editing: boolean,
    // The changes made in the edit mode, not saved yet
    draft: MeasurementDraft,
    reorderable: boolean,
    // The edit is being saved
    saving: boolean,
    /* Replace a measurement with the server's newer copy of it. A callback
       rather than an event: a poll can complete after the table is gone (the
       user switched to the grid), and Vue drops events of an unmounted
       component, which would leave the page with the old measurement. */
    replaceTopography: (topography: any) => void
}>();

const emit = defineEmits<{
    "update:selected": [index: number, value: boolean],
    // Put a value for a cell into the draft
    "set": [index: number, column: MeasurementColumn, value: any],
    "move": [from: number, to: number],
    "move-by-keyboard": [index: number, step: number],
    "delete": [index: number]
}>();

const toast = useToast();

//
// Rows shown
//

const _requested = ref(PAGE_SIZE);
const _shownIndices = computed(() => props.indices.slice(0, shownCount(props.indices.length, _requested.value)));

function showMore() {
    _requested.value = _shownIndices.value.length + PAGE_SIZE;
}

function showAll() {
    _requested.value = props.indices.length;
}

const _columns = computed(() => props.columns.map(columnByKey).filter(c => c != null) as MeasurementColumn[]);

//
// What a row says about its measurement
//

function thumbnailUrl(topography: any): string | null {
    return topography.thumbnail_url ?? topography.thumbnail?.file ?? null;
}

function size(topography: any): string {
    if (typeof topography.size_x !== "number") {
        return "—";
    }
    const unit = topography.unit ?? "";
    const x = Number(topography.size_x.toPrecision(3));
    return typeof topography.size_y === "number"
        ? `${x} × ${Number(topography.size_y.toPrecision(3))} ${unit}`
        : `${x} ${unit}`;
}

function points(topography: any): string {
    if (typeof topography.resolution_x !== "number") {
        return "—";
    }
    return typeof topography.resolution_y === "number"
        ? `${topography.resolution_x} × ${topography.resolution_y}`
        : `${topography.resolution_x}`;
}

function undefinedData(topography: any): string | null {
    if (!topography.has_undefined_data) {
        return null;
    }
    const share = formatPercentage(topography.undefined_data_fraction);
    return share == null ? "undefined data" : `${share} undefined`;
}

//
// Editing a cell
//

/* A measurement that is being processed cannot be edited: processing may
   change its fields, as on the page of the measurement. */
function cellEditable(column: MeasurementColumn, topography: any): boolean {
    return props.editing && isCellEditable(column, topography) && !needsStateCheck(topography);
}

function inputValue(column: MeasurementColumn, event: Event, topography: any): any {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    switch (column.type) {
        case "checkbox":
            return (target as HTMLInputElement).checked;
        case "number":
            return target.value === "" ? null : Number(target.value);
        case "select": {
            // Option values are strings in the DOM; find the typed one
            const option = column.options!(null).concat(column.options!(topography))
                .find(o => String(o.value) === target.value);
            return option?.value ?? target.value;
        }
        default:
            return target.value;
    }
}

/* What is being typed into a text or number cell, as typed. Each keystroke
   goes into the draft, so that it counts as a change, but the field shows the
   text itself until it is left: the table is drawn again whenever a
   measurement changes, e.g. by a poll, and the draft's value (a number for a
   number field) would replace an unfinished entry such as "1.". */
const _typed = reactive<Record<string, string>>({});

function typedKey(topography: any, column: MeasurementColumn): string {
    return `${topography.id}:${column.key}`;
}

function typedValue(topography: any, column: MeasurementColumn): any {
    return _typed[typedKey(topography, column)] ?? draftValue(props.draft, topography, column);
}

function onCellInput(index: number, column: MeasurementColumn, event: Event) {
    const topography = props.topographies[index];
    _typed[typedKey(topography, column)] = (event.target as HTMLInputElement).value;
    emit("set", index, column, inputValue(column, event, topography));
}

function onCellChange(index: number, column: MeasurementColumn, event: Event) {
    const topography = props.topographies[index];
    emit("set", index, column, inputValue(column, event, topography));
    delete _typed[typedKey(topography, column)];
}

// A new edit starts from the measurements, not from what was typed before
watch(() => props.editing, () => {
    for (const key of Object.keys(_typed)) {
        delete _typed[key];
    }
});

//
// Setting a column for all selected measurements
//

const _selectedIndices = computed(() => props.indices.filter(index => props.selected[index]));
const _batchValues = reactive<Record<string, any>>({});

function batchValue(column: MeasurementColumn) {
    return _batchValues[column.key] ?? (column.type === "checkbox" ? true : "");
}

function applyBatch(column: MeasurementColumn, value: any) {
    if (props.saving) {
        return;  // Enter in the input while the edit is being saved
    }
    const selected = _selectedIndices.value;
    // Measurements being processed cannot be edited; they are skipped like
    // those that cannot take the value, and counted with them
    const eligible = selected.filter(i => cellEditable(column, props.topographies[i]));
    const {targets} = batchTargets(column, eligible.map(i => props.topographies[i]), value);
    const targetIds = new Set(targets.map(t => t.id));
    const indices = eligible.filter(i => targetIds.has(props.topographies[i].id));
    const skipped = selected.length - indices.length;
    for (const index of indices) {
        emit("set", index, column, value);
    }
    delete _batchValues[column.key];
    if (skipped > 0) {
        toast.create({
            title: `${column.label} not set for ${skipped} measurement${skipped === 1 ? "" : "s"}`,
            body: "Their value comes from their file, they are being processed, or they cannot have this value.",
            variant: "warning"
        })?.show();
    }
}

function onBatchSelect(column: MeasurementColumn, event: Event) {
    const target = event.target as HTMLSelectElement;
    const option = column.options!(null).find(o => String(o.value) === target.value);
    target.value = "";
    if (option != null) {
        applyBatch(column, option.value);
    }
}

function onBatchInput(column: MeasurementColumn, event: Event) {
    const target = event.target as HTMLInputElement;
    _batchValues[column.key] = column.type === "checkbox" ? target.checked
        : column.type === "number" ? (target.value === "" ? null : Number(target.value)) : target.value;
}

//
// Measurements being processed, e.g. after a change of their filters
//

const POLLING_INTERVAL = 3000;  // milliseconds
let _poll: ReturnType<typeof setTimeout> | null = null;

const _pendingIndices = computed(() => props.indices.filter(i => needsStateCheck(props.topographies[i])));

let _disposed = false;

async function poll() {
    _poll = null;
    await Promise.all(_pendingIndices.value.map(async index => {
        const topography = props.topographies[index];
        try {
            const response = await axios.get(topography.url);
            // Only if nothing replaced the row meanwhile; rows can be moved
            // or deleted while the request is under way
            const current = props.topographies.find(t => t?.id === topography.id);
            if (!_disposed && current === topography) {
                props.replaceTopography(response.data);
            }
        } catch {
            // Try again at the next round
        }
    }));
    schedulePoll();
}

function schedulePoll() {
    if (!_disposed && _poll == null && _pendingIndices.value.length > 0) {
        _poll = setTimeout(poll, POLLING_INTERVAL);
    }
}

watch(() => _pendingIndices.value.length, schedulePoll, {immediate: true});

onBeforeUnmount(() => {
    _disposed = true;
    if (_poll != null) {
        clearTimeout(_poll);
    }
});

//
// Reordering by dragging the grip
//

const _dragIndex = ref<number | null>(null);
const _dropIndex = ref<number | null>(null);

function onDragStart(index: number, event: DragEvent) {
    _dragIndex.value = index;
    event.dataTransfer!.effectAllowed = "move";
    event.dataTransfer!.setData("text/plain", String(props.topographies[index].id));
    const row = (event.target as HTMLElement).closest("tr");
    if (row != null) {
        event.dataTransfer!.setDragImage(row, 0, 0);
    }
}

function onDragOver(index: number, event: DragEvent) {
    if (_dragIndex.value == null) {
        return;  // Not one of our rows, e.g. a file
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer!.dropEffect = "move";
    _dropIndex.value = index;
}

function onDrop(index: number, event: DragEvent) {
    if (_dragIndex.value == null) {
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    const from = _dragIndex.value;
    onDragEnd();
    emit("move", from, index);
}

/* Moving the last row shown down would take it, and the focused button, out of
   the rows rendered; show one more row so it stays. */
function moveByKeyboard(index: number, step: number) {
    const destination = props.indices.indexOf(index) + step;
    if (destination >= _shownIndices.value.length && destination < props.indices.length) {
        _requested.value = destination + 1;
    }
    emit("move-by-keyboard", index, step);
}

function onDragEnd() {
    _dragIndex.value = null;
    _dropIndex.value = null;
}

</script>

<template>
    <div class="table-responsive">
        <table class="table table-sm table-hover align-middle measurement-table mb-1">
            <thead>
            <tr class="small text-body-secondary">
                <th v-if="editing" class="col-check"></th>
                <th v-if="reorderable" class="col-order"><span class="visually-hidden">Order</span></th>
                <th class="col-thumb"><span class="visually-hidden">Thumbnail</span></th>
                <th>Name</th>
                <th class="text-nowrap">Size</th>
                <th class="text-nowrap">Data points</th>
                <th v-for="column in _columns" :key="column.key" class="col-extra">
                    <div class="text-nowrap">{{ column.label }}</div>
                    <!-- Set the column for all selected measurements -->
                    <div v-if="editing && _selectedIndices.length > 0 && isBatchEditable(column)"
                         class="batch-control mt-1">
                        <select v-if="column.type === 'select'"
                                class="form-select form-select-sm"
                                :disabled="saving"
                                :aria-label="`Set ${column.label} of the selected measurements`"
                                @change="event => onBatchSelect(column, event)">
                            <option value="" selected>Set {{ _selectedIndices.length }} selected…</option>
                            <option v-for="option in column.options!(null)" :key="String(option.value)"
                                    :value="option.value">{{ option.text }}</option>
                        </select>
                        <div v-else class="input-group input-group-sm flex-nowrap">
                            <span v-if="column.type === 'checkbox'" class="input-group-text">
                                <input class="form-check-input mt-0" type="checkbox"
                                       :checked="batchValue(column)"
                                       :disabled="saving"
                                       :aria-label="`${column.label} for the selected measurements`"
                                       @change="event => onBatchInput(column, event)">
                            </span>
                            <input v-else class="form-control"
                                   :type="column.type"
                                   step="any"
                                   :value="batchValue(column)"
                                   :disabled="saving"
                                   :placeholder="`${_selectedIndices.length} selected`"
                                   :aria-label="`${column.label} for the selected measurements`"
                                   @input="event => onBatchInput(column, event)"
                                   @keydown.enter.prevent="applyBatch(column, batchValue(column))">
                            <button class="btn btn-outline-primary" type="button"
                                    :disabled="saving"
                                    :title="`Set for the ${_selectedIndices.length} selected measurements`"
                                    @click="applyBatch(column, batchValue(column))">
                                Set
                            </button>
                        </div>
                    </div>
                </th>
                <th class="col-actions"><span class="visually-hidden">Actions</span></th>
            </tr>
            </thead>
            <tbody>
            <tr v-for="index in _shownIndices"
                :key="topographies[index].id"
                :class="{
                    'table-active': selected[index],
                    'drop-target': _dropIndex === index && _dragIndex !== index
                }"
                @dragover="event => onDragOver(index, event)"
                @drop="event => onDrop(index, event)">
                <td v-if="editing" class="col-check">
                    <input class="form-check-input" type="checkbox"
                           :checked="selected[index]"
                           :aria-label="`Select ${topographies[index].name}`"
                           @change="event => emit('update:selected', index, (event.target as HTMLInputElement).checked)">
                </td>
                <td v-if="reorderable" class="col-order text-nowrap">
                    <span class="drag-handle text-body-secondary"
                          :draggable="!saving"
                          title="Drag to reorder"
                          aria-hidden="true"
                          @dragstart="event => onDragStart(index, event)"
                          @dragend="onDragEnd">
                        <i class="fa-solid fa-grip-vertical"></i>
                    </span>
                    <span class="order-buttons" role="group" :aria-label="`Position of ${topographies[index].name}`">
                        <button :id="`move-up-${topographies[index].id}`"
                                type="button" class="btn btn-link btn-sm p-0"
                                :disabled="index === 0 || saving"
                                :aria-label="`Move ${topographies[index].name} up`"
                                @click="moveByKeyboard(index, -1)">
                            <i class="fa-solid fa-chevron-up" aria-hidden="true"></i>
                        </button>
                        <button :id="`move-down-${topographies[index].id}`"
                                type="button" class="btn btn-link btn-sm p-0"
                                :disabled="index === topographies.length - 1 || saving"
                                :aria-label="`Move ${topographies[index].name} down`"
                                @click="moveByKeyboard(index, 1)">
                            <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
                        </button>
                    </span>
                </td>
                <td class="col-thumb">
                    <a :href="`/ui/topography/${topographies[index].id}/`" tabindex="-1" aria-hidden="true"
                       class="thumb rounded bg-body-tertiary">
                        <img v-if="thumbnailUrl(topographies[index]) != null"
                             :src="thumbnailUrl(topographies[index])!"
                             alt="" loading="lazy" decoding="async">
                        <i v-else class="fa-solid fa-microscope text-body-tertiary"></i>
                    </a>
                </td>
                <td class="col-name">
                    <a :href="`/ui/topography/${topographies[index].id}/`" class="fw-semibold name"
                       :title="topographies[index].name">{{ topographies[index].name }}</a>
                    <div class="d-flex flex-wrap gap-1">
                        <span v-if="needsStateCheck(topographies[index])" class="badge text-bg-secondary">
                            <i class="fa-solid fa-spinner fa-spin me-1"></i>processing
                        </span>
                        <span v-if="topographies[index].task_state === 'fa'" class="badge text-bg-danger"
                              :title="topographies[index].task_error">processing failed</span>
                        <span v-if="topographies[index].is_metadata_complete === false" class="badge text-bg-danger"
                              title="Physical size, unit or height scale is missing">metadata incomplete</span>
                        <span v-if="undefinedData(topographies[index]) != null" class="badge text-bg-warning">
                            {{ undefinedData(topographies[index]) }}
                        </span>
                    </div>
                </td>
                <td class="small text-nowrap">{{ size(topographies[index]) }}</td>
                <td class="small text-nowrap">{{ points(topographies[index]) }}</td>
                <td v-for="column in _columns" :key="column.key" class="col-extra small">
                    <div class="d-flex align-items-center gap-1">
                        <template v-if="cellEditable(column, topographies[index])">
                            <select v-if="column.type === 'select'"
                                    class="form-select form-select-sm"
                                    :class="{'cell-changed': isChanged(draft, topographies[index], column)}"
                                    :disabled="saving"
                                    :aria-label="`${column.label} of ${topographies[index].name}`"
                                    @change="event => onCellChange(index, column, event)">
                                <option v-for="option in column.options!(topographies[index])"
                                        :key="String(option.value)"
                                        :value="option.value"
                                        :selected="option.value === draftValue(draft, topographies[index], column)">
                                    {{ option.text }}
                                </option>
                            </select>
                            <input v-else-if="column.type === 'checkbox'"
                                   class="form-check-input"
                                   :class="{'cell-changed': isChanged(draft, topographies[index], column)}"
                                   type="checkbox"
                                   :disabled="saving"
                                   :checked="draftValue(draft, topographies[index], column)"
                                   :aria-label="`${column.label} of ${topographies[index].name}`"
                                   @change="event => onCellChange(index, column, event)">
                            <input v-else
                                   class="form-control form-control-sm"
                                   :class="{'cell-changed': isChanged(draft, topographies[index], column)}"
                                   :type="column.type"
                                   step="any"
                                   :disabled="saving"
                                   :value="typedValue(topographies[index], column)"
                                   :aria-label="`${column.label} of ${topographies[index].name}`"
                                   @input="event => onCellInput(index, column, event)"
                                   @change="event => onCellChange(index, column, event)">
                        </template>
                        <span v-else class="text-body-secondary text-nowrap"
                              :title="editing && column.type !== 'readonly' && isCellEditable(column, topographies[index])
                                  ? 'Can be edited once processing has finished'
                                  : (editing && column.type !== 'readonly' ? 'Fixed by the data file' : undefined)">
                            {{ column.format ? column.format(topographies[index]) : (column.get(topographies[index]) ?? "—") }}
                        </span>
                    </div>
                </td>
                <td class="col-actions text-end text-nowrap">
                    <a v-if="topographies[index].datafile?.file"
                       class="btn btn-link btn-sm"
                       :href="topographies[index].datafile.file"
                       title="Download the data file"
                       :aria-label="`Download the data file of ${topographies[index].name}`">
                        <i class="fa-solid fa-download"></i>
                    </a>
                    <button v-if="editable" type="button" class="btn btn-link btn-sm text-danger"
                            title="Delete"
                            :aria-label="`Delete ${topographies[index].name}`"
                            @click="emit('delete', index)">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
            </tbody>
        </table>
    </div>
    <ShowMore :shown="_shownIndices.length" :total="indices.length" :step="PAGE_SIZE" all
              @more="showMore" @all="showAll">
        <span v-if="editing && _selectedIndices.length > 0" class="ms-auto">
            {{ _selectedIndices.length }} selected<template
                v-if="_selectedIndices.filter(i => !_shownIndices.includes(i)).length > 0">,
                {{ _selectedIndices.filter(i => !_shownIndices.includes(i)).length }} of them not shown</template>
        </span>
    </ShowMore>
</template>

<style scoped>
.measurement-table th {
    font-weight: 500;
    vertical-align: top;
}

.col-check {
    width: 2rem;
}

.col-order {
    width: 3.5rem;
}

.col-thumb {
    width: 3.25rem;
}

.col-name {
    min-width: 12rem;
    max-width: 22rem;
}

.col-name .name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.col-extra {
    min-width: 10rem;
}

.col-extra .form-select,
.col-extra .form-control {
    min-width: 11rem;
}

.col-actions {
    width: 5.5rem;
}

.thumb {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.75rem;
    height: 2.75rem;
    overflow: hidden;
}

.thumb img {
    width: 100%;
    height: 100%;
    object-fit: contain;
}

.drag-handle {
    cursor: grab;
    padding: 0 0.25rem;
}

.order-buttons {
    display: inline-flex;
    flex-direction: column;
    vertical-align: middle;
    line-height: 1;
}

.order-buttons .btn {
    font-size: 0.7rem;
}

/* A cell whose value the draft changes, until the edit is saved */
.cell-changed {
    border-color: var(--bs-warning);
    box-shadow: inset 3px 0 0 var(--bs-warning);
}

.drop-target {
    outline: 2px dashed var(--bs-primary);
    outline-offset: -2px;
}

.batch-control {
    font-weight: normal;
}
</style>
