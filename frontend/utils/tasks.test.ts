import {describe, expect, it} from "vitest";

import {
    countTaskGroups,
    countTaskStates,
    filterTasks,
    formatKwargs,
    mapWithConcurrency,
    ownKwargs,
    sharedKwargs,
    sortTasks,
    subjectUrl,
    TASK_GROUPS,
    TaskQueue,
    type TaskGroup,
    taskGroup
} from "@/utils/tasks";

describe("countTaskStates", () => {
    const analyses = [
        {task_state: "pe"},
        {task_state: "st"},
        {task_state: "su"},
        {task_state: "su"},
        {task_state: "fa"}
    ];

    it("counts analyses in the given states", () => {
        expect(countTaskStates(analyses, ["su"])).toBe(2);
        expect(countTaskStates(analyses, ["pe", "st"])).toBe(2);
        expect(countTaskStates(analyses, [])).toBe(0);
    });

    it("returns 0 for missing analyses", () => {
        expect(countTaskStates(null, ["su"])).toBe(0);
        expect(countTaskStates(undefined as any, ["su"])).toBe(0);
    });
});

describe("taskGroup and countTaskGroups", () => {
    it("groups the task states by what they need from the user", () => {
        expect(["fa", "st", "re", "pe", "su", "no", undefined].map(taskGroup))
            .toEqual(["failed", "running", "running", "waiting", "done", "notrun", "notrun"]);
    });

    it("counts every group, empty ones too", () => {
        expect(countTaskGroups([{task_state: "fa"}, {task_state: "su"}, {task_state: "su"}, {task_state: "re"}]))
            .toEqual({failed: 1, running: 1, waiting: 0, done: 2, notrun: 0});
        expect(countTaskGroups(null)).toEqual({failed: 0, running: 0, waiting: 0, done: 0, notrun: 0});
    });

    it("lists the groups in the order of attention", () => {
        expect(TASK_GROUPS.map(({group}) => group)).toEqual(["failed", "running", "waiting", "done", "notrun"]);
    });
});

describe("sharedKwargs, ownKwargs and formatKwargs", () => {
    const analyses = [
        {kwargs: {points: 10, window: {name: "hann", width: 2}, cutoff: 1}},
        {kwargs: {window: {width: 2, name: "hann"}, points: 10, cutoff: 2}},
        {kwargs: {points: 10, window: {name: "hann", width: 2}}}
    ];

    it("keeps the entries equal in every task, whatever the key order", () => {
        expect(sharedKwargs(analyses)).toEqual({points: 10, window: {name: "hann", width: 2}});
    });

    it("leaves a task the entries it does not share", () => {
        const shared = sharedKwargs(analyses);
        expect(ownKwargs(analyses[1].kwargs, shared)).toEqual({cutoff: 2});
        expect(ownKwargs(analyses[2].kwargs, shared)).toEqual({});
        expect(ownKwargs(null, shared)).toEqual({});
    });

    it("shares nothing without tasks or parameters", () => {
        expect(sharedKwargs([])).toEqual({});
        expect(sharedKwargs(null)).toEqual({});
        expect(sharedKwargs([{}, {kwargs: {a: 1}}])).toEqual({});
    });

    it("formats parameters as a list of names and values", () => {
        expect(formatKwargs({points: 10, mode: "fast", window: {name: "hann"}}))
            .toBe('points: 10, mode: fast, window: {"name":"hann"}');
        expect(formatKwargs({})).toBe("");
        expect(formatKwargs(undefined)).toBe("");
    });
});

