<script setup lang="ts">

import axios from "axios";

import {
    BButton,
    BListGroup,
    BListGroupItem,
    BOffcanvas
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import DownloadModal from "@/components/ui/DownloadModal.vue";
import { useDatasetSelectionStore } from "@/stores/datasetSelection";
import { describeMissing, loadSelection } from "@/utils/selection";
import { subjectsToBase64 } from "@/utils/api";
import { onMounted, ref, computed } from "vue";

const toast = useToast();

const selection = useDatasetSelectionStore();

const visible = defineModel("visible", { type: Boolean, required: true });

const props = defineProps({
    analysisListUrl: {
        type: String,
        default: "/ui/analysis-list/"
    }
});

// The selected datasets that the user has access to; all actions are for these
const datasets = ref([]);
// Says why there are fewer than selected
const _missing = ref<string | null>(null);
const _downloadModal = ref(null);

/* Download the selected datasets as a single ZIP archive. The archive is built by a Celery worker; the modal reports its
   progress and starts the download once it is ready. */
function download() {
    if (datasets.value.length === 0) {
        return;
    }
    _downloadModal.value.download(
        `/manager/v2/download-surface/${datasets.value.map(dataset => dataset.id).join(",")}/`,
        {title: "Download selected datasets"});
}

onMounted(async () => {
    await refreshDatasets();
    selection.$subscribe(async () => {
        await refreshDatasets();
    });
});

// Sequence token to discard responses that a later change of the selection overtook
let _refreshSequence = 0;

async function refreshDatasets() {
    const refreshId = ++_refreshSequence;
    const loaded = await loadSelection(selection.datasetIds, async (id) => {
        return (await axios.get("/manager/v2/surface/" + id + "/")).data;
    });
    if (refreshId === _refreshSequence) {
        datasets.value = loaded.datasets;
        _missing.value = describeMissing(loaded);
    }
}

function showCollectionInfo() {
    let issue = "";
    if (!selectionIsPublished.value) {
        issue = "Your selection contains unpublished datasets."
    }
    else if (datasets.value.length < 2) {
        issue = "You selected less than 2 datasets."
    }
    toast.create({
        title: "Creating a collection",
        body: "To create a collection you must select at least 2, published datasets." + issue,
        variant: 'info'
    })?.show();
}

const selectionIsPublished = computed(() => {
    return datasets.value.every((surface) => surface.publication != null);
})

</script>

<template>
    <BOffcanvas v-model="visible" placement="end">
        <template #title>
            <i class="fa-solid fa-bell fa-fw" aria-hidden="true"></i>
            <span class="ms-2">Selected datasets</span>
        </template>
        <template #footer>
            <!-- Real buttons: a BNavItem styled with `btn` only reacts to clicks
                 on its inner link, not on the padding of the button it looks
                 like, and still looks enabled when disabled (topobank#1407) -->
            <div class="d-grid gap-2 p-3 flex-grow-1 align-content-end">
                <BButton variant="primary"
                    :href="`${analysisListUrl}?subjects=${subjectsToBase64({surface: datasets.map(dataset => dataset.id)})}`"
                    :disabled="datasets.length === 0">
                    Analyze
                </BButton>
                <BButton variant="outline-secondary"
                    :disabled="datasets.length === 0"
                    @click="download()">
                    Download
                </BButton>
                <BButton v-if="datasets.length > 1 && selectionIsPublished" variant="outline-secondary"
                    :href="`/ui/dataset-collection-publish/?${datasets.map((surface) => `dataset=${surface.id}`).join('&')}`">
                    Create collection
                </BButton>
                <BButton v-else variant="outline-secondary" @click="showCollectionInfo()">
                    Create collection
                </BButton>
                <BButton variant="outline-danger" @click="selection.clear()" :disabled="selection.nbSelected === 0">
                    Clear selection
                </BButton>
            </div>
        </template>

        <p v-if="selection.nbSelected === 0" class="text-body-secondary px-3">
            You have not selected any datasets.
        </p>
        <BListGroup>
            <BListGroupItem v-for="dataset in datasets"
                            :key="dataset.id"
                            :href="`/ui/dataset-detail/${dataset.id}/`">
                <i class="fa-solid fa-layer-group"></i>
                {{ dataset.name }}
            </BListGroupItem>
        </BListGroup>
        <p v-if="_missing != null" class="text-body-secondary px-3 mt-3">
            {{ _missing }}
        </p>
    </BOffcanvas>
    <DownloadModal ref="_downloadModal"></DownloadModal>
</template>
