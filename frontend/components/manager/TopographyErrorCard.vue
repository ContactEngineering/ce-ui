<script lang="ts">

import axios from "axios";

export default {
    name: 'topography-error-card',
    emits: [
        'request:delete',
        'update:topography'
    ],
    props: {
        topography: {
            type: Object,
            default: null
        },
        topographyUrl: {
            type: String,
            default: null
        }
    },
    methods: {
        deleteTopography() {
            // TopographyCard sends the request; this card may be replaced
            // before it completes
            this.$emit('request:delete');
        },
        forceInspect() {
            axios.post(`${this.topographyUrl}force-inspect/`).then(response => {
                this.$emit('update:topography', response.data);
            });
        },
    }
};
</script>

<template>
    <div class="card text-white bg-danger mb-1">
        <div class="card-header">
            <div class="btn-group btn-group-sm float-end">
                <button class="btn btn-outline-light text-white"
                        @click="forceInspect">
                    <i class="fa-solid fa-rotate-right"></i>
                </button>
                <button class="btn btn-outline-light text-white"
                        @click="deleteTopography">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
            <div>
                <h5 class="d-inline">{{ topography.name }}</h5>
            </div>
        </div>
        <div class="card-body">
            <p class="fw-semibold mb-1">
                <i class="fa-solid fa-triangle-exclamation me-2"></i>Processing of this measurement failed.
            </p>
            <p v-if="topography.task_error" class="mb-0 font-monospace small">
                {{ topography.task_error }}
            </p>
            <p v-else class="mb-0">
                No error message was reported. Try re-inspecting the data file
                (the refresh button above), or check that the file and its
                metadata are valid.
            </p>
            <!-- The data channel, like every field, is changed with Edit and
                 Save on the page of the measurement -->
            <a v-if="topography?.channel_names?.length > 1"
               class="btn btn-outline-light btn-sm mt-2"
               :href="`/ui/topography/${topography.id}/`">
                Choose another data channel
            </a>
        </div>
    </div>
</template>
