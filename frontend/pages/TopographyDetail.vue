<script setup lang="ts">

import axios from "axios";

import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
    BAlert,
    BBadge,
    BButton,
    BModal,
    BTab,
    BTabs
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import { useMeasurementEditor } from "@/composables/measurementEditor";
import { useUnsavedChanges } from "@/composables/unsavedChanges";
import { useActiveTab } from "@/stores/tabs";

import { getIdFromUrl, subjectsToBase64 } from "@/utils/api";
import { derivedFolderUrl } from "@/utils/derived";
import { slugifyFilename } from "@/utils/download";
import { needsStateCheck } from "@/utils/topographyState";

import Attachments from "@/components/manager/Attachments.vue";
import FileMetadata from "@/components/manager/FileMetadata.vue";
import MeasurementDataSource from "@/components/manager/MeasurementDataSource.vue";
import MeasurementEditBar from "@/components/manager/MeasurementEditBar.vue";
import MeasurementFilters from "@/components/manager/MeasurementFilters.vue";
import MeasurementInstrument from "@/components/manager/MeasurementInstrument.vue";
import TopographyBadges from "@/components/manager/TopographyBadges.vue";
import LineScanPlot from "@/components/ui/LineScanPlot.vue";
import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";
import ZoomableMap from "@/components/ui/ZoomableMap.vue";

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
    }
}

// Changes the user may make
const _editable = computed(() => _topography.value != null
    && _topography.value.permissions.current_user.permission !== "view");

// The fields of the Data source, Instrument and Filters tabs, edited together
const editor = useMeasurementEditor(_topography);
useUnsavedChanges(() => editor.editing.value);

// Reading the file again replaces the measurement with the server's response,
// which would lose an open edit or race a save
const _changing = computed(() => editor.editing.value || editor.saving.value);

/* While the measurement is being processed, it is fetched again every few
   seconds, so the page follows the processing to its end. Its fields cannot be
   edited meanwhile: processing may change them. */
const POLLING_INTERVAL = 3000;  // milliseconds
let _pollTimeout = null;

// A request to read the file again is in flight
const _reprocessing = ref(false);

const _busy = computed(() => _reprocessing.value || needsStateCheck(_topography.value));

let _pollFailed = false;  // The last poll failed; tell the user only once
let _unmounted = false;

async function poll() {
    _pollTimeout = null;
    try {
        const response = await axios.get(_topography.value.url);
        _pollFailed = false;
        _topography.value = response.data;
    } catch (error) {
        if (!_pollFailed) {
            toast.create({
                title: "Failed to load measurement",
                body: error,
                variant: "danger"
            })?.show();
        }
        _pollFailed = true;
        // The measurement is unchanged, so the watcher below will not ask
        // again; try once more, or the page shows it processing for good
        if (!_unmounted && _pollTimeout == null && needsStateCheck(_topography.value)) {
            _pollTimeout = setTimeout(poll, POLLING_INTERVAL);
        }
    }
}

watch(_topography, (topography) => {
    if (_pollTimeout != null) {
        clearTimeout(_pollTimeout);
        _pollTimeout = null;
    }
    if (needsStateCheck(topography)) {
        _pollTimeout = setTimeout(poll, POLLING_INTERVAL);
    }
});

onBeforeUnmount(() => {
    _unmounted = true;
    if (_pollTimeout != null) {
        clearTimeout(_pollTimeout);
    }
});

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
    if (_changing.value || _reprocessing.value) {
        return;
    }
    // Busy until the response arrives, so that no edit starts it would overwrite
    _reprocessing.value = true;
    try {
        const response = await axios.post(_topography.value.api.force_inspect);
        await updateCard(response.data);
    } catch (error) {
        toast.create({
            title: "Failed to retry processing",
            body: error,
            variant: "danger"
        })?.show();
    } finally {
        _reprocessing.value = false;
    }
}

