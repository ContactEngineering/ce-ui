<script setup lang="ts">
/**
 * A set of mutually exclusive options shown side by side, each as a tile with
 * its label and an optional explanation; the chosen one is highlighted. Unlike
 * a dropdown, it shows every option at once, also while it cannot be changed.
 *
 * The tiles are radio buttons underneath, so the keyboard moves between them
 * as in any radio group.
 */

import type {Choice} from "@/utils/topography";

const model = defineModel<any>();

withDefaults(defineProps<{
    options: Choice[],
    // Groups the radio buttons; must be unique on the page
    name: string,
    disabled?: boolean,
    // The narrowest a tile gets before the tiles wrap into fewer columns;
    // "100%" stacks them
    minWidth?: string,
    ariaLabel?: string
}>(), {
    disabled: false,
    minWidth: "100%",
    ariaLabel: undefined
});

</script>

<template>
    <div class="choice-list"
         role="radiogroup"
         :aria-label="ariaLabel"
         :style="{gridTemplateColumns: `repeat(auto-fill, minmax(min(${minWidth}, 100%), 1fr))`}">
        <label v-for="option in options"
               :key="String(option.value)"
               class="choice rounded border d-flex align-items-start gap-2 px-3 py-2 mb-0"
               :class="{
                   'choice-selected': model === option.value,
                   'choice-disabled': disabled
               }">
            <input v-model="model"
                   class="form-check-input flex-shrink-0 mt-1"
                   type="radio"
                   :name="name"
                   :value="option.value"
                   :disabled="disabled">
            <span class="text-break">
                <span class="d-block">{{ option.text }}</span>
                <small v-if="option.description" class="d-block text-body-secondary">
                    {{ option.description }}
                </small>
            </span>
        </label>
    </div>
</template>

<style scoped>
.choice-list {
    display: grid;
    gap: 0.5rem;
}

.choice {
    cursor: pointer;
}

.choice:not(.choice-disabled):hover {
    background-color: var(--bs-tertiary-bg);
}

.choice-selected,
.choice-selected:not(.choice-disabled):hover {
    background-color: var(--bs-primary-bg-subtle);
    border-color: var(--bs-primary) !important;
    box-shadow: inset 0 0 0 1px var(--bs-primary);
}

.choice-disabled {
    cursor: default;
}

/* Options that cannot be chosen right now recede; the chosen one stays legible */
.choice-disabled:not(.choice-selected) {
    opacity: 0.65;
}

.choice-disabled .form-check-input:disabled {
    opacity: 1;
}
</style>
