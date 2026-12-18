import {durationSeconds} from "@/utils/formatting";

export function countTaskStates(analyses: any[], states: string[]): number {
    if (analyses == null) {
        return 0;
    }
    let count = 0;
    for (const analysis of analyses) {
        if (states.includes(analysis.task_state)) {
            count += 1;
        }
    }
    return count;
}

/* The task list of an analysis card (TaskStatesModal): the tasks are grouped by
   what they need from the user, counted, filtered and sorted here, so that the
   modal itself only lays them out. */

export type TaskGroup = "failed" | "running" | "waiting" | "done" | "notrun";

/* Listed in this order, which is also the default sort order of the list:
   what needs attention comes first. */
export const TASK_GROUPS: {group: TaskGroup, label: string, icon: string, variant: string}[] = [
    {group: "failed", label: "Failed", icon: "fa-circle-xmark", variant: "danger"},
    {group: "running", label: "Running", icon: "fa-spinner", variant: "primary"},
    {group: "waiting", label: "Waiting", icon: "fa-clock", variant: "info"},
    {group: "done", label: "Done", icon: "fa-circle-check", variant: "success"},
    {group: "notrun", label: "Not run", icon: "fa-circle-minus", variant: "secondary"}
];

const GROUP_RANK = new Map(TASK_GROUPS.map(({group}, rank) => [group, rank]));

/* The group of a task state. A retry is running again; an unknown state is
   counted as not run. */
export function taskGroup(state: string | null | undefined): TaskGroup {
    switch (state) {
        case "fa":
            return "failed";
        case "st":
        case "re":
            return "running";
        case "pe":
            return "waiting";
        case "su":
            return "done";
        default:
            return "notrun";
    }
}

/* The number of tasks in every group, zero for an empty one. */
export function countTaskGroups(analyses: any[] | null | undefined): Record<TaskGroup, number> {
    const counts = Object.fromEntries(
        TASK_GROUPS.map(({group}) => [group, 0])) as Record<TaskGroup, number>;
    for (const analysis of analyses ?? []) {
        counts[taskGroup(analysis?.task_state)] += 1;
    }
    return counts;
}

/* Parameters are compared by value; JSON with sorted keys makes two objects
   with the same entries in a different order equal. */
