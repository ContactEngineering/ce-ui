<script setup lang="ts">

import axios from "axios";
import {computed, inject, nextTick, onMounted, reactive, ref, shallowRef} from "vue";

import {
    BAlert,
    BBadge,
    BButton,
    BButtonGroup,
    BCard,
    BDropdown,
    BDropdownItem,
    BFormCheckbox,
    BModal,
    BSpinner,
    BTab,
    BTabs
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import {useActiveTab} from "@/stores/tabs";
import {useViewMode} from "@/stores/views";

import {getIdFromUrl, subjectsToBase64} from "@/utils/api";
import {describeRequestError, emptyTopography, filterTopographyForPatchRequest} from "@/utils/topography";
import {
    canReorder,
    measurementOrderRequest,
    measurementOrderUrl,
    moveAnnouncement,
    moveItem,
    restoreOrder
} from "@/utils/measurementOrder";
import {showsAsTile} from "@/utils/topographyState";

import Attachments from '@/components/manager/Attachments.vue';
import MeasurementTile from '@/components/manager/MeasurementTile.vue';
import BandwidthPlot from '@/components/manager/BandwidthPlot.vue';
import CitationCard from '@/components/manager/CitationCard.vue';
import DatasetDescription from '@/components/manager/DatasetDescription.vue';
import DatasetPermissions from '@/components/manager/DatasetPermissions.vue';
import DatasetProperties from '@/components/manager/DatasetProperties.vue';
import TopographyCard from "@/components/manager/TopographyCard.vue";
import TopographyUpdateCard from "@/components/manager/TopographyUpdateCard.vue";
import DropZone from '@/components/ui/DropZone.vue';
import HelpTooltip from '@/components/ui/HelpTooltip.vue';
import DownloadModal from '@/components/ui/DownloadModal.vue';
import LoadingIndicator from '@/components/ui/LoadingIndicator.vue';
import Toolbar from '@/components/ui/Toolbar.vue';
import {paperSection} from "@/utils/references";

const toast = useToast();

const props = defineProps({
    newTopographyUrl: {
        type: String,
        default: '/manager/api/topography/'
    },
    categories: {
        type: Object,
        default: {
            dum: 'Dummy data',
            exp: 'Experimental data',
            sim: 'Simulated data'
        }
    }
});

const appProps = inject("appProps");

const emit = defineEmits([
    'delete:surface'
])

const attachmentCount = ref(null);  // default count of the attachments

const propertyCount = ref(null);  // default count of the properties

// Data that is displayed or can be edited
const _surface = shallowRef(null);  // Surface data (v2 representation)
const _publication = ref(null);  // Publication data
const _topographies = ref([]);  // Topographies contained in this surface
const _loadingTopographies = ref(false);  // Measurements are fetched asynchronously
const _versions = ref(null);  // Published versions of this surface

// GUI logic
const _downloadModal = ref(null);  // Reports progress while the ZIP archive is built
const _saving = ref(false);  // Saving batch edits
const _showDeleteModal = ref(false);  // Triggers delete modal
const _showBatchEditModal = ref(false);  // Triggers batch-edit modal
const _selected = ref([]);  // Selected topographies (for batch editing)
const batchActiveTab = ref('home'); // shared active tab for batch mode
const activeTab = useActiveTab("dataset-detail");  // survives a page reload
const _savingOrder = ref(false);  // Storing a new order of the measurements
// Measurements being created, and those being deleted (by URL). The server
// only accepts an order that lists exactly the measurements it has, so the
// order is fixed until these requests have completed.
const _pendingRequests = ref(0);
const _deletingUrls = reactive(new Set());
const _orderAnnouncement = ref("");  // Read out by screen readers after a move
const _dragIndex = ref(null);  // Measurement being dragged
const _dropIndex = ref(null);  // Where it would be dropped
// The measurements as a list of cards or a grid of thumbnails; the choice
// holds for every dataset and survives a reload
const _viewMode = useViewMode("dataset-measurements");
// Measurements (by id) whose card has unsaved edits or is saving them; they
// stay cards in the grid view, since unmounting the card would lose the edit
const _editingIds = reactive(new Set());

function setEditing(id, editing) {
    if (editing) {
        _editingIds.add(id);
    } else {
        _editingIds.delete(id);
    }
}

// Batch edit data
const _batchEditTopography = ref(emptyTopography());

onMounted(() => {
    if (_surface.value == null) {
        updateCard();
    }
});

function getSurfaceId() {
    return getIdFromUrl(_surface.value.url);
}

function getOriginalSurfaceId() {
    if (_publication.value == null) {
        return getIdFromUrl(_surface.value.url);
    } else {
        return getIdFromUrl(_publication.value.original_surface);
    }
}

function updateCard() {
    /* The server renders the v2 surface representation into the page; the
       full measurement representations that the cards work on are fetched
       asynchronously, so first paint does not wait for them. */
    _surface.value = appProps.object;
    fetchTopographies();
    updatePublication();
}

async function fetchTopographies() {
    _loadingTopographies.value = true;
    try {
        const topographies = [];
        // The endpoint may paginate; follow `next` until the list is complete
        let url = `/manager/api/topography/?surface=${appProps.object.id}&limit=100`;
        while (url != null) {
            const response = await axios.get(url);
            if (Array.isArray(response.data)) {
                topographies.push(...response.data);
                url = null;
            } else {
                topographies.push(...response.data.results);
                url = response.data.next;
            }
        }
        _topographies.value = topographies;
        _selected.value = new Array(topographies.length).fill(false);  // Nothing is selected
    } catch (error) {
        toast.create({
            title: "Failed to fetch measurements",
            body: error,
            variant: 'danger'
        })?.show();
    } finally {
        _loadingTopographies.value = false;
    }
}

function updatePublication() {
    /* The v2 representation embeds a compact publication summary; the full
       record (citation formats, publisher) is only needed on this page and
       only for published datasets. */
    if (_surface.value.publication == null) {
        _publication.value = null;
        updateVersions();
    } else {
        axios.get(_surface.value.publication.url).then(response => {
            _publication.value = response.data;
            updateVersions();
        }).catch(error => {
            toast.create({
                title: "Failed to fetch publication information",
                body: error,
                variant: 'danger'
            })?.show();
        });
    }
}

function updateVersions() {
    axios.get(`/go/publication/?original_surface=${getOriginalSurfaceId()}`).then(response => {
        _versions.value = response.data;
    }).catch(error => {
        toast.create({
            title: "Failed to fetch published versions",
            body: error,
            variant: 'danger'
        })?.show();
    });
}

function filesDropped(files) {
    for (const file of files) {
        uploadNewTopography(file);
    }
}

function uploadNewTopography(file) {
    _pendingRequests.value++;
    axios.post(props.newTopographyUrl, {
        // The v1 create endpoint validates `surface` against the v1 route, so
        // the URL is constructed here rather than taken from the v2 object
        surface: `/manager/api/surface/${_surface.value.id}/`,
        name: file.name
    }).then(response => {
        let upload = response.data;
        upload.file = file;  // need to know which file to upload
        _topographies.value.push(upload);  // this will trigger showing a topography-upload-card
        _selected.value.push(false);  // initially unselected
    }).finally(() => {
        _pendingRequests.value--;
    });
}

/* Delete a measurement. The request is sent here rather than from its card,
   which can go before the request completes: in the grid view a processed
   measurement is a tile. The measurement stays on the page unless the
   server deleted it (or it was gone already). */
function deleteTopography(url) {
    if (url == null || _deletingUrls.has(url)) {
        return;
    }
    _deletingUrls.add(url);
    axios.delete(url).then(() => {
        removeTopography(url);
    }).catch(error => {
        if (error.response?.status === 404) {
            removeTopography(url);
        } else {
            toast.create({
                title: "Failed to delete measurement",
                body: describeRequestError(error),
                variant: 'danger'
            })?.show();
        }
    }).finally(() => {
        _deletingUrls.delete(url);
    });
}

/* Remove a deleted measurement. It is looked up by its URL, since other
   deletions may have shifted it since the request was sent. */
function removeTopography(url) {
    const index = _topographies.value.findIndex(t => t?.url === url);
    if (index >= 0) {
        _topographies.value.splice(index, 1);
        _selected.value.splice(index, 1);
    }
}

/* Move the measurement at `from` to `to` and store the new order. The page
   shows it right away and goes back to the old order if storing it fails. */
async function moveTopography(from, to) {
    const count = _topographies.value.length;
    if (isOrderLocked.value || !isReorderable.value || from === to || to < 0 || to >= count) {
        return;
    }
    const previousIds = _topographies.value.map(t => t.id);
    _topographies.value = moveItem(_topographies.value, from, to);
    _selected.value = moveItem(_selected.value, from, to);
    _orderAnnouncement.value = moveAnnouncement(_topographies.value[to].name, to, count);
    _savingOrder.value = true;
    try {
        await axios.post(measurementOrderUrl(_surface.value.url),
            measurementOrderRequest(_topographies.value));
    } catch (error) {
        // Only the order goes back: edits, deletions, new measurements and
        // selections made while the request was pending stay
        const topographies = _topographies.value;
        const selected = _selected.value;
        const positions = restoreOrder(topographies, previousIds);
        _topographies.value = positions.map(i => topographies[i]);
        _selected.value = positions.map(i => selected[i] ?? false);
        _orderAnnouncement.value = "The order could not be saved.";
        toast.create({
            title: "Failed to save the order of the measurements",
            body: describeRequestError(error),
            variant: 'danger'
        })?.show();
    } finally {
        _savingOrder.value = false;
    }
}

/* Keep the keyboard focus on the moved measurement's buttons, or on the
   other one if it reached the end of the list. The buttons are disabled
   while the order is stored, which drops their focus; it is only put back
   if the user has not focused something else in the meantime. */
async function moveTopographyByKeyboard(index, step) {
    const id = _topographies.value[index].id;
    await moveTopography(index, index + step);
    await nextTick();
    const preferred = document.getElementById(`move-${step < 0 ? 'up' : 'down'}-${id}`);
    const other = document.getElementById(`move-${step < 0 ? 'down' : 'up'}-${id}`);
    const active = document.activeElement;
    if (active == null || active === document.body || active === preferred || active === other) {
        (preferred?.disabled ? other : preferred)?.focus();
    }
}

function onDragStart(index, event) {
    _dragIndex.value = index;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(_topographies.value[index].id));
    // Drag the whole measurement, not just the handle
    const row = event.target.closest('.measurement-row');
    if (row != null) {
        event.dataTransfer.setDragImage(row, 0, 0);
    }
}

