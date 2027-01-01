<script setup lang="ts">
/*
 * Choose which elements of a category a plot shows: which measurements, which
 * data series. It has to work for a handful of elements as well as for the
 * measurements of a digital surface twin with a hundred of them.
 *
 * Elements are listed under the parent they belong to (a surface with its
 * measurements), can be searched by name, and are shown or hidden one by one,
 * per parent, or all at once. Changes apply to the plot immediately, so the
 * effect is visible behind the dialog.
 */

import {computed, ref, watch} from "vue";
import {BButton, BFormCheckbox, BFormInput, BInputGroup, BModal} from "bootstrap-vue-next";

import {dashArray, filterCategoryGroups, groupCategoryElements} from "@/utils/plot";

const visible = defineModel("visible", {type: Boolean, default: false});

const props = defineProps({
    // Title of the category, e.g. "Averages / Measurements"
    title: {type: String, default: "Selection"},
    // The elements of the category, each with `title`, `selected`, `hasParent` and optionally `color` and `dash`
    elements: {type: Array, default: () => []}
});

const emit = defineEmits<{
    // Show (true) or hide (false) the given elements
    select: [elements: any[], selected: boolean]
}>();

const _search = ref("");

// Start every visit with the full list
watch(visible, isVisible => {
    if (isVisible) {
        _search.value = "";
    }
});

const _groups = computed(() => filterCategoryGroups(groupCategoryElements(props.elements as any[]), _search.value));

/* Everything in a group: the parent, if it has one, and its children */
function members(group): any[] {
    return group.parent == null ? group.children : [group.parent, ...group.children];
}

const _listed = computed(() => _groups.value.flatMap(members));
const _nbSelected = computed(() => props.elements.filter((element: any) => element.selected).length);

function nbSelected(elements: any[]): number {
    return elements.filter(element => element.selected).length;
}
</script>

<template>
    <BModal v-model="visible"
            :title="title"
            ok-only
            ok-title="Close"
            ok-variant="secondary"
            scrollable
            :size="elements.length > 12 ? 'xl' : 'lg'">
        <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
            <BInputGroup class="flex-grow-1 w-auto" size="sm">
                <template #prepend>
                    <span class="input-group-text"><i class="fa-solid fa-magnifying-glass"></i></span>
                </template>
                <BFormInput v-model="_search" autofocus placeholder="Search by name" type="search"/>
            </BInputGroup>
            <BButton size="sm" variant="outline-secondary" :disabled="_listed.length === 0"
                     @click="emit('select', _listed, true)">
                Show {{ _search.trim() === "" ? "all" : "these" }}
            </BButton>
            <BButton size="sm" variant="outline-secondary" :disabled="_listed.length === 0"
                     @click="emit('select', _listed, false)">
                Hide {{ _search.trim() === "" ? "all" : "these" }}
            </BButton>
            <span class="small text-secondary ms-auto">{{ _nbSelected }} of {{ elements.length }} shown</span>
        </div>

        <p v-if="_groups.length === 0" class="text-secondary mb-0">
            Nothing matches “{{ _search.trim() }}”.
        </p>

        <div v-for="(group, groupIndex) in _groups" :key="groupIndex"
             :class="{'border rounded mb-3': group.parent != null}">
            <!-- The parent, which is a curve of its own (the average), with shortcuts for its children -->
            <div v-if="group.parent != null"
                 class="d-flex flex-wrap align-items-center gap-2 px-3 py-2 bg-body-tertiary rounded-top"
                 :class="{'border-bottom': group.children.length > 0}">
                <BFormCheckbox class="selection-entry fw-semibold"
                               :model-value="group.parent.selected"
                               @update:model-value="value => emit('select', [group.parent], !!value)">
                    <span v-if="group.parent.color != null" class="dot-indicator me-1"
                          :style="{backgroundColor: group.parent.color}"></span>
                    {{ group.parent.title }}
                </BFormCheckbox>
                <template v-if="group.children.length > 0">
                    <span class="small text-secondary ms-auto">
                        {{ nbSelected(group.children) }} of {{ group.children.length }} shown
                    </span>
                    <BButton size="sm" variant="link" class="p-0" @click="emit('select', group.children, true)">
                        Show all
                    </BButton>
                    <BButton size="sm" variant="link" class="p-0" @click="emit('select', group.children, false)">
                        Hide all
                    </BButton>
                </template>
            </div>
            <div v-if="group.children.length > 0" class="selection-grid" :class="{'px-3 py-2': group.parent != null}">
                <BFormCheckbox v-for="(child, childIndex) in group.children" :key="childIndex"
                               class="selection-entry"
                               :model-value="child.selected"
                               :title="child.title"
                               @update:model-value="value => emit('select', [child], !!value)">
                    <span v-if="child.color != null" class="dot-indicator me-1"
                          :style="{backgroundColor: child.color}"></span>
                    <svg v-if="child.dash != null" class="dash-indicator me-1" viewBox="0 0 24 8" aria-hidden="true">
                        <line x1="0" y1="4" x2="24" y2="4" stroke="currentColor"
                              stroke-width="2" :stroke-dasharray="dashArray(child.dash)"/>
                    </svg>
                    {{ child.title }}
                </BFormCheckbox>
            </div>
        </div>
    </BModal>
</template>

<style scoped>
/* As many columns as fit; names of measurements are long, so each gets room */
.selection-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
    column-gap: 1.5rem;
    row-gap: 0.15rem;
}

.selection-entry {
    min-width: 0;
    margin-bottom: 0;
}

.selection-entry :deep(.form-check-label) {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.dot-indicator {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 50%;
}

.dash-indicator {
    width: 24px;
    height: 8px;
}
</style>
