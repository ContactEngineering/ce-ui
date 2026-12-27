<script setup lang="ts">

import axios from "axios";

import {computed, inject, onBeforeUnmount, onMounted, ref, watch} from "vue";

import {
    BButton,
    BButtonGroup,
    BFormSelect,
    BInputGroup,
    BListGroup,
    BOverlay
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import {useDatasetSelectionStore} from "@/stores/datasetSelection";
import {useDatasetListStore} from "@/stores/datasetList";
import {useViewMode} from "@/stores/views";
import {
    defaultDescending,
    describeDirection,
    isOrderField,
    ORDER_FIELD_CHOICES,
    type OrderField,
    orderParameter
} from "@/utils/datasetOrder";
import {
    availableGroups,
    SHARING_GROUPS,
    type SharingGroup,
    sharingParameter,
    shownGroups,
    toggleGroup
} from "@/utils/sharingStatus";

import SelectionOffcanvas from "@/components/layout/SelectionOffcanvas.vue";
import DatasetCompactRow from '@/components/manager/DatasetCompactRow.vue';
import DatasetListRow from '@/components/manager/DatasetListRow.vue';
import DatasetTile from '@/components/manager/DatasetTile.vue';
import DownloadModal from '@/components/ui/DownloadModal.vue';
import HelpTooltip from '@/components/ui/HelpTooltip.vue';
import SearchTokenInput from '@/components/ui/SearchTokenInput.vue';
import ShowMore from '@/components/ui/ShowMore.vue';
import Toolbar from '@/components/ui/Toolbar.vue';

const toast = useToast();
const selection = useDatasetSelectionStore();

const props = defineProps({
    apiUrl: {
        type: String,
        default: "/manager/v2/surface/"
    },
    isAnonymous: Boolean,
    // How many datasets the list starts with, and how many "Show more" adds
    pageSize: {
        type: Number,
        default: 25
    },
    searchTerm: {
        type: String,
        default: ""
    },
    searchDelay: {
        type: Number,
        default: 300
    }
});

// Whether the visitor is signed in. The page is mounted without props, so the
// flag comes from the app; the prop is kept for embedding the page elsewhere.
const appProps = inject("appProps", {}) as { userIsAnonymous?: boolean };
const _isAnonymous = computed<boolean>(
    () => props.isAnonymous || appProps?.userIsAnonymous === true
);

// What the list shows and how it is sorted is kept for the next visit
const _stored = useDatasetListStore();

// The views of the list: a table of one line per dataset ("compact"), the
// cards that show everything ("list"), and a grid of tiles ("grid")
const _viewMode = useViewMode("dataset-list", "list");
const VIEW_CHOICES = [
    {value: "compact", label: "Compact list", icon: "fa-list"},
    {value: "list", label: "Cards", icon: "fa-table-list"},
    {value: "grid", label: "Grid", icon: "fa-table-cells-large"}
] as const;


// UI logic
const _isLoading = ref<boolean>(false);
// The request under way adds datasets to the list rather than replacing it
const _isLoadingMore = ref<boolean>(false);
const _nbDatasets = ref<number>(0);
// What the list is sorted by, and in which direction: the newest first
const _orderField = ref<OrderField>(
    isOrderField(_stored.orderField) ? _stored.orderField : ORDER_FIELD_CHOICES[0].value);
const _descending = ref<boolean>(
    isOrderField(_stored.orderField) && typeof _stored.descending === "boolean"
        ? _stored.descending
        : defaultDescending(_orderField.value));
const _searchTerm = ref<string>(props.searchTerm);
// Structured search filters (chips), e.g. [{type: 'author', value: 'Lars'}]
const _searchTokens = ref<any[]>([]);
const _searchInput = ref<InstanceType<typeof SearchTokenInput> | null>(null);
const _selectionOffcanvasVisible = ref<boolean>(false);
// The groups of datasets that are shown; the list is their union
const _groups = ref<SharingGroup[]>(shownGroups(_stored.groups, _isAnonymous.value));
const _availableGroups = computed(() => availableGroups(_isAnonymous.value));
const _downloadModal = ref<InstanceType<typeof DownloadModal> | null>(null);

const _datasets = ref([]);

let searchDelayTimer = null;

// Sequence token to discard stale (out-of-order) responses
let _requestSequence = 0;

// Controller to cancel the in-flight request when a newer one supersedes it
let _abortController: AbortController | null = null;

// Minimum length of the free search text before it is sent to the server
const MIN_SEARCH_LENGTH = 2;

/* Fetch the datasets that match the search: the first ones, in place of the
   list, or the next ones, appended to it. */
function getDatasets(append: boolean = false) {
    searchDelayTimer = null;
    const offset = append ? _datasets.value.length : 0;
    // Capture the token for this request; responses from superseded requests are ignored.
    const requestId = ++_requestSequence;
    // Cancel any request still in flight; its response would be discarded anyway
    if (_abortController != null) {
        _abortController.abort();
    }
    _abortController = new AbortController();
    _isLoading.value = true;
    _isLoadingMore.value = append;
    let queryUrl = `${props.apiUrl}?offset=${offset}&limit=${props.pageSize}`;
    queryUrl += `&order=${orderParameter(_orderField.value, _descending.value)}`;
    queryUrl += `&sharing_status=${sharingParameter(_groups.value)}`;
    // Collapse published versions of a dataset to the latest one
    queryUrl += `&latest_versions=true`;
    // Structured filters (chips) become dedicated query parameters...
    for (const token of _searchTokens.value) {
        queryUrl += `&${token.type}=${encodeURIComponent(token.value)}`;
    }
    // ...while remaining free text goes through full-text search (only once it
    // is long enough to be meaningful)
    if (_searchTerm.value != null && _searchTerm.value.trim().length >= MIN_SEARCH_LENGTH) {
        queryUrl += `&search=${encodeURIComponent(_searchTerm.value)}`;
    }
    axios.get(queryUrl, {signal: _abortController.signal}).then(response => {
        // Ignore this response if a newer request has been issued in the meantime
        if (requestId !== _requestSequence) {
            return;
        }
        _nbDatasets.value = response.data.count;
        _datasets.value = append
            ? [..._datasets.value, ...response.data.results]
            : response.data.results;
        _isLoading.value = false;
        _isLoadingMore.value = false;
    }).catch(error => {
        if (requestId !== _requestSequence) {
            return;
        }
        if (axios.isCancel(error)) {
            return;
        }
        if (!append) {
            // The datasets shown belong to the previous search; "Show more"
            // must not append the new one's to them
            _datasets.value = [];
            _nbDatasets.value = 0;
        }
        toast.create({
            title: "Error fetching datasets",
            body: error,
            variant: 'danger'
        })?.show();
        _isLoading.value = false;
        _isLoadingMore.value = false;
    });
}

function showMore() {
    if (!_isLoading.value) {
        getDatasets(true);
    }
}

onMounted(() => {
    getDatasets();
});

onBeforeUnmount(() => {
    if (searchDelayTimer != null) {
        clearTimeout(searchDelayTimer);
        searchDelayTimer = null;
    }
});

const orderField = computed({
    get() {
        return _orderField.value;
    },
    set(value) {
        _orderField.value = value;
        // Each field starts in its usual direction: dates with the newest,
        // names with A
        _descending.value = defaultDescending(value);
        rememberOrder();
        getDatasets();
    }
});

const _direction = computed(() => describeDirection(_orderField.value, _descending.value));
// What a click on the direction button switches to
const _otherDirection = computed(() => describeDirection(_orderField.value, !_descending.value));

function rememberOrder() {
    _stored.orderField = _orderField.value;
    _stored.descending = _descending.value;
}

function switchDirection() {
    _descending.value = !_descending.value;
    rememberOrder();
    getDatasets();
}

// Re-query (debounced) whenever the free text or the filter chips change
watch([_searchTerm, _searchTokens], () => {
    clearTimeout(searchDelayTimer);
    searchDelayTimer = setTimeout(() => getDatasets(), props.searchDelay);
});

function createSurface() {
    axios.post('/manager/v2/surface/').then(response => {
        window.location.href = `/ui/dataset-detail/${response.data.id}/`;
    });
}

function select(dataset) {
    selection.select(dataset);
}

function unselect(dataset) {
    selection.unselect(dataset.id);
}

/* Show a group of datasets, or no longer; the last one shown stays */
function toggle(group: SharingGroup) {
    const groups = toggleGroup(_groups.value, group);
    if (groups.length === _groups.value.length) {
        return;
    }
    _groups.value = groups;
    if (!_isAnonymous.value) {
        // A visitor has no choice to remember
        _stored.groups = groups;
    }
    getDatasets();
}

/* Download a dataset as a ZIP archive. A published dataset has an archived
   container that can be fetched straight away; everything else is assembled by
   a Celery worker, with the modal reporting progress. See `DatasetDetail`. */
function download(dataset) {
    const archivedContainer = dataset.publication?.download_url;
    if (archivedContainer != null) {
        window.location.assign(archivedContainer);
        return;
    }
    _downloadModal.value?.download(
        dataset.api.async_download,
        {title: `Download '${dataset.name}'`});
}

/* Search for the datasets of an author, in place of the current search */
function searchAuthor(name: string) {
    _searchInput.value?.replaceSearch([{type: "author", value: name}]);
    // The search field is at the top, the name that was clicked maybe far below
    window.scrollTo({top: 0});
}


</script>

<template>
    <div class="d-flex align-items-center gap-2 mb-2">
        <SearchTokenInput ref="_searchInput" v-model:tokens="_searchTokens"
                          v-model:text="_searchTerm"/>
        <HelpTooltip label="Tips for searching"
                     placement="bottom">
            <p class="mb-1">
                Searches names, descriptions, tags and authors of
                datasets and their measurements.
            </p>
            <p class="mb-1">
                <b>Filters:</b> type <code>author:</code>,
                <code>tag:</code> or <code>name:</code> — the prefix
                becomes a chip and suggestions appear while you type.
                Confirm with Enter, remove with &times; or Backspace.
            </p>
            <p class="mb-0">
                <b>Expressions:</b> words combine with AND;
                <code>OR</code> for alternatives,
                <code>-word</code> to exclude,
                <code>"exact phrase"</code> to quote. Example:
                <code>"AFM surface" imported -material</code>
            </p>
        </HelpTooltip>
    </div>
    <Toolbar>
        <template #start>
            <!-- Any number of groups; the list is their union. The buttons
                 report a click with `update:pressed`, which also keeps them
                 from switching themselves off where the state stays as it is:
                 the last group, the view that is shown. -->
            <BButtonGroup size="sm" aria-label="Show">
                <BButton v-for="group in SHARING_GROUPS" :key="group.value"
                         variant="outline-secondary"
                         :pressed="_groups.includes(group.value)"
                         :disabled="_isLoading || !_availableGroups.includes(group.value)"
                         :title="_availableGroups.includes(group.value)
                             ? group.title : 'Sign in to see unpublished datasets'"
                         :aria-label="group.label"
                         @update:pressed="toggle(group.value)">
                    <i class="fa-solid" :class="group.icon" aria-hidden="true"></i>
                    <span class="d-none d-md-inline ms-1">{{ group.label }}</span>
                </BButton>
            </BButtonGroup>
            <BInputGroup size="sm" class="w-auto" prepend="Sort by">
                <BFormSelect v-model="orderField" aria-label="Sort by" :disabled="_isLoading"
                             :options="ORDER_FIELD_CHOICES">
                </BFormSelect>
                <BButton variant="outline-secondary" :disabled="_isLoading"
                         :title="`Switch to ${_otherDirection.label.toLowerCase()}`"
                         @click="switchDirection">
                    <i class="fa-solid me-1" :class="_direction.icon" aria-hidden="true"></i>{{ _direction.label }}
                </BButton>
            </BInputGroup>
            <!-- Amber marks the selection, here as on the rows -->
            <BButton v-if="selection.nbSelected > 0" size="sm" variant="warning"
                     @click="_selectionOffcanvasVisible = true">
                {{ selection.nbSelected }} selected
            </BButton>
            <span v-else class="small text-body-secondary">Nothing selected</span>
        </template>
        <BButtonGroup size="sm" aria-label="Show the datasets as">
            <BButton v-for="view in VIEW_CHOICES" :key="view.value"
                     variant="outline-secondary"
                     :pressed="_viewMode === view.value"
                     :title="view.label"
                     :aria-label="view.label"
                     @update:pressed="_viewMode = view.value">
                <i class="fa-solid" :class="view.icon" aria-hidden="true"></i>
            </BButton>
        </BButtonGroup>
        <BButton size="sm" variant="primary"
                 :disabled="_isAnonymous || _isLoading"
                 :title="_isAnonymous ? 'Sign in to create a digital surface twin' : undefined"
                 @click="createSurface">
            <i class="fa-solid fa-plus me-1" aria-hidden="true"></i>New digital surface twin
        </BButton>
    </Toolbar>
    <BOverlay :show="_isLoading && !_isLoadingMore">
        <!-- Scrolls sideways rather than squeezing the names on narrow screens -->
        <div v-if="_viewMode === 'compact' && _datasets.length > 0" class="table-responsive">
            <table class="table table-hover align-middle dataset-table mb-1">
                <thead>
                <tr class="small text-body-secondary">
                    <th class="dataset-check"><span class="visually-hidden">Select</span></th>
                    <th class="dataset-thumbnails"><span class="visually-hidden">Measurements</span></th>
                    <th>Name</th>
                    <th class="dataset-by">By</th>
                    <th class="dataset-count text-end" title="Number of measurements">
                        <i class="fa-solid fa-microscope" aria-hidden="true"></i>
                        <span class="visually-hidden">Number of measurements</span>
                    </th>
                    <th class="dataset-date">Date</th>
                    <th class="dataset-group"><span class="visually-hidden">Group</span></th>
                    <th class="dataset-actions"><span class="visually-hidden">Actions</span></th>
                </tr>
                </thead>
                <tbody>
                <DatasetCompactRow v-for="dataset in _datasets" :key="dataset.id"
                                   :dataset="dataset"
                                   v-model:selected="selection.datasetIds"
                                   @download="download"/>
                </tbody>
            </table>
        </div>
        <div v-else-if="_viewMode === 'grid'" class="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xl-4 g-3">
            <div v-for="dataset in _datasets" :key="dataset.id" class="col">
                <DatasetTile :dataset="dataset"
                             v-model:selected="selection.datasetIds"
                             @download="download"/>
            </div>
        </div>
        <BListGroup v-else-if="_viewMode === 'list'">
            <DatasetListRow v-for="dataset in _datasets" :key="dataset.id"
                            :dataset="dataset"
                            v-model:selected="selection.datasetIds"
                            @search-author="searchAuthor">
            </DatasetListRow>
        </BListGroup>
        <p v-if="!_isLoading && _datasets.length === 0" class="text-body-secondary mt-3">
            No digital surface twin matches.
        </p>
        <ShowMore :shown="_datasets.length" :total="_nbDatasets" :step="pageSize"
                  :loading="_isLoadingMore" @more="showMore"/>
    </BOverlay>
    <DownloadModal ref="_downloadModal"></DownloadModal>
    <SelectionOffcanvas
        v-model:visible="_selectionOffcanvasVisible"
    ></SelectionOffcanvas>
</template>

<style scoped>
.dataset-table {
    table-layout: fixed;
    /* The fixed columns take 54.5rem; leave the name at least 12rem */
    min-width: 66.5rem;
}

.dataset-table th {
    font-weight: 500;
    border-bottom-width: 1px;
}

.dataset-check, .dataset-group {
    width: 2.5rem;
}

/* Three thumbnails and the count of the rest ("+123") */
.dataset-thumbnails {
    width: 10.5rem;
}

.dataset-by {
    width: 11rem;
}

.dataset-count {
    width: 3.5rem;
}

/* "Published 2026-01-02" */
.dataset-date {
    width: 11rem;
}

.dataset-actions {
    width: 13rem;
}
</style>
