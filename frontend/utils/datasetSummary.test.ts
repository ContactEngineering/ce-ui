import {describe, expect, it} from "vitest";

import {
    describePublishedDataset,
    describeUnpublishedDataset,
    measurementCountClause
} from "@/utils/datasetSummary";

describe("measurementCountClause", () => {
    it("uses the plural for several measurements", () => {
        expect(measurementCountClause(3)).toBe("contains 3 measurements");
    });

    it("uses the singular for one measurement", () => {
        expect(measurementCountClause(1)).toBe("contains 1 measurement");
    });

    it("says 'no measurements' for none", () => {
        expect(measurementCountClause(0)).toBe("contains no measurements");
    });
});

describe("describePublishedDataset", () => {
    /** The sentence as it reads with the names in place. */
    function sentence(authors: string, date: string, count: number | undefined) {
        const {before, after} = describePublishedDataset(date, count);
        return before + authors + after;
    }

    it("names the authors, the date and the count", () => {
        expect(sentence("Ada Lovelace, Alan Turing", "2026-01-02", 3)).toBe(
            "This digital surface twin was published by Ada Lovelace, Alan Turing on 2026-01-02 " +
            "and contains 3 measurements.");
    });

    it("uses the singular for one measurement", () => {
        expect(sentence("Ada Lovelace", "2026-01-02", 1)).toBe(
            "This digital surface twin was published by Ada Lovelace on 2026-01-02 " +
            "and contains 1 measurement.");
    });

    it("leaves out the count if it is unknown", () => {
        expect(sentence("Ada Lovelace", "2026-01-02", undefined)).toBe(
            "This digital surface twin was published by Ada Lovelace on 2026-01-02.");
    });
});

describe("describeUnpublishedDataset", () => {
    /** The sentence as it reads with the name in place. */
    function sentence(creator: string | null, date: string | null | undefined, count: number | undefined) {
        const {before, after} = describeUnpublishedDataset(creator != null, date, count);
        return before + (creator ?? "") + after;
    }

    it("names the creator, the date and the count", () => {
        expect(sentence("Ada Lovelace", "2026-01-02", 3)).toBe(
            "This digital surface twin is unpublished. It was created by Ada Lovelace " +
            "on 2026-01-02 and contains 3 measurements.");
    });

    it("leaves out the creator if it is unknown", () => {
        expect(sentence(null, "2026-01-02", 1)).toBe(
            "This digital surface twin is unpublished. It was created on 2026-01-02 " +
            "and contains 1 measurement.");
    });

    it("leaves out the date if it is unknown", () => {
        expect(sentence("Ada Lovelace", null, 0)).toBe(
            "This digital surface twin is unpublished. It was created by Ada Lovelace " +
            "and contains no measurements.");
    });

    it("says only that it is unpublished if neither creator nor date is known", () => {
        expect(sentence(null, null, 2)).toBe(
            "This digital surface twin is unpublished and contains 2 measurements.");
        expect(sentence(null, undefined, undefined)).toBe(
            "This digital surface twin is unpublished.");
    });
});
