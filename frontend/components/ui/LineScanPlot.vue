<script setup lang="ts">

import axios from "axios";
import {onBeforeUnmount, onMounted, ref} from "vue";
import {BAlert, BButton} from "bootstrap-vue-next";
import {ColumnDataSource, Plotting} from "@bokeh/bokehjs";
import {NetCDFReader} from 'netcdfjs';

import {applyDefaultBokehStyle} from "@/utils/bokeh";
import {squeezedDatafileUrl} from "@/utils/derived";
import {maxAbsolute, rescaleLengthUnit} from "@/utils/units";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";

const props = defineProps({
    topography: Object
});

// Asks to process the measurement again, e.g. because there is no plot data
const emit = defineEmits(["retry"]);

const _bokehPlotElement = ref(null);

// "loading", "plotted", or "missing" if there is no plot data (the squeezed
// datafile is missing, e.g. because its processing step failed, or unreadable)
const _state = ref("loading");

// Bokeh objects, kept so they can be disposed on unmount
let _figure = null;
let _view = null;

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

    const figure = new Plotting.figure({
        x_axis_label: `Position (${positionScale.unit})`,
        y_axis_label: `Height (${heightScale.unit})`,
        output_backend: 'svg',
        sizing_mode: 'stretch_width'
    });

    // Apply default settings
    applyDefaultBokehStyle(figure);

    // Construct data source
    // `Array.from` rather than `map`, so scaling a typed integer array
    // cannot silently truncate the result back to integers.
    const plot_source = new ColumnDataSource({
        data: {
            x: Array.from(x, (v: number) => v * positionScale.factor),
            heights: Array.from(heights, (v: number) => v * heightScale.factor)
        }
    });

    // Construct glyphs
    figure.line({
        x: {field: 'x'},
        y: {field: 'heights'},
        source: plot_source
    });

    // Render to component
    _figure = figure;
    _view = Plotting.show(figure, _bokehPlotElement.value);
});

onBeforeUnmount(() => {
    isMounted = false;
    /* Dispose the embedded Bokeh view and clear the figure's document so they do not leak. */
    if (_view != null) {
        Promise.resolve(_view).then(view => {
            try {
                if (view != null && typeof view.remove === "function") {
                    view.remove();
                }
            } catch (e) {
                /* Ignore errors during teardown */
            }
        }).catch(() => { /* Ignore rejected view promises during teardown */ });
        _view = null;
    }
    try {
        const doc = _figure == null ? null : _figure.document;
        if (doc != null && typeof doc.clear === "function") {
            doc.clear();
        }
    } catch (e) {
        /* Ignore errors during teardown */
    }
    _figure = null;
});

</script>

<template>
    <LoadingIndicator v-if="_state === 'loading'"/>
    <BAlert variant="warning" :model-value="_state === 'missing'">
        <p class="mb-2">
            <i class="fa-solid fa-triangle-exclamation me-2"></i>There is no plot data for this measurement.
        </p>
        <BButton variant="secondary"
                 @click="emit('retry')">
            Retry
        </BButton>
    </BAlert>
    <div ref="_bokehPlotElement"></div>
</template>
