<script setup>
import VersionSwitch from "@/components/layout/VersionSwitch.vue";
import {keepViewsFor, opensHere} from "@/utils/keptView";

const props = defineProps({
    tabs: {
        type: Array,
        default: []
    }
});

/* A step to a neighbour with an arrow: the page it goes to takes over the
   views of this one. Not for a click that opens the link elsewhere. */
function onStep(event, href) {
    if (opensHere(event)) {
        keepViewsFor(new URL(href, window.location.href).pathname);
    }
}

function iconClass(tab) {
    const c = {};
    c['fa'] = true;
    c[`fa-${tab.icon}`] = true;
    return c;
}

</script>

<template>
    <ul role="tablist"
        class="nav nav-tabs lined-tabs align-items-center bg-light w-100 shadow">
        <!-- Every link has a tooltip of its own: the arrows go elsewhere than
             the name between them -->
        <li v-for="(tab, index) in tabs"
            class="nav-item d-flex">
            <div :class="{ 'nav-link': true, 'd-flex': true, 'align-items-center': true, 'active': tab.active }">
                <!-- Stepping to a neighbour keeps what is looked at: see
                     `utils/keptView.ts` -->
                <a v-if="tab.href_previous != null"
                   class="link-underline link-underline-opacity-0 px-1"
                   :href="tab.href_previous"
                   :title="tab.tooltip_previous || 'Previous'"
                   :aria-label="tab.tooltip_previous || 'Previous'"
                   @click="onStep($event, tab.href_previous)">
                    <i class="fa-solid fa-caret-left" aria-hidden="true"></i>
                </a>
                <a class="link-offset-2 link-underline link-underline-opacity-0 link-underline-opacity-75-hover"
                   :href="tab.href"
                   :title="tab.tooltip">
                    <i :class="iconClass(tab)"></i>
                    {{ tab.title }}
                </a>
                <VersionSwitch v-if="tab.version != null"
                               :version="tab.version"
                               :switchable="tab.active === true"/>
                <!-- Where the page puts a control that says, and switches, which
                     part of its object it shows: `<Teleport defer to="#breadcrumb-switch">`
                     (docs/ui-design.md, "Versions") -->
                <span v-if="tab.active === true" id="breadcrumb-switch" class="d-flex"></span>
                <a v-if="tab.href_next != null"
                   class="link-underline link-underline-opacity-0 px-1"
                   :href="tab.href_next"
                   :title="tab.tooltip_next || 'Next'"
                   :aria-label="tab.tooltip_next || 'Next'"
                   @click="onStep($event, tab.href_next)">
                    <i class="fa-solid fa-caret-right" aria-hidden="true"></i>
                </a>
            </div>
            <div v-if="index !== 0 && index !== tabs.length - 1" class="nav-pad-y">
                /
            </div>
        </li>
    </ul>
</template>

<style scoped>
.nav-pad-y {
    padding: var(--bs-nav-link-padding-y) 0;
}
</style>