<script lang="ts">
import axios from "axios";

/* The descriptions of workflows and subjects are fetched through a cache that
   all task lists share (module scope, not per instance): every task of a card
   names the same workflow, and the cards of a page name the same subjects. */
const _sharedInfoCache = new Map<string, Promise<any>>();

function cachedGet(url: string): Promise<any> {
    if (!_sharedInfoCache.has(url)) {
        _sharedInfoCache.set(url, axios.get(url).then(response => response.data).catch(error => {
            // Do not cache failures
            _sharedInfoCache.delete(url);
            throw error;
        }));
    }
    return _sharedInfoCache.get(url)!;
}

// Requests in flight at once while the list fetches names and error messages
const FETCH_CONCURRENCY = 6;
// Renewals in flight at once when all failed tasks are renewed
const RENEW_CONCURRENCY = 4;
// Above this many tasks, the list can be searched by subject
const SEARCH_THRESHOLD = 10;
</script>

<script setup lang="ts">

/* The tasks of an analysis card, one line each. What all of them share - the
   workflow and its parameters - is named once at the top, next to the number
   of tasks in each state. Failed tasks come first, then running and waiting
   ones; the list can be filtered by state, searched by subject and sorted by
   any column. The task states are polled by TasksButton, which owns the
   list; this modal fetches the names and error messages it shows, and renews
   tasks, one or all failed ones at once. */

import {computed, inject, onBeforeUnmount, reactive, ref, watch} from "vue";

import {BButton, BModal} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import {renewErrorMessage, SIGN_IN_TO_RENEW} from "@/utils/renew";
import {
    countTaskGroups,
    filterTasks,
    formatKwargs,
    mapWithConcurrency,
    ownKwargs,
    sharedKwargs,
    sortTasks,
    subjectUrl,
    TASK_GROUPS,
    type TaskGroup,
    TaskQueue,
    type TaskSortKey
} from "@/utils/tasks";

import TaskStateRow from "@/components/analysis/TaskStateRow.vue";

const toast = useToast();

// Visibility of the modal
const visible = defineModel<boolean>('visible', {required: true});

// List of analyses
const analyses = defineModel<any[]>('analyses', {required: true});

// Only signed-in users may renew an analysis (the API answers 403 otherwise)
const appProps = inject("appProps", {}) as { userIsAnonymous?: boolean };
const _isAnonymous = computed<boolean>(() => appProps?.userIsAnonymous === true);

/* Names and error messages, fetched while the modal is open */

const _functionNames = reactive(new Map<string, string>());
const _subjectNames = reactive(new Map<string, string>());
// Why a task failed, by analysis id
const _errors = reactive(new Map<number, string>());
// What was asked for already, so that a poll does not ask again
const _requested = new Set<string>();
// All fetches of this list share one limit, also those a poll adds later
const _fetchQueue = new TaskQueue(FETCH_CONCURRENCY);
// The current lookup of why a task failed, by analysis id: a renewal moves it
// on, so that a lookup for the failure before the renewal, still under way or
// queued, cannot report its message for a failure after it
const _errorLookups = new Map<number, number>();

function nextErrorLookup(id: number): number {
    const lookup = (_errorLookups.get(id) ?? 0) + 1;
    _errorLookups.set(id, lookup);
    return lookup;
}

function failureReason(analysis: any): Promise<string | null> {
    if (analysis.task_error) {
        // The workflow raised an exception
        return Promise.resolve(analysis.task_error);
    }
    // The workflow finished and reported the failure in its result.json
    return axios.get(analysis.folder).then(response => {
        const url = response.data["result.json"]?.url;
        return url == null ? null : axios.get(url).then(response => response.data?.message ?? null);
    });
}

function showRequestFailed(error: any) {
    toast.create({title: "Request failed", body: String(error), variant: 'danger'})?.show();
}