function canonical(value: any): string {
    if (Array.isArray(value)) {
        return `[${value.map(canonical).join(",")}]`;
    }
    if (value != null && typeof value === "object") {
        return `{${Object.keys(value).sort()
            .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value) ?? "undefined";
}

/* The parameters all tasks share, i.e. the entries with the same value in the
   `kwargs` of every task, so that the list can name them once. */
export function sharedKwargs(analyses: any[] | null | undefined): Record<string, any> {
    const list = (analyses ?? []).map(a => a?.kwargs ?? {});
    if (list.length === 0) {
        return {};
    }
    const shared: Record<string, any> = {};
    for (const [key, value] of Object.entries(list[0])) {
        const reference = canonical(value);
        if (list.every(kwargs => key in kwargs && canonical(kwargs[key]) === reference)) {
            shared[key] = value;
        }
    }
    return shared;
}

/* The parameters of a task that are not among the shared ones. */
export function ownKwargs(kwargs: Record<string, any> | null | undefined,
                          shared: Record<string, any>): Record<string, any> {
    return Object.fromEntries(Object.entries(kwargs ?? {}).filter(([key]) => !(key in shared)));
}

/* Parameters as "name: value, name: value", or "" if there are none. */
export function formatKwargs(kwargs: Record<string, any> | null | undefined): string {
    return Object.entries(kwargs ?? {})
        .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
        .join(", ");
}

export type TaskSortKey = "state" | "subject" | "started" | "duration" | "memory";

export interface TaskListItem {
    analysis: any;
    // The subject's name, or null while it is being fetched
    subjectName: string | null;
}

function startedAt(analysis: any): number | null {
    const value = analysis?.task_start_time;
    const time = value == null ? NaN : new Date(value).getTime();
    return isNaN(time) ? null : time;
}

function numberOrNull(value: any): number | null {
    return typeof value === "number" && isFinite(value) ? value : null;
}

const byName = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});

function compareNames(a: TaskListItem, b: TaskListItem): number {
    // Names that are not known yet go last, in any direction
    if (a.subjectName == null || b.subjectName == null) {
        return (a.subjectName == null ? 1 : 0) - (b.subjectName == null ? 1 : 0);
    }
    return byName.compare(a.subjectName, b.subjectName);
}

/* Compare two values that may be missing; missing ones go last. */
function compareMissingLast(a: number | null, b: number | null, direction: number): number {
    if (a == null || b == null) {
        return (a == null ? 1 : 0) - (b == null ? 1 : 0);
    }
    return direction * (a - b);
}

/* The tasks in the order the list shows them. By state, what needs attention
   comes first; ties, and the tasks of any other key that are equal, follow
   the subject's name, so that the order does not jump as the poll updates
   the tasks. */
export function sortTasks(items: TaskListItem[], key: TaskSortKey, ascending: boolean = true): TaskListItem[] {
    const direction = ascending ? 1 : -1;
    const primary = (a: TaskListItem, b: TaskListItem): number => {
        switch (key) {
            case "state":
                return direction * (GROUP_RANK.get(taskGroup(a.analysis?.task_state))!
                    - GROUP_RANK.get(taskGroup(b.analysis?.task_state))!);
            case "subject": {
                const order = compareNames(a, b);
                return a.subjectName == null || b.subjectName == null ? order : direction * order;
            }
            case "started":
                return compareMissingLast(startedAt(a.analysis), startedAt(b.analysis), direction);
            case "duration":
                return compareMissingLast(durationSeconds(a.analysis?.task_duration),
                    durationSeconds(b.analysis?.task_duration), direction);
            case "memory":
                return compareMissingLast(numberOrNull(a.analysis?.task_memory),
                    numberOrNull(b.analysis?.task_memory), direction);
        }
    };
    return [...items].sort((a, b) => primary(a, b) || compareNames(a, b)
        || (a.analysis?.id ?? 0) - (b.analysis?.id ?? 0));
}

/* The tasks in the given groups (all if none is given) whose subject's name
   contains the search text, ignoring case. */
export function filterTasks(items: TaskListItem[], groups: Set<TaskGroup>, search: string): TaskListItem[] {
    const needle = search.trim().toLocaleLowerCase();
    return items.filter(item =>
        (groups.size === 0 || groups.has(taskGroup(item.analysis?.task_state)))
        && (needle === "" || (item.subjectName ?? "").toLocaleLowerCase().includes(needle)));
}

/* Run `task` on every item with at most `limit` running at once, e.g. to fetch
   the names of 100 subjects or renew 100 analyses without opening 100
   connections. Resolves once all have settled, with one settled result per
   item in the order of the items. */
export async function mapWithConcurrency<T, R>(items: T[], limit: number,
                                                task: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
    const results: PromiseSettledResult<R>[] = new Array(items.length);
    let next = 0;
    async function worker() {
        while (next < items.length) {
            const index = next++;
            try {
                results[index] = {status: "fulfilled", value: await task(items[index])};
            } catch (reason) {
                results[index] = {status: "rejected", reason};
            }
        }
    }
    await Promise.all(Array.from({length: Math.min(Math.max(1, limit), items.length)}, worker));
    return results;
}

/* The API URL of the subject of an analysis: a measurement, a dataset or a
   tag, or null if it names none. */
export function subjectUrl(analysis: any): string | null {
    const subject = analysis?.subject;
    return subject?.topography ?? subject?.surface ?? subject?.tag ?? null;
}

/* A queue that runs at most `limit` tasks at once, for work that turns up
   bit by bit (e.g. a poll reports a new failure while the names of the
   subjects are still being fetched): everything added shares the one limit.
   Each task has a key; `clear` drops the tasks that have not started and
   returns their keys, so that the caller can ask for them again later. A
   task's errors are its own to handle; the queue only moves on. */
export class TaskQueue {
    private readonly limit: number;
    private readonly waiting: {key: string, task: () => Promise<unknown>}[] = [];
    private running = 0;

    constructor(limit: number) {
        this.limit = Math.max(1, limit);
    }

    get active(): number {
        return this.running;
    }

    get pending(): number {
        return this.waiting.length;
    }

    add(key: string, task: () => Promise<unknown>): void {
        this.waiting.push({key, task});
        this.next();
    }

    clear(): string[] {
        return this.waiting.splice(0).map(({key}) => key);
    }

    private next(): void {
        while (this.running < this.limit && this.waiting.length > 0) {
            const {task} = this.waiting.shift()!;
            this.running += 1;
            Promise.resolve().then(task).catch(() => undefined).finally(() => {
                this.running -= 1;
                this.next();
            });
        }
    }
}
