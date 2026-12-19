<script setup lang="ts">
/*
 * The tools of a plot: what dragging does, whether the mouse wheel zooms,
 * resetting the view and downloading the plot. A group of icon buttons like
 * those elsewhere in the app; the state lives in the parent, so one group can
 * serve the plot next to it or several plots at once.
 */

import {BButton, BButtonGroup, BDropdown, BDropdownItem} from "bootstrap-vue-next";

// What dragging the plot does: "pan" or "box" (zoom into a box)
const dragMode = defineModel("dragMode", {type: String, default: "pan"});
const wheelZoom = defineModel("wheelZoom", {type: Boolean, default: false});

defineProps({
    // Whether the plot can be panned and zoomed; without, only the download is offered
    navigation: {type: Boolean, default: true},
    // Whether the view differs from the default, i.e. there is something to reset
    zoomed: {type: Boolean, default: false}
});

const emit = defineEmits<{
    reset: [],
    // Download the plot in the given format
    download: [format: "svg" | "png"]
}>();
</script>

<template>
    <BButtonGroup size="sm" aria-label="Plot tools">
        <template v-if="navigation">
            <BButton variant="outline-secondary"
                     :pressed="dragMode === 'pan'"
                     title="Drag to pan (hold shift to draw a zoom box)"
                     @click="dragMode = 'pan'">
                <i class="fa-solid fa-up-down-left-right"></i>
            </BButton>
            <BButton variant="outline-secondary"
                     :pressed="dragMode === 'box'"
                     title="Drag to zoom into a box"
                     @click="dragMode = 'box'">
                <i class="fa-solid fa-expand"></i>
            </BButton>
            <BButton variant="outline-secondary"
                     :pressed="wheelZoom"
                     title="Zoom with the mouse wheel"
                     @click="wheelZoom = !wheelZoom">
                <i class="fa-solid fa-magnifying-glass-plus"></i>
            </BButton>
            <BButton variant="outline-secondary"
                     :disabled="!zoomed"
                     title="Reset the view (double click)"
                     @click="emit('reset')">
                <i class="fa-solid fa-rotate-left"></i>
            </BButton>
        </template>
        <BDropdown variant="outline-secondary" size="sm" end title="Download the plot">
            <template #button-content>
                <i class="fa-solid fa-download"></i>
            </template>
            <BDropdownItem @click="emit('download', 'svg')">Download SVG</BDropdownItem>
            <BDropdownItem @click="emit('download', 'png')">Download PNG</BDropdownItem>
        </BDropdown>
    </BButtonGroup>
</template>
