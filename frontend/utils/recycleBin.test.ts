import {describe, expect, it} from "vitest";

import {
    createRequestSequence,
    datasetContents,
    daysLeft,
    DeletedItem,
    fetchAll,
    HttpClient,
    removalCountdown,
    restoreItem
} from "@/utils/recycleBin";

function item(overrides: Partial<DeletedItem> = {}): DeletedItem {
    return {
        id: 1,
        name: "Sample",
        deleted_at: "2026-12-01T12:00:00Z",
        deleted_by: {id: 7, name: "Alice"},
        permanently_deleted_at: "2026-12-08T12:00:00Z",
        restore_url: "/manager/v2/deleted-surface/1/restore/",
        ...overrides
    };
}

describe("fetchAll", () => {
    it("follows the pages of a limit/offset list", async () => {
        const pages: { [url: string]: any } = {
            "/list/": {count: 3, next: "/list/?offset=2", results: [{id: 1}, {id: 2}]},
            "/list/?offset=2": {count: 3, next: null, results: [{id: 3}]}
        };
        const client: HttpClient = {
            get: async (url) => ({data: pages[url]}),
            post: async () => ({data: null})
        };
        expect(await fetchAll(client, "/list/")).toEqual([{id: 1}, {id: 2}, {id: 3}]);
    });

    it("accepts a list that is not paginated", async () => {
        const client: HttpClient = {
            get: async () => ({data: [{id: 1}]}),
            post: async () => ({data: null})
        };
        expect(await fetchAll(client, "/list/")).toEqual([{id: 1}]);
    });
});

describe("restoreItem", () => {
    it("posts to the item's restore URL", async () => {
        const posted: string[] = [];
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async (url) => {
                posted.push(url);
                return {data: {id: 1, url: "/manager/v2/surface/1/"}};
            }
        };
        expect(await restoreItem(client, item())).toEqual({ok: true, url: "/manager/v2/surface/1/"});
        expect(posted).toEqual(["/manager/v2/deleted-surface/1/restore/"]);
    });

    it("reports the server's reason when it cannot be restored", async () => {
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async () => {
                throw {response: {status: 409, data: {message: "Restore the digital surface twin instead."}}};
            }
        };
        expect(await restoreItem(client, item())).toEqual({
            ok: false, message: "Restore the digital surface twin instead."
        });
    });

    it("explains an item that is gone", async () => {
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async () => {
                throw {response: {status: 404, data: {}}, message: "Request failed with status code 404"};
            }
        };
        const outcome = await restoreItem(client, item());
        expect(outcome.ok).toBe(false);
        expect(outcome.message).toMatch(/no longer in the recycle bin/);
    });

    it("reports DRF's reason in detail, e.g. for a 403", async () => {
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async () => {
                throw {
                    response: {status: 403, data: {detail: "You do not have permission to perform this action."}},
                    message: "Request failed with status code 403"
                };
            }
        };
        expect(await restoreItem(client, item())).toEqual({
            ok: false, message: "You do not have permission to perform this action."
        });
    });

    it("explains a 404 instead of DRF's \"Not found.\"", async () => {
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async () => {
                throw {response: {status: 404, data: {detail: "Not found."}}};
            }
        };
        const outcome = await restoreItem(client, item());
        expect(outcome.message).toMatch(/no longer in the recycle bin/);
    });

    it("passes on other errors", async () => {
        const client: HttpClient = {
            get: async () => ({data: null}),
            post: async () => {
                throw {message: "Network Error"};
            }
        };
        expect(await restoreItem(client, item())).toEqual({ok: false, message: "Network Error"});
    });
});

describe("createRequestSequence", () => {
    it("tells only the latest request that it is current", () => {
        const sequence = createRequestSequence();
        const first = sequence.begin();
        expect(first()).toBe(true);
        const second = sequence.begin();
        expect(first()).toBe(false);
        expect(second()).toBe(true);
    });

    it("drops a response that arrives after a newer one", async () => {
        // Two refreshes overlap and the earlier one finishes last
        const sequence = createRequestSequence();
        let shown: string | null = null;
        async function refresh(result: string, delay: number) {
            const isLatest = sequence.begin();
            await new Promise(resolve => setTimeout(resolve, delay));
            if (isLatest()) {
                shown = result;
            }
        }
        await Promise.all([refresh("stale", 20), refresh("fresh", 0)]);
        expect(shown).toBe("fresh");
    });
});

describe("removal countdown", () => {
    const removal = "2026-12-08T12:00:00Z";

    it("rounds up to whole days", () => {
        expect(daysLeft(removal, new Date("2026-12-05T13:00:00Z"))).toBe(3);
        expect(removalCountdown(removal, new Date("2026-12-05T13:00:00Z"))).toBe("in 3 days");
    });

    it("says one day in the singular", () => {
        expect(removalCountdown(removal, new Date("2026-12-07T18:00:00Z"))).toBe("in 1 day");
    });

    it("says today once the time has passed", () => {
        expect(daysLeft(removal, new Date("2026-12-09T00:00:00Z"))).toBe(0);
        expect(removalCountdown(removal, new Date("2026-12-09T00:00:00Z"))).toBe("today");
    });
});

describe("datasetContents", () => {
    it("counts the measurements restored with a dataset", () => {
        const dataset = (n: number) => ({...item(), nb_measurements: n});
        expect(datasetContents(dataset(0))).toBe("no measurements");
        expect(datasetContents(dataset(1))).toBe("1 measurement");
        expect(datasetContents(dataset(12))).toBe("12 measurements");
    });
});
