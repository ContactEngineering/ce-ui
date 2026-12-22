import {describe, expect, it} from "vitest";

import {cite, citationParts, citationText, Reference, referencesFromDois, referencesOf} from "@/utils/citation";

const JACOBS_2017: Reference = {
    doi: "10.1088/2051-672X/aa51f8",
    url: "https://doi.org/10.1088/2051-672X/aa51f8",
    authors: ["T. D. B. Jacobs", "T. Junge", "L. Pastewka"],
    journal: "Surf. Topogr.: Metrol. Prop.",
    volume: "5",
    page: "013001",
    year: 2017,
};

const UNKNOWN: Reference = referencesFromDois(["10.1000/xyz"])[0];

describe("citation", () => {
    it("is in the compact style of physics journals", () => {
        expect(citationText(JACOBS_2017)).toBe(
            "T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5, 013001 (2017)");
    });

    it("has parts for the journal and volume, to set them apart", () => {
        expect(citationParts(JACOBS_2017)).toEqual({
            authors: "T. D. B. Jacobs, T. Junge, L. Pastewka",
            journal: "Surf. Topogr.: Metrol. Prop.",
            volume: "5",
            page: "013001",
            year: "2017",
        });
    });

    it("is followed by the link to the paper", () => {
        expect(cite(JACOBS_2017)).toBe(
            "T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5, 013001 (2017), "
            + "https://doi.org/10.1088/2051-672X/aa51f8");
    });

    it("is only the link for a paper that is not known", () => {
        expect(UNKNOWN.url).toBe("https://doi.org/10.1000/xyz");
        expect(citationParts(UNKNOWN)).toBeNull();
        expect(citationText(UNKNOWN)).toBeNull();
        expect(cite(UNKNOWN)).toBe("https://doi.org/10.1000/xyz");
    });
});

describe("referencesOf", () => {
    it("takes the references of a response", () => {
        expect(referencesOf({references: [JACOBS_2017], dois: [JACOBS_2017.doi]})).toEqual([JACOBS_2017]);
    });

    it("falls back to the DOIs of a response without references", () => {
        expect(referencesOf({dois: ["10.1000/xyz"]})).toEqual([UNKNOWN]);
        expect(referencesOf({})).toEqual([]);
    });
});
