/* The sentence a dataset row says about who published or created a dataset,
   and how many measurements it contains (ce-ui#398), and the dates of the
   dataset, which the row lists on a line of their own. */

/** A date as the rows show it, e.g. "2026-01-02" (UTC), or null if there is none. */
export function formatDatasetDate(dateTime: string | null | undefined): string | null {
    if (dateTime == null) {
        return null;
    }
    const date = new Date(dateTime);
    return isNaN(date.getTime()) ? null : date.toISOString().substring(0, 10);
}

/**
 * The dates of a dataset, in the order they are shown. A published dataset has
 * the date of its publication: it is a copy made at that moment and cannot
 * change, so its other dates say nothing more. An unpublished one has the date
 * it was created and, if that is another day, the date it was last modified.
 */
export function datasetDates(dataset: any): {label: string, date: string}[] {
    const published = formatDatasetDate(dataset?.publication?.datetime);
    if (published != null) {
        return [{label: "Published", date: published}];
    }
    const dates: {label: string, date: string}[] = [];
    const created = formatDatasetDate(dataset?.created_at);
    if (created != null) {
        dates.push({label: "Created", date: created});
    }
    const modified = formatDatasetDate(dataset?.updated_at);
    if (modified != null && modified !== created) {
        dates.push({label: "Last modified", date: modified});
    }
    return dates;
}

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
 * Leaves out "on …" if the date is not given.
 */
export function describePublishedDataset(date: string | null | undefined,
                                         count: number | null | undefined): {before: string, after: string} {
    return {
        before: "This digital surface twin was published by ",
        after: withCount(date != null ? ` on ${date}` : "", count)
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
