<script setup lang="ts">

import {BModal} from "bootstrap-vue-next";

import {Reference} from "@/utils/citation";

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
                    <template v-if="reference.citation != null">
                        <template v-for="(segment, index) in reference.citation" :key="index">
                            <em v-if="segment.style === 'italic'">{{ segment.text }}</em>
                            <strong v-else-if="segment.style === 'bold'">{{ segment.text }}</strong>
                            <template v-else>{{ segment.text }}</template>
                        </template>
                        <template v-if="reference.url != null">, </template>
                    </template>
                    <a v-if="reference.url != null" :href="reference.url" target="_blank">doi:{{ reference.doi }}</a>
                    <template v-else-if="reference.citation == null">{{ reference.doi }}</template>
                </li>
            </ul>
        </div>
        <div v-if="references.length == 0" class="modal-body">
            No bibliography related to these analyses was reported.
        </div>
    </BModal>
</template>
