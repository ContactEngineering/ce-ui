<script setup lang="ts">

import {BButton} from 'bootstrap-vue-next';

import {subjectsToBase64} from "@/utils/api";

const props = defineProps({
    detailUrl: String,
    functionName: String,
    subjects: Object
});

</script>

<template>
    <BButton variant="outline-secondary"
             size="sm"
             title="Open on a page of its own"
             aria-label="Open on a page of its own"
             :href="`${detailUrl}${functionName}/?subjects=${subjectsToBase64(subjects)}`">
        <i class="fa-solid fa-expand" aria-hidden="true"></i>
    </BButton>
</template>
