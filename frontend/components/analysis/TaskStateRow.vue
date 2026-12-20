<script setup lang="ts">

/* One task of the task list (TaskStatesModal), on one line: its state, its
   subject, when it started, how long it ran and how much memory it took. A
   failed task adds its error message underneath. The list fetches everything
   this row shows and runs the renewal; the row only lays it out. */

import {computed, ref} from "vue";

import {BButton, BProgress, BTooltip} from "bootstrap-vue-next";

import {formatDateTime, formatDuration, prettyBytes} from "@/utils/formatting";
import {SIGN_IN_TO_RENEW} from "@/utils/renew";
import {formatKwargs, TASK_GROUPS, taskGroup} from "@/utils/tasks";

const props = defineProps<{
    analysis: any,
    // The subject's name, or null while it is being fetched
    subjectName: string | null,
    // The parameters this task does not share with the others of the list
    ownKwargs: Record<string, any>,
    // Why the task failed, if it did and the reason is known
    error: string | null,
    renewing: boolean,
    anonymous: boolean
}>();

const emit = defineEmits<{renew: []}>();

const _group = computed(() => TASK_GROUPS.find(g => g.group === taskGroup(props.analysis.task_state))!);

const _ownKwargsText = computed(() => formatKwargs(props.ownKwargs));

// The line is cut to the width of the list, the parameters with the name:
// the tooltip has both in full
const _subjectTitle = computed(() => [props.subjectName, _ownKwargsText.value]
    .filter(text => text != null && text !== "").join("\n") || undefined);

const _createdAt = computed(() => formatDateTime(props.analysis.created_at || props.analysis.creation_time));
const _startedAt = computed(() => formatDateTime(props.analysis.task_start_time));

const _progress = computed(() => {
    const value = props.analysis.task_progress;
    return typeof value === "number" && isFinite(value) ? Math.round(value) : 0;
});

const _busy = computed(() => props.renewing || ["pe", "st", "re"].includes(props.analysis.task_state));

const _renewTitle = computed(() => props.anonymous
    ? SIGN_IN_TO_RENEW
    : _busy.value ? "This task is already queued or running" : "Discard the result and run this analysis again");

// A long error message is cut to one line until it is clicked
const _errorExpanded = ref(false);

</script>

<template>
    <tr>
        <td class="task-state" :title="_group.label">
            <i :class="['fa-solid', _group.icon, `text-${_group.variant}`, {'fa-spin': _group.group === 'running'}]"
               aria-hidden="true"></i>
            <span class="visually-hidden">{{ _group.label }}</span>
        </td>
        <td class="task-subject">
            <!-- The tooltip has the line in full, on hover and on focus, so
                 that what is cut off can be read from the keyboard too -->
            <BTooltip v-if="_subjectTitle != null"
                      hover
                      focus
                      lazy
                      unmount-lazy
                      placement="top"
                      teleport-to="body">
                <template #target>
                    <div class="text-truncate" tabindex="0">
                        <span v-if="subjectName != null">{{ subjectName }}</span>
                        <span v-else class="text-body-secondary">Loading&hellip;</span>
                        <span v-if="_ownKwargsText !== ''" class="text-body-secondary ms-2">{{ _ownKwargsText }}</span>
                    </div>
                </template>
                <span class="task-tooltip">{{ _subjectTitle }}</span>
            </BTooltip>
            <div v-else class="text-truncate text-body-secondary">Loading&hellip;</div>
            <div v-if="analysis.task_state === 'fa'"
                 :class="['task-error', 'text-danger', {'text-truncate': !_errorExpanded}]"
                 role="button"
                 tabindex="0"
                 :aria-expanded="_errorExpanded"
                 :title="_errorExpanded ? 'Show less' : 'Show the whole message'"
                 @click="_errorExpanded = !_errorExpanded"
                 @keydown.enter.prevent="_errorExpanded = !_errorExpanded"
                 @keydown.space.prevent="_errorExpanded = !_errorExpanded">
                {{ error ?? "Failed; the reason is being retrieved." }}
            </div>
        </td>
        <td class="text-nowrap">
            <!-- When the task was created is shown on hover and on focus, so
                 that it can be reached from the keyboard too; screen readers
                 read it with the start time -->
            <BTooltip v-if="_createdAt != null"
                      hover
                      focus
                      lazy
                      unmount-lazy
                      placement="top"
                      teleport-to="body">
                <template #target>
                    <span class="task-time" tabindex="0">
                        <template v-if="_startedAt != null">{{ _startedAt }}</template>
                        <span v-else-if="analysis.task_state === 'pe'" class="text-body-secondary">waiting</span>
                        <span v-else class="text-body-secondary">&mdash;</span>
                        <span class="visually-hidden">, created {{ _createdAt }}</span>
                    </span>
                </template>
                Created {{ _createdAt }}
            </BTooltip>
            <template v-else>
                <span v-if="_startedAt != null">{{ _startedAt }}</span>
                <span v-else-if="analysis.task_state === 'pe'" class="text-body-secondary">waiting</span>
                <span v-else class="text-body-secondary">&mdash;</span>
            </template>
        </td>
        <td class="text-nowrap">
            <BProgress v-if="_group.group === 'running'"
                       class="task-progress"
                       :value="_progress"
                       :max="100"
                       :label="`${_progress}%`"
                       striped
                       animated/>
            <template v-else>{{ formatDuration(analysis.task_duration) }}</template>
        </td>
        <td class="text-nowrap">
            {{ analysis.task_memory == null ? "—" : prettyBytes(analysis.task_memory) }}
        </td>
        <td class="text-end">
            <BButton variant="link"
                     size="sm"
                     class="py-0"
                     :disabled="anonymous || _busy"
                     :title="_renewTitle"
                     :aria-label="`Run the analysis of ${subjectName ?? 'this subject'} again`"
                     @click="emit('renew')">
                <i class="fa-solid fa-rotate-right" aria-hidden="true"></i>
            </BButton>
        </td>
    </tr>
</template>

<style scoped>
.task-state {
    width: 1.5rem;
}

/* Takes the width the other columns leave, and cuts its text to it */
.task-subject {
    width: 100%;
    max-width: 0;
}

.task-error {
    white-space: pre-wrap;
    cursor: pointer;
}

.task-error.text-truncate {
    white-space: nowrap;
}

.task-tooltip {
    white-space: pre-line;
}

.task-time {
    cursor: help;
}

.task-progress {
    width: 6rem;
}
</style>