// The folder with the files derived from the data file, the zoomable map of a
// map among them. Each processing makes a new one.
const _derivedFolderUrl = computed(() => derivedFolderUrl(_topography.value));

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
                       class="side-tabs"
                       content-class="w-100"
                       fill
                       pills
                       vertical>
                    <BTab id="measurement-data-source" title="Data source">
                        <MeasurementEditBar :editing="editor.editing.value"
                                            :saving="editor.saving.value"
                                            :editable="_editable"
                                            :busy="_busy"
                                            @edit="editor.edit"
                                            @save="editor.save"
                                            @discard="editor.discard"/>
                        <MeasurementDataSource :topography="_topography"
                                               :editing="editor.editing.value"
                                               :saving="editor.saving.value"
                                               :editable="_editable && !_busy"
                                               @reprocess="forceInspect"/>
                    </BTab>
                    <!-- Lazy: the map is read from storage only once it is looked at -->
                    <BTab id="measurement-visualization" title="Visualization" lazy>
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
                            <LineScanPlot v-if="_topography.size_y === null"
                                          :topography="_topography"
                                          @retry="forceInspect">
                            </LineScanPlot>
                            <ZoomableMap v-else
                                         :colorbar="true"
                                         :filename="slugifyFilename(_topography.name)"
                                         :folder-url="_derivedFolderUrl"
                                         :label="`Heights of ${_topography.name}`"
                                         view-key="measurement">
                                <!-- Processed before zoomable maps were
                                     created, or creating it failed -->
                                <template #missing="{ error }">
                                    <BAlert :model-value="true" variant="warning">
                                        <p :class="_editable ? 'mb-2' : 'mb-0'">
                                            <i class="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>
                                            <!-- The reason may name internals: only for
                                                 those who may edit the measurement -->
                                            <template v-if="error != null && _editable">
                                                The zoomable map of this measurement could not be created: {{ error }}
                                            </template>
                                            <template v-else-if="error != null">
                                                The zoomable map of this measurement could not be created.
                                            </template>
                                            <template v-else>
                                                This measurement does not have a zoomable map yet.
                                                <template v-if="_editable">
                                                    Processing its data file again creates it.
                                                </template>
                                            </template>
                                        </p>
                                        <BButton v-if="_editable"
                                                 variant="outline-secondary" size="sm"
                                                 :disabled="_changing || _busy"
                                                 @click="forceInspect">
                                            <i class="fa-solid fa-rotate-right me-1" aria-hidden="true"></i>Create zoomable map
                                        </BButton>
                                    </BAlert>
                                    <img v-if="_topography.thumbnail?.file != null"
                                         class="img-fluid"
                                         :src="_topography.thumbnail.file"
                                         :alt="`Heights of ${_topography.name}`">
                                </template>
                            </ZoomableMap>
                        </template>
                    </BTab>
                    <BTab id="measurement-instrument" title="Instrument">
                        <MeasurementEditBar :editing="editor.editing.value"
                                            :saving="editor.saving.value"
                                            :editable="_editable"
                                            :busy="_busy"
                                            @edit="editor.edit"
                                            @save="editor.save"
                                            @discard="editor.discard"/>
                        <MeasurementInstrument :topography="_topography"
                                               :editing="editor.editing.value"/>
                    </BTab>
                    <BTab id="measurement-filters" title="Filters">
                        <MeasurementEditBar :editing="editor.editing.value"
                                            :saving="editor.saving.value"
                                            :editable="_editable"
                                            :busy="_busy"
                                            @edit="editor.edit"
                                            @save="editor.save"
                                            @discard="editor.discard"/>
                        <MeasurementFilters :topography="_topography"
                                            :editing="editor.editing.value"/>
                    </BTab>
                    <!-- Lazy: the metadata is fetched when the tab is opened -->
                    <BTab id="measurement-file-metadata" title="File metadata" lazy>
                        <FileMetadata :topography="_topography"
                                      :reprocessable="_editable && !_busy"
                                      :changing="_changing"
                                      @reprocess="forceInspect"/>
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
                    <!-- What can be done with the measurement as a whole -->
                    <template #tabs-end>
                        <li class="side-tabs-aside" role="presentation">
                            <BButton variant="primary"
                                     :href="`/ui/analysis-list/?subjects=${base64Subjects}`">
                                Analyze
                            </BButton>
                            <BButton variant="outline-secondary"
                                     :href="_topography.datafile?.file">
                                Download
                            </BButton>
                            <BButton v-if="_editable"
                                     variant="outline-danger"
                                     @click="_showDeleteModal = true">
                                Delete
                            </BButton>
                            <div class="mt-2">
                                <topography-badges :topography="_topography"></topography-badges>
                            </div>
                        </li>
                    </template>
                </BTabs>
            </div>
        </div>
    </div>
    <BModal v-if="_topography !== null"
            v-model="_showDeleteModal"
            @ok="deleteTopography"
            ok-title="Delete"
            ok-variant="danger"
            title="Delete measurement">
        You are about to delete the measurement with name <b>{{ _topography.name }}</b>.
        Are you sure you want to proceed?
    </BModal>
</template>
