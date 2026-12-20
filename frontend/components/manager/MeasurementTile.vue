<script setup lang="ts">

/* A processed measurement in the grid view of a dataset: its thumbnail, name,
   size and number of points, and what is amiss with it. The tile links to the
   page of the measurement, where it is edited; on a dataset the user may edit,
   it can be selected for batch editing like the card of the list view.

   A compact tile, for the compact grid, shows only the thumbnail and the name;
   what is amiss shows as an icon on the thumbnail, explained on hover. */

import {computed, ref} from "vue";

import {formatPercentage} from "@/utils/formatting";
import {describeMeasurementResolution, describeMeasurementSize} from "@/utils/topography";

const props = defineProps<{
    topography: any,
    selectable?: boolean,
    compact?: boolean
}>();

const selected = defineModel<boolean>("selected", {default: false});

const _url = computed(() => `/ui/topography/${props.topography.id}/`);

/* The v2 measurement summary carries a flat `thumbnail_url`; the full v1
   topography representation nests it as `thumbnail.file`. */
const _thumbnailUrl = computed(() => props.topography.thumbnail_url ?? props.topography.thumbnail?.file ?? null);

// A thumbnail that does not load shows the placeholder instead
const _thumbnailFailed = ref(false);

const _size = computed(() => describeMeasurementSize(props.topography));
const _resolution = computed(() => describeMeasurementResolution(props.topography));

const _metadataIncomplete = computed(() => props.topography.is_metadata_complete === false);

// What is amiss, in one sentence, for the icon of a compact tile
const _problems = computed(() => [
    _metadataIncomplete.value ? "Metadata incomplete" : null,
    _undefinedData.value
].filter(problem => problem != null).join("; "));

const _undefinedData = computed(() => {
    if (!props.topography.has_undefined_data) {
        return null;
    }
    const share = formatPercentage(props.topography.undefined_data_fraction);
    return share == null ? "Undefined data" : `${share} undefined data`;
});

</script>

<template>
    <div :class="['card', 'h-100', 'measurement-tile', {'border-primary': selected}]">
        <a :href="_url" class="ratio ratio-1x1 bg-body-tertiary rounded-top" tabindex="-1" aria-hidden="true">
            <img v-if="_thumbnailUrl != null && !_thumbnailFailed"
                 class="tile-thumbnail"
                 :src="_thumbnailUrl"
                 alt=""
                 loading="lazy"
                 decoding="async"
                 @error="_thumbnailFailed = true">
            <span v-else class="d-flex align-items-center justify-content-center">
                <i class="fa-solid fa-microscope fa-2x text-body-tertiary"></i>
            </span>
        </a>
        <input v-if="selectable"
               v-model="selected"
               class="form-check-input tile-check position-absolute top-0 start-0 m-2"
               type="checkbox"
               :aria-label="`Select ${topography.name}`">
        <span v-if="compact && _problems !== ''"
              class="tile-problem position-absolute top-0 end-0 m-1 badge rounded-pill text-bg-danger"
              :title="_problems">
            <i class="fa-solid fa-exclamation" aria-hidden="true"></i>
            <span class="visually-hidden">{{ _problems }}</span>
        </span>
        <div v-if="compact" class="card-body px-1 py-1 small">
            <a :href="_url" class="d-block text-truncate tile-name-compact" :title="topography.name">
                {{ topography.name }}
            </a>
        </div>
        <div v-else class="card-body p-2 small">
            <a :href="_url" class="d-block fw-semibold text-truncate" :title="topography.name">
                {{ topography.name }}
            </a>
            <div v-if="_size != null" class="text-body-secondary text-truncate" :title="_size">{{ _size }}</div>
            <div v-if="_resolution != null" class="text-body-secondary text-truncate" :title="_resolution">
                {{ _resolution }}
            </div>
            <div v-if="_metadataIncomplete || _undefinedData != null" class="mt-1 d-flex flex-wrap gap-1">
                <span v-if="_metadataIncomplete"
                      class="badge text-bg-danger"
                      title="Required metadata (physical size, unit and height scale) is missing, so this measurement cannot be analyzed yet.">
                    metadata incomplete
                </span>
                <span v-if="_undefinedData != null"
                      class="badge text-bg-danger"
                      title="Some pixels have no measured value (data gaps).">
                    {{ _undefinedData }}
                </span>
            </div>
        </div>
    </div>
</template>

<style scoped>
.measurement-tile {
    position: relative;
}

.tile-name-compact {
    font-size: 0.75rem;
}

.tile-thumbnail {
    object-fit: contain;
}

/* Stands out against any thumbnail */
.tile-check {
    width: 1.25rem;
    height: 1.25rem;
    box-shadow: 0 0 0 2px var(--bs-body-bg);
}
</style>
