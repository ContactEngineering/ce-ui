/* The sentence a dataset row says about who published or created a dataset,
   and how many measurements it contains (ce-ui#398). */

/** "contains 3 measurements", "contains 1 measurement", "contains no measurements" */
export function measurementCountClause(count: number): string {
    if (count === 0) {
        return "contains no measurements";
    }
    return `contains ${count} measurement${count === 1 ? "" : "s"}`;
}

/** Appends the count to a sentence, or ends it, if the count is unknown. */
function withCount(sentence: string, count: number | null | undefined): string {
    return count == null ? `${sentence}.` : `${sentence} and ${measurementCountClause(count)}.`;
}

/**
 * The sentence for a published dataset:
 * "This digital surface twin was published by A, B on 2026-01-02 and contains 3 measurements."
 * Returns what goes before and after the authors, whose names are links.
 */
export function describePublishedDataset(date: string,
                                         count: number | null | undefined): {before: string, after: string} {
    return {
        before: "This digital surface twin was published by ",
        after: withCount(` on ${date}`, count)
    };
}

/**
 * The sentence for an unpublished dataset:
 * "This digital surface twin is unpublished. It was created by C on 2026-01-02 and contains 3 measurements."
 * Returns what goes before and after the creator, whose name is a link. Without
 * a creator there is no "by", and the two parts join to the whole sentence.
 * Leaves out "on …" if the date is unknown.
 */
export function describeUnpublishedDataset(hasCreator: boolean,
                                           date: string | null | undefined,
                                           count: number | null | undefined): {before: string, after: string} {
    const unpublished = "This digital surface twin is unpublished";
    if (!hasCreator && date == null) {
        return {before: withCount(unpublished, count), after: ""};
    }
    return {
        before: `${unpublished}. It was created${hasCreator ? " by " : ""}`,
        after: withCount(date != null ? ` on ${date}` : "", count)
    };
}
