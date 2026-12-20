<script setup lang="ts">
/* The toolbar of an editable tab of the measurement page, with the buttons
   that start, save or discard the edit. The edit is shared by all those tabs
   (see `useMeasurementEditor`), which the bar says while it is on. The tab
   names its body, so the bar carries no title. */

import {BButton, BSpinner} from "bootstrap-vue-next";

import Toolbar from "@/components/ui/Toolbar.vue";

defineProps<{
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
    <Toolbar v-if="editable">
        <template v-if="editing || (busy && !saving)" #start>
            <span v-if="editing" class="small text-body-secondary">
                Saving applies the changes in Data source, Instrument and Filters
            </span>
            <span v-else class="small text-body-secondary">
                Can be edited once processing has finished
            </span>
        </template>
        <template v-if="editing">
            <BButton size="sm" variant="outline-danger" @click="emit('discard')">
                Discard
            </BButton>
            <BButton size="sm" variant="primary" @click="emit('save')">
                Save
            </BButton>
        </template>
        <BButton v-else-if="saving" size="sm" variant="primary" disabled>
            <BSpinner small class="me-1"/>Save
        </BButton>
        <BButton v-else
                 size="sm"
                 variant="outline-primary"
                 :disabled="busy"
                 @click="emit('edit')">
            <i class="fa-solid fa-pen me-1" aria-hidden="true"></i>Edit
        </BButton>
    </Toolbar>
</template>
