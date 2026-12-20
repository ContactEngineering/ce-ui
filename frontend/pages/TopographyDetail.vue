<script setup lang="ts">

import axios from "axios";

import { computed, inject, onMounted, ref } from "vue";
import {
    BAlert,
    BBadge,
    BButton,
    BModal,
    BTab,
    BTabs
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import { useActiveTab } from "@/stores/tabs";

import { getIdFromUrl, subjectsToBase64 } from "@/utils/api";
import { deepZoomFolderUrl } from "@/utils/derived";

import Attachments from "@/components/manager/Attachments.vue";
import FileMetadata from "@/components/manager/FileMetadata.vue";
import TopographyBadges from "@/components/manager/TopographyBadges.vue";
import TopographyCard from "@/components/manager/TopographyCard.vue";
import DeepZoomImage from "@/components/ui/DeepZoomImage.vue";
import LineScanPlot from "@/components/ui/LineScanPlot.vue";
import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";

const toast = useToast();

const props = defineProps({
    topographyUrl: String,
    topographyUrlPrefix: {
        type: String,
        default: "/manager/api/topography/"
    }
});

const emit = defineEmits(["topography-deleted"]);

const appProps = inject("appProps");

const _disabled = ref(false);
const attachmentCount = ref(0);
const _showDeleteModal = ref(false);
const _topography = ref(null);
const activeTab = useActiveTab("measurement-detail");  // survives a page reload

function getTopographyUrl() {
    if (props.topographyUrl != null) {
        return props.topographyUrl;
    }
    const topographyId = appProps.searchParams.get("topography");
    return `${props.topographyUrlPrefix}${topographyId}`;
}

onMounted(async () => {
    await updateCard(appProps.object);
});

async function updateCard(topography = null) {
    if (topography !== null) {
        _topography.value = topography;
        _disabled.value = _topography.value === null || _topography.value.permissions.current_user.permission === "view";
    }

    /* Fetch topography info from API endpoint if status is pending */
    if (["pe", "st"].includes(topography.task_state)) {
        try {
            const response = await axios.get(_topography.value.url);
            _topography.value = response.data;
            _disabled.value = _topography.value === null || _topography.value.permissions.current_user.permission === "view";
        } catch (error) {
            toast.create({
                title: "Failed to load measurement",
                body: error,
                variant: "danger"
            })?.show();
        }
    }
}

function deleteTopography() {
    axios.delete(_topography.value.url).then(response => {
        emit("topography-deleted", _topography.value.url);
        const id = getIdFromUrl(_topography.value.surface);
        window.location.href = `/ui/dataset-detail/${id}/`;
    }).catch(error => {
        if (error.response && error.response.status === 404) {
            emit("topography-deleted", _topography.value.url);
            const id = getIdFromUrl(_topography.value.surface);
            window.location.href = `/ui/dataset-detail/${id}/`;
        } else {
            toast.create({
                title: "Failed to delete measurement",
                body: error,
                variant: "danger"
            })?.show();
        }
    });
}

async function forceInspect() {
    try {
        const response = await axios.post(_topography.value.api.force_inspect);
        await updateCard(response.data);
    } catch (error) {
        toast.create({
            title: "Failed to retry processing",
            body: error,
            variant: "danger"
        })?.show();
    }
}

// The folder with the deep zoom images of a map, or null if it has none
const _deepZoomFolderUrl = computed(() => deepZoomFolderUrl(_topography.value));

const base64Subjects = computed(() => {
    return subjectsToBase64({
        topography: [_topography.value.id]
    });
});

</script>

<template>
    <div class="container">
        <LoadingIndicator v-if="_topography == null"/>
        <div v-if="_topography !== null"
             class="row">
            <div class="col-12">
                <BTabs v-model="activeTab"
                       class="nav-pills-custom"
                       content-class="w-100"
                       fill
                       pills
                       vertical>
                    <BTab id="measurement-visualization" title="Visualization">
                        <!-- Processing failed: show the error here instead of
                             attempting to render a plot/zoomable image (which
                             would toast and spin forever). -->
                        <BAlert v-if="_topography.task_state === 'fa'"
                                :model-value="true" variant="danger">
                            <p class="fw-semibold mb-1">
                                <i class="fa-solid fa-triangle-exclamation me-2"></i>Processing of this measurement failed.
                            </p>
                            <p v-if="_topography.task_error"
                               class="mb-2 font-monospace small">
                                {{ _topography.task_error }}
                            </p>
                            <p v-else class="mb-2">
                                No error message was reported. Try re-processing
                                the data file, or check that the file and its
                                metadata are valid.
                            </p>
                            <BButton variant="outline-danger" size="sm"
                                     @click="forceInspect">
                                Retry processing
                            </BButton>
                        </BAlert>
                        <!-- Still processing (pending / started / not yet run):
                             show a progress state rather than the plot, which
                             would fail to load the not-yet-available data. -->
                        <LoadingIndicator
                            v-else-if="_topography.task_state !== 'su'"
                            message="This measurement is being processed. Reload the page to check for updates."/>
                        <!-- Processing succeeded: show the visualization. -->
                        <template v-else>
                            <BAlert variant="warning"
                                    :model-value="_deepZoomFolderUrl === null && _topography.size_y !== null">
                                <p class="mb-2">
                                    <i class="fa-solid fa-triangle-exclamation me-2"></i>This measurement does not have a zoomable image.
                                </p>
                                <BButton variant="secondary"
                                         @click="forceInspect">
                                    Retry creation of zoomable image
                                </BButton>
                            </BAlert>
                            <LineScanPlot v-if="_topography.size_y === null"
                                          :topography="_topography"
                                          @retry="forceInspect">
                            </LineScanPlot>
                            <DeepZoomImage
                                v-if="_deepZoomFolderUrl !== null && _topography.size_y !== null"
                                :colorbar="true"
                                :folder-url="_deepZoomFolderUrl">
                            </DeepZoomImage>
                        </template>
                    </BTab>
                    <BTab id="measurement-details" title="Details">
                        <TopographyCard :topography-url="_topography.url"
                                        v-model:topography="_topography"
                                        :enlarged="true"
                                        :disabled="_disabled"
                                        @request:delete="deleteTopography">
                        </TopographyCard>
                    </BTab>
                    <!-- Lazy: the metadata is fetched when the tab is opened -->
                    <BTab id="measurement-file-metadata" title="File metadata" lazy>
                        <FileMetadata :topography="_topography"/>
                    </BTab>
                    <BTab id="measurement-attachments">
                        <template #title>
                            Attachments <BBadge v-if="attachmentCount > 0">{{ attachmentCount }}</BBadge>
                        </template>
                        <Attachments :attachments-url="_topography.attachments"
                                     :permission="_topography.permissions.current_user.permission"
                                     v-model:attachmentCount="attachmentCount">
                        </Attachments>
                    </BTab>
                    <template #tabs-end>
                        <hr />
                        <a :href="`/ui/analysis-list/?subjects=${base64Subjects}`"
                           class="btn btn-success mb-2 mt-2">
                            Analyze
                        </a>

                        <a :href="_topography.datafile?.file"
                           class="btn btn-light mb-2">
                            Download
                        </a>

                        <a href="#"
                           class="btn btn-danger mb-2"
                           @click="_showDeleteModal = true">
                            Delete
                        </a>
                        <hr />
                        <div class="card mt-2">
                            <div class="card-body">
                                <topography-badges
                                    :topography="_topography"></topography-badges>
                            </div>
                        </div>
                    </template>
                </BTabs>
            </div>
        </div>
    </div>
    <BModal v-if="_topography !== null"
            v-model="_showDeleteModal"
            @ok="deleteTopography"
            title="Delete measurement">
        You are about to delete the measurement with name <b>{{ _topography.name }}</b>.
        Are you sure you want to proceed?
    </BModal>
</template>
