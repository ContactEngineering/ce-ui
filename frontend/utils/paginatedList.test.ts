import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {nextTick} from "vue";

const {mockGet} = vi.hoisted(() => ({mockGet: vi.fn()}));

vi.mock("axios", () => ({
    default: {
        get: mockGet,
        // The composable asks axios whether a rejection is an abort; mirror
        // that with a marker the tests can attach.
        isCancel: (error: any) => error?.__cancel === true
    }
}));

import {formatBytes, formatTimestamp, usePaginatedList} from "@/utils/paginatedList";

/** A promise whose settlement the test controls, standing in for a request. */
function deferred() {
    let resolve!: (value: any) => void;
    let reject!: (error: any) => void;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return {promise, resolve, reject};
}

/** Let the composable's `.then`/`.catch` handler run before asserting.
 *
 * Both handlers are attached to `promise` before this one, so FIFO ordering of
 * the microtask queue guarantees they have run once this resolves.
 */
async function settled(promise: Promise<any>) {
    await promise.catch(() => undefined);
    // The composable waits for all requests of a batch together, which puts a
    // few more turns of the microtask queue between a response and its handler
    for (let i = 0; i < 5; i++) {
        await Promise.resolve();
    }
    await nextTick();
}

/** The query string of the n-th request the composable issued. */
function requestUrl(index: number): string {
    return mockGet.mock.calls[index][0] as string;
}

