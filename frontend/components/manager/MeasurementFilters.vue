<script setup lang="ts">
/* The Filters tab of the measurement page: what is done to the data before
   any analysis, namely detrending and the treatment of undefined data. */

import {computed} from "vue";

import {paperSection} from "@/utils/references";
import {describeDetrend, detrendChoices, UNDEFINED_DATA_CHOICES} from "@/utils/topography";

import ChoiceList from "@/components/ui/ChoiceList.vue";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";

const props = defineProps<{
    topography: any,
    editing: boolean
}>();

// A line scan has no scan lines to align
const _detrendChoices = computed(() => detrendChoices(props.topography));

/* The trend the last processing subtracted, shown only while not editing: it
   belongs to the mode in effect then, not necessarily the one chosen now. */
const _removedTrend = computed(() => describeDetrend(props.topography.detrend_parameters, props.topography.unit));

</script>

<template>
    <section class="mb-4">
        <h3 class="h6 mb-1">
            Detrending
            <HelpTooltip
                text="Removes an overall trend before analysis: subtract the mean height, a tilt (best-fit plane), or curvature and tilt. Use this to separate roughness from the sample's overall shape. For maps, scan line alignment instead removes the offset and tilt of each scan line (along x or y) and aligns neighbouring lines, like Gwyddion's row alignment; use it for the stripes that drift or feedback errors leave in AFM images. It also removes real height variations across the lines."
                :link-url="paperSection('as3-2')"
                link-text="Preprocessing (§3.2)"/>
        </h3>
        <p class="small text-body-secondary mb-2">
            <template v-if="!editing && _removedTrend != null">
                Removed when the measurement was last processed: {{ _removedTrend }}.
            </template>
            <template v-else>
                The trend removed from the data before analysis.
            </template>
        </p>
        <ChoiceList v-model="topography.detrend_mode"
                    name="detrend-mode"
                    aria-label="Detrending"
                    min-width="16rem"
                    :options="_detrendChoices"
                    :disabled="!editing"/>
    </section>

    <section>
        <h3 class="h6 mb-1">
            Undefined data
            <HelpTooltip
                text="How to treat pixels with no measured value: leave them undefined, or fill the gaps by solving a smooth (harmonic) interpolation from the surrounding data."
                :link-url="paperSection('as3-2')"
                link-text="Preprocessing (§3.2)"/>
        </h3>
        <p class="small text-body-secondary mb-2">
            <template v-if="topography.has_undefined_data">
                Some data points of this measurement have no measured value.
            </template>
            <template v-else-if="topography.has_undefined_data === false">
                This measurement has no undefined data points, so the choice has no effect on it.
            </template>
        </p>
        <ChoiceList v-model="topography.fill_undefined_data_mode"
                    name="undefined-data"
                    aria-label="Undefined data"
                    min-width="16rem"
                    :options="UNDEFINED_DATA_CHOICES"
                    :disabled="!editing"/>
    </section>
</template>
