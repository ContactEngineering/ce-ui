<script setup lang="ts">
/*
 * The version of a dataset, next to its name in the breadcrumb: the draft (the
 * editable original) or one of its published versions. On the dataset's own
 * page it opens a menu of all of them; on the pages below it, which belong to
 * one version, it only says which (docs/ui-design.md, "Versions").
 *
 * The versions are fetched when the menu is opened, so a page load costs
 * nothing.
 */

import axios from "axios";
import {computed, ref} from "vue";
import {BDropdown, BDropdownDivider, BDropdownItem, BDropdownText, BSpinner} from "bootstrap-vue-next";

import {describeVersions, draftHref, type DatasetVersion} from "@/utils/versions";

const props = defineProps<{
    version: {
        label: string,
        // "draft", "latest" or "older"
        state: string,
        // The version number, null for the draft
        number: number | null,
        versionsUrl: string
    },
    // Whether the menu can be opened; otherwise the version is only shown
    switchable: boolean
}>();

const _loading = ref(false);
const _failed = ref(false);
const _versions = ref<DatasetVersion[] | null>(null);
const _draftHref = ref<string | null>(null);

async function load() {
    if (_versions.value != null || _loading.value || props.version.versionsUrl === "") {
        return;
    }
    _loading.value = true;
    _failed.value = false;
    try {
        const response = await axios.get(props.version.versionsUrl);
        const publications = Array.isArray(response.data) ? response.data : response.data.results;
        _versions.value = describeVersions(publications, props.version.number);
        _draftHref.value = draftHref(publications);
    } catch {
        _failed.value = true;
    } finally {
        _loading.value = false;
    }
}

const _latest = computed(() => _versions.value?.[0]?.version ?? null);

// Grey for the draft, teal for the latest version, amber for an older one
const _variant = computed(() => ({
    draft: "outline-secondary",
    latest: "info",
    older: "warning"
}[props.version.state] ?? "outline-secondary"));

const _label = computed(() => props.version.state === "older"
    ? `${props.version.label} · not latest`
    : props.version.label);
</script>

<template>
    <BDropdown v-if="switchable"
               size="sm"
               :variant="_variant"
               class="version-switch ms-2"
               toggle-class="py-0"
               @show="load">
        <template #button-content>
            <i v-if="version.state === 'older'" class="fa-solid fa-circle-exclamation me-1" aria-hidden="true"></i>
            {{ _label }}
            <span class="visually-hidden">, choose another version</span>
        </template>
        <BDropdownItem v-if="_draftHref != null"
                       :href="_draftHref"
                       :active="version.state === 'draft'">
            Draft <span class="version-meta small ms-1">editable</span>
        </BDropdownItem>
        <BDropdownText v-if="_loading">
            <BSpinner small class="me-1"/>Loading versions…
        </BDropdownText>
        <BDropdownText v-else-if="_failed" class="text-danger">
            The versions could not be loaded.
        </BDropdownText>
        <BDropdownItem v-for="entry in _versions ?? []"
                       :key="entry.version"
                       :href="entry.href"
                       :active="entry.isCurrent">
            Version {{ entry.version }}
            <span v-if="entry.date != null" class="version-meta small ms-1">{{ entry.date }}</span>
            <span v-if="entry.version === _latest" class="badge text-bg-info ms-1">latest</span>
        </BDropdownItem>
        <BDropdownDivider/>
        <BDropdownText class="small text-body-secondary version-switch-note">
            Published versions are fixed and citable by their DOI. The draft can be edited and may differ from
            the latest version.
        </BDropdownText>
    </BDropdown>
    <span v-else
          class="badge ms-2"
          :class="{
              'text-bg-light border': version.state === 'draft',
              'text-bg-info': version.state === 'latest',
              'text-bg-warning': version.state === 'older'
          }">
        <i v-if="version.state === 'older'" class="fa-solid fa-circle-exclamation me-1" aria-hidden="true"></i>{{ _label }}
    </span>
</template>

<style scoped>
/* Secondary text, readable on the highlighted entry as well */
.version-meta {
    color: inherit;
    opacity: 0.7;
}

.version-switch-note {
    max-width: 18rem;
    white-space: normal;
}
</style>
