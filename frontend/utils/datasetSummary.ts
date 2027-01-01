/* The sentence a dataset row says about who published or created a dataset,
   and how many measurements it contains (ce-ui#398), and the date and byline
   of the dataset as the list shows them. */

/** A date as the rows show it, e.g. "2026-01-02" (UTC), or null if there is none. */
export function formatDatasetDate(dateTime: string | null | undefined): string | null {
    if (dateTime == null) {
        return null;
    }
    const date = new Date(dateTime);
    return isNaN(date.getTime()) ? null : date.toISOString().substring(0, 10);
}

export interface DatasetDate {
    // What the date is the date of: "Published", "Modified" or "Created"
    label: string;
    date: string;
    // Every date of the dataset, for a tooltip
    title: string;
}

/* A dataset is saved more than once while it is created, so its two dates
   are never the same instant: a change counts from a minute after creation */
const CREATION_TAKES = 60 * 1000;  // milliseconds

function timeOf(dateTime: string | null | undefined): number | null {
    const time = dateTime == null ? NaN : new Date(dateTime).getTime();
    return isNaN(time) ? null : time;
}

/**
 * The one date a list shows for a dataset, and sorts by: the latest thing that
 * happened to it. A published dataset has the date of its publication: it is
 * a copy made at that moment and cannot change. An unpublished one has the
 * later of the dates it was created and last modified, which the server need
 * not keep in that order (an import can carry the date of creation); it was
 * modified if that happened after it was created, be it on the same day. Null
 * if no date can be read.
 *
 * `title` has every date that can be read, for a tooltip. The server orders by
 * the same date (`order=date`).
 */
export function datasetDate(dataset: any): DatasetDate | null {
    const published = formatDatasetDate(dataset?.publication?.datetime);
    const created = formatDatasetDate(dataset?.created_at);
    const modified = formatDatasetDate(dataset?.updated_at);
    const title = [
        published != null ? `Published ${published}` : null,
        created != null ? `Created ${created}` : null,
        modified != null ? `Modified ${modified}` : null
    ].filter(part => part != null).join(" · ");
    if (published != null) {
        return {label: "Published", date: published, title};
    }
    const createdAt = timeOf(dataset?.created_at);
    const modifiedAt = timeOf(dataset?.updated_at);
    if (modified != null && (createdAt == null || modifiedAt! > createdAt + CREATION_TAKES)) {
        return {label: "Modified", date: modified, title};
    }
    if (created != null) {
        return {label: "Created", date: created, title};
    }
    return null;
}

/**
 * Who a dataset is by, as a list shows it in one line: the authors of a
 * published dataset ("A, B and 3 more" beyond `limit` names), the creator of an
 * unpublished one. Empty if neither is known.
 */
export function datasetByline(dataset: any, limit: number = 2): string {
    const authors: string[] = (dataset?.publication?.authors_json ?? [])
        .map((author: any) => `${author.first_name ?? ""} ${author.last_name ?? ""}`.trim())
        .filter((name: string) => name !== "");
    if (authors.length > 0) {
        const more = authors.length - limit;
        return more > 0
            ? `${authors.slice(0, limit).join(", ")} and ${more} more`
            : authors.join(", ");
    }
    return dataset?.created_by?.name ?? "";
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
