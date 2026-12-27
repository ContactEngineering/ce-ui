<script setup>
import VersionSwitch from "@/components/layout/VersionSwitch.vue";

const props = defineProps({
    tabs: {
        type: Array,
        default: []
    }
});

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
        <li v-for="(tab, index) in tabs"
            class="nav-item d-flex"
            :title="tab.tooltip">
            <div :class="{ 'nav-link': true, 'd-flex': true, 'align-items-center': true, 'active': tab.active }">
                <a v-if="tab.href_previous != null"
                   class="link-underline link-underline-opacity-0"
                   :href="tab.href_previous">
                    <i class="fa-solid fa-caret-left"></i>
                </a>
                <a class="link-offset-2 link-underline link-underline-opacity-0 link-underline-opacity-75-hover"
                   :href="tab.href">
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
                   class="link-underline link-underline-opacity-0"
                   :href="tab.href_next">
                    <i class="fa-solid fa-caret-right"></i>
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