describe("sortTasks and filterTasks", () => {
    const item = (id: number, subjectName: string | null, analysis: object = {}) =>
        ({analysis: {id, task_state: "su", ...analysis}, subjectName});
    const ids = (items: {analysis: {id: number}}[]) => items.map(i => i.analysis.id);

    const items = [
        item(1, "topo10", {task_start_time: "2026-12-18T10:00:00Z", task_duration: "00:00:30", task_memory: 300}),
        item(2, "topo2", {task_state: "fa", task_start_time: "2026-12-18T09:00:00Z"}),
        item(3, "topo1", {task_state: "pe"}),
        item(4, "Topo3", {task_state: "st", task_start_time: "2026-12-18T11:00:00Z"}),
        item(5, null, {task_duration: 5, task_memory: 100}),
        item(6, "topo4", {task_duration: "1 00:00:00", task_memory: 200})
    ];

    it("puts what needs attention first, then sorts by name", () => {
        expect(ids(sortTasks(items, "state"))).toEqual([2, 4, 3, 6, 1, 5]);
        expect(ids(sortTasks(items, "state", false))).toEqual([6, 1, 5, 3, 4, 2]);
    });

    it("sorts names naturally, ignoring case, with unknown names last", () => {
        expect(ids(sortTasks(items, "subject"))).toEqual([3, 2, 4, 6, 1, 5]);
        expect(ids(sortTasks(items, "subject", false))).toEqual([1, 6, 4, 2, 3, 5]);
    });

    it("sorts by start, duration and memory with missing values last", () => {
        expect(ids(sortTasks(items, "started"))).toEqual([2, 1, 4, 3, 6, 5]);
        expect(ids(sortTasks(items, "started", false))).toEqual([4, 1, 2, 3, 6, 5]);
        expect(ids(sortTasks(items, "duration"))).toEqual([5, 1, 6, 3, 2, 4]);
        expect(ids(sortTasks(items, "memory", false))).toEqual([1, 6, 5, 3, 2, 4]);
    });

    it("does not change the list it sorts", () => {
        sortTasks(items, "subject");
        expect(ids(items)).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it("filters by group and by part of the subject's name", () => {
        expect(ids(filterTasks(items, new Set(), ""))).toEqual([1, 2, 3, 4, 5, 6]);
        expect(ids(filterTasks(items, new Set(["failed", "running"] as TaskGroup[]), ""))).toEqual([2, 4]);
        expect(ids(filterTasks(items, new Set(), " TOPO1"))).toEqual([1, 3]);
        expect(ids(filterTasks(items, new Set(["done"] as TaskGroup[]), "topo"))).toEqual([1, 6]);
    });
});

describe("mapWithConcurrency", () => {
    it("runs at most the given number at once and keeps the order", async () => {
        let running = 0;
        let most = 0;
        const results = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async n => {
            running += 1;
            most = Math.max(most, running);
            await new Promise(resolve => setTimeout(resolve, 5 * (6 - n)));
            running -= 1;
            if (n === 3) {
                throw new Error("three");
            }
            return n * 10;
        });
        expect(most).toBe(2);
        expect(results.map(r => r.status === "fulfilled" ? r.value : (r.reason as Error).message))
            .toEqual([10, 20, "three", 40, 50]);
    });

    it("resolves at once without items", async () => {
        expect(await mapWithConcurrency([], 4, async () => 1)).toEqual([]);
    });
});

describe("subjectUrl", () => {
    it("names the measurement, dataset or tag", () => {
        expect(subjectUrl({subject: {topography: "t/", surface: "s/"}})).toBe("t/");
        expect(subjectUrl({subject: {surface: "s/"}})).toBe("s/");
        expect(subjectUrl({subject: {tag: "g/"}})).toBe("g/");
        expect(subjectUrl({subject: {}})).toBeNull();
        expect(subjectUrl(null)).toBeNull();
    });
});

describe("TaskQueue", () => {
    function deferred() {
        let resolve!: () => void;
        let reject!: (error: Error) => void;
        const promise = new Promise<void>((res, rej) => {
            resolve = res;
            reject = rej;
        });
        return {promise, resolve, reject};
    }

    const tick = () => new Promise(resolve => setTimeout(resolve, 0));

    it("shares one limit among tasks added at different times", async () => {
        const queue = new TaskQueue(2);
        const tasks = [deferred(), deferred(), deferred(), deferred()];
        const started: number[] = [];
        queue.add("a", () => (started.push(0), tasks[0].promise));
        queue.add("b", () => (started.push(1), tasks[1].promise));
        await tick();
        // Added later, as a poll would: waits for a free place
        queue.add("c", () => (started.push(2), tasks[2].promise));
        queue.add("d", () => (started.push(3), tasks[3].promise));
        await tick();
        expect(started).toEqual([0, 1]);
        expect([queue.active, queue.pending]).toEqual([2, 2]);
        // A failed task frees its place like a finished one
        tasks[0].reject(new Error("failed"));
        await tick();
        expect(started).toEqual([0, 1, 2]);
        tasks[1].resolve();
        tasks[2].resolve();
        await tick();
        expect(started).toEqual([0, 1, 2, 3]);
        tasks[3].resolve();
        await tick();
        expect([queue.active, queue.pending]).toEqual([0, 0]);
    });

    it("drops the tasks that have not started and names them", async () => {
        const queue = new TaskQueue(1);
        const first = deferred();
        const started: string[] = [];
        for (const key of ["a", "b", "c"]) {
            queue.add(key, () => (started.push(key), key === "a" ? first.promise : Promise.resolve()));
        }
        await tick();
        expect(queue.clear()).toEqual(["b", "c"]);
        first.resolve();
        await tick();
        expect(started).toEqual(["a"]);
        expect(queue.active).toBe(0);
    });
});
