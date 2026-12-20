<script setup>

import axios from "axios";
import {cloneDeep} from "lodash";
import {onMounted, ref} from "vue";

import {
    BButton,
    BButtonGroup,
    BCard,
    BProgress
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import {describeRequestError} from "@/utils/topography";
import {uploadFile} from "@/utils/upload";

const toast = useToast();

const emit = defineEmits([
    'delete:topography',
    'deleting:topography',
    'update:topography'
]);

const props = defineProps({
    topography: Object
});

const _error = ref(null);
const _loaded = ref(0);
const _total = ref(1);

function onProgress(e) {
    _loaded.value = e.loaded;
    _total.value = e.total;
}

function emitUpdateTopography() {
    let t = cloneDeep(props.topography);
    // Remove upload instructions
    delete t.file;
    delete t.datafile.upload_instructions;
    // Notify that topography has changed
    emit('update:topography', t);
}

onMounted(() => {
    // Start upload
    uploadFile({
        uploadInstructions: props.topography.datafile.upload_instructions,
        file: props.topography.file,
        onUploadProgress: onProgress
    }).then(response => {
        // Upload successfully finished
        emitUpdateTopography();
    }).catch(error => {
        // Upload failed
        _error.value = error;
        toast.create({
            title: "Error while uploading",
            body: error.message,
            variant: 'danger'
        })?.show();
    });
});

function deleteTopography() {
    // The row goes once the server has deleted the measurement (or it was
    // gone already); after any other failure it is still there
    const url = props.topography.url;
    const request = axios.delete(url);
    emit('deleting:topography', request);
    request.then(() => {
        emit('delete:topography', url);
    }).catch(error => {
        if (error.response?.status === 404) {
            emit('delete:topography', url);
        } else {
            toast.create({
                title: "Failed to delete measurement",
                body: describeRequestError(error),
                variant: 'danger'
            })?.show();
        }
    });
}

</script>

<template>
    <BCard class="mb-1"
           :class="{ 'text-white bg-danger': _error != null }">
        <template #header>
            <h5 class="float-start">{{ topography.name }}</h5>
            <BButtonGroup v-if="_error != null"
                          size="sm" class="float-end">
                <BButton variant="outline-light"
                         class="text-white float-end ms-2"
                         @click="deleteTopography">
                    <i class="fa fa-trash"></i>
                </BButton>
            </BButtonGroup>
        </template>
        <div v-if="_error != null">
            <b>Upload failed:</b> {{ _error.message }}
        </div>
        <BProgress v-if="_error == null"
                    show-progress animated
                    :value="_loaded"
                    :max="_total">
        </BProgress>
    </BCard>
</template>
