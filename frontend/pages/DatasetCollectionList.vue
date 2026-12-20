<script setup lang="ts">
import { onMounted, ref } from "vue";
import axios from "axios";

import {BBadge} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import ShowMore from "@/components/ui/ShowMore.vue";

const toast = useToast();
const props = defineProps({
    apiUrl: {
        type: String,
        default: "/go/publication-collection",
    },
});
const collections = ref([]);
// How many collections the list starts with, and how many "Show more" adds
const STEP = 25;
const collectionsCount = ref(0);
const loading = ref(false);

function showMore() {
    if (loading.value) {
        return;
    }
    loading.value = true;
    axios
        .get(`${props.apiUrl}/?limit=${STEP}&offset=${collections.value.length}`)
        .then((result) => {
            collections.value = [...collections.value, ...result.data.results];
            collectionsCount.value = result.data.count;
        })
        .catch((err) => {
            toast.create({
                title: "Error fetching collections",
                body: "Error while fetching publication collections",
                variant: "danger",
            })?.show();
            console.error(
                "Error while fetching publication collections:\n",
                err,
            );
        })
        .finally(() => {
            loading.value = false;
        });
}

onMounted(showMore);

function openDetailView(id: number) {
    window.location.href = `/ui/dataset-collection/${id}/`;
}

function doiUrl(doiName: string): string {
    return `https://doi.org/${doiName}`;
}

function copyToClipboard(text) {
    navigator.clipboard
        .writeText(text)
        .then(() => {
            toast.create({
                title: "Copied",
                body: "DOI url was copied to your system clippboard",
                variant: "success",
            })?.show();
        })
        .catch((err) => {
            console.error("Failed to copy:", err);
        });
}
</script>

<template>
    <div class="container">
        <div
            v-for="collection in collections"
            class="border rounded mb-2 p-3 highlight-on-hover"
            @click="openDetailView(collection.id)"
        >
            <div class="d-flex align-items-center">
                <h3>{{ collection.title }}</h3>
                <BBadge
                    v-if="collection.doi_name"
                    class="ms-auto highlight-on-hover"
                    @click.stop="copyToClipboard(doiUrl(collection.doi_name))"
                >
                    {{ doiUrl(collection.doi_name) }}
                </BBadge>
            </div>
            <p v-if="collection.description != ''">
                {{ collection.description }}
            </p>
            <span>
                This collection was published by
                {{ collection.publisher.name }}.</span
            ><br />
            <span>
                It contains {{ collection.publications.length }} datasets.</span
            >
        </div>
        <ShowMore :shown="collections.length" :total="collectionsCount" :step="STEP"
                  :loading="loading" @more="showMore"/>
    </div>
</template>

<style scoped>
.highlight-on-hover {
    border: 1px solid rgba(0, 0, 0, 0);
    transition: background-color 0.3s;
}

.highlight-on-hover:hover {
    border: 1px solid #000000;
    background: var(--bs-secondary-bg-subtle);
    cursor: pointer;
}
</style>
