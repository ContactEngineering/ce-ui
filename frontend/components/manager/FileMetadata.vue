<script setup lang="ts">

/* The metadata in the header of a measurement's data file, as its reader
   reports it: often far more of the instrument's settings than the fields of
   the measurement (its date, instrument name and parameters). Shown as a table
   of keys and values, nested as in the file, which can be searched. */

import {computed, onMounted, ref, watch} from "vue";

import {
    countMetadataValues,
    fetchFileMetadata,
    type FileMetadata,
    filterMetadataRows,
    metadataRows
} from "@/utils/metadata";

import {needsStateCheck} from "@/utils/topographyState";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";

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

async function load() {
    _metadata.value = null;
    _error.value = null;
    try {
        _metadata.value = await fetchFileMetadata(props.topography);
    } catch (error) {
        _error.value = String(error);
    }
}

onMounted(load);

// The file is being read; its metadata may change when that is done
const _processing = computed(() => needsStateCheck(props.topography));

watch(_processing, (processing, wasProcessing) => {
    if (wasProcessing && !processing) {
        load();
    }
});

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
    <div v-else-if="_processing" class="alert alert-secondary">
        <i class="fa-solid fa-spinner fa-spin me-2"></i>The file is being read. Its metadata is shown here once that
        has finished.
    </div>
    <div v-else-if="_metadata?.state === 'none'" class="alert alert-secondary">
        <i class="fa-solid fa-circle-info me-2"></i>The reader for this file format reports no metadata beyond what the
        <i>Data source</i> and <i>Instrument</i> tabs show.
    </div>
    <div v-else-if="_metadata?.state === 'not-processed'" class="alert alert-secondary">
        <p class="mb-0">
            <i class="fa-solid fa-circle-info me-2"></i>This file was last read before contact.engineering began to extract the
            metadata of files, so its metadata has not been extracted yet.
            <template v-if="reprocessable">Reading the file again extracts it.</template>
        </p>
        <button v-if="reprocessable"
                type="button"
                class="btn btn-outline-secondary btn-sm mt-2"
                :disabled="changing"
                @click="emit('reprocess')">
            <i class="fa-solid fa-rotate me-1" aria-hidden="true"></i>Read the file again
        </button>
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
            <a class="btn btn-outline-secondary btn-sm ms-auto"
               :href="_metadata.url"
               download="metadata.json">
                <i class="fa-solid fa-download me-1" aria-hidden="true"></i>JSON
            </a>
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
