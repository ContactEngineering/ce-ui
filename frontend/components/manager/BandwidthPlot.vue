<script setup>

import {computed, ref} from "vue";

import {bandwidthPlotData} from "@/utils/bandwidth";

import PlotFigure from "@/components/ui/PlotFigure.vue";

const props = defineProps({
    topographies: {
        type: Object,
        default: []
    }
});

const RELIABLE_COLOR = '#2c90d9';
const UNRELIABLE_COLOR = '#dc3545';

const _data = computed(() => bandwidthPlotData(props.topographies));

/* One bar per measurement spanning its bandwidth, with the part below the
   reliability cutoff drawn over it. The second half of the list repeats the
   measurements, so the index of a bar modulo their number is the measurement. */
const _bars = computed(() => {
    const data = _data.value;
    const bar = (index, right, color) => ({
        x0: data.left[index], x1: right, y0: data.y[index] - 0.5, y1: data.y[index] + 0.5, color
    });
    return [
        ...data.y.map((_, index) => bar(index, data.right[index], RELIABLE_COLOR)),
        // Measurements without a cutoff get no bar: a missing value cannot be drawn
        ...data.y.map((_, index) => bar(index, data.cutoff[index] ?? NaN, UNRELIABLE_COLOR))
    ];
});

const _legend = {
    location: "top_left",
    title: "Measurement artifacts",
    items: [
        {label: "Reliable", color: RELIABLE_COLOR, swatch: true},
        {label: "Unreliable", color: UNRELIABLE_COLOR, swatch: true}
    ]
};

function measurementIndex(barIndex) {
    return barIndex % _data.value.y.length;
}

// The download is offered by the toolbar of the page, not by the figure
const _figure = ref(null);

function download(format = "svg") {
    return _figure.value?.download(format);
}

defineExpose({download});

function onTap(hit) {
    if (hit.barIndex != null) {
        window.location.href = _data.value.link[measurementIndex(hit.barIndex)];
    }
}

</script>

<template>
    <PlotFigure ref="_figure"
                :bars="_bars"
                :frame="false"
                :grid="false"
                :height="Math.min(600, 140 + 24 * _data.y.length)"
                :legend="_legend"
                :selectable="true"
                :tools="false"
                :toolbar="false"
                :x-axis="{label: 'Bandwidth (m)', type: 'log'}"
                :y-axis="{visible: false}"
                filename="bandwidths"
                @tap="onTap">
        <template #tooltip="hovered">
            <div v-if="hovered.barIndex != null" style="width: 7rem;">
                <img v-if="_data.thumbnail[measurementIndex(hovered.barIndex)] != null"
                     :src="_data.thumbnail[measurementIndex(hovered.barIndex)]"
                     width="100%" alt="Thumbnail is missing">
                <!-- A file name can be long and has no spaces to wrap at -->
                <div class="text-truncate">{{ _data.name[measurementIndex(hovered.barIndex)] }}</div>
            </div>
        </template>
    </PlotFigure>
</template>
