<script setup lang="ts">

import axios from "axios";
import {computed, onBeforeUnmount, onMounted, ref, watch} from "vue";

import {
    BAlert,
    BButton,
    BFormCheckbox,
    BFormInput,
    BFormSelect,
    BInputGroup,
    BOverlay
} from "bootstrap-vue-next";

import ShowMore from "@/components/ui/ShowMore.vue";
import Toolbar from "@/components/ui/Toolbar.vue";

import TaskStateBadge from "@/components/staff/TaskStateBadge.vue";
import WorkerStatusCard from "@/components/staff/WorkerStatusCard.vue";
import SortableTh from "@/components/staff/SortableTh.vue";
import {formatDuration} from "@/utils/formatting";
import {hasSelectionWithin, interactionTracker} from "@/utils/interaction";
import {
    formatBytes,
    formatTimestamp,
    usePaginatedList
} from "@/utils/paginatedList";
import {queueFilterChoices} from "@/utils/taskQueues";

const props = defineProps({
    taskApiUrl: {type: String, default: "/staff/api/task/"},
    workerApiUrl: {type: String, default: "/staff/api/worker/"},
    summaryApiUrl: {type: String, default: "/staff/api/task/summary/"},
    // The server caches the worker inspection for a few seconds, so polling
    // this fast does not multiply broker round trips.
    refreshInterval: {type: Number, default: 5000}
});

const stateFilterChoices = [
    {text: "All states", value: ""},
    {text: "Running", value: "st"},
    {text: "Pending", value: "pe"},
    {text: "Waiting for dependencies", value: "pd"},
    {text: "Retrying", value: "re"},
    {text: "Success", value: "su"},
    {text: "Failure", value: "fa"},
    {text: "Not run", value: "no"}
];

const stateFilter = ref<string>("");
const queueFilter = ref<string>("");
const autoRefresh = ref<boolean>(true);
const workerState = ref<any>(null);
const workersLoading = ref<boolean>(false);
const summary = ref<any>(null);

const queueChoices = computed(
    () => queueFilterChoices(summary.value?.queues, queueFilter.value)
);

const {
    items, count, pageSize, isLoading, isLoadingMore, errorMessage,
    searchTerm, ordering, load, loadMore, refresh, sortBy
} = usePaginatedList(props.taskApiUrl, {
    pageSize: 25,
    // Leave the ordering unset so the server default applies: running tasks
    // first, so the table reads as a picture of the current load.
    ordering: null,
    extraParams: () => ({
        ...(stateFilter.value === "" ? {} : {state: stateFilter.value}),
        ...(queueFilter.value === "" ? {} : {queue: queueFilter.value})
    })
});

let refreshTimer: ReturnType<typeof setInterval> | null = null;
let workerRequestSequence = 0;

// The page is left alone while its user is busy with it: polling goes on once
// they have not touched it for a few seconds and have no text of it selected
const root = ref<HTMLElement | null>(null);
const interaction = interactionTracker();

function isUserBusy(): boolean {
    return interaction.isBusy() || hasSelectionWithin(root.value, document.getSelection());
}

/* `quiet` is a poll: nothing shows as loading, so that no control is disabled
   and no row covered while the user works with the page. */
function loadWorkers(force: boolean = false, quiet: boolean = false) {
    if (quiet && workersLoading.value) {
        return;  // the user asked for the workers; that answer is on its way
    }
    // Only the answer to the latest request counts, and only a request the
    // user waits for shows as loading: a poll that settles after the user
    // asked again must neither publish its answer nor end that spinner
    const requestId = ++workerRequestSequence;
    if (!quiet) {
        workersLoading.value = true;
    }
    // A poll's answer is dropped, also if it is an error, when it is not the
    // latest or the user started on the page meanwhile
    const isDropped = () => requestId !== workerRequestSequence || (quiet && isUserBusy());
    axios.get(force ? `${props.workerApiUrl}?refresh=1` : props.workerApiUrl)
        .then(response => {
            if (isDropped()) {
                return;
            }
            workerState.value = response.data;
        })
        .catch(error => {
            if (isDropped()) {
                return;
            }
            workerState.value = {
                available: false,
                reason: error.response?.data?.detail ?? String(error),
                workers: []
            };
        })
        .finally(() => {
            if (!quiet && requestId === workerRequestSequence) {
                workersLoading.value = false;
            }
        });
}

