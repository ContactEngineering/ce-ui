<script setup lang="ts">

import { BButton, BCard, BSpinner } from 'bootstrap-vue-next';
import { inject, ref } from 'vue';
import axios from "axios";
import { descriptionText } from "@/utils/html";

const props = defineProps({
    stage: Number,
    surfaceId: Number
});

const emit = defineEmits(['continue']);

const appProps = inject("appProps") as any;

// A publication is a citable record, so its authors have to be identifiable:
// the server refuses to publish for a user with no ORCID account connected.
// Say so here, before any author or license details have been filled in.
const hasOrcid = appProps?.userHasOrcid ?? false;
const connectionsUrl = appProps?.connectionsUrl ?? "/accounts/3rdparty/";

const surface = ref();
const readiness = ref();
const error = ref(false);
const loading = ref(true);

// Check publishability up front, so a dataset that `publish` would reject is
// flagged here rather than after the user has filled in authors and a license.
Promise.all([
    axios.get(`/manager/api/surface/${props.surfaceId}`),
    axios.get(`/go/publishable/${props.surfaceId}/`)
]).then(([surfaceResponse, readinessResponse]) => {
    surface.value = surfaceResponse.data;
    readiness.value = readinessResponse.data;
    loading.value = false;
}).catch((err) => {
    error.value = true;
    loading.value = false;
    console.error(err);
});
</script>

<template>
    <div v-if="props.stage == 0" class="stage-container">
        <div v-if="loading" class="text-center py-5">
            <BSpinner variant="primary" label="Loading dataset details..." />
            <p class="text-muted mt-2">Loading digital twin details...</p>
        </div>

        <div v-else-if="surface && !error">
            <div class="card border-warning-subtle bg-warning-subtle p-4 mb-4 rounded-3 shadow-sm">
                <div class="d-flex align-items-start">
                    <div class="bg-warning text-dark p-3 rounded-circle me-3 flex-shrink-0">
                        <i class="fa-solid fa-triangle-exclamation fs-3"></i>
                    </div>
                    <div>
                        <h4 class="card-title text-dark fw-bold mb-2">
                            Publishing Digital Twin: {{ surface.name }}
                        </h4>
                        <p class="card-text text-dark-emphasis mb-0">
                            By publishing, you create an <strong>immutable public snapshot</strong> of this digital twin along with all its measurement datasets.
                            This snapshot receives a permanent version number and DOI URL for academic citations. It will be open and accessible to everyone.
                        </p>
                    </div>
                </div>
            </div>

            <BCard class="shadow-sm mb-4">
                <template #header>
                    <div class="d-flex align-items-center justify-content-between">
                        <h5 class="mb-0 fw-semibold text-primary">
                            <i class="fa-solid fa-layer-group me-2"></i>Dataset Overview
                        </h5>
                        <span class="badge text-bg-secondary">ID: {{ surface.id }}</span>
                    </div>
                </template>
                <div class="row g-3">
                    <div class="col-md-6">
                        <strong class="text-muted d-block small">Name</strong>
                        <span class="fs-6 fw-medium">{{ surface.name }}</span>
                    </div>
                    <div class="col-md-6" v-if="surface.category">
                        <strong class="text-muted d-block small">Category</strong>
                        <span>{{ surface.category }}</span>
                    </div>
                    <div class="col-12" v-if="descriptionText(surface.description)">
                        <strong class="text-muted d-block small">Description</strong>
                        <span>{{ descriptionText(surface.description) }}</span>
                    </div>
                    <div class="col-md-6" v-if="surface.tags && surface.tags.length">
                        <strong class="text-muted d-block small mb-1">Tags</strong>
                        <span v-for="tag in surface.tags" :key="tag" class="badge bg-light text-dark border me-1">
                            {{ tag }}
                        </span>
                    </div>
                </div>
            </BCard>

            <div v-if="!hasOrcid" class="alert alert-danger p-4 rounded-3 shadow-sm">
                <div class="d-flex align-items-start">
                    <i class="fa-solid fa-circle-exclamation fs-3 me-3"></i>
                    <div class="w-100">
                        <h5 class="alert-heading fw-bold mb-2">An ORCID iD is required to publish</h5>
                        <p class="mb-2">
                            Publishing creates a permanent, citable record, so its authors have
                            to be identifiable as researchers. Connect your ORCID account to
                            this profile and come back — everything you have uploaded stays
                            where it is.
                        </p>
                        <a :href="connectionsUrl" class="btn btn-danger">
                            Connect your ORCID iD
                        </a>
                    </div>
                </div>
            </div>

            <div v-if="readiness && !readiness.publishable"
                 class="alert alert-danger p-4 rounded-3 shadow-sm">
                <div class="d-flex align-items-start">
                    <i class="fa-solid fa-circle-exclamation fs-3 me-3"></i>
                    <div class="w-100">
                        <h5 class="alert-heading fw-bold mb-2">This dataset cannot be published yet</h5>
                        <p v-for="blocker in readiness.blockers" :key="blocker.code" class="mb-2">
                            {{ blocker.message }}
                        </p>
                        <div v-if="readiness.unready_measurements.length" class="mt-3">
                            <strong class="d-block small mb-1">Measurements that are not ready</strong>
                            <ul class="mb-2">
                                <li v-for="measurement in readiness.unready_measurements" :key="measurement.id">
                                    {{ measurement.name }}
                                    <span class="badge bg-danger-subtle text-danger-emphasis border border-danger-subtle ms-1">
                                        {{ measurement.detail }}
                                    </span>
                                </li>
                            </ul>
                            <p class="mb-0 small">
                                Publishing creates a permanently read-only copy, so anything still missing here
                                could never be corrected afterwards. Wait for any running processing to finish,
                                re-upload or remove measurements that failed, and fill in the missing metadata
                                for measurements that need it.
                            </p>
                        </div>
                    </div>
                </div>
            </div>

            <div class="d-flex justify-content-end">
                <BButton @click="emit('continue')" variant="primary" size="lg" class="px-4"
                         :disabled="!hasOrcid || !readiness || !readiness.publishable">
                    Continue to Authors <i class="fa-solid fa-arrow-right ms-2"></i>
                </BButton>
            </div>
        </div>

        <div v-else-if="error" class="alert alert-danger p-4 rounded-3 shadow-sm">
            <div class="d-flex align-items-center">
                <i class="fa-solid fa-circle-exclamation fs-3 me-3"></i>
                <div>
                    <h5 class="alert-heading fw-bold mb-1">Digital Surface Twin Not Found</h5>
                    <p class="mb-0">Could not retrieve dataset details for ID {{ surfaceId }}. Please check the URL or try again later.</p>
                </div>
            </div>
        </div>
    </div>
</template>
