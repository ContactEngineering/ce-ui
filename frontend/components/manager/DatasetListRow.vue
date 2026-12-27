<script setup lang="ts">

import { computed, ref } from "vue";

import axios from "axios";
import { fetchAll, getIdFromUrl, subjectsToBase64 } from "@/utils/api";
import { descriptionText } from "@/utils/html";
import { describeVersions } from "@/utils/versions";
import { datasetDate, describePublishedDataset, describeUnpublishedDataset } from "@/utils/datasetSummary";
import { groupOf } from "@/utils/sharingStatus";

import {
    BBadge,
    BButton,
    BButtonGroup,
    BFormCheckbox,
    BListGroupItem
} from "bootstrap-vue-next";

import ThumbnailRow from "@/components/manager/ThumbnailRow.vue";
import DownloadModal from "@/components/ui/DownloadModal.vue";

const selected = defineModel<string[]>("selected");

const props = defineProps({
    dataset: Object
});

const emit = defineEmits<{
    // The name of an author or creator was clicked: search for their datasets
    searchAuthor: [name: string]
}>();

/* The v2 list response embeds the creator's name and a publication summary,
   so a row makes no requests of its own. */
const _creator = computed(() => props.dataset?.created_by?.name ?? null);
const _publication = computed(() => props.dataset?.publication ?? null);
const _downloadModal = ref(null);

/* Older versions of this dataset. The list shows only the latest version, so the
   others have to be reachable from here; they are fetched when the row is
   expanded rather than for every row of every page. */
const _versionsVisible = ref(false);
const _versions = ref(null);
const _versionsLoading = ref(false);

/* Download this dataset as a ZIP archive. A published dataset has an archived container that can be fetched straight
   away; everything else is assembled by a Celery worker, with the modal reporting progress. See `DatasetDetail`. */
function download() {
    const archivedContainer = _publication.value?.download_url;
    if (archivedContainer != null) {
        window.location.assign(archivedContainer);
        return;
    }
    _downloadModal.value.download(
        props.dataset.api.async_download,
        {title: `Download '${props.dataset.name}'`});
}

const versions = computed(() => {
    return describeVersions(_versions.value, props.dataset?.version);
});

function toggleVersions() {
    _versionsVisible.value = !_versionsVisible.value;
    if (!_versionsVisible.value || _versions.value != null || _versionsLoading.value) {
        return;
    }
    /* All versions of a dataset share an original, which is what the publication
       endpoint groups by. */
    const originalSurface = _publication.value?.original_surface;
    if (originalSurface == null) {
        _versions.value = [];
        return;
    }
    _versionsLoading.value = true;
    // The list is paginated; the largest page keeps the number of requests low
    fetchAll(axios, `/go/publication/?original_surface=${getIdFromUrl(originalSurface)}&limit=100`)
        .then(versions => {
            _versions.value = versions;
        })
        .catch(() => {
            // Leave the list empty; the row itself stays usable
            _versions.value = [];
        })
        .finally(() => {
            _versionsLoading.value = false;
        });
}

const publicationAuthors = computed<string[]>(() => {
    return (_publication.value?.authors_json ?? []).map(
        author => `${author.first_name} ${author.last_name}`.trim());
});

/* The one date of the dataset, which the list sorts by; the sentences below
   leave dates out */
const date = computed(() => datasetDate(props.dataset));

/* The group the "Show" filter of the list counts this dataset in */
const group = computed(() => groupOf(props.dataset));

/* The description as a single line of text; it is stored as HTML */
const description = computed(() => descriptionText(props.dataset?.description));

/* Who published or created the dataset, and how many measurements it contains */
const publishedSummary = computed(() => {
    return describePublishedDataset(null, props.dataset?.topographies?.length);
});

const unpublishedSummary = computed(() => {
    return describeUnpublishedDataset(
        _creator.value != null,
        null,
        props.dataset?.topographies?.length);
});

</script>