function fetchInfo() {
    const fetch = (key: string, task: () => Promise<void>) => {
        _requested.add(key);
        _fetchQueue.add(key, task);
    };
    for (const analysis of analyses.value ?? []) {
        if (analysis == null) {
            continue;
        }
        const functionUrl = analysis.function;
        if (functionUrl != null && !_requested.has(functionUrl)) {
            fetch(functionUrl, () => cachedGet(functionUrl).then(data => {
                _functionNames.set(functionUrl, data.display_name);
            }).catch(error => {
                _requested.delete(functionUrl);
                showRequestFailed(error);
            }));
        }
        const url = subjectUrl(analysis);
        if (url != null && !_requested.has(url)) {
            fetch(url, () => cachedGet(url).then(data => {
                _subjectNames.set(url, data.name);
            }).catch(error => {
                _requested.delete(url);
                showRequestFailed(error);
            }));
        }
        const errorKey = `error:${analysis.id}`;
        if (analysis.task_state === 'fa' && !_errors.has(analysis.id) && !_requested.has(errorKey)) {
            const id = analysis.id;
            const lookup = nextErrorLookup(id);
            const current = () => _errorLookups.get(id) === lookup;
            fetch(errorKey, () => failureReason(analysis).then(message => {
                if (current()) {
                    _errors.set(id, message ?? "The task did not report why it failed.");
                }
            }).catch(error => {
                if (current()) {
                    _requested.delete(errorKey);
                    showRequestFailed(error);
                }
            }));
        }
    }
}

watch([visible, analyses], () => {
    if (visible.value) {
        fetchInfo();
    } else {
        // A list that was only glanced at must not go on to fetch everything:
        // what has not started is dropped, and asked for again when the list
        // is opened again
        for (const key of _fetchQueue.clear()) {
            _requested.delete(key);
        }
    }
}, {immediate: true, deep: true});

// A list that is gone (its card deselected, or the page left) fetches nothing
// more; the requests under way finish
onBeforeUnmount(() => {
    _fetchQueue.clear();
});

/* What all tasks share */

const _functionName = computed(() => [..._functionNames.values()].join(", "));
const _sharedKwargs = computed(() => sharedKwargs(analyses.value));
const _sharedKwargsText = computed(() => formatKwargs(_sharedKwargs.value));

/* The number of tasks per state, as a bar and as filters */

const _counts = computed(() => countTaskGroups(analyses.value));
const _groups = computed(() => TASK_GROUPS.filter(({group}) => _counts.value[group] > 0));
const _summary = computed(() => _groups.value
    .map(({group, label}) => `${_counts.value[group]} ${label.toLowerCase()}`).join(", "));

// The states shown; all if none is selected
const _filter = ref(new Set<TaskGroup>());

function toggleFilter(group: TaskGroup) {
    const filter = new Set(_filter.value);
    if (!filter.delete(group)) {
        filter.add(group);
    }
    _filter.value = filter;
}

// A selected state whose last task is gone (e.g. renewed) would leave an
// empty list behind a filter that is no longer offered
watch(_counts, counts => {
    const filter = new Set([..._filter.value].filter(group => counts[group] > 0));
    if (filter.size !== _filter.value.size) {
        _filter.value = filter;
    }
});

const _search = ref("");

// The search is offered only for long lists; when the list gets shorter (e.g.
// tasks were renewed and dropped out), the field goes, and so must its text,
// or it would go on hiding tasks with nothing on screen to say so
const _searchShown = computed(() => (analyses.value ?? []).length > SEARCH_THRESHOLD);
watch(_searchShown, shown => {
    if (!shown) {
        _search.value = "";
    }
});

/* The list */

const _sortKey = ref<TaskSortKey>("state");
const _ascending = ref(true);

const COLUMNS: {key: TaskSortKey, label: string}[] = [
    {key: "subject", label: "Subject"},
    {key: "started", label: "Started"},
    {key: "duration", label: "Duration"},
    {key: "memory", label: "Memory"}
];

function sortBy(key: TaskSortKey) {
    if (_sortKey.value === key) {
        _ascending.value = !_ascending.value;
    } else {
        _sortKey.value = key;
        _ascending.value = true;
    }
}

function ariaSort(key: TaskSortKey): "ascending" | "descending" | "none" {
    return _sortKey.value !== key ? "none" : _ascending.value ? "ascending" : "descending";
}

function sortIcon(key: TaskSortKey): string {
    return _sortKey.value !== key ? "fa-sort" : _ascending.value ? "fa-sort-up" : "fa-sort-down";
}

const _items = computed(() => (analyses.value ?? [])
    .filter(analysis => analysis != null)
    .map(analysis => {
        const url = subjectUrl(analysis);
        return {analysis, subjectName: url == null ? null : _subjectNames.get(url) ?? null};
    }));

