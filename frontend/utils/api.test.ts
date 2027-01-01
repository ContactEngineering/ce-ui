import {describe, expect, it} from "vitest";

import {fetchAll, GetClient, getIdFromUrl, subjectsFromBase64, subjectsToBase64} from "@/utils/api";

describe("subjectsToBase64 / subjectsFromBase64", () => {
    it("round-trips a subjects dictionary", () => {
        const subjects = {surface: [1, 2], topography: [3]};
        expect(subjectsFromBase64(subjectsToBase64(subjects))).toEqual(subjects);
    });

    it("encodes to URL-safe base64 of the JSON representation", () => {
        expect(subjectsToBase64({surface: [1889]})).toBe(btoa('{"surface":[1889]}'));
    });
});

describe("getIdFromUrl", () => {
    it("extracts the trailing id from an API URL", () => {
        expect(getIdFromUrl("/manager/api/surface/123/")).toBe(123);
        expect(getIdFromUrl("https://example.org/manager/api/topography/42/")).toBe(42);
    });
});

describe("fetchAll", () => {
    it("follows the pages of a limit/offset list", async () => {
        const pages: { [url: string]: any } = {
            "/list/": {count: 3, next: "/list/?offset=2", results: [{id: 1}, {id: 2}]},
            "/list/?offset=2": {count: 3, next: null, results: [{id: 3}]}
        };
        const client: GetClient = {
            get: async (url) => ({data: pages[url]})
        };
        expect(await fetchAll(client, "/list/")).toEqual([{id: 1}, {id: 2}, {id: 3}]);
    });

    it("accepts a list that is not paginated", async () => {
        const client: GetClient = {
            get: async () => ({data: [{id: 1}]})
        };
        expect(await fetchAll(client, "/list/")).toEqual([{id: 1}]);
    });
});
