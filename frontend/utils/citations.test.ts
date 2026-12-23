import {describe, expect, it} from "vitest";

import {citationLoader, citationSegments, citationsUrl} from "@/utils/citations";

const full = {
    authors: "L. Pastewka and M. O. Robbins",
    title: "Contact area of rough spheres",
    journal: "Appl. Phys. Lett.",
    volume: "108",
    page: "221601",
    year: 2016,
};

function text(segments: ReturnType<typeof citationSegments>) {
    return segments.map(s => s.text).join("");
}

describe("citationSegments", () => {
    it("formats a complete citation in compact physics style", () => {
        const segments = citationSegments(full);
        expect(text(segments)).toBe(
            "L. Pastewka and M. O. Robbins, Contact area of rough spheres, Appl. Phys. Lett. 108, 221601 (2016)");
        expect(segments.find(s => s.style === "italic")?.text).toBe("Appl. Phys. Lett.");
        expect(segments.find(s => s.style === "bold")?.text).toBe("108");
    });

    it("leaves out what the metadata does not have", () => {
        expect(text(citationSegments({...full, title: null, page: null}))).toBe(
            "L. Pastewka and M. O. Robbins, Appl. Phys. Lett. 108 (2016)");
        expect(text(citationSegments({...full, journal: null, volume: null}))).toBe(
            "L. Pastewka and M. O. Robbins, Contact area of rough spheres, 221601 (2016)");
    });

    it("returns nothing for a missing or empty citation", () => {
        expect(citationSegments(null)).toEqual([]);
        expect(citationSegments(undefined)).toEqual([]);
        expect(citationSegments({
            authors: null, title: null, journal: null, volume: null, page: null, year: 2016,
        })).toEqual([]);
    });
});

describe("citationLoader", () => {
    /** A loader whose requests are answered by hand, in any order. */
    function setup() {
        const requests: {dois: string[], resolve: (c: any) => void, reject: (e: Error) => void}[] = [];
        const shown: any[] = [];
        const load = citationLoader(
            dois => new Promise((resolve, reject) => requests.push({dois, resolve, reject})),
            citations => shown.push(citations));
        return {requests, shown, load};
    }

    it("requests the same list once", async () => {
        const {requests, shown, load} = setup();
        const pending = load(["a"]);
        await load(["a"]);
        requests[0].resolve({a: null});
        await pending;
        await load(["a"]);
        await load([]);
        expect(requests.length).toBe(1);
        expect(shown).toEqual([{a: null}]);
    });

    it("ignores a response that a newer list has superseded", async () => {
        const {requests, shown, load} = setup();
        const pending = [load(["a"]), load(["b"])];
        requests[1].resolve({b: null});
        requests[0].resolve({a: null});
        await Promise.all(pending);
        expect(shown).toEqual([{b: null}]);
    });

    it("retries after a failure, but not after that of a superseded request", async () => {
        const {requests, load} = setup();
        const pending = [load(["a"]), load(["b"])];
        requests[0].reject(new Error("late"));
        requests[1].resolve({b: null});
        await Promise.all(pending);
        await load(["b"]);
        expect(requests.length).toBe(2);

        const failing = load(["c"]);
        requests[2].reject(new Error("failed"));
        await failing;
        load(["c"]);
        expect(requests.length).toBe(4);
    });
});

describe("citationsUrl", () => {
    it("repeats the doi parameter and escapes it", () => {
        expect(citationsUrl(["10.1063/1.4950802", "10.1002/(SICI)1097"])).toBe(
            "/ui/citations/?doi=10.1063%2F1.4950802&doi=10.1002%2F%28SICI%291097");
    });
});
