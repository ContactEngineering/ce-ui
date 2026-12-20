<script setup lang="ts">
/* The heading of an editable tab of the measurement page, with the buttons
   that start, save or discard the edit. The edit is shared by all those tabs
   (see `useMeasurementEditor`), which the bar says while it is on. */

import {BButton, BSpinner} from "bootstrap-vue-next";

defineProps<{
    title: string,
    editing: boolean,
    saving: boolean,
    // The user may change the measurement
    editable: boolean,
    // The measurement is being processed and cannot be changed until it is done
    busy: boolean
}>();

const emit = defineEmits(["edit", "save", "discard"]);

</script>

<template>
    <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <h2 class="h5 mb-0 me-auto">{{ title }}</h2>
        <template v-if="editable">
            <span v-if="editing" class="small text-body-secondary">
                Saving applies the changes in Data source, Instrument and Filters
            </span>
            <span v-else-if="busy && !saving" class="small text-body-secondary">
                Can be edited once processing has finished
            </span>
            <template v-if="editing">
                <BButton size="sm" variant="outline-danger" @click="emit('discard')">
                    Discard
                </BButton>
                <BButton size="sm" variant="success" @click="emit('save')">
                    Save
                </BButton>
            </template>
            <BButton v-else-if="saving" size="sm" variant="success" disabled>
                <BSpinner small class="me-1"/>Saving
            </BButton>
            <BButton v-else
                     size="sm"
                     variant="outline-primary"
                     :disabled="busy"
                     @click="emit('edit')">
                <i class="fa-solid fa-pen me-1" aria-hidden="true"></i>Edit
            </BButton>
        </template>
    </div>
</template>
