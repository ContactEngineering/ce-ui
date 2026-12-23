import {describe, expect, it} from "vitest";

import {describeMissing, loadSelection} from "@/utils/selection";

/** Loads datasets as the API would: some respond with an error status. */
function api(errors: Record<number, number | null>) {
    return async (id: number) => {
        if (id in errors) {
            throw errors[id] == null ? new Error("Network Error") : {response: {status: errors[id]}};
        }
        return {id};
    };
}

describe("loadSelection", () => {
    it("loads all datasets in the order of the selection", async () => {
        const loaded = await loadSelection([9, 7], api({}));

        expect(loaded).toEqual({datasets: [{id: 9}, {id: 7}], nbInaccessible: 0, nbFailed: 0});
        expect(describeMissing(loaded)).toBeNull();
    });

    it("shows the others when some are not accessible", async () => {
        const loaded = await loadSelection([1, 2, 3, 4], api({1: 401, 2: 403, 4: 404}));

        expect(loaded).toEqual({datasets: [{id: 3}], nbInaccessible: 3, nbFailed: 0});
        expect(describeMissing(loaded)).toBe("You do not have access to 3 selected datasets.");
    });

    it("tells other errors from missing access", async () => {
        const loaded = await loadSelection([1, 2, 3], api({1: 403, 2: 500, 3: null}));

        expect(loaded).toEqual({datasets: [], nbInaccessible: 1, nbFailed: 2});
        expect(describeMissing(loaded)).toBe(
            "You do not have access to 1 selected dataset. 2 selected datasets could not be loaded.");
    });

    it("handles an empty selection", async () => {
        expect((await loadSelection([], api({}))).datasets).toEqual([]);
    });
});
