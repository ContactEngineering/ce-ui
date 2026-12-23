/**
 * Citations of the DOIs in an analysis' bibliography.
 *
 * The server keeps the metadata of each DOI, looked up on doi.org by a daily
 * task, and returns the parts of a compact physics-style citation for it, or
 * null if it has none (yet). These helpers turn the parts into text segments.
 */

export interface CitationParts {
    authors: string | null;
    title: string | null;
    journal: string | null;
    volume: string | null;
    page: string | null;
    year: number | null;
}

export type CitationStyle = "plain" | "italic" | "bold";

export interface CitationSegment {
    text: string;
    style: CitationStyle;
}

export const CITATIONS_URL = "/ui/citations/";

/** The URL that returns the citations of `dois`. */
export function citationsUrl(dois: string[]): string {
    const query = new URLSearchParams();
    for (const doi of dois) {
        query.append("doi", doi);
    }
    return `${CITATIONS_URL}?${query.toString()}`;
}

export type Citations = Record<string, CitationParts | null>;

/**
 * Returns a function that loads the citations of a list of DOIs and passes them
 * to `show`. The same list is requested once, unless the request failed. If the
 * list changes while a request is pending, its late outcome is ignored.
 */
export function citationLoader(
    get: (dois: string[]) => Promise<Citations>,
    show: (citations: Citations) => void
): (dois: string[]) => Promise<void> {
    let latest: {key: string} | null = null;

    return async (dois) => {
        const key = JSON.stringify(dois);
        if (dois.length === 0 || key === latest?.key) {
            return;
        }
        const request = latest = {key};
        try {
            const citations = await get(dois);
            if (request === latest) {
                show(citations);
            }
        } catch {
            // Bare DOIs are a complete bibliography, just a less readable one
            if (request === latest) {
                latest = null;
            }
        }
    };
}

/**
 * Split a citation into segments,
 *
 *     A. Author and B. Author, Title, *Journal* **Vol**, page (year)
 *
 * leaving out whatever the metadata does not have. Returns an empty list for a
 * missing citation, which the bibliography shows as the bare DOI.
 */
export function citationSegments(citation: CitationParts | null | undefined): CitationSegment[] {
    if (citation == null) {
        return [];
    }
    // Groups separated by commas; the journal group holds journal, volume and page
    const groups: CitationSegment[][] = [];
    if (citation.authors) {
        groups.push([{text: citation.authors, style: "plain"}]);
    }
    if (citation.title) {
        groups.push([{text: citation.title, style: "plain"}]);
    }
    const source: CitationSegment[] = [];
    if (citation.journal) {
        source.push({text: citation.journal, style: "italic"});
    }
    if (citation.volume) {
        if (source.length > 0) {
            source.push({text: " ", style: "plain"});
        }
        source.push({text: citation.volume, style: "bold"});
    }
    if (citation.page) {
        source.push({text: source.length > 0 ? `, ${citation.page}` : citation.page, style: "plain"});
    }
    if (source.length > 0) {
        groups.push(source);
    }
    if (groups.length === 0) {
        return [];
    }
    const segments: CitationSegment[] = [];
    groups.forEach((group, i) => {
        if (i > 0) {
            segments.push({text: ", ", style: "plain"});
        }
        segments.push(...group);
    });
    if (citation.year != null) {
        segments.push({text: ` (${citation.year})`, style: "plain"});
    }
    return segments;
}
