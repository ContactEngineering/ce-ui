import {describe, expect, it} from "vitest";

import {cite, citationText, Reference, referencesFromDois, referencesOf} from "@/utils/citation";

const JACOBS_2017: Reference = {
    doi: "10.1088/2051-672X/aa51f8",
    url: "https://doi.org/10.1088/2051-672X/aa51f8",
    citation: [
        {text: "T. D. B. Jacobs, T. Junge, L. Pastewka, ", style: null},
        {text: "Surf. Topogr.: Metrol. Prop.", style: "italic"},
        {text: " ", style: null},
        {text: "5", style: "bold"},
        {text: ", 013001 (2017)", style: null},
    ],
};

const HOCKNEY_1970: Reference = {
    doi: "Hockney, Methods Comput. Phys. 9, 135 (1970)",
    url: null,
    citation: [
        {text: "R. W. Hockney, in ", style: null},
        {text: "Methods in Computational Physics", style: "italic"},
        {text: ", Vol. 9, edited by B. A. Alder, S. Fernbach, M. Rotenberg (Academic, New York, 1970), p. 135",
            style: null},
    ],
};

describe("citation", () => {
    it("joins the segments as plain text", () => {
        expect(citationText(JACOBS_2017)).toBe(
            "T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5, 013001 (2017)");
    });

    it("is followed by the link to the work", () => {
        expect(cite(JACOBS_2017)).toBe(
            "T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5, 013001 (2017), "
            + "https://doi.org/10.1088/2051-672X/aa51f8");
    });

    it("has no link for a work without DOI", () => {
        expect(cite(HOCKNEY_1970)).toBe(
            "R. W. Hockney, in Methods in Computational Physics, Vol. 9, edited by B. A. Alder, S. Fernbach, "
            + "M. Rotenberg (Academic, New York, 1970), p. 135");
    });

    it("is the link, or the reference as recorded, for a work that is not known", () => {
        const [unknownDoi, unknownText] = referencesFromDois(["10.1000/xyz", "Someone, Some J. 1, 2 (2000)"]);
        expect(unknownDoi.url).toBe("https://doi.org/10.1000/xyz");
        expect(cite(unknownDoi)).toBe("https://doi.org/10.1000/xyz");
        expect(unknownText.url).toBeNull();
        expect(cite(unknownText)).toBe("Someone, Some J. 1, 2 (2000)");
    });
});

describe("referencesOf", () => {
    it("takes the references of a response", () => {
        expect(referencesOf({references: [JACOBS_2017], dois: [JACOBS_2017.doi]})).toEqual([JACOBS_2017]);
    });

    it("falls back to the DOIs of a response without references", () => {
        expect(referencesOf({dois: ["10.1000/xyz"]})).toEqual(referencesFromDois(["10.1000/xyz"]));
        expect(referencesOf({})).toEqual([]);
    });
});
