<script setup lang="ts">
/* The list view of the measurements of a dataset: a compact table with a row
   per measurement (thumbnail, name, size, data points, what is amiss) instead
   of a card with every field. More fields can be shown as columns, chosen
   above the table; the ones the user may change are edited in place, for one
   measurement or for all selected ones at once (from the column header).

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
import {enqueue, isQueued} from "@/utils/saveQueue";
import {describeRequestError} from "@/utils/topography";
import {needsStateCheck} from "@/utils/topographyState";

const props = defineProps<{
    topographies: any[],
    selected: boolean[],
    // The rows, as indices into `topographies`, in order
    indices: number[],
    columns: string[],
    editable: boolean,
    reorderable: boolean,
    savingOrder: boolean,
    /* Replace a measurement with the server's newer copy of it. A callback
       rather than an event: a save can complete after the table is gone (the
       user switched to the grid), and Vue drops events of an unmounted
       component, which would leave the page with the old measurement. */
    replaceTopography: (topography: any) => void
}>();

const emit = defineEmits<{
    "update:selected": [index: number, value: boolean],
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
const _hidden = computed(() => props.indices.length - _shownIndices.value.length);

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

// Saving state of a cell, by measurement and column
const _cellState = reactive<Record<string, "saving" | "saved" | "error">>({});

function cellKey(topography: any, column: MeasurementColumn) {
    return `${topography.id}:${column.key}`;
}

function inputValue(column: MeasurementColumn, event: Event): any {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    switch (column.type) {
        case "checkbox":
            return (target as HTMLInputElement).checked;
        case "number":
            return target.value === "" ? null : Number(target.value);
        case "select": {
            // Option values are strings in the DOM; find the typed one
            const option = column.options!(null).concat(column.options!(currentRow.value))
                .find(o => String(o.value) === target.value);
            return option?.value ?? target.value;
        }
        default:
            return target.value;
    }
}

// The measurement whose cell is being changed, for options that depend on it
const currentRow = ref<any>(null);

// Where a measurement is now: rows can be moved or deleted while a request is
// under way, so an index taken before it may name another measurement after it
function currentIndex(id: number): number {
    return props.topographies.findIndex(t => t?.id === id);
}

/* Save a cell. The saves of a measurement run one after the other (see
   `saveQueue`). The cell is busy from now until its save has completed, so
   that it cannot be changed again before: a second change would be compared
   with the server's value, not with the one waiting to be saved. */
function patchOne(index: number, column: MeasurementColumn, value: any): Promise<boolean> {
    const topography = props.topographies[index];
    _cellState[cellKey(topography, column)] = "saving";
    return enqueue(topography.id, () => sendPatch(topography.id, column, value));
}

async function sendPatch(id: number, column: MeasurementColumn, value: any): Promise<boolean> {
    const topography = props.topographies[currentIndex(id)];
    if (topography == null) {
        delete _cellState[`${id}:${column.key}`];
        return false;  // Deleted meanwhile
    }
    const key = cellKey(topography, column);
    try {
        const response = await axios.patch(topography.url, column.patch!(value));
        props.replaceTopography(response.data);
        _cellState[key] = "saved";
        setTimeout(() => {
            if (_cellState[key] === "saved") {
                delete _cellState[key];
            }
        }, 1500);
        return true;
    } catch (error) {
        _cellState[key] = "error";
        toast.create({
            title: `Failed to change ${column.label.toLowerCase()} of ${topography.name}`,
            body: describeRequestError(error),
            variant: "danger"
        })?.show();
        return false;
    }
}

/* What is being typed into a text or number cell, until its save has
   completed. The table is drawn again whenever a measurement changes, e.g.
   by a poll, which would otherwise put the server's value back into the
   field while the user is typing. */
const _drafts = reactive<Record<string, string>>({});

function onCellInput(topography: any, column: MeasurementColumn, event: Event) {
    _drafts[cellKey(topography, column)] = (event.target as HTMLInputElement).value;
}

function cellValue(topography: any, column: MeasurementColumn) {
    return _drafts[cellKey(topography, column)] ?? column.get(topography);
}

function isSaving(topography: any, column: MeasurementColumn): boolean {
    return _cellState[cellKey(topography, column)] === "saving";
}

function onCellChange(index: number, column: MeasurementColumn, event: Event) {
    const topography = props.topographies[index];
    const key = cellKey(topography, column);
    currentRow.value = topography;
    const value = inputValue(column, event);
    // Nothing to save if the server has the value already, unless a save of
    // the measurement is queued, which may change it (e.g. one sent by an
    // earlier table, before the user switched to the grid and back)
    if (value === column.get(topography) && !isQueued(topography.id)) {
        delete _drafts[key];
        return;
    }
    patchOne(index, column, value).then(ok => {
        delete _drafts[key];
        const current = props.topographies[currentIndex(topography.id)];
        if (!ok && current != null) {
            // The control still shows the refused value; the row itself was
            // never changed, so give the control the row's value back
            const target = event.target as HTMLInputElement;
            if (column.type === "checkbox") {
                target.checked = column.get(current);
            } else {
                target.value = column.get(current) ?? "";
            }
        }
    });
}

//
// Setting a column for all selected measurements
//

const _selectedIndices = computed(() => props.indices.filter(index => props.selected[index]));
const _batchValues = reactive<Record<string, any>>({});
const _batchBusy = reactive<Record<string, boolean>>({});

function batchValue(column: MeasurementColumn) {
    return _batchValues[column.key] ?? (column.type === "checkbox" ? true : "");
}

async function applyBatch(column: MeasurementColumn, value: any) {
    if (_batchBusy[column.key]) {
        return;  // Enter in the input while the button is disabled
    }
    const selected = _selectedIndices.value;
    const {targets, skipped} = batchTargets(column, selected.map(i => props.topographies[i]), value);
    const targetIds = new Set(targets.map(t => t.id));
    // A measurement that already has the value is left alone, unless a save
    // of it is queued, which may change it after this batch
    const indices = selected.filter(i => targetIds.has(props.topographies[i].id)
        && (column.get(props.topographies[i]) !== value || isQueued(props.topographies[i].id)));
    _batchBusy[column.key] = true;
    const results = await Promise.all(indices.map(i => patchOne(i, column, value)));
    _batchBusy[column.key] = false;
    delete _batchValues[column.key];
    const changed = results.filter(Boolean).length;
    const unchanged = targets.length - indices.length;
    const parts = [`${column.label} changed for ${changed} measurement${changed === 1 ? "" : "s"}`];
    if (unchanged > 0) {
        parts.push(`${unchanged} already had it`);
    }
    if (skipped > 0) {
        parts.push(`${skipped} cannot have it and kept theirs`);
    }
    toast.create({title: "Batch change", body: parts.join("; ") + ".", variant: "success"})?.show();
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
        if (isQueued(topography.id)) {
            return;  // The save's response is newer; poll again next round
        }
        try {
            const response = await axios.get(topography.url);
            // Only if nothing replaced the row meanwhile, e.g. a save whose
            // response is newer than this one, and no save is under way
            const current = props.topographies[currentIndex(topography.id)];
            if (!_disposed && current === topography && !isQueued(topography.id)) {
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
                <th v-if="editable" class="col-check"></th>
                <th v-if="reorderable" class="col-order"><span class="visually-hidden">Order</span></th>
                <th class="col-thumb"><span class="visually-hidden">Thumbnail</span></th>
                <th>Name</th>
                <th class="text-nowrap">Size</th>
                <th class="text-nowrap">Data points</th>
                <th v-for="column in _columns" :key="column.key" class="col-extra">
                    <div class="text-nowrap">{{ column.label }}</div>
                    <!-- Set the column for all selected measurements -->
                    <div v-if="editable && _selectedIndices.length > 0 && isBatchEditable(column)"
                         class="batch-control mt-1">
                        <select v-if="column.type === 'select'"
                                class="form-select form-select-sm"
                                :disabled="_batchBusy[column.key]"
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
                                       :aria-label="`${column.label} for the selected measurements`"
                                       @change="event => onBatchInput(column, event)">
                            </span>
                            <input v-else class="form-control"
                                   :type="column.type"
                                   step="any"
                                   :value="batchValue(column)"
                                   :placeholder="`${_selectedIndices.length} selected`"
                                   :aria-label="`${column.label} for the selected measurements`"
                                   @input="event => onBatchInput(column, event)"
                                   @keydown.enter.prevent="applyBatch(column, batchValue(column))">
                            <button class="btn btn-outline-primary" type="button"
                                    :disabled="_batchBusy[column.key]"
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
                <td v-if="editable" class="col-check">
                    <input class="form-check-input" type="checkbox"
                           :checked="selected[index]"
                           :aria-label="`Select ${topographies[index].name}`"
                           @change="event => emit('update:selected', index, (event.target as HTMLInputElement).checked)">
                </td>
                <td v-if="reorderable" class="col-order text-nowrap">
                    <span class="drag-handle text-body-secondary"
                          :draggable="!savingOrder"
                          title="Drag to reorder"
                          aria-hidden="true"
                          @dragstart="event => onDragStart(index, event)"
                          @dragend="onDragEnd">
                        <i class="fa-solid fa-grip-vertical"></i>
                    </span>
                    <span class="order-buttons" role="group" :aria-label="`Position of ${topographies[index].name}`">
                        <button :id="`move-up-${topographies[index].id}`"
                                type="button" class="btn btn-link btn-sm p-0"
                                :disabled="index === 0 || savingOrder"
                                :aria-label="`Move ${topographies[index].name} up`"
                                @click="moveByKeyboard(index, -1)">
                            <i class="fa-solid fa-chevron-up" aria-hidden="true"></i>
                        </button>
                        <button :id="`move-down-${topographies[index].id}`"
                                type="button" class="btn btn-link btn-sm p-0"
                                :disabled="index === topographies.length - 1 || savingOrder"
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
                        <template v-if="editable && isCellEditable(column, topographies[index])">
                            <select v-if="column.type === 'select'"
                                    class="form-select form-select-sm"
                                    :disabled="isSaving(topographies[index], column)"
                                    :aria-label="`${column.label} of ${topographies[index].name}`"
                                    @change="event => onCellChange(index, column, event)">
                                <option v-for="option in column.options!(topographies[index])"
                                        :key="String(option.value)"
                                        :value="option.value"
                                        :selected="option.value === column.get(topographies[index])">
                                    {{ option.text }}
                                </option>
                            </select>
                            <input v-else-if="column.type === 'checkbox'"
                                   class="form-check-input"
                                   type="checkbox"
                                   :disabled="isSaving(topographies[index], column)"
                                   :checked="column.get(topographies[index])"
                                   :aria-label="`${column.label} of ${topographies[index].name}`"
                                   @change="event => onCellChange(index, column, event)">
                            <input v-else
                                   class="form-control form-control-sm"
                                   :type="column.type"
                                   :disabled="isSaving(topographies[index], column)"
                                   step="any"
                                   :value="cellValue(topographies[index], column)"
                                   :aria-label="`${column.label} of ${topographies[index].name}`"
                                   @input="event => onCellInput(topographies[index], column, event)"
                                   @change="event => onCellChange(index, column, event)">
                        </template>
                        <span v-else class="text-body-secondary text-nowrap"
                              :title="editable && column.type !== 'readonly' ? 'Fixed by the data file' : undefined">
                            {{ column.format ? column.format(topographies[index]) : (column.get(topographies[index]) ?? "—") }}
                        </span>
                        <span class="cell-state">
                            <i v-if="_cellState[cellKey(topographies[index], column)] === 'saving'"
                               class="fa-solid fa-spinner fa-spin text-body-secondary"></i>
                            <i v-else-if="_cellState[cellKey(topographies[index], column)] === 'saved'"
                               class="fa-solid fa-check text-success"></i>
                            <i v-else-if="_cellState[cellKey(topographies[index], column)] === 'error'"
                               class="fa-solid fa-triangle-exclamation text-danger"></i>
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
    <div class="d-flex flex-wrap align-items-center gap-2 small text-body-secondary">
        <span>Showing {{ _shownIndices.length }} of {{ indices.length }}</span>
        <template v-if="_hidden > 0">
            <button type="button" class="btn btn-outline-secondary btn-sm" @click="showMore">
                Show {{ Math.min(PAGE_SIZE, _hidden) }} more
            </button>
            <button type="button" class="btn btn-link btn-sm" @click="showAll">Show all</button>
        </template>
        <span v-if="editable && _selectedIndices.length > 0" class="ms-auto">
            {{ _selectedIndices.length }} selected<template
                v-if="_selectedIndices.filter(i => !_shownIndices.includes(i)).length > 0">,
                {{ _selectedIndices.filter(i => !_shownIndices.includes(i)).length }} of them not shown</template>
        </span>
    </div>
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

.cell-state {
    width: 1rem;
    flex-shrink: 0;
}

.drop-target {
    outline: 2px dashed var(--bs-primary);
    outline-offset: -2px;
}

.batch-control {
    font-weight: normal;
}
</style>
