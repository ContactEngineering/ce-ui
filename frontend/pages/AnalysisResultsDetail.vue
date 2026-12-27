<script setup>

import {computed, inject} from "vue";

import {subjectsFromBase64} from "@/utils/api";

const appProps = inject("appProps");

const visualizationType = computed(() => {
    return appProps.object.visualization_type;
});

// A card with side tabs is a page like that of a dataset or a measurement,
// and has their width; a card that is one plot uses the width of the window
const pageWidth = computed(() => visualizationType.value === "contact-mechanics");

const functionName = computed(() => {
    return appProps.object.name;
});

const description = computed(() => {
    return appProps.object.description;
});

const referenceUrl = computed(() => {
    return appProps.object.reference_url;
});

const subjects = computed(() => {
    return subjectsFromBase64(appProps.searchParams.get("subjects"));
});

</script>

<template>
    <div :class="{container: pageWidth}">
    <div class="row">
        <div class="col-lg-12 mb-4">
            <div class="border-start border-primary border-4 ps-3">
                <component :is="`${visualizationType}-card`"
                           :enlarged="true"
                           :functionName="functionName"
                           :description="description"
                           :reference-url="referenceUrl"
                           :subjects="subjects">
                </component>
            </div>
        </div>
    </div>
    </div>
</template>