const _shownItems = computed(() => sortTasks(
    filterTasks(_items.value, _filter.value, _searchShown.value ? _search.value : ""),
    _sortKey.value, _ascending.value));

/* Renewal */

// Analyses with a renewal request outstanding, by id: their renew stays
// disabled whatever the poller reports meanwhile, so that only one request is
// ever in flight; the counter drops the callbacks of a request that is not
// the latest
const _renewing = reactive(new Set<number>());
const _renewAttempts = new Map<number, number>();

function replaceAnalysis(id: number, update: (analysis: any) => any) {
    // Looked up again, as the poll replaces the list while a request is out
    const index = analyses.value.findIndex(analysis => analysis?.id === id);
    if (index >= 0) {
        analyses.value[index] = update(analyses.value[index]);
    }
}

/* Renew one analysis. Resolves with the error if the request failed, and
   with null otherwise. */
async function renew(analysis: any): Promise<any> {
    const id = analysis.id;
    const attempt = (_renewAttempts.get(id) ?? 0) + 1;
    _renewAttempts.set(id, attempt);
    // Show the task as pending right away, but remember what it was: if the
    // request fails, the row must not keep claiming that it is queued
    const previousState = analysis.task_state;
    const previousError = _errors.get(id);
    _renewing.add(id);
    _errors.delete(id);
    _requested.delete(`error:${id}`);
    nextErrorLookup(id);
    replaceAnalysis(id, a => ({...a, task_state: 'pe'}));  // The poller in TasksButton picks this up
    try {
        // A PUT request triggers renewal of the analysis
        const response = await axios.put(analysis.url);
        if (_renewAttempts.get(id) === attempt) {
            // A poll may have brought the old failure back while the request
            // was out, and with it a lookup of its message: drop both, so
            // that a failure of the renewed task gets its own message
            _errors.delete(id);
            _requested.delete(`error:${id}`);
            nextErrorLookup(id);
            replaceAnalysis(id, () => response.data);
        }
        return null;
    } catch (error) {
        if (_renewAttempts.get(id) === attempt) {
            replaceAnalysis(id, a => ({...a, task_state: previousState}));
            if (previousError != null) {
                _errors.set(id, previousError);
                _requested.add(`error:${id}`);
            }
        }
        return error;
    } finally {
        if (_renewAttempts.get(id) === attempt) {
            _renewing.delete(id);
        }
    }
}

async function renewOne(analysis: any) {
    const error = await renew(analysis);
    if (error != null) {
        toast.create({
            title: "Could not run the analysis again",
            body: renewErrorMessage(error),
            variant: 'danger'
        })?.show();
    }
}

const _failed = computed(() => (analyses.value ?? [])
    .filter(analysis => analysis?.task_state === 'fa' && !_renewing.has(analysis.id)));

// A bulk renewal is in progress; the button stays disabled until it settles
const _renewingFailed = ref(false);

async function renewFailed() {
    if (_renewingFailed.value) {
        return;
    }
    const failed = _failed.value;
    // Reserved right away, not when their request starts, so that neither
    // their own renew nor another bulk run can renew them a second time
    for (const analysis of failed) {
        _renewing.add(analysis.id);
    }
    _renewingFailed.value = true;
    let results;
    try {
        results = await mapWithConcurrency(failed, RENEW_CONCURRENCY, renew);
    } finally {
        _renewingFailed.value = false;
    }
    const errors = results.map(r => r.status === "fulfilled" ? r.value : r.reason).filter(e => e != null);
    if (errors.length > 0) {
        toast.create({
            title: errors.length === failed.length
                ? "Could not run the failed analyses again"
                : `Could not run ${errors.length} of ${failed.length} analyses again`,
            body: renewErrorMessage(errors[0]),
            variant: 'danger'
        })?.show();
    }
}

</script>

