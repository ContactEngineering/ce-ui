<script setup lang="ts">
/**
 * A deep-zoom image together with a button for downloading it as PNG.
 */

import {ref} from "vue";

import DeepZoomImage from "@/components/ui/DeepZoomImage.vue";

defineProps({
    folderUrl: String,
    prefix: {
        type: String,
        default: ''
    },
    colorbar: {
        type: Boolean,
        default: false
    }
});

const _image = ref(null);
</script>

<template>
    <DeepZoomImage ref="_image"
                   :colorbar="colorbar"
                   :folder-url="folderUrl"
                   :prefix="prefix">
    </DeepZoomImage>
    <div class="d-flex justify-content-end mt-2">
        <button type="button" class="btn btn-outline-secondary btn-sm"
                @click="_image.download()">
            <i class="fa-solid fa-download me-1" aria-hidden="true"></i>Download PNG
        </button>
    </div>
</template>