<template>
    <BListGroupItem>
        <div class="d-flex">
            <div>
                <BFormCheckbox v-model="selected" :value="dataset.id"></BFormCheckbox>
            </div>
            <div class="flex-grow-1 ms-2 me-2">
                <img v-if="_publication != null"
                     class="float-end ms-2 me-2"
                     variant="dark"
                     :src="`/static/images/cc/${_publication.license}.svg`"
                     title="Dataset can be reused under the terms of a Creative Commons license.">
                <!-- A publication can be without a DOI, e.g. if registering it failed -->
                <BBadge v-if="_publication?.doi_name"
                        class="float-end me-2"
                        :href="`https://doi.org/${_publication.doi_name}`">
                    https://doi.org/{{ _publication.doi_name }}
                </BBadge>
                <!-- The icon is that of the group in the "Show" filter -->
                <p v-if="group != null" class='badge text-bg-info me-1'>
                    <i class="fa-solid me-1" :class="group.icon" aria-hidden="true"></i><template
                        v-if="dataset.sharing_status === 'published'">Public</template><template
                        v-else-if="dataset.sharing_status === 'own'">Created by you</template><template
                        v-else-if="_creator == null">Shared with you</template><template
                        v-else>Created by {{ _creator }} and shared with you</template>
                </p>
                <p v-for="tag of dataset.tags" class='badge text-bg-success me-1'>
                    {{ tag }}
                </p>
                <p class="dataset-title">
                    <i class="fa-solid fa-layer-group"></i> {{ dataset.name }}
                </p>
                <p v-if="date != null" class="dataset-dates small text-body-secondary" :title="date.title">
                    <i class="fa-regular fa-calendar me-1" aria-hidden="true"></i>{{ date.label }} {{ date.date }}
                </p>
                <p v-if="_publication != null" class="dataset-authors">
                    {{ publishedSummary.before }}<template
                        v-for="(author, index) in publicationAuthors" :key="index"
                    >{{ index > 0 ? ", " : "" }}<button
                        type="button"
                        class="btn btn-link author-link"
                        :title="`Search for datasets of ${author}`"
                        @click="emit('searchAuthor', author)">{{ author }}</button></template>{{ publishedSummary.after }}
                </p>
                <ThumbnailRow class="mb-3"
                              :data-sources="dataset.topographies">
                </ThumbnailRow>
                <p v-if="_publication == null" class="dataset-authors">
                    {{ unpublishedSummary.before }}<button
                        v-if="_creator != null"
                        type="button"
                        class="btn btn-link author-link"
                        :title="`Search for datasets of ${_creator}`"
                        @click="emit('searchAuthor', _creator)">{{ _creator }}</button>{{ unpublishedSummary.after }}
                </p>
                <p v-if="description !== ''"
                   class="dataset-description">
                    {{ description }}</p>
                <!-- The list shows only the latest version of a dataset, so say
                     which one this is and offer the others. -->
                <div v-if="dataset.version != null" class="dataset-info">
                    <BBadge variant="secondary">Version {{ dataset.version }}</BBadge>
                    <BButton v-if="dataset.nb_versions > 1"
                             class="ms-2 py-0"
                             size="sm"
                             variant="outline-secondary"
                             @click="toggleVersions">
                        <i :class="_versionsVisible ? 'fa-solid fa-caret-up' : 'fa-solid fa-caret-down'"
                           class="me-1"></i>{{ dataset.nb_versions }} versions
                    </BButton>
                    <div v-if="_versionsVisible" class="mt-1 ms-1">
                        <span v-if="_versionsLoading">Loading versions&hellip;</span>
                        <span v-else-if="versions.length === 0">
                            The other versions of this dataset are not available.
                        </span>
                        <ul v-else class="list-unstyled mb-0">
                            <li v-for="version of versions" :key="version.version">
                                <a :href="version.href">Version {{ version.version }}</a>
                                <span v-if="version.date"> &mdash; {{ version.date }}</span>
                                <span v-if="version.isCurrent" class="text-secondary"> (shown here)</span>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>
            <div class="d-block">
                <BButtonGroup vertical size="sm">
                    <BButton variant="outline-secondary"
                             :href="`/ui/dataset-detail/${ dataset.id }/`">
                        View
                    </BButton>
                    <BButton variant="outline-secondary"
                             :href="`/ui/analysis-list/?subjects=${subjectsToBase64({surface: [dataset.id]})}`">
                        Analyze
                    </BButton>
                    <BButton variant="outline-secondary"
                             @click="download()">
                        Download
                    </BButton>
                </BButtonGroup>
            </div>
        </div>
        <DownloadModal ref="_downloadModal"></DownloadModal>
    </BListGroupItem>
</template>

<style scoped>

.dataset-title {
    font-size: medium;
    font-weight: bold;
}

.dataset-title, .dataset-dates {
    margin-bottom: 0.25rem;
}

.dataset-authors {
    font-size: medium;
    color: var(--secondary);
}

/* A name within a sentence: the text of the sentence, without the box of a button */
.author-link {
    padding: 0;
    border: 0;
    font-size: inherit;
    line-height: inherit;
    text-align: start;
    vertical-align: baseline;
}

/* The following cuts the description text after 3 display lines */
.dataset-description {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
}

</style>