function loadSummary() {
    axios.get(props.summaryApiUrl)
        .then(response => {
            summary.value = response.data;
        })
        .catch(() => {
            summary.value = null;
        });
}

function refreshAll(force: boolean = false, quiet: boolean = false) {
    loadWorkers(force, quiet);
    loadSummary();
    // The user may start on the rows while a poll is under way: its answer is
    // then dropped, and the next poll catches up
    refresh({quiet, discard: isUserBusy});
}

function startAutoRefresh() {
    stopAutoRefresh();
    refreshTimer = setInterval(() => {
        // Do not poll while the tab is in the background, nor while the user
        // is busy with the page: the rows reorder as tasks start and finish
        if (!document.hidden && !isUserBusy()) {
            refreshAll(false, true);
        }
    }, props.refreshInterval);
}

function stopAutoRefresh() {
    if (refreshTimer != null) {
        clearInterval(refreshTimer);
        refreshTimer = null;
    }
}

watch(autoRefresh, enabled => enabled ? startAutoRefresh() : stopAutoRefresh());
watch([stateFilter, queueFilter], () => load());

onMounted(() => {
    refreshAll();
    startAutoRefresh();
    // A button released outside the page is released all the same
    document.addEventListener("pointerup", interaction.release);
    document.addEventListener("pointercancel", interaction.release);
    // Scrolling by other means than the wheel (the scrollbar, the keyboard, a
    // touch), of the document or anything in it; scroll events do not bubble
    document.addEventListener("scroll", interaction.touch, {capture: true, passive: true});
    // A button released in another window sends no pointer event here
    window.addEventListener("blur", interaction.release);
});

onBeforeUnmount(() => {
    stopAutoRefresh();
    document.removeEventListener("pointerup", interaction.release);
    document.removeEventListener("pointercancel", interaction.release);
    document.removeEventListener("scroll", interaction.touch, {capture: true});
    window.removeEventListener("blur", interaction.release);
});

/** Drop any explicit column sort and fall back to the server's ordering. */
function resetOrdering() {
    ordering.value = null;
    load();
}

/**
 * Label for the user who created a task.
 *
 * `name` is not guaranteed to be a usable label: it can be empty, or
 * whitespace-only for accounts with neither a name nor a first/last name (the
 * anonymous user, for instance). Those must fall back to the username rather
 * than render an empty cell, which reads as "this task has no user".
 */
function userLabel(user: any): string {
    if (user == null) {
        return "–";
    }
    return user.name?.trim() || user.username?.trim() || "–";
}

/** Link to the UI page for a task's subject, if it has one we can link to. */
function subjectHref(subject: any): string | null {
    if (subject == null || subject.id == null) {
        return null;
    }
    if (subject.type === "measurement") {
        return `/ui/topography/${subject.id}/`;
    }
    if (subject.type === "dataset") {
        return `/ui/dataset-detail/${subject.id}/`;
    }
    return null;
}

</script>

