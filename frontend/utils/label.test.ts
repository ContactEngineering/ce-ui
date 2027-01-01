import {describe, expect, it} from "vitest";

import {estimateLabelWidth, exponentialLabel, labelText, parseLabel} from "@/utils/label";

describe("parseLabel", () => {
    it("returns no runs for a missing label", () => {
        expect(parseLabel(null)).toEqual([]);
        expect(parseLabel(undefined)).toEqual([]);
    });

    it("keeps plain text as a single run", () => {
        expect(parseLabel("Height (nm)")).toEqual([{text: "Height (nm)"}]);
    });

    it("turns Unicode superscripts of plain text into superscript runs", () => {
        expect(parseLabel("Wavevector (µm⁻¹)")).toEqual([
            {text: "Wavevector (µm"},
            {text: "−1", script: "sup"},
            {text: ")"}
        ]);
        expect(parseLabel("PSD (nm³)")).toEqual([
            {text: "PSD (nm"}, {text: "3", script: "sup"}, {text: ")"}
        ]);
    });

    it("sets variables of a formula in italics and operators upright", () => {
        expect(parseLabel("$$A/A_0$$")).toEqual([
            {text: "A", italic: true},
            {text: "/"},
            {text: "A", italic: true},
            {text: "0", script: "sub"}
        ]);
    });

    it("typesets a superscript symbol", () => {
        expect(parseLabel("$$p/E^*$$")).toEqual([
            {text: "p", italic: true},
            {text: "/"},
            {text: "E", italic: true},
            {text: "*", script: "sup"}
        ]);
    });

    it("sets \\text upright, including when it is a script", () => {
        expect(parseLabel("$$u/h_\\text{rms}$$")).toEqual([
            {text: "u", italic: true},
            {text: "/"},
            {text: "h", italic: true},
            {text: "rms", script: "sub"}
        ]);
    });

    it("handles a unit with an exponent written across \\text groups", () => {
        expect(parseLabel("$$P(g)\\text{ (m}^{-1}\\text{)}$$")).toEqual([
            {text: "P", italic: true},
            {text: "("},
            {text: "g", italic: true},
            {text: ") (m"},
            {text: "−1", script: "sup"},
            {text: ")"}
        ]);
        expect(parseLabel("$$A\\text{ (m}^2\\text{)}$$")).toEqual([
            {text: "A", italic: true},
            {text: " (m"},
            {text: "2", script: "sup"},
            {text: ")"}
        ]);
    });

    it("ignores white space in math mode but keeps it in text", () => {
        expect(parseLabel("$$a b\\text{ c d}$$")).toEqual([
            {text: "ab", italic: true}, {text: " c d"}
        ]);
    });

    it("knows Greek letters and shows unknown commands by name", () => {
        expect(parseLabel("$$\\lambda$$")).toEqual([{text: "λ", italic: true}]);
        expect(parseLabel("$$\\Delta x$$")).toEqual([{text: "Δ"}, {text: "x", italic: true}]);
        expect(parseLabel("$$\\foo$$")).toEqual([{text: "foo"}]);
    });

    it("survives unbalanced braces and a dangling script", () => {
        expect(parseLabel("$$a}b^$$")).toEqual([{text: "ab", italic: true}]);
        expect(parseLabel("$$\\text{abc$$")).toEqual([{text: "abc"}]);
    });
});

describe("exponentialLabel", () => {
    it("writes powers of ten with a real superscript", () => {
        expect(exponentialLabel(1e-9)).toEqual([{text: "10"}, {text: "−9", script: "sup"}]);
        expect(exponentialLabel(2e6)).toEqual([{text: "2×10"}, {text: "6", script: "sup"}]);
        expect(exponentialLabel(-1e3)).toEqual([{text: "−10"}, {text: "3", script: "sup"}]);
        expect(exponentialLabel(-2.5e-3)).toEqual([{text: "−2.5×10"}, {text: "−3", script: "sup"}]);
    });

    it("leaves out an exponent of zero", () => {
        expect(exponentialLabel(1)).toEqual([{text: "1"}]);
        expect(exponentialLabel(-2.5)).toEqual([{text: "−2.5"}]);
    });

    it("handles zero and non-finite numbers", () => {
        expect(exponentialLabel(0)).toEqual([{text: "0"}]);
        expect(exponentialLabel(Infinity)).toEqual([{text: "Infinity"}]);
    });
});

describe("labelText", () => {
    it("falls back to Unicode superscripts", () => {
        expect(labelText(parseLabel("Wavevector (µm⁻¹)"))).toBe("Wavevector (µm⁻¹)");
        expect(labelText(exponentialLabel(2e-6))).toBe("2×10⁻⁶");
    });

    it("marks a superscript it has no characters for", () => {
        expect(labelText(parseLabel("$$E^*$$"))).toBe("E^*");
    });
});

describe("estimateLabelWidth", () => {
    it("grows with the text and counts scripts as smaller", () => {
        const plain = estimateLabelWidth([{text: "1000"}], 10);
        expect(plain).toBeGreaterThan(estimateLabelWidth([{text: "10"}], 10));
        expect(estimateLabelWidth([{text: "10"}, {text: "00", script: "sup"}], 10)).toBeLessThan(plain);
    });
});