describe("usePaginatedList", () => {
    beforeEach(() => {
        mockGet.mockReset();
        mockGet.mockReturnValue(deferred().promise);
        // The composable registers `onBeforeUnmount`, which warns when it is
        // called outside a component instance. Exercising it directly is the
        // point here, so the expected warning is silenced rather than printed.
        vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it("starts a list with its first rows", () => {
        const list = usePaginatedList("/api/things");

        list.load();

        expect(mockGet).toHaveBeenCalledTimes(1);
        expect(requestUrl(0)).toContain("offset=0");
        expect(requestUrl(0)).toContain("limit=25");
        expect(list.isLoading.value).toBe(true);
        expect(list.isLoadingMore.value).toBe(false);
    });

    it("appends the next rows to the ones shown", async () => {
        const first = deferred();
        const second = deferred();
        mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const list = usePaginatedList("/api/things", {pageSize: 2});

        list.load();
        first.resolve({data: {results: [{id: 1}, {id: 2}], count: 3}});
        await settled(first.promise);

        list.loadMore();
        expect(requestUrl(1)).toContain("offset=2");
        expect(requestUrl(1)).toContain("limit=2");
        expect(list.isLoadingMore.value).toBe(true);
        second.resolve({data: {results: [{id: 3}], count: 3}});
        await settled(second.promise);

        expect(list.items.value).toEqual([{id: 1}, {id: 2}, {id: 3}]);
        expect(list.isLoadingMore.value).toBe(false);

        // The list is complete: there is nothing more to ask for
        list.loadMore();
        expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it("does not ask for more while a request is under way", () => {
        const list = usePaginatedList("/api/things");

        list.load();
        list.loadMore();

        expect(mockGet).toHaveBeenCalledTimes(1);
    });

    it("refreshes a grown list at its length, within the limit of a request", async () => {
        const first = deferred();
        mockGet.mockReturnValueOnce(first.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        first.resolve({data: {results: new Array(130).fill({id: 0}), count: 500}});
        await settled(first.promise);

        const a = deferred();
        const b = deferred();
        mockGet.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
        list.refresh();
        expect(requestUrl(1)).toContain("offset=0");
        expect(requestUrl(1)).toContain("limit=100");
        expect(requestUrl(2)).toContain("offset=100");
        expect(requestUrl(2)).toContain("limit=30");

        a.resolve({data: {results: [{id: "a"}], count: 2}});
        b.resolve({data: {results: [{id: "b"}], count: 2}});
        await settled(b.promise);
        expect(list.items.value).toEqual([{id: "a"}, {id: "b"}]);
        expect(list.count.value).toBe(2);
    });

    it("refreshes quietly without showing as loading", async () => {
        const first = deferred();
        mockGet.mockReturnValueOnce(first.promise);
        const list = usePaginatedList("/api/things");
        list.load();
        first.resolve({data: {results: [{id: 1}], count: 1}});
        await settled(first.promise);

        const again = deferred();
        mockGet.mockReturnValueOnce(again.promise);
        list.refresh({quiet: true});
        expect(mockGet).toHaveBeenCalledTimes(2);
        expect(list.isLoading.value).toBe(false);

        again.resolve({data: {results: [{id: 2}], count: 1}});
        await settled(again.promise);
        expect(list.items.value).toEqual([{id: 2}]);
        expect(list.isLoading.value).toBe(false);
    });

    it("drops the answer to a quiet refresh that arrives at a bad moment", async () => {
        const first = deferred();
        mockGet.mockReturnValueOnce(first.promise);
        const list = usePaginatedList("/api/things");
        list.load();
        first.resolve({data: {results: [{id: 1}], count: 1}});
        await settled(first.promise);

        // Free when the request starts, busy when its answer arrives
        let busy = false;
        const again = deferred();
        mockGet.mockReturnValueOnce(again.promise);
        list.refresh({quiet: true, discard: () => busy});
        busy = true;
        again.resolve({data: {results: [{id: 2}], count: 7}});
        await settled(again.promise);

        expect(list.items.value).toEqual([{id: 1}]);
        expect(list.count.value).toBe(1);
        expect(list.isLoading.value).toBe(false);
    });

    it("drops the error of a quiet refresh that arrives at a bad moment", async () => {
        const list = usePaginatedList("/api/things");
        const failing = deferred();
        mockGet.mockReturnValueOnce(failing.promise);

        list.refresh({quiet: true, discard: () => true});
        failing.reject({response: {data: {detail: "Server is down"}}});
        await settled(failing.promise);

        expect(list.errorMessage.value).toBeNull();
    });

    it("reports the error of a quiet refresh while the user is not busy", async () => {
        const list = usePaginatedList("/api/things");
        const failing = deferred();
        mockGet.mockReturnValueOnce(failing.promise);

        list.refresh({quiet: true, discard: () => false});
        failing.reject({response: {data: {detail: "Server is down"}}});
        await settled(failing.promise);

        expect(list.errorMessage.value).toBe("Server is down");
    });

    it("refreshes again after an answer was dropped", async () => {
        const list = usePaginatedList("/api/things");
        const dropped = deferred();
        mockGet.mockReturnValueOnce(dropped.promise);
        list.refresh({quiet: true, discard: () => true});
        dropped.resolve({data: {results: [{id: "dropped"}], count: 1}});
        await settled(dropped.promise);

        const next = deferred();
        mockGet.mockReturnValueOnce(next.promise);
        list.refresh({quiet: true, discard: () => false});
        next.resolve({data: {results: [{id: "next"}], count: 1}});
        await settled(next.promise);

        expect(list.items.value).toEqual([{id: "next"}]);
    });

    it("shows as loading when refreshed on request", () => {
        const list = usePaginatedList("/api/things");

        list.refresh();

        expect(list.isLoading.value).toBe(true);
    });

    it("does not refresh quietly over a request the user waits for", () => {
        const list = usePaginatedList("/api/things");
        list.load();

        list.refresh({quiet: true});

        expect(mockGet).toHaveBeenCalledTimes(1);
        expect(list.isLoading.value).toBe(true);
    });

    it("lets a new query replace a quiet refresh under way", async () => {
        const first = deferred();
        mockGet.mockReturnValueOnce(first.promise);
        const list = usePaginatedList("/api/things");
        list.load();
        first.resolve({data: {results: [{id: 1}], count: 1}});
        await settled(first.promise);

        const quiet = deferred();
        const query = deferred();
        mockGet.mockReturnValueOnce(quiet.promise).mockReturnValueOnce(query.promise);
        list.refresh({quiet: true});
        list.load();
        expect(list.isLoading.value).toBe(true);

        query.resolve({data: {results: [{id: "new"}], count: 1}});
        await settled(query.promise);
        quiet.resolve({data: {results: [{id: "stale"}], count: 1}});
        await settled(quiet.promise);
        expect(list.items.value).toEqual([{id: "new"}]);
        expect(list.isLoading.value).toBe(false);
    });

    it("publishes the rows and the total from the response", async () => {
        const request = deferred();
        mockGet.mockReturnValue(request.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        request.resolve({data: {results: [{id: 1}, {id: 2}], count: 7}});
        await settled(request.promise);

        expect(list.items.value).toEqual([{id: 1}, {id: 2}]);
        expect(list.count.value).toBe(7);
        expect(list.isLoading.value).toBe(false);
        expect(list.errorMessage.value).toBeNull();
    });

    it("omits ordering and search when there is nothing to send", () => {
        const list = usePaginatedList("/api/things");

        list.load();

        expect(requestUrl(0)).not.toContain("ordering");
        expect(requestUrl(0)).not.toContain("search");
    });

    it("sends the ordering it was configured with", () => {
        const list = usePaginatedList("/api/things", {ordering: "name"});

        list.load();

        expect(requestUrl(0)).toContain("ordering=name");
    });

    it("flips the direction when the same column is sorted twice", () => {
        const list = usePaginatedList("/api/things", {ordering: "name"});

        list.sortBy("name");
        expect(list.ordering.value).toBe("-name");
        expect(requestUrl(0)).toContain("ordering=-name");

        list.sortBy("name");
        expect(list.ordering.value).toBe("name");
        expect(requestUrl(1)).toContain("ordering=name");
    });

    it("starts ascending when a different column is sorted", () => {
        const list = usePaginatedList("/api/things", {ordering: "-name"});

        list.sortBy("size");

        expect(list.ordering.value).toBe("size");
        expect(requestUrl(0)).toContain("ordering=size");
    });

    it("appends extra parameters, repeating keys for list values", () => {
        const list = usePaginatedList("/api/things", {
            extraParams: () => ({task_state: ["pe", "st"], kind: "task"})
        });

        list.load();

        const url = requestUrl(0);
        expect(url).toContain("task_state=pe");
        expect(url).toContain("task_state=st");
        expect(url).toContain("kind=task");
    });

    it("coalesces a burst of keystrokes into a single request", async () => {
        vi.useFakeTimers();
        const list = usePaginatedList("/api/things", {searchDelay: 300});

        for (const term of ["a", "ab", "abc"]) {
            list.searchTerm.value = term;
            await nextTick();
        }
        expect(mockGet).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);

        expect(mockGet).toHaveBeenCalledTimes(1);
        expect(requestUrl(0)).toContain("search=abc");
    });

    it("searches for the trimmed term, and not at all for blank input", async () => {
        vi.useFakeTimers();
        const list = usePaginatedList("/api/things", {searchDelay: 300});

        list.searchTerm.value = "  steel  ";
        await nextTick();
        vi.advanceTimersByTime(300);
        expect(requestUrl(0)).toContain("search=steel");

        list.searchTerm.value = "   ";
        await nextTick();
        vi.advanceTimersByTime(300);
        expect(requestUrl(1)).not.toContain("search=");
    });

    it("aborts the request still in flight", () => {
        const signals: AbortSignal[] = [];
        mockGet.mockImplementation((_url: string, config: any) => {
            signals.push(config.signal);
            return deferred().promise;
        });
        const list = usePaginatedList("/api/things");

        list.load();
        list.load();

        expect(signals[0].aborted).toBe(true);
        expect(signals[1].aborted).toBe(false);
    });

    it("never lets a superseded response overwrite a newer one", async () => {
        const first = deferred();
        const second = deferred();
        mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        list.load();

        second.resolve({data: {results: [{id: "current"}], count: 1}});
        await settled(second.promise);
        expect(list.items.value).toEqual([{id: "current"}]);

        // The first request comes back late; its rows are stale by now.
        first.resolve({data: {results: [{id: "stale"}], count: 99}});
        await settled(first.promise);

        expect(list.items.value).toEqual([{id: "current"}]);
        expect(list.count.value).toBe(1);
    });

    it("reports the error detail the server sent", async () => {
        const request = deferred();
        mockGet.mockReturnValue(request.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        request.reject({response: {data: {detail: "Not allowed to list users."}}});
        await settled(request.promise);

        expect(list.errorMessage.value).toBe("Not allowed to list users.");
        expect(list.isLoading.value).toBe(false);
    });

    it("stays quiet when a request was aborted rather than failed", async () => {
        const request = deferred();
        mockGet.mockReturnValue(request.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        request.reject({__cancel: true});
        await settled(request.promise);

        // An abort is the composable's own doing, not something to show a user
        expect(list.errorMessage.value).toBeNull();
    });

    it("does not report an error from a request that was superseded", async () => {
        const first = deferred();
        const second = deferred();
        mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        list.load();
        first.reject({response: {data: {detail: "stale failure"}}});
        await settled(first.promise);

        expect(list.errorMessage.value).toBeNull();
    });

    it("empties the list when the first rows of a new query fail", async () => {
        const first = deferred();
        const second = deferred();
        mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const list = usePaginatedList("/api/things", {pageSize: 2});
        list.load();
        first.resolve({data: {results: [{id: 1}, {id: 2}], count: 5}});
        await settled(first.promise);

        list.sortBy("name");
        second.reject({response: {data: {detail: "boom"}}});
        await settled(second.promise);

        // Nothing of the previous query is left to append the new one to
        expect(list.items.value).toEqual([]);
        expect(list.count.value).toBe(0);
        list.loadMore();
        expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it("keeps the rows shown when refreshing them fails", async () => {
        const first = deferred();
        const second = deferred();
        mockGet.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const list = usePaginatedList("/api/things", {pageSize: 2});
        list.load();
        first.resolve({data: {results: [{id: 1}, {id: 2}], count: 5}});
        await settled(first.promise);

        list.refresh();
        second.reject({response: {data: {detail: "boom"}}});
        await settled(second.promise);

        expect(list.items.value).toEqual([{id: 1}, {id: 2}]);
        expect(list.count.value).toBe(5);
    });

    it("clears a previous error once a request succeeds", async () => {
        const failing = deferred();
        const succeeding = deferred();
        mockGet.mockReturnValueOnce(failing.promise).mockReturnValueOnce(succeeding.promise);
        const list = usePaginatedList("/api/things");

        list.load();
        failing.reject({response: {data: {detail: "boom"}}});
        await settled(failing.promise);
        expect(list.errorMessage.value).toBe("boom");

        list.load();
        succeeding.resolve({data: {results: [], count: 0}});
        await settled(succeeding.promise);

        expect(list.errorMessage.value).toBeNull();
    });
});

describe("formatBytes", () => {
    it("scales to a readable unit", () => {
        expect(formatBytes(512)).toBe("512 B");
        expect(formatBytes(2048)).toBe("2.0 kB");
        expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    });

    it("renders a dash when memory was not recorded", () => {
        expect(formatBytes(null)).toBe("–");
    });
});

describe("formatTimestamp", () => {
    it("renders a dash for a missing timestamp", () => {
        expect(formatTimestamp(null)).toBe("–");
    });

    it("renders a locale string for a real timestamp", () => {
        const formatted = formatTimestamp("2026-07-25T10:30:00Z");
        expect(formatted).not.toBe("–");
        expect(formatted).toContain("2026");
    });
});
