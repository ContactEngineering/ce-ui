<script setup lang="ts">

import axios from "axios";
import {computed, onMounted, ref} from "vue";

import {
    BButton,
    BSpinner
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import SearchUserModal from "@/components/ui/SearchUserModal.vue";
import PermissionRow from "@/components/manager/PermissionRow.vue";
import {rowForNewUser, rowFromUserPermission} from "@/utils/permissions";
import {useUnsavedChanges} from "@/composables/unsavedChanges";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";
import Toolbar from "@/components/ui/Toolbar.vue";
import LoadingIndicator from '@/components/ui/LoadingIndicator.vue';

const toast = useToast();

const props = defineProps({
    // v2 permission-set endpoint of the dataset
    permissionsUrl: String
});

const isEditing = ref(false);
const isSaving = ref(false);
useUnsavedChanges(() => isEditing.value);
const searchUser = ref(false);

/* Rows in the shape PermissionRow works on (see utils/permissions.ts).
   The current user's row is read-only; the others can be edited with full
   access. */
const _api = ref(null);  // grant/revoke routes reported by the permission set
const currentUser = ref(null);
const otherUsers = ref([]);
const savedOtherUsers = ref([]);

onMounted(loadPermissions);

function loadPermissions() {
    axios.get(props.permissionsUrl).then(response => {
        _api.value = response.data.api;
        const rows = response.data.user_permissions.map(rowFromUserPermission);
        currentUser.value = rows.find(row => row.isCurrentUser) ?? null;
        otherUsers.value = rows.filter(row => !row.isCurrentUser);
    }).catch(error => {
        toast.create({
            title: "Failed to fetch permissions",
            body: error,
            variant: 'danger'
        })?.show();
    });
}

const hasFullAccess = computed(() => {
    return currentUser.value?.permission === 'full';
});

function saveCard() {
    isEditing.value = false;
    isSaving.value = true;
    // Grant changed access levels; a row set to 'no-access' is a revocation
    const saved = new Map(savedOtherUsers.value.map(row => [row.user, row.permission]));
    const requests = [];
    for (const row of otherUsers.value) {
        if (saved.get(row.user) === row.permission) {
            continue;  // unchanged
        }
        if (row.permission === 'no-access') {
            requests.push(axios.post(_api.value.revoke_user_access, {user: row.user}));
        } else {
            requests.push(axios.post(_api.value.grant_user_access, {user: row.user, allow: row.permission}));
        }
    }
    Promise.all(requests).catch(error => {
        toast.create({
            title: "Permission update failed",
            body: error,
            variant: 'danger'
        })?.show();
    }).finally(() => {
        // Re-read the authoritative state, whether saving succeeded or not
        loadPermissions();
        isSaving.value = false;
    });
}

function addUser(user) {
    searchUser.value = false;
    otherUsers.value.push(rowForNewUser(user));
}

</script>

<template>
    <LoadingIndicator v-if="currentUser == null"/>
    <div v-if="currentUser != null">
        <Toolbar>
            <template #start>
                <HelpTooltip label="About access levels" placement="right">
                    <b>View</b> can see the data; <b>Edit</b> can also add, remove and
                    modify measurements; <b>Full</b> can additionally publish and manage
                    who has access.
                </HelpTooltip>
            </template>
            <template v-if="hasFullAccess && (isEditing || isSaving)">
                <BButton v-if="isEditing"
                         size="sm"
                         variant="outline-secondary"
                         @click="searchUser = !searchUser">
                    <i class="fa-solid fa-user-plus me-1" aria-hidden="true"></i>Add user
                </BButton>
                <BButton v-if="isEditing"
                         size="sm"
                         variant="outline-danger"
                         @click="isEditing = false; otherUsers = savedOtherUsers">
                    Discard
                </BButton>
                <BButton size="sm"
                         variant="primary"
                         :disabled="isSaving"
                         @click="saveCard">
                    <BSpinner small v-if="isSaving" class="me-1"></BSpinner>Save
                </BButton>
            </template>
            <BButton v-else-if="hasFullAccess"
                     size="sm"
                     variant="outline-primary"
                     @click="savedOtherUsers = JSON.parse(JSON.stringify(otherUsers)); isEditing = true">
                <i class="fa-solid fa-pen me-1" aria-hidden="true"></i>Edit
            </BButton>
        </Toolbar>
        <PermissionRow :user-permission="currentUser"
                       :disabled="true">
        </PermissionRow>
        <hr/>
        <div v-if="otherUsers.length === 0">
            Only you can access this digital surface twin.
        </div>
        <PermissionRow v-if="otherUsers.length > 0"
                       v-for="(userPermission, index) in otherUsers"
                       v-model:user-permission="otherUsers[index]"
                       :disabled="!isEditing">
        </PermissionRow>
    </div>
    <SearchUserModal v-model="searchUser"
                     @user-selected="addUser">
    </SearchUserModal>
</template>
