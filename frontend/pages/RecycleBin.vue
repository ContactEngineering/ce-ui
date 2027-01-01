<script setup lang="ts">

import axios from "axios";
import {onMounted, ref} from "vue";

import {BAlert, BButton, BOverlay, BSpinner} from "bootstrap-vue-next";

import HelpTooltip from "@/components/ui/HelpTooltip.vue";
import Toolbar from "@/components/ui/Toolbar.vue";
import {formatTimestamp} from "@/utils/paginatedList";
import {
    createRequestSequence,
    datasetContents,
    DELETED_DATASETS_URL,
    DELETED_MEASUREMENTS_URL,
    DeletedDataset,
    DeletedItem,
    DeletedMeasurement,
    removalCountdown,
    restoreItem
} from "@/utils/recycleBin";
import {fetchAll} from "@/utils/api";

const datasets = ref<DeletedDataset[]>([]);
const measurements = ref<DeletedMeasurement[]>([]);
const isLoading = ref<boolean>(false);
// Loading errors and restore errors are kept apart, so that the refresh after
// a restore does not clear the reason a restore failed
const errorMessage = ref<string | null>(null);
const restoreErrorMessage = ref<string | null>(null);
// Ids being restored, per kind, so each row shows its own spinner
const restoring = ref<Set<string>>(new Set());
// Messages about the restores done on this page
const restored = ref<{ name: string, href: string }[]>([]);

// Restores of different rows can run at once, each followed by a refresh.
// Only the latest refresh may update the page: an earlier one finishing last
// would list an item restored meanwhile as deleted again.
const loads = createRequestSequence();

async function load() {
    const isLatest = loads.begin();
    isLoading.value = true;
    errorMessage.value = null;
    try {
        const [deletedDatasets, deletedMeasurements] = await Promise.all([
            fetchAll<DeletedDataset>(axios, DELETED_DATASETS_URL),
            fetchAll<DeletedMeasurement>(axios, DELETED_MEASUREMENTS_URL)
        ]);
        if (isLatest()) {
            datasets.value = deletedDatasets;
            measurements.value = deletedMeasurements;
        }
    } catch (error: any) {
        if (isLatest()) {
            errorMessage.value = error?.response?.data?.detail ?? error?.message ?? String(error);
        }
    } finally {
        if (isLatest()) {
            isLoading.value = false;
        }
    }
}

async function restore(kind: "dataset" | "measurement", item: DeletedItem) {
    const key = `${kind}-${item.id}`;
    restoring.value.add(key);
    restoreErrorMessage.value = null;
    try {
        const outcome = await restoreItem(axios, item);
        if (outcome.ok) {
            restored.value.push({
                name: item.name,
                href: kind === "dataset"
                    ? `/ui/dataset-detail/${item.id}/`
                    : `/ui/topography/${item.id}/`
            });
        } else {
            restoreErrorMessage.value = `"${item.name}" could not be restored. ${outcome.message}`;
        }
    } finally {
        restoring.value.delete(key);
        await load();
    }
}

function deletedBy(item: DeletedItem): string {
    return item.deleted_by?.name ?? "–";
}

onMounted(() => load());

</script>

<template>
    <Toolbar>
        <template #start>
            <HelpTooltip label="About the recycle bin" placement="right"
                         text="Deleted digital surface twins and measurements stay here for a while and can be restored until they are removed for good. Restoring a digital surface twin also restores the measurements that were deleted with it."/>
        </template>
    </Toolbar>

    <BAlert v-if="errorMessage != null" :model-value="true" variant="danger"
            dismissible @close="errorMessage = null">
        {{ errorMessage }}
    </BAlert>
    <BAlert v-if="restoreErrorMessage != null" :model-value="true" variant="danger"
            dismissible @close="restoreErrorMessage = null">
        {{ restoreErrorMessage }}
    </BAlert>
    <BAlert v-for="(entry, index) in restored" :key="entry.href"
            :model-value="true" variant="success" dismissible
            @close="restored.splice(index, 1)">
        Restored <a :href="entry.href">{{ entry.name }}</a>.
    </BAlert>

    <BOverlay :show="isLoading">
        <h2 class="h5">Digital surface twins</h2>
        <p v-if="!isLoading && datasets.length === 0" class="text-body-secondary">
            No deleted digital surface twins.
        </p>
        <div v-else class="table-responsive">
            <table class="table table-sm table-hover align-middle">
                <thead>
                <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Contains</th>
                    <th scope="col">Deleted</th>
                    <th scope="col">Deleted by</th>
                    <th scope="col">Removed for good</th>
                    <th scope="col"><span class="visually-hidden">Actions</span></th>
                </tr>
                </thead>
                <tbody>
                <tr v-for="dataset in datasets" :key="dataset.id">
                    <td>{{ dataset.name }}</td>
                    <td>{{ datasetContents(dataset) }}</td>
                    <td>{{ formatTimestamp(dataset.deleted_at) }}</td>
                    <td>{{ deletedBy(dataset) }}</td>
                    <td>
                        {{ formatTimestamp(dataset.permanently_deleted_at) }}
                        <span class="text-muted">({{ removalCountdown(dataset.permanently_deleted_at) }})</span>
                    </td>
                    <td class="text-end">
                        <BButton size="sm" variant="outline-primary"
                                 :disabled="restoring.has(`dataset-${dataset.id}`)"
                                 :aria-label="`Restore ${dataset.name}`"
                                 @click="restore('dataset', dataset)">
                            <BSpinner v-if="restoring.has(`dataset-${dataset.id}`)" small/>
                            <i v-else class="fa-solid fa-trash-arrow-up" aria-hidden="true"></i>
                            Restore
                        </BButton>
                    </td>
                </tr>
                </tbody>
            </table>
        </div>

        <h2 class="h5 mt-4">Measurements</h2>
        <p v-if="!isLoading && measurements.length === 0" class="text-body-secondary">
            No deleted measurements.
        </p>
        <div v-else class="table-responsive">
            <table class="table table-sm table-hover align-middle">
                <thead>
                <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Digital surface twin</th>
                    <th scope="col">Deleted</th>
                    <th scope="col">Deleted by</th>
                    <th scope="col">Removed for good</th>
                    <th scope="col"><span class="visually-hidden">Actions</span></th>
                </tr>
                </thead>
                <tbody>
                <tr v-for="measurement in measurements" :key="measurement.id">
                    <td>{{ measurement.name }}</td>
                    <td>{{ measurement.surface_name }}</td>
                    <td>{{ formatTimestamp(measurement.deleted_at) }}</td>
                    <td>{{ deletedBy(measurement) }}</td>
                    <td>
                        {{ formatTimestamp(measurement.permanently_deleted_at) }}
                        <span class="text-muted">({{ removalCountdown(measurement.permanently_deleted_at) }})</span>
                    </td>
                    <td class="text-end">
                        <BButton size="sm" variant="outline-primary"
                                 :disabled="restoring.has(`measurement-${measurement.id}`)"
                                 :aria-label="`Restore ${measurement.name}`"
                                 @click="restore('measurement', measurement)">
                            <BSpinner v-if="restoring.has(`measurement-${measurement.id}`)" small/>
                            <i v-else class="fa-solid fa-trash-arrow-up" aria-hidden="true"></i>
                            Restore
                        </BButton>
                    </td>
                </tr>
                </tbody>
            </table>
        </div>
    </BOverlay>
</template>
