<script setup lang="ts">
/**
 * A dataset as a tile of the grid view of the dataset list: a mosaic of its
 * measurements, its name, who it is by and its date. `DatasetListRow.vue` is
 * the card, which shows everything, `DatasetCompactRow.vue` the table row.
 */

import {computed} from "vue";

import {BButton, BButtonGroup} from "bootstrap-vue-next";

import {subjectsToBase64} from "@/utils/api";
import {mosaicOf} from "@/utils/datasetMosaic";
import {datasetByline, datasetDate} from "@/utils/datasetSummary";
import {groupOf} from "@/utils/sharingStatus";

const selected = defineModel<string[]>("selected", {default: () => []});

const props = defineProps({
    dataset: Object
});

const emit = defineEmits<{
    // The list has the one dialog that follows a download
    download: [dataset: any]
}>();

const _url = computed(() => `/ui/dataset-detail/${props.dataset.id}/`);
const _date = computed(() => datasetDate(props.dataset));
const _byline = computed(() => datasetByline(props.dataset));
const _group = computed(() => groupOf(props.dataset));
const _mosaic = computed(() => mosaicOf(props.dataset?.topographies ?? []));

const _isSelected = computed<boolean>({
    get() {
        return selected.value.includes(props.dataset.id);
    },
    set(value: boolean) {
        const others = selected.value.filter(id => id !== props.dataset.id);
        selected.value = value ? [...others, props.dataset.id] : others;
    }
});

</script>

<template>
    <div :class="['card', 'h-100', 'dataset-tile', {'border-primary': _isSelected}]">
        <a :href="_url" class="dataset-mosaic bg-body-tertiary rounded-top" tabindex="-1" aria-hidden="true">
            <template v-for="cell in _mosaic.cells" :key="cell.id">
                <img v-if="cell.url != null" :src="cell.url" alt="" loading="lazy" decoding="async">
                <span v-else class="d-flex align-items-center justify-content-center">
                    <i class="fa-solid"
                       :class="cell.failed ? 'fa-triangle-exclamation text-danger' : 'fa-microscope text-body-tertiary'"></i>
                </span>
            </template>
            <span v-if="_mosaic.more > 0"
                  class="d-flex align-items-center justify-content-center text-body-secondary">
                +{{ _mosaic.more }}
            </span>
            <span v-if="_mosaic.cells.length === 0"
                  class="dataset-mosaic-empty d-flex align-items-center justify-content-center small text-body-secondary">
                No measurements
            </span>
        </a>
        <input v-model="_isSelected"
               class="form-check-input tile-check position-absolute top-0 start-0 m-2"
               type="checkbox"
               :aria-label="`Select ${dataset.name}`">
        <div class="card-body p-2 small">
            <a :href="_url" class="d-block fw-semibold text-truncate" :title="dataset.name">{{ dataset.name }}</a>
            <div class="text-body-secondary text-truncate" :title="_byline">{{ _byline }}&nbsp;</div>
            <div class="d-flex align-items-center gap-2 text-body-secondary">
                <span v-if="_group != null" :title="_group.label">
                    <i class="fa-solid" :class="_group.icon" aria-hidden="true"></i>
                    <span class="visually-hidden">{{ _group.label }}</span>
                </span>
                <span v-if="_date != null" class="text-truncate" :title="_date.title">
                    {{ _date.label }} {{ _date.date }}
                </span>
                <span v-if="dataset.version != null" class="badge text-bg-secondary">v{{ dataset.version }}</span>
            </div>
        </div>
        <div class="card-footer p-2 bg-transparent">
            <BButtonGroup size="sm" class="w-100">
                <BButton variant="outline-secondary" :href="_url">View</BButton>
                <BButton variant="outline-secondary"
                         :href="`/ui/analysis-list/?subjects=${subjectsToBase64({surface: [dataset.id]})}`">
                    Analyze
                </BButton>
                <BButton variant="outline-secondary" @click="emit('download', dataset)">Download</BButton>
            </BButtonGroup>
        </div>
    </div>
</template>

<style scoped>
.dataset-tile {
    position: relative;
}

/* Three by two, each a square: the height is that of the tile's width by 2/3,
   whatever the number of measurements */
.dataset-mosaic {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: repeat(2, 1fr);
    gap: 2px;
    aspect-ratio: 3 / 2;
    overflow: hidden;
    text-decoration: none;
}

.dataset-mosaic > img {
    width: 100%;
    height: 100%;
    min-height: 0;
    object-fit: cover;
}

.dataset-mosaic > span {
    min-height: 0;
}

.dataset-mosaic-empty {
    grid-column: 1 / -1;
    grid-row: 1 / -1;
}

/* Stands out against any thumbnail */
.tile-check {
    width: 1.25rem;
    height: 1.25rem;
    box-shadow: 0 0 0 2px var(--bs-body-bg);
}
</style>
