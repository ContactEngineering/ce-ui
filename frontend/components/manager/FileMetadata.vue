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

import {needsStateCheck} from "@/utils/topographyState";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";
import Notice from "@/components/ui/Notice.vue";

const props = withDefaults(defineProps<{
    topography: any,
    // The user may have the file read again, which extracts its metadata
    reprocessable?: boolean,
    // The fields of the measurement are being edited or saved, which reading
    // the file again would interfere with
    changing?: boolean
}>(), {
    reprocessable: false,
    changing: false
});

const emit = defineEmits(["reprocess"]);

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

// The file is being read; its metadata is shown once that has finished
const _processing = computed(() => needsStateCheck(props.topography));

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
        <i class="fa-solid fa-triangle-exclamation me-2"></i>Could not load the metadata of the file: {{ _error }}
    </div>
    <p v-else-if="_processing" class="text-body-secondary">
        <i class="fa-solid fa-spinner fa-spin me-2" aria-hidden="true"></i>The file is being read. Its metadata
        is shown here once that has finished.
    </p>
    <p v-else-if="_metadata?.state === 'none'" class="text-body-secondary">
        The reader for this file format reports no metadata beyond what the
        <i>Data source</i> and <i>Instrument</i> tabs show.
    </p>
    <Notice v-else-if="_metadata?.state === 'incomplete'">
        The metadata of this file is shown once the measurement has a physical size, a unit and a height scale.
        <template v-if="reprocessable">Set the missing values, highlighted in red, in the <i>Data source</i>
            tab.</template>
    </Notice>
    <Notice v-else-if="_metadata?.state === 'not-processed'">
        <p class="mb-0">
            The metadata of this file has not been extracted yet: it was last read before
            contact.engineering began to extract the metadata of files.
            <template v-if="reprocessable">Reading the file again extracts it.</template>
        </p>
        <button v-if="reprocessable"
                type="button"
                class="btn btn-outline-secondary btn-sm mt-2"
                :disabled="changing"
                @click="emit('reprocess')">
            <i class="fa-solid fa-rotate-right me-1" aria-hidden="true"></i>Read the file again
        </button>
    </Notice>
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
