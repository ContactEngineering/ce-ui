<script setup lang="ts">

import axios from "axios";
import {computed, onBeforeUnmount, watch} from "vue";

import TopographyErrorCard from "@/components/manager/TopographyErrorCard.vue";
import TopographyPendingCard from "@/components/manager/TopographyPendingCard.vue";
import TopographyUpdateCard from "@/components/manager/TopographyUpdateCard.vue";
import TopographyUploadCard from "@/components/manager/TopographyUploadCard.vue";
import {hasFileToUpload, needsStateCheck} from "@/utils/topographyState";

const props = defineProps({
    disabled: {
        type: Boolean,
        default: false
    },
    enlarged: {
        type: Boolean,
        default: false
    },
    pollingInterval: {
        type: Number,
        // Every pending measurement on the dataset page polls its own state;
        // one request per second per measurement adds up quickly during bulk
        // uploads
        default: 3000  // milliseconds
    },
    selectable: {
        type: Boolean,
        default: false
    },
    selected: {
        type: Boolean,
        default: false
    },
    topography: {
        type: Object,
        default: null
    },
    topographyUrl: {
        type: String,
        default: null
    },
    syncTab: {
    type: Boolean,
    default: false
    }
});

const emit = defineEmits([
    'delete:topography',
    'deleting:topography',
    'update:topography',
    'update:selected'
]);

let _currentTimeout = null;

onBeforeUnmount(() => {
    if (_currentTimeout != null) {
        clearTimeout(_currentTimeout);
        _currentTimeout = null;
    }
});

// Only while there is a local file to upload; a server response that still
// carries upload instructions after the upload keeps the card polling
const isUploading = computed(() => hasFileToUpload(props.topography));

function scheduleStateCheck(topography) {
    if (_currentTimeout != null) {
        clearTimeout(_currentTimeout);
        _currentTimeout = null;
    }
    if (needsStateCheck(topography)) {
        _currentTimeout = setTimeout(checkState, props.pollingInterval);
    }
}

function checkState() {
    if (!props.topographyUrl) {
        return;
    }
    axios.get(props.topographyUrl).then(response => {
        emit('update:topography', response.data);
    }).catch(() => {
        if (_currentTimeout != null) {
            clearTimeout(_currentTimeout);
            _currentTimeout = null;
        }
    });
}

watch(() => props.topography, (newTopography) => {
    scheduleStateCheck(newTopography);
}, { immediate: true });

function topographyDeleted(url) {
    emit('delete:topography', url);
}

// Passes on the DELETE request, so the page knows when it has completed
function topographyDeleting(request) {
    emit('deleting:topography', request);
}

const topographyModel = computed({
    get() {
        return props.topography;
    },
    set(value) {
        emit('update:topography', value);
    }
});

const selectedModel = computed({
    get() {
        return props.selected;
    },
    set(value) {
        emit('update:selected', value);
    }
});

const activeTab = defineModel('activeTab', {
    type: String,
    default: 'home'
});


</script>

<template>
    <TopographyUploadCard
        v-if="topography !== null && isUploading"
        @delete:topography="topographyDeleted"
        @deleting:topography="topographyDeleting"
        v-model:topography="topographyModel">
    </TopographyUploadCard>
    <TopographyPendingCard
        v-if="topography !== null && !isUploading && topography.task_state !== 'su' && topography.task_state !== 'fa'"
        :url="topographyUrl"
        :name="topography.name"
        :task-state="topography.task_state"
        @delete:topography="topographyDeleted"
        @deleting:topography="topographyDeleting"
        v-model:topography="topographyModel">
    </TopographyPendingCard>
    <TopographyErrorCard
        v-if="topography !== null && !isUploading && topography.task_state === 'fa'"
        :topography-url="topographyUrl"
        :topography="topography"
        @delete:topography="topographyDeleted"
        @deleting:topography="topographyDeleting"
        v-model:topography="topographyModel">
    </TopographyErrorCard>
    <TopographyUpdateCard
        v-if="topography !== null && !isUploading && topography.task_state === 'su'"
        :topography-url="topographyUrl"
        :topography="topography"
        :disabled="disabled"
        :enlarged="enlarged"
        :selectable="selectable"
        :syncTab="syncTab"
        @delete:topography="topographyDeleted"
        @deleting:topography="topographyDeleting"
        v-model:active-tab="activeTab"
        v-model:topography="topographyModel"
        v-model:selected="selectedModel">
    </TopographyUpdateCard>
</template>
