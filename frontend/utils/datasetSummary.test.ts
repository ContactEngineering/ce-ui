import {describe, expect, it} from "vitest";

import {
    datasetByline,
    datasetDate,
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

describe("datasetDate", () => {
    it("gives a dataset that was not changed the date it was created", () => {
        // Creating one saves it more than once, moments apart
        expect(datasetDate({created_at: "2026-01-02T10:00:00.100Z", updated_at: "2026-01-02T10:00:00.900Z"}))
            .toMatchObject({label: "Created", date: "2026-01-02"});
    });

    it("says a dataset changed later the same day was modified", () => {
        expect(datasetDate({created_at: "2026-01-02T10:00:00Z", updated_at: "2026-01-02T12:00:00Z"}))
            .toEqual({
                label: "Modified",
                date: "2026-01-02",
                title: "Created 2026-01-02 · Modified 2026-01-02"
            });
    });

    it("gives the date of the last change if that is a later day", () => {
        expect(datasetDate({created_at: "2026-01-02T10:00:00Z", updated_at: "2026-03-04T12:00:00Z"}))
            .toEqual({
                label: "Modified",
                date: "2026-03-04",
                title: "Created 2026-01-02 · Modified 2026-03-04"
            });
    });

    it("gives the later date if the dataset was created after its last change", () => {
        // As after an import that carries the date of creation
        expect(datasetDate({created_at: "2026-05-06T10:00:00Z", updated_at: "2026-03-04T12:00:00Z"}))
            .toMatchObject({label: "Created", date: "2026-05-06"});
    });

    it("gives a published dataset the date of its publication", () => {
        expect(datasetDate({
            created_at: "2026-01-02T10:00:00Z",
            updated_at: "2026-03-04T12:00:00Z",
            publication: {datetime: "2026-01-02T10:00:01Z"}
        })).toEqual({
            label: "Published",
            date: "2026-01-02",
            // The other dates are in the tooltip
            title: "Published 2026-01-02 · Created 2026-01-02 · Modified 2026-03-04"
        });
    });

    it("makes do with the date there is", () => {
        expect(datasetDate({updated_at: "2026-03-04T12:00:00Z"}))
            .toMatchObject({label: "Modified", date: "2026-03-04", title: "Modified 2026-03-04"});
    });

    it("is null if no date can be read", () => {
        expect(datasetDate({})).toBeNull();
        expect(datasetDate(null)).toBeNull();
        expect(datasetDate({created_at: "not a date", publication: null})).toBeNull();
    });
});

describe("datasetByline", () => {
    const author = (first_name: string, last_name: string) => ({first_name, last_name});

    it("names the creator of an unpublished dataset", () => {
        expect(datasetByline({created_by: {name: "Ada Lovelace"}})).toBe("Ada Lovelace");
    });

    it("names the authors of a published dataset, not who created it", () => {
        expect(datasetByline({
            created_by: {name: "Ada Lovelace"},
            publication: {authors_json: [author("Grace", "Hopper"), author("Alan", "Turing")]}
        })).toBe("Grace Hopper, Alan Turing");
    });

    it("counts the authors beyond the first few", () => {
        expect(datasetByline({
            publication: {authors_json: [author("A", "A"), author("B", "B"), author("C", "C"), author("D", "D")]}
        })).toBe("A A, B B and 2 more");
    });

    it("is empty if nobody is known", () => {
        expect(datasetByline({})).toBe("");
        expect(datasetByline({publication: {authors_json: []}})).toBe("");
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
