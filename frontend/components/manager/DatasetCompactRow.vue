<script setup lang="ts">
/**
 * A dataset as one row of the compact view of the dataset list: a table row
 * with at most three thumbnails. `DatasetListRow.vue` is the card, which shows
 * everything, `DatasetTile.vue` the tile of the grid.
 */

import {computed} from "vue";

import {BButton, BButtonGroup, BFormCheckbox} from "bootstrap-vue-next";

import {subjectsToBase64} from "@/utils/api";
import {datasetByline, datasetDate} from "@/utils/datasetSummary";
import {groupOf} from "@/utils/sharingStatus";

import ThumbnailRow from "@/components/manager/ThumbnailRow.vue";

const selected = defineModel<string[]>("selected");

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
const _nbMeasurements = computed(() => props.dataset?.topographies?.length ?? 0);

</script>

<template>
    <tr>
        <td>
            <BFormCheckbox v-model="selected" :value="dataset.id"
                           :aria-label="`Select ${dataset.name}`"/>
        </td>
        <td>
            <ThumbnailRow :data-sources="dataset.topographies"
                          :nb-thumbnails-increment="3"
                          :expandable="false"/>
        </td>
        <td>
            <!-- The tags take at most half of the cell and are cut off there, so
                 that any number of them leaves the name its room -->
            <div class="d-flex align-items-center gap-1">
                <a :href="_url" class="dataset-name fw-semibold text-truncate" :title="dataset.name">{{ dataset.name }}</a>
                <span v-if="dataset.version != null"
                      class="badge text-bg-secondary flex-shrink-0">v{{ dataset.version }}</span>
                <span v-if="dataset.tags?.length > 0"
                      class="dataset-tags d-flex gap-1" :title="dataset.tags.join(', ')">
                    <span v-for="tag of dataset.tags" :key="tag"
                          class="badge text-bg-success text-truncate">{{ tag }}</span>
                </span>
            </div>
        </td>
        <td class="text-truncate" :title="_byline">{{ _byline }}</td>
        <td class="text-end">{{ _nbMeasurements }}</td>
        <td class="text-nowrap" :title="_date?.title">
            <template v-if="_date != null">
                <span class="small text-body-secondary">{{ _date.label }}</span> {{ _date.date }}
            </template>
        </td>
        <td class="text-center">
            <i v-if="_group != null" class="fa-solid text-body-secondary"
               :class="_group.icon" :title="_group.label" aria-hidden="true"></i>
            <span v-if="_group != null" class="visually-hidden">{{ _group.label }}</span>
        </td>
        <td class="text-end">
            <BButtonGroup size="sm">
                <BButton variant="outline-secondary" :href="_url">View</BButton>
                <BButton variant="outline-secondary"
                         :href="`/ui/analysis-list/?subjects=${subjectsToBase64({surface: [dataset.id]})}`">
                    Analyze
                </BButton>
                <BButton variant="outline-secondary" @click="emit('download', dataset)">Download</BButton>
            </BButtonGroup>
        </td>
    </tr>
</template>

<style scoped>
.dataset-name {
    min-width: 0;
}

.dataset-tags {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 50%;
    overflow: hidden;
}

/* A long tag is cut off, and the last one where the tags end */
.dataset-tags > .badge {
    flex: 0 1 auto;
    min-width: 2rem;
}
</style>
