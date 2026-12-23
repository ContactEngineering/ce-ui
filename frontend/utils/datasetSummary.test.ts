import {describe, expect, it} from "vitest";

import {
    datasetDates,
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

describe("datasetDates", () => {
    it("gives an unpublished dataset the date it was created", () => {
        expect(datasetDates({created_at: "2026-01-02T10:00:00Z", updated_at: "2026-01-02T12:00:00Z"}))
            .toEqual([{label: "Created", date: "2026-01-02"}]);
    });

    it("adds the date of the last change if that is another day", () => {
        expect(datasetDates({created_at: "2026-01-02T10:00:00Z", updated_at: "2026-03-04T12:00:00Z"}))
            .toEqual([{label: "Created", date: "2026-01-02"}, {label: "Last modified", date: "2026-03-04"}]);
    });

    it("gives a published dataset the date of its publication only", () => {
        expect(datasetDates({
            created_at: "2026-01-02T10:00:00Z",
            updated_at: "2026-03-04T12:00:00Z",
            publication: {datetime: "2026-01-02T10:00:01Z"}
        })).toEqual([{label: "Published", date: "2026-01-02"}]);
    });

    it("leaves out dates that are missing or cannot be read", () => {
        expect(datasetDates({})).toEqual([]);
        expect(datasetDates(null)).toEqual([]);
        expect(datasetDates({created_at: "not a date", publication: null})).toEqual([]);
    });
});

describe("describePublishedDataset without a date", () => {
    it("leaves out the date", () => {
        const {before, after} = describePublishedDataset(null, 2);
        expect(before + "Ada Lovelace" + after).toBe(
            "This digital surface twin was published by Ada Lovelace and contains 2 measurements.");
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
