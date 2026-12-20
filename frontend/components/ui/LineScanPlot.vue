<script setup lang="ts">

import axios from "axios";
import {onBeforeUnmount, onMounted, ref, shallowRef} from "vue";
import {BAlert, BButton} from "bootstrap-vue-next";
import {NetCDFReader} from 'netcdfjs';

import {squeezedDatafileUrl} from "@/utils/derived";
import {slugifyFilename} from "@/utils/download";
import {maxAbsolute, rescaleLengthUnit} from "@/utils/units";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";
import PlotFigure from "@/components/ui/PlotFigure.vue";

const props = defineProps({
    topography: Object
});

// Asks to process the measurement again, e.g. because there is no plot data
const emit = defineEmits(["retry"]);

// "loading", "plotted", or "missing" if there is no plot data (the squeezed
// datafile is missing, e.g. because its processing step failed, or unreadable)
const _state = ref("loading");

// What is plotted: the axes and the line, see `PlotFigure`
const _plot = shallowRef(null);

let isMounted = false;

onMounted(async () => {
    isMounted = true;
    let x, heights;
    try {
        const url = await squeezedDatafileUrl(props.topography);
        if (url == null) {
            _state.value = "missing";
            return;
        }
        const response = await axios.get(url, {responseType: 'arraybuffer'});
        const netcdfReader = new NetCDFReader(response.data);
        x = netcdfReader.getDataVariable('x');
        heights = netcdfReader.getDataVariable('heights');
    } catch (error) {
        _state.value = "missing";
        return;
    }
    if (!isMounted) {
        return;
    }
    _state.value = "plotted";

    // Position and height are stored in the same unit but routinely
    // differ by orders of magnitude — a scan micrometres long is often
    // only nanometres tall — so each axis gets the unit that suits its
    // own data and reads without an exponent.
    const positionScale = rescaleLengthUnit(maxAbsolute(x), props.topography.unit);
    const heightScale = rescaleLengthUnit(maxAbsolute(heights), props.topography.unit);

    _plot.value = {
        xAxis: {label: `Position (${positionScale.unit})`},
        yAxis: {label: `Height (${heightScale.unit})`},
        series: [{
            // `Array.from` rather than `map`, so scaling a typed integer array
            // cannot silently truncate the result back to integers.
            x: Array.from(x, (v: number) => v * positionScale.factor),
            y: Array.from(heights, (v: number) => v * heightScale.factor)
        }]
    };
});

onBeforeUnmount(() => {
    isMounted = false;
});

</script>

<template>
    <LoadingIndicator v-if="_state === 'loading'"/>
    <BAlert variant="warning" :model-value="_state === 'missing'">
        <p class="mb-2">
            <i class="fa-solid fa-triangle-exclamation me-2"></i>There is no plot data for this measurement.
        </p>
        <BButton variant="outline-secondary" size="sm"
                 @click="emit('retry')">
            Retry
        </BButton>
    </BAlert>
    <PlotFigure v-if="_plot != null"
                v-bind="_plot"
                :aspect-ratio="2.5"
                :filename="slugifyFilename(topography?.name ?? 'line-scan')">
    </PlotFigure>
</template>
