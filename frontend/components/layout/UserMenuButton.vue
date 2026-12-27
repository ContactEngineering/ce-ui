<script setup>

import {ref} from "vue";
import {BNavbarNav, BNavItem} from "bootstrap-vue-next";

import UserMenuOffcanvas from "@/components/layout/UserMenuOffcanvas.vue";

const props = defineProps({
    isAnonymous: Boolean,
    apiUrl: String,
    adminUrl: String,
    connectionsUrl: String,
    userName: String,
    name: String,
    orcid: String,
    isStaff: Boolean
});

const offcanvasVisible = ref(false);

</script>

<template>
    <BNavbarNav>
        <BNavItem @click="offcanvasVisible = true">
            <i class="fa-solid fa-circle-user fa-fw" aria-hidden="true"></i>
            <span v-if="!isAnonymous" class="ms-1">{{ name }}</span>
        </BNavItem>
    </BNavbarNav>
    <UserMenuOffcanvas
        v-model:visible="offcanvasVisible"
        :api-url="apiUrl"
        :admin-url="adminUrl"
        :connections-url="connectionsUrl"
        :name="name"
        :orcid="orcid"
        :is-staff="isStaff"
    ></UserMenuOffcanvas>
</template>