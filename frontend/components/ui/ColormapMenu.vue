<script setup lang="ts">
/* Chooses the colormap of zoomable maps from previews of their colors. */

import {BDropdown, BDropdownItemButton} from "bootstrap-vue-next";

import {type ColormapName, colormapGradient, COLORMAPS} from "@/utils/colormaps";

const colormap = defineModel<ColormapName>({required: true});

defineProps<{disabled?: boolean}>();
</script>

<template>
    <BDropdown size="sm" variant="outline-secondary" end :disabled="disabled">
        <template #button-content>
            <i class="fa-solid fa-palette me-1" aria-hidden="true"></i>Colors
        </template>
        <BDropdownItemButton v-for="{ name, label } in COLORMAPS"
                             :key="name"
                             :active="name === colormap"
                             @click="colormap = name">
            <span class="d-flex align-items-center gap-2">
                <span class="colormap-preview" :style="{background: colormapGradient(name, 'to right')}"></span>
                {{ label }}
            </span>
        </BDropdownItemButton>
    </BDropdown>
</template>

<style scoped>
.colormap-preview {
    width: 5rem;
    height: 1rem;
    border: 1px solid var(--bs-border-color);
}
</style>
