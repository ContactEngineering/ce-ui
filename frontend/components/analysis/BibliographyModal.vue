<script setup lang="ts">

import {BModal} from "bootstrap-vue-next";

import {citationParts, Reference} from "@/utils/citation";

const visible = defineModel('visible', {required: true});

const props = defineProps<{
    references: Reference[]
}>();

</script>

<template>
    <BModal v-model="visible"
            size="xl"
            title="Bibliography"
            :ok-only="true"
            ok-title="Close">
        <div v-if="references.length > 0" class="modal-body">
            This analysis used methods and algorithms described in the following publications:
            <ul>
                <li v-for="reference in references" :key="reference.doi">
                    <template v-if="citationParts(reference) != null">
                        {{ citationParts(reference).authors }},
                        <em>{{ citationParts(reference).journal }}</em>
                        <strong>{{ citationParts(reference).volume }}</strong>,
                        {{ citationParts(reference).page }} ({{ citationParts(reference).year }}),
                    </template>
                    <a :href="reference.url" target="_blank">doi:{{ reference.doi }}</a>
                </li>
            </ul>
        </div>
        <div v-if="references.length == 0" class="modal-body">
            No bibliography related to these analyses was reported.
        </div>
    </BModal>
</template>
