<script setup lang="ts">
/**
 * Shown in place of a map of a contact calculation that was run before
 * zoomable maps were created, with a button to run it again.
 */

import {BAlert, BButton} from "bootstrap-vue-next";

import {SIGN_IN_TO_RENEW} from "@/utils/renew";

defineProps<{
    // Only signed-in users may run an analysis again
    anonymous: boolean,
    // The request is under way
    renewing: boolean
}>();

const emit = defineEmits(["renew"]);
</script>

<template>
    <BAlert :model-value="true" variant="warning" class="mt-2">
        <p class="mb-2">
            <i class="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>This result was calculated before
            zoomable maps were created. Running the analysis again creates them; this repeats the whole calculation.
        </p>
        <BButton variant="outline-secondary" size="sm"
                 :disabled="anonymous || renewing"
                 @click="emit('renew')">
            <i class="fa-solid fa-rotate-right me-1" aria-hidden="true"></i>Run analysis again
        </BButton>
        <!-- The reason a button is disabled, also for those who cannot hover it -->
        <div v-if="anonymous" class="form-text">{{ SIGN_IN_TO_RENEW }}</div>
    </BAlert>
</template>