<template>
    <BModal v-model="visible"
            size="xl"
            title="Tasks"
            :ok-only="true"
            ok-title="Close">
        <div v-if="analyses.length === 0" class="alert alert-secondary mb-0">
            <i class="fa-solid fa-circle-info me-2"></i>No analysis was triggered for this function and these subjects.
        </div>
        <template v-else>
            <div class="mb-2">
                <b>{{ _functionName || "Retrieving the function…" }}</b>
                <span v-if="_sharedKwargsText !== ''" class="text-body-secondary ms-2">{{ _sharedKwargsText }}</span>
            </div>
            <div class="progress-stacked task-summary-bar mb-2" role="img" :aria-label="_summary">
                <div v-for="g in _groups"
                     :key="g.group"
                     class="progress"
                     :style="{width: `${100 * _counts[g.group] / analyses.length}%`}">
                    <div :class="['progress-bar', `bg-${g.variant}`]"></div>
                </div>
            </div>
            <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                <BButton v-for="g in _groups"
                         :key="g.group"
                         size="sm"
                         :variant="_filter.has(g.group) ? g.variant : `outline-${g.variant}`"
                         :pressed="_filter.has(g.group)"
                         :title="_filter.has(g.group) ? 'Show all states again' : `Show only ${g.label.toLowerCase()} tasks`"
                         @click="toggleFilter(g.group)">
                    <i :class="['fa-solid', g.icon, 'me-1']" aria-hidden="true"></i>{{ g.label }}
                    <span class="badge text-bg-light ms-1">{{ _counts[g.group] }}</span>
                </BButton>
                <input v-if="_searchShown"
                       v-model="_search"
                       type="search"
                       class="form-control form-control-sm task-search"
                       placeholder="Search subjects"
                       aria-label="Search subjects">
                <BButton v-if="_failed.length > 0"
                         class="ms-auto"
                         size="sm"
                         variant="outline-primary"
                         :disabled="_isAnonymous || _renewingFailed"
                         :title="_isAnonymous ? SIGN_IN_TO_RENEW : 'Run every failed analysis again'"
                         @click="renewFailed">
                    <i class="fa-solid fa-rotate-right me-1" aria-hidden="true"></i>Renew failed ({{ _failed.length }})
                </BButton>
            </div>
            <div class="task-list">
                <table class="table table-sm table-hover align-middle small mb-0">
                    <thead>
                    <tr>
                        <th scope="col" :aria-sort="ariaSort('state')">
                            <button type="button" class="btn btn-link btn-sm p-0 text-reset text-decoration-none"
                                    title="Sort by state" @click="sortBy('state')">
                                <i :class="['fa-solid', sortIcon('state')]" aria-hidden="true"></i>
                                <span class="visually-hidden">State</span>
                            </button>
                        </th>
                        <th v-for="column in COLUMNS" :key="column.key" scope="col" :aria-sort="ariaSort(column.key)">
                            <button type="button"
                                    class="btn btn-link btn-sm p-0 text-reset text-decoration-none fw-semibold text-nowrap"
                                    @click="sortBy(column.key)">
                                {{ column.label }}
                                <i :class="['fa-solid', sortIcon(column.key), 'ms-1', {'text-body-tertiary': _sortKey !== column.key}]"
                                   aria-hidden="true"></i>
                            </button>
                        </th>
                        <th scope="col"><span class="visually-hidden">Actions</span></th>
                    </tr>
                    </thead>
                    <tbody>
                    <TaskStateRow v-for="item in _shownItems"
                                  :key="item.analysis.id"
                                  :analysis="item.analysis"
                                  :subject-name="item.subjectName"
                                  :own-kwargs="ownKwargs(item.analysis.kwargs, _sharedKwargs)"
                                  :error="_errors.get(item.analysis.id) ?? null"
                                  :renewing="_renewing.has(item.analysis.id)"
                                  :anonymous="_isAnonymous"
                                  @renew="renewOne(item.analysis)">
                    </TaskStateRow>
                    </tbody>
                </table>
                <div v-if="_shownItems.length === 0" class="text-body-secondary text-center p-3">
                    No task matches.
                </div>
            </div>
            <!-- A disabled button cannot be focused, so its title alone would
                 hide the reason from keyboard users -->
            <div v-if="_isAnonymous" class="form-text">{{ SIGN_IN_TO_RENEW }}</div>
        </template>
    </BModal>
</template>

<style scoped>
.task-summary-bar {
    height: 0.5rem;
}

.task-search {
    width: 14rem;
}

/* The list scrolls under its header, so that the summary and the filters stay
   in view */
.task-list {
    max-height: 60vh;
    overflow-y: auto;
}

.task-list thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background-color: var(--bs-body-bg);
}
</style>
