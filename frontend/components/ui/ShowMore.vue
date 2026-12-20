<script setup lang="ts">
/**
 * The foot of every list that may be longer than what is shown: how much of
 * it is shown, and a button that shows more. Lists grow in place; there are no
 * numbered pages anywhere in the app (docs/ui-design.md, "Long lists").
 *
 * The list decides what "more" means: fetching the next rows from the server,
 * or rendering more of the rows it already holds.
 */

import {computed} from "vue";
import {BButton, BSpinner} from "bootstrap-vue-next";

import {nextStep} from "@/utils/showMore";

const props = withDefaults(defineProps<{
    // Number of entries shown, and in the whole list
    shown: number,
    total: number,
    // How many entries one click adds
    step?: number,
    // More entries are being fetched
    loading?: boolean,
    // Offer to show the whole list at once; only for lists held in the browser
    all?: boolean
}>(), {step: 25, loading: false, all: false});

const emit = defineEmits<{
    more: [],
    all: []
}>();

const _next = computed(() => nextStep(props.shown, props.total, props.step));
</script>

<template>
    <div v-if="total > 0"
         class="d-flex flex-wrap align-items-center gap-2 mt-2 small text-body-secondary">
        <span aria-live="polite">Showing {{ shown }} of {{ total }}</span>
        <template v-if="_next > 0">
            <BButton size="sm" variant="outline-secondary" :disabled="loading" @click="emit('more')">
                <BSpinner v-if="loading" small class="me-1"/>Show {{ _next }} more
            </BButton>
            <BButton v-if="all" size="sm" variant="link" :disabled="loading" @click="emit('all')">
                Show all
            </BButton>
        </template>
        <slot></slot>
    </div>
</template>