function onDragOver(index, event) {
    if (_dragIndex.value == null) {
        return;  // Not one of our measurements, e.g. a file
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    _dropIndex.value = index;
}

function onDrop(index, event) {
    if (_dragIndex.value == null) {
        return;
    }
    event.preventDefault();
    const from = _dragIndex.value;
    onDragEnd();
    moveTopography(from, index);
}

function onDragEnd() {
    _dragIndex.value = null;
    _dropIndex.value = null;
}

function saveBatchEdit(topography) {
    // Trigger saving spinner
    _saving.value = true;

    // Clear all null fields
    const cleanedBatchEditTopography = filterTopographyForPatchRequest(topography);

    // Update all topographies and issue patch request
    for (const i in _topographies.value) {
        if (_selected.value[i]) {
            const t = {
                ..._topographies.value[i],
                ...cleanedBatchEditTopography
            }

            axios.patch(t.url, filterTopographyForPatchRequest(t)).then(response => {
                // The list may have been reordered or shortened meanwhile
                const index = _topographies.value.findIndex(m => m?.id === t.id);
                if (index >= 0) {
                    _topographies.value[index] = response.data;
                }
            }).catch(error => {
                toast.create({
                    title: `Failed to update measurement ${t.name}`,
                    body: describeRequestError(error),
                    variant: 'danger'
                })?.show();
            });
        }
    }

    resetBatchEdit();
    _saving.value = false;
}

function resetBatchEdit() {
    // Reset selection and the batch edit topography template, close the modal
    _selected.value.fill(false);
    _batchEditTopography.value = emptyTopography();
    _showBatchEditModal.value = false;
}

function surfaceHrefForVersion(version) {
    return `/ui/dataset-detail/${getIdFromUrl(version.surface)}/`;
}

/* Download this dataset as a ZIP archive.

   A published dataset has an archived container in storage, and that file is the one its DOI refers to. It can be
   fetched straight away, so there is nothing to wait for. Everything else has to be assembled by a Celery worker
   first; the modal reports that progress and starts the download once it is ready. */
function download() {
    const archivedContainer = _publication.value?.download_url;
    if (archivedContainer != null) {
        window.location.assign(archivedContainer);
        return;
    }
    _downloadModal.value.download(
        _surface.value.api.async_download,
        {title: `Download '${_surface.value.name}'`});
}

function deleteSurface() {
    axios.delete(_surface.value.url).then(response => {
        emit('delete:surface', _surface.value.url);
        window.location.href = `/ui/dataset-list/`;
    }).catch(error => {
        toast.create({
            title: "Failed to delete digital surface twin",
            body: error,
            variant: 'danger'
        })?.show();
    });
}

const base64Subjects = computed(() => {
    return subjectsToBase64({surface: [_surface.value.id]});
});

const versionString = computed(() => {
    if (_surface.value == null || _publication.value == null) {
        return "Work in progress";
    } else {
        return `Version ${_publication.value.version} (${_publication.value.datetime.slice(0, 10)})`;
    }
});

const hrefOriginalSurface = computed(() => {
    return `/ui/dataset-detail/${getOriginalSurfaceId()}/`;
});

const publishUrl = computed(() => {
    return `/ui/dataset-publish/${getSurfaceId()}/`;
});

// The current user's access level; the v2 representation reports it as
// `permissions.allow`
const permission = computed(() => {
    return _surface.value?.permissions?.allow ?? 'view';
});

const isEditable = computed(() => {
    return _surface.value != null && permission.value !== 'view';
});

const hasFullAccess = computed(() => {
    return _surface.value != null && permission.value === 'full';
});

const isPublication = computed(() => {
    return _surface.value != null && _publication.value != null;
});

const selectedCount = computed(() => {
    return _selected.value.filter(Boolean).length;
});

const anySelected = computed(() => {
    return selectedCount.value > 0;
});

const someSelected = computed(() => {
    return anySelected.value && selectedCount.value < measurementCount.value;
});

const allSelected = computed({
    get() {
        return _selected.value.every(Boolean);
    },
    set(value) {
        _selected.value.fill(value);
    }
});

/* The measurements shown as cards, by index: all of them in the list view. In
   the grid view, those that are uploading, being processed or have failed keep
   their card (which uploads them, follows their processing or offers what to
   do about the failure) above the grid of the processed ones, and so does one
   whose metadata is being edited, until it is saved or discarded. */
function isTile(topography) {
    return showsAsTile(topography) && !_editingIds.has(topography.id);
}

const _cardIndices = computed(() => _topographies.value
    .map((topography, index) => index)
    .filter(index => _viewMode.value === 'list' || !isTile(_topographies.value[index])));

const _tileIndices = computed(() => _viewMode.value === 'list' ? [] : _topographies.value
    .map((topography, index) => index)
    .filter(index => isTile(_topographies.value[index])));

// Users who may edit the dataset can change the order of its measurements,
// in the list view: the grid shows some of them as cards above the tiles
const isReorderable = computed(() => {
    return isEditable.value && _viewMode.value === 'list' && canReorder(_topographies.value);
});

// Moves wait until the previous order is stored and no measurement is being
// created or deleted
const isOrderLocked = computed(() => {
    return _savingOrder.value || _pendingRequests.value > 0 || _deletingUrls.size > 0;
});

const measurementCount = computed(() => {
    return _topographies.value.filter(t => t != null).length;
});

</script>

<template>
    <div class="container">
        <LoadingIndicator v-if="_surface == null"/>
        <div v-if="_surface != null" class="row">
            <div class="col-12">
                <BTabs v-model="activeTab"
                       class="nav-pills-custom"
                       content-class="w-100"
                       fill
                       pills
                       vertical>
                    <BTab id="dataset-measurements" title="Measurements">
                        <template #title>
                            Measurements <BBadge>{{measurementCount}}</BBadge>
                        </template>
                        <!-- Selection toolbar: Select all, plus a Batch edit
                             button once anything is selected, and the switch
                             between the list and the grid view. -->
                        <Toolbar v-if="_topographies.length > 0"
                                 justify="between">
                            <BFormCheckbox v-if="isEditable"
                                           v-model="allSelected"
                                           :indeterminate="someSelected" size="sm">
                                Select all
                            </BFormCheckbox>
                            <span v-else></span>
                            <div class="d-flex align-items-center gap-2">
                                <template v-if="isEditable && anySelected">
                                    <span class="text-secondary small">
                                        {{ selectedCount }} selected
                                    </span>
                                    <BButton variant="primary" size="sm"
                                             @click="_showBatchEditModal = true">
                                        <i class="fa fa-pen me-1"></i>Batch edit
                                    </BButton>
                                </template>
                                <BButtonGroup size="sm" aria-label="Show the measurements as">
                                    <BButton variant="outline-secondary"
                                             :pressed="_viewMode === 'list'"
                                             title="List"
                                             aria-label="List"
                                             @click="_viewMode = 'list'">
                                        <i class="fa-solid fa-list" aria-hidden="true"></i>
                                    </BButton>
                                    <BButton variant="outline-secondary"
                                             :pressed="_viewMode === 'grid'"
                                             title="Grid"
                                             aria-label="Grid"
                                             @click="_viewMode = 'grid'">
                                        <i class="fa-solid fa-table-cells-large" aria-hidden="true"></i>
                                    </BButton>
                                </BButtonGroup>
                            </div>
                        </Toolbar>
                        <DropZone v-if="isEditable" @files-dropped="filesDropped">
                        </DropZone>
                        <LoadingIndicator v-if="_loadingTopographies"/>
                        <!-- Left accent bar (primary) plus alternating row
                             background visually separate each measurement. -->
                        <!-- The order is the one analysis plots use; users
                             who may edit change it in the list view with the
                             arrow buttons or by dragging the grip. -->
                        <p v-if="isReorderable" class="text-secondary small mb-2">
                            Analyses plot the measurements in this order. Use the arrows or drag the
                            <i class="fa-solid fa-grip-vertical" aria-hidden="true"></i> handle to change it.
                        </p>
                        <div class="visually-hidden" aria-live="polite">{{ _orderAnnouncement }}</div>
                        <!-- In the list view `_cardIndices` lists every
                             measurement, so `index` is also its position -->
                        <div v-for="(index, position) in _cardIndices"
                             :key="_topographies[index]?.id ?? `new-${index}`"
                             class="measurement-row border-start border-primary border-4 ps-3 mb-2"
                             :class="[position % 2 === 0 ? 'bg-body' : 'bg-body-tertiary',
                                      {'d-flex align-items-start gap-2': isReorderable,
                                       'measurement-drop-target': _dropIndex === index && _dragIndex !== index}]"
                             @dragover="event => onDragOver(index, event)"
                             @drop="event => onDrop(index, event)">
                            <div v-if="isReorderable"
                                 class="d-flex flex-column align-items-center pt-2"
                                 role="group"
                                 :aria-label="`Position of ${_topographies[index].name}`">
                                <BButton :id="`move-up-${_topographies[index].id}`"
                                         variant="link" size="sm" class="p-0"
                                         :disabled="index === 0 || isOrderLocked"
                                         :title="`Move ${_topographies[index].name} up`"
                                         :aria-label="`Move ${_topographies[index].name} up`"
                                         @click="moveTopographyByKeyboard(index, -1)">
                                    <i class="fa-solid fa-chevron-up" aria-hidden="true"></i>
                                </BButton>
                                <span class="measurement-drag-handle text-secondary"
                                      :draggable="!isOrderLocked"
                                      title="Drag to reorder"
                                      aria-hidden="true"
                                      @dragstart="event => onDragStart(index, event)"
                                      @dragend="onDragEnd">
                                    <i class="fa-solid fa-grip-vertical"></i>
                                </span>
                                <BButton :id="`move-down-${_topographies[index].id}`"
                                         variant="link" size="sm" class="p-0"
                                         :disabled="index === _topographies.length - 1 || isOrderLocked"
                                         :title="`Move ${_topographies[index].name} down`"
                                         :aria-label="`Move ${_topographies[index].name} down`"
                                         @click="moveTopographyByKeyboard(index, 1)">
                                    <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
                                </BButton>
                            </div>
                            <!-- TopographyCard has several roots, so the layout
                                 classes go on a wrapper -->
                            <div v-if="_topographies[index] != null"
                                 :class="{'flex-grow-1 min-w-0': isReorderable}">
                                <TopographyCard v-model:selected="_selected[index]"
                                                v-model:topography="_topographies[index]"
                                                v-model:active-tab="batchActiveTab"
                                                :disabled="!isEditable"
                                                :selectable="isEditable"
                                                :topography-url="_topographies[index].url"
                                                :syncTab="anySelected"
                                                @update:editing="editing => setEditing(_topographies[index].id, editing)"
                                                @request:delete="deleteTopography">
                                </TopographyCard>
                            </div>
                        </div>
                        <div v-if="_tileIndices.length > 0" class="measurement-grid">
                            <MeasurementTile v-for="index in _tileIndices"
                                             :key="_topographies[index].id"
                                             v-model:selected="_selected[index]"
                                             :topography="_topographies[index]"
                                             :selectable="isEditable">
                            </MeasurementTile>
                        </div>
                        <!-- Batch edit happens in a modal (normal colour) rather
                             than inline on top of the measurement list. The
                             Save/Discard live in the modal header, so the card
                             hides its own controls and there is no redundant
                             close button or duplicate "Batch edit" title. -->
                        <BModal v-model="_showBatchEditModal"
                                title="Batch edit"
                                size="xl"
                                no-header-close>
                            <TopographyUpdateCard v-model:topography="_batchEditTopography"
                                                  v-model:active-tab="batchActiveTab"
                                                  :batch-edit="true"
                                                  :hide-batch-controls="true"
                                                  :saving="_saving">
                            </TopographyUpdateCard>
                            <!-- Actions live in the modal footer (standard
                                 Bootstrap placement: right-aligned, primary last). -->
                            <template #footer>
                                <BButton variant="danger"
                                         @click="resetBatchEdit">
                                    Discard
                                </BButton>
                                <BButton variant="success"
                                         :disabled="_saving"
                                         @click="saveBatchEdit(_batchEditTopography)">
                                    <BSpinner small v-if="_saving"></BSpinner>
                                    Save
                                </BButton>
                            </template>
                        </BModal>
                    </BTab>
                    <BTab id="dataset-bandwidths" title="Bandwidths">
                        <LoadingIndicator v-if="_loadingTopographies"/>
                        <BAlert :model-value="!_loadingTopographies && _topographies.length == 0" variant="secondary">
                            <i class="fa-solid fa-circle-info me-2"></i>This surface has no measurements.
                        </BAlert>
                        <BAlert :model-value="_topographies.length > 0"
                                variant="secondary">
                            <i class="fa-solid fa-circle-info me-2"></i>This bandwidth plot shows the range of length scales
                            that have been measured for
                            this digital surface twin. Each block below
                            represents one measurement. Each block is split into a
                            <b>reliable</b> part and an <b>unreliable</b> part: below
                            the reliability cutoff the tip radius or instrument
                            resolution distorts the surface, so those scales are
                            excluded from analyses.
                            <a :href="paperSection('as4-9')" target="_blank" rel="noopener">Learn more (§4.9)</a>.
                        </BAlert>
                        <BandwidthPlot v-if="_topographies.length > 0"
                                       :topographies="_topographies">
                        </BandwidthPlot>
                    </BTab>
                    <BTab id="dataset-description" title="Description">
                        <DatasetDescription v-if="_surface != null"
                                            :description="_surface.description"
                                            :name="_surface.name"
                                            :permission="permission"
                                            :surface-url="_surface.url"
                                            :tags="_surface.tags">
                        </DatasetDescription>
                    </BTab>
                    <BTab id="dataset-properties" title="Properties" v-if="propertyCount !== 0 || isEditable">
                        <template #title>
                            Properties <BBadge>{{ propertyCount }}</BBadge>
                        </template>
                        <DatasetProperties v-if="_surface != null"
                                           v-model:properties="_surface.properties"
                                           :permission="permission"
                                           :surface-url="_surface.url"
                                           v-model:propertyCount="propertyCount">
                        </DatasetProperties>
                    </BTab>
                    <!-- The tab is not displayed when the attachment count is 0 and the dataset is not editable -->
                    <BTab id="dataset-attachments"
                          title="Attachments"
                          v-if="attachmentCount === null || attachmentCount !== 0 || isEditable">
                        <template #title>
                            Attachments <BBadge>{{ attachmentCount }}</BBadge>
                        </template>
                        <Attachments v-if="_surface != null"
                                     :attachments-url="_surface.attachments?.url"
                                     :permission="permission"
                                     v-model:attachmentCount="attachmentCount">
                        </Attachments>
                    </BTab>
                    <BTab id="dataset-permissions"
                          v-if="_surface != null"
                          title="Permissions">
                        <DatasetPermissions v-if="_surface.publication == null"
                                            :permissions-url="_surface.permissions.url">
                        </DatasetPermissions>
                        <BAlert v-if="_surface.publication != null"
                                :model-value="true" variant="secondary">
                            <i class="fa-solid fa-circle-info me-2"></i>This dataset is published. It is visible to everyone
                            (even without logging into the
                            system) and can no longer be modified.
                        </BAlert>
                    </BTab>
                    <BTab id="dataset-how-to-cite"
                          v-if="isPublication"
                          title="How to cite">
                        <CitationCard :publication="_publication"/>
                    </BTab>
                    <template #tabs-end>
                        <hr/>
                        <a :href="`/ui/analysis-list/?subjects=${base64Subjects}`"
                           class="btn btn-success mb-2 mt-2">
                            Analyze
                        </a>

                        <a class="btn btn-light mb-2"
                           @click="download()">
                            Download
                        </a>

                        <a v-if="!isPublication && hasFullAccess" :href="publishUrl"
                           class="btn btn-light mb-2">
                            Publish
                        </a>

                        <a v-if="(_versions == null || _versions.length === 0) && hasFullAccess"
                           class="btn btn-danger mb-2"
                           href="#" @click="_showDeleteModal = true">
                            Delete
                        </a>
                        <hr v-if="_surface != null && (_publication != null || _surface.tags.length > 0 || _versions == null || _versions.length > 0)"/>
                        <BCard
                            v-if="_surface != null && (_publication != null || _surface.tags.length > 0 || _versions == null || _versions.length > 0)">
                            <div v-if="_publication != null">
                                <span class="badge bg-info">Published by {{
                                        _publication.publisher.name
                                    }}</span>
                            </div>
                            <div v-if="_surface.tags.length > 0">
                                <span v-for="tag in _surface.tags"
                                      class="badge bg-success">{{ tag }}</span>
                            </div>
                            <BDropdown
                                v-if="_versions == null || _versions.length > 0"
                                :text="versionString"
                                class="mt-2"
                                variant="info">
                                <BDropdownItem
                                    v-if="_publication == null || _publication.has_access_to_original_surface"
                                    :disabled="_publication == null"
                                    :href="hrefOriginalSurface">
                                    Work in progress
                                </BDropdownItem>
                                <BDropdownItem v-if="_versions == null">
                                    <b-spinner small/>
                                    Loading versions...
                                </BDropdownItem>
                                <BDropdownItem v-for="version in _versions"
                                               v-if="_versions != null"
                                               :disabled="_publication != null && _publication.version === version.version"
                                               :href="surfaceHrefForVersion(version)">
                                    Version {{ version.version }}
                                </BDropdownItem>
                            </BDropdown>
                            <HelpTooltip class="mt-2 d-inline-block"
                                label="About versions"
                                text="&quot;Work in progress&quot; is the editable, unpublished original you are working on. Publishing it creates a numbered, immutable version with its own citable DOI; the original stays editable."/>
                        </BCard>
                    </template>
                </BTabs>
            </div>
        </div>
    </div>
    <BModal v-if="_surface != null"
            v-model="_showDeleteModal"
            title="Delete digital surface twin"
            @ok="deleteSurface">
        You are about to delete the digital surface twin with name <b>{{
            _surface.name
        }}</b> and all contained
        measurements. Are you sure you want to proceed?
    </BModal>
    <DownloadModal ref="_downloadModal"></DownloadModal>
</template>

<style scoped>
.measurement-drag-handle {
    cursor: grab;
    padding: 0.25rem;
}

.measurement-drop-target {
    outline: 2px dashed var(--bs-primary);
    outline-offset: 2px;
}

.min-w-0 {
    min-width: 0;
}

/* As many columns of tiles as fit, each at least 11rem wide */
.measurement-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
    gap: 0.75rem;
}
</style>
