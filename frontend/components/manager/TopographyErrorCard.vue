<script lang="ts">

import axios from "axios";

import {BFormSelect} from "bootstrap-vue-next";

import {useToast} from "@/composables/toast";
import {describeRequestError} from "@/utils/topography";

export default {
    name: 'topography-error-card',
    components: {
        BFormSelect
    },
    emits: [
        'delete:topography',
        'deleting:topography',
        'update:topography'
    ],
    setup() {
        return {toast: useToast()};
    },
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
            const request = axios.delete(this.topographyUrl);
            this.$emit('deleting:topography', request);
            // The row goes once the server has deleted the measurement (or
            // it was gone already); after any other failure it is still there
            request.then(() => {
                this.$emit('delete:topography', this.topographyUrl);
            }).catch(error => {
                if (error.response?.status === 404) {
                    this.$emit('delete:topography', this.topographyUrl);
                } else {
                    this.toast.create({
                        title: "Failed to delete measurement",
                        body: describeRequestError(error),
                        variant: 'danger'
                    })?.show();
                }
            });
        },
        forceInspect() {
            axios.post(`${this.topographyUrl}force-inspect/`).then(response => {
                this.$emit('update:topography', response.data);
            });
        },
        dataSourceChanged(value) {
            axios.patch(this.topographyUrl, {'data_source': this.topography.data_source}).then(response => {
                this.$emit('update:topography', response.data);
            });
        }
    },
    computed: {
        channelOptions() {
            if (this.topography === null) {
                return [];
            }

            let options = [];
            for (const [channelIndex, channelName] of this.topography.channel_names.entries()) {
                const [name, unit] = channelName;
                if (unit === null) {
                    options.push({value: channelIndex, text: name});
                } else {
                    options.push({value: channelIndex, text: `${name} (${unit})`});
                }
            }
            return options;
        }
    }
};
</script>

<template>
    <div class="card text-white bg-danger mb-1">
        <div class="card-header">
            <div class="btn-group btn-group-sm float-end">
                <button class="btn btn-outline-light text-white"
                        @click="forceInspect">
                    <i class="fa fa-refresh"></i>
                </button>
                <button class="btn btn-outline-light text-white"
                        @click="deleteTopography">
                    <i class="fa fa-trash"></i>
                </button>
            </div>
            <div v-if="topography !== null && topography.data_source !== null && topography.channel_names.length > 0"
                 class="input-group-sm float-start me-2">
                <BFormSelect :options="channelOptions"
                               v-model="topography.data_source"
                               @change="dataSourceChanged">
                </BFormSelect>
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
        </div>
    </div>
</template>
