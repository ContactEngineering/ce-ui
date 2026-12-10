<script setup lang="ts">

import { BOrchestrator } from "bootstrap-vue-next";
import { onBeforeUnmount, onMounted, ref } from "vue";

import Breadcrumbs from "@/components/layout/Breadcrumbs.vue";
import Topnav from "@/components/layout/Topnav.vue";
import { reserveSpaceForFixedHeader } from "@/utils/layout";

const props = defineProps({
    vueComponent: { type: String, default: null },
    // Breadcrumb navigation
    breadcrumbs: Object,
    // Django messages
    messages: Array
});

// The pinned header is out of flow; keep the page's top padding equal to its
// real height so that it never covers (and swallows clicks on) the page.
const header = ref<HTMLElement | null>(null);
let stopReserving: (() => void) | null = null;
onMounted(() => {
    if (header.value != null) {
        stopReserving = reserveSpaceForFixedHeader(header.value);
    }
});
onBeforeUnmount(() => stopReserving?.());

</script>

<template>
    <BOrchestrator></BOrchestrator>
    <div ref="header" class="fixed-top">
        <Topnav :messages="messages"></Topnav>
        <Breadcrumbs :tabs="breadcrumbs"></Breadcrumbs>
    </div>

    <div v-if="vueComponent != null && vueComponent.length > 0" id="wrapper">
        <div id="content-wrapper">
            <div class="container-fluid mt-1">
                <div class="tab-content mt-2">
                    <div class="tab-pane active">
                        <component :is="vueComponent">
                        </component>
                    </div>
                </div>
            </div>
        </div>
    </div>
</template>