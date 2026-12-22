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
