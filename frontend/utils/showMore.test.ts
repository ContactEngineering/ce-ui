import {describe, expect, it} from "vitest";

import {nextStep, refreshRequests} from "@/utils/showMore";

describe("nextStep", () => {
    it("is a full step while that many entries are left", () => {
        expect(nextStep(25, 312, 25)).toBe(25);
    });

    it("is what is left at the end of the list", () => {
        expect(nextStep(300, 312, 25)).toBe(12);
    });

    it("is zero once everything is shown", () => {
        expect(nextStep(312, 312, 25)).toBe(0);
        // The list shrank on the server while it was shown
        expect(nextStep(30, 28, 25)).toBe(0);
    });
});

describe("refreshRequests", () => {
    it("asks for a short list in one request", () => {
        expect(refreshRequests(25, 100)).toEqual([[0, 25]]);
    });

    it("splits a long list at the limit of a request", () => {
        expect(refreshRequests(230, 100)).toEqual([[0, 100], [100, 100], [200, 30]]);
    });

    it("asks for nothing when nothing is shown", () => {
        expect(refreshRequests(0, 100)).toEqual([]);
    });
});