<template>
    <div ref="root"
         @pointerdown="interaction.press"
         @pointermove="interaction.touch"
         @keydown="interaction.touch"
         @input="interaction.touch"
         @wheel.passive="interaction.touch">
    <div class="d-flex align-items-center mb-3">
        <BFormCheckbox v-model="autoRefresh" switch>
            Auto-refresh
        </BFormCheckbox>
        <span v-if="autoRefresh" class="small text-body-secondary ms-3">
            Pauses while you use the page
        </span>
    </div>

    <WorkerStatusCard :is-loading="workersLoading" :state="workerState"
                      :summary="summary"
                      @refresh="refreshAll(true)"></WorkerStatusCard>

    <BAlert v-if="errorMessage != null" :model-value="true" variant="danger">
        {{ errorMessage }}
    </BAlert>

    <Toolbar>
        <template #start>
            <BInputGroup size="sm" class="toolbar-search">
                <template #prepend>
                    <span class="input-group-text"><i class="fa-solid fa-search"></i></span>
                </template>
                <BFormInput v-model="searchTerm"
                            placeholder="Search by workflow, name, user, error or task ID"
                            type="search">
                </BFormInput>
            </BInputGroup>
            <BInputGroup size="sm" prepend="State" class="w-auto">
                <BFormSelect v-model="stateFilter" :options="stateFilterChoices">
                </BFormSelect>
            </BInputGroup>
            <BInputGroup v-if="queueChoices.length > 1" size="sm" prepend="Queue"
                         class="w-auto">
                <BFormSelect v-model="queueFilter" :options="queueChoices"
                             aria-label="Queue">
                </BFormSelect>
            </BInputGroup>
            <BButton v-if="ordering != null" size="sm" variant="outline-secondary"
                     @click="resetOrdering">
                Running first
            </BButton>
        </template>
        <span class="small text-body-secondary">
            {{ count }} task{{ count === 1 ? "" : "s" }}
        </span>
    </Toolbar>

    <BOverlay :show="isLoading && !isLoadingMore">
        <div class="table-responsive">
            <table class="table table-sm table-hover align-middle">
                <thead>
                <tr>
                    <SortableTh :ordering="ordering" field="task_state" @sort="sortBy">
                        State
                    </SortableTh>
                    <SortableTh :ordering="ordering" field="label"
                                @sort="sortBy">
                        Task
                    </SortableTh>
                    <th scope="col">Subject</th>
                    <th scope="col">User</th>
                    <th scope="col">Queue</th>
                    <SortableTh :ordering="ordering" field="task_submission_time"
                                @sort="sortBy">
                        Submitted
                    </SortableTh>
                    <SortableTh :ordering="ordering" field="task_start_time"
                                @sort="sortBy">
                        Started
                    </SortableTh>
                    <th class="text-end" scope="col">Duration</th>
                    <SortableTh :ordering="ordering" field="task_memory" numeric
                                @sort="sortBy">
                        Memory
                    </SortableTh>
                </tr>
                </thead>
                <tbody>
                <!-- Keys are unique within a kind of task only -->
                <tr v-for="task in items" :key="`${task.kind}-${task.id}`"
                    :class="{'table-primary': task.is_running,
                             'table-danger': task.task_state === 'fa'}">
                    <td>
                        <TaskStateBadge :label="task.task_state_display"
                                        :state="task.task_state"></TaskStateBadge>
                    </td>
                    <td>
                        <span :class="{'font-monospace': task.workflow_name != null}"
                              class="small">
                            {{ task.label }}
                        </span>
                        <div v-if="task.name" class="small text-muted">
                            {{ task.name }}
                        </div>
                        <div v-if="task.task_error"
                             :title="task.task_error"
                             class="small text-danger text-truncate"
                             style="max-width: 22rem;">
                            {{ task.task_error }}
                        </div>
                    </td>
                    <td>
                        <a v-if="subjectHref(task.subject) != null"
                           :href="subjectHref(task.subject)">
                            {{ task.subject.name }}
                        </a>
                        <span v-else-if="task.subject != null">
                            {{ task.subject.name }}
                        </span>
                        <span v-else class="text-muted">–</span>
                        <div v-if="task.subject != null" class="small text-muted">
                            {{ task.subject.type }}
                        </div>
                    </td>
                    <td class="small">
                        {{ userLabel(task.created_by) }}
                    </td>
                    <td class="small">{{ task.queue ?? "–" }}</td>
                    <td class="small">
                        {{ formatTimestamp(task.task_submission_time) }}
                    </td>
                    <td class="small">{{ formatTimestamp(task.task_start_time) }}</td>
                    <td class="text-end small">
                        {{ formatDuration(task.duration) }}
                        <i v-if="task.is_running" class="fa-solid fa-hourglass-half ms-1"
                           title="Still running; elapsed time so far"></i>
                    </td>
                    <td class="text-end small">{{ formatBytes(task.task_memory) }}</td>
                </tr>
                <tr v-if="!isLoading && items.length === 0">
                    <td class="text-center text-muted py-4" colspan="9">
                        No tasks match this search.
                    </td>
                </tr>
                </tbody>
            </table>
        </div>

        <ShowMore :shown="items.length" :total="count" :step="pageSize"
                  :loading="isLoadingMore" @more="loadMore"/>
    </BOverlay>
    </div>
</template>
