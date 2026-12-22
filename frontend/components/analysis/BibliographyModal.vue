<script setup>
import axios from "axios";
import {BModal} from "bootstrap-vue-next";
import {ref, watch} from "vue";

import {citationSegments, citationsUrl} from "@/utils/citations";

const visible = defineModel('visible', {required: true});

const props = defineProps({
    dois: {
        type: Object,
        default: []
    }
});

// DOI -> citation parts, or null if the server has none (yet). A DOI without
// a citation is shown bare, as is everything while the request is pending or
// if it fails.
const _citations = ref({});
let _requested = null;

function isDoi(doi) {
    return /^10\.\d{4,9}\/\S+$/.test(doi.trim());
}

function fetchCitations() {
    const dois = props.dois.filter(isDoi);
    const key = JSON.stringify(dois);
    if (dois.length === 0 || key === _requested) {
        return;
    }
    _requested = key;
    axios.get(citationsUrl(dois))
        .then(response => {
            _citations.value = response.data;
        })
        .catch(() => {
            // Bare DOIs are a complete bibliography, just a less readable one
            _requested = null;
        });
}

watch([visible, () => props.dois], ([value]) => {
    if (value) {
        fetchCitations();
    }
}, {immediate: true});
</script>

<template>
    <BModal v-model="visible"
            size="xl"
            title="Bibliography"
            :ok-only="true"
            ok-title="Close">
        <div v-if="dois.length > 0" class="modal-body">
            This analysis used methods and algorithms described in the following publications:
            <ul>
                <li v-for="doi in dois" :key="doi" class="mb-1">
                    <template v-if="isDoi(doi)">
                        <template v-if="citationSegments(_citations[doi]).length > 0">
                            <template v-for="(segment, i) in citationSegments(_citations[doi])" :key="i">
                                <i v-if="segment.style === 'italic'">{{ segment.text }}</i>
                                <b v-else-if="segment.style === 'bold'">{{ segment.text }}</b>
                                <template v-else>{{ segment.text }}</template>
                            </template>,
                            <a :href="`https://doi.org/${doi}`" target="_blank">doi:{{ doi }}</a>
                        </template>
                        <a v-else :href="`https://doi.org/${doi}`" target="_blank">{{ doi }}</a>
                    </template>
                    <template v-else>{{ doi }}</template>
                </li>
            </ul>
        </div>
        <div v-if="dois.length == 0" class="modal-body">
            No bibliography related to these analyses was reported.
        </div>
    </BModal>
</template>
