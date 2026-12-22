import {describe, expect, it} from "vitest";

import {citationSegments, citationsUrl} from "@/utils/citations";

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

describe("citationsUrl", () => {
    it("repeats the doi parameter and escapes it", () => {
        expect(citationsUrl(["10.1063/1.4950802", "10.1002/(SICI)1097"])).toBe(
            "/ui/citations/?doi=10.1063%2F1.4950802&doi=10.1002%2F%28SICI%291097");
    });
});
