<script setup lang="ts">

/* The metadata in the header of a measurement's data file, as its reader
   reports it: often far more of the instrument's settings than the fields of
   the measurement (its date, instrument name and parameters). Shown as a table
   of keys and values, nested as in the file, which can be searched. */

import {computed, ref, watch} from "vue";

import {slugifyFilename, triggerBrowserDownload} from "@/utils/download";

import {
    countMetadataValues,
    fetchFileMetadata,
    type FileMetadata,
    filterMetadataRows,
    metadataRows
} from "@/utils/metadata";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";

const props = defineProps<{
    topography: any
}>();

const _metadata = ref<FileMetadata | null>(null);
const _error = ref<string | null>(null);
const _search = ref("");

/* Fetched again whenever the task state of the measurement changes: opened
   while the measurement is (re)processed, the tab would otherwise keep showing
   the metadata from before. Only the latest request may set the result. */
let _request = 0;

async function load() {
    const request = ++_request;
    _metadata.value = null;
    _error.value = null;
    try {
        const metadata = await fetchFileMetadata(props.topography);
        if (request === _request) {
            _metadata.value = metadata;
        }
    } catch (error) {
        if (request === _request) {
            _error.value = String(error);
        }
    }
}

watch(() => props.topography?.task_state, load, {immediate: true});

/* Downloaded from memory rather than by linking to the file: the object store
   is on another origin, where browsers ignore the `download` attribute and
   would navigate to the JSON instead. */
function downloadJson() {
    if (_metadata.value?.state !== "available") {
        return;
    }
    triggerBrowserDownload(
        `${slugifyFilename(props.topography?.name ?? "")}-metadata.json`,
        JSON.stringify(_metadata.value.metadata, null, 2),
        "application/json"
    );
}

const _rows = computed(() => _metadata.value?.state === "available" ? metadataRows(_metadata.value.metadata) : []);
const _shownRows = computed(() => filterMetadataRows(_rows.value, _search.value));
const _count = computed(() => countMetadataValues(_rows.value));

// Indentation of a nested entry
function indent(depth: number) {
    return {paddingLeft: `${0.5 + 1.25 * depth}rem`};
}

</script>

<template>
    <LoadingIndicator v-if="_metadata == null && _error == null"/>
    <div v-else-if="_error != null" class="alert alert-danger">
        <i class="fa-solid fa-circle-exclamation me-2"></i>Could not load the metadata of the file: {{ _error }}
    </div>
    <div v-else-if="_metadata?.state === 'none'" class="alert alert-secondary">
        <i class="fa-solid fa-circle-info me-2"></i>The file of this measurement holds no metadata beyond what
        <i>Details</i> shows, or its reader does not report any.
    </div>
    <div v-else-if="_metadata?.state === 'not-processed'" class="alert alert-secondary">
        <i class="fa-solid fa-circle-info me-2"></i>The metadata of the file is extracted when the measurement is
        processed, which has not happened for this measurement since it became available.
    </div>
    <div v-else-if="_metadata?.state === 'failed'" class="alert alert-warning">
        <i class="fa-solid fa-triangle-exclamation me-2"></i>The metadata of the file could not be extracted:
        {{ _metadata.error }}
    </div>
    <template v-else-if="_metadata?.state === 'available'">
        <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
            <input v-model="_search"
                   type="search"
                   class="form-control form-control-sm metadata-search"
                   placeholder="Search keys and values"
                   aria-label="Search keys and values">
            <span class="text-body-secondary small">
                <template v-if="_search.trim() !== ''">
                    {{ countMetadataValues(_shownRows) }} of
                </template>
                {{ _count }} {{ _count === 1 ? "entry" : "entries" }}, as the reader reports them
            </span>
            <button type="button"
                    class="btn btn-outline-secondary btn-sm ms-auto"
                    @click="downloadJson">
                <i class="fa-solid fa-download me-1" aria-hidden="true"></i>JSON
            </button>
        </div>
        <table class="table table-sm table-hover small mb-0">
            <thead>
            <tr>
                <th scope="col" class="w-50">Key</th>
                <th scope="col">Value</th>
            </tr>
            </thead>
            <tbody>
            <tr v-for="row in _shownRows" :key="row.path.join('\u0000')">
                <template v-if="row.value === null">
                    <th scope="row" colspan="2" class="fw-semibold bg-body-tertiary" :style="indent(row.depth)">
                        {{ row.key }}
                    </th>
                </template>
                <template v-else>
                    <td class="text-break" :style="indent(row.depth)">{{ row.key }}</td>
                    <td class="text-break font-monospace">{{ row.value }}</td>
                </template>
            </tr>
            </tbody>
        </table>
        <div v-if="_shownRows.length === 0" class="text-body-secondary text-center p-3">
            No key or value matches.
        </div>
    </template>
</template>

<style scoped>
.metadata-search {
    width: 16rem;
}
</style>
