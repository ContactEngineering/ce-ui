/**
 * Citations of the papers that analyses ask to be cited, in the compact style of
 * physics journals:
 *
 *     T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5,
 *     013001 (2017)
 *
 * The analysis cards receive the papers as `references` (topobank-rest-api);
 * the fields of the citation are null for a paper that topobank does not know,
 * which is then cited by its link only.
 */

export interface Reference {
    doi: string;
    /** The link that resolves the DOI to the paper */
    url: string;
    authors: string[] | null;
    /** Abbreviated journal name */
    journal: string | null;
    volume: string | null;
    /** First page or article number */
    page: string | null;
    year: number | null;
}

/** The parts of a citation, for markup: the journal is set in italics and the
 * volume in bold. */
export interface CitationParts {
    authors: string;
    journal: string;
    volume: string;
    page: string;
    year: string;
}

/** The parts of the citation of a paper, or null if the paper is not known. */
export function citationParts(reference: Reference): CitationParts | null {
    if (reference.authors == null || reference.authors.length === 0 || reference.journal == null) {
        return null;
    }
    return {
        authors: reference.authors.join(", "),
        journal: reference.journal,
        volume: reference.volume ?? "",
        page: reference.page ?? "",
        year: reference.year != null ? String(reference.year) : "",
    };
}

/** The citation as plain text, without the DOI, or null if the paper is not
 * known. */
export function citationText(reference: Reference): string | null {
    const parts = citationParts(reference);
    if (parts == null) {
        return null;
    }
    return `${parts.authors}, ${parts.journal} ${parts.volume}, ${parts.page} (${parts.year})`;
}

/** The citation followed by the link to the paper, or only the link if the
 * paper is not known. */
export function cite(reference: Reference): string {
    const text = citationText(reference);
    return text == null ? reference.url : `${text}, ${reference.url}`;
}

/** References from bare DOIs, which are cited by their links only; for
 * responses that list no `references`. */
export function referencesFromDois(dois: string[]): Reference[] {
    return dois.map(doi => ({
        doi,
        url: `https://doi.org/${doi}`,
        authors: null,
        journal: null,
        volume: null,
        page: null,
        year: null,
    }));
}

/** The references of a card's response: its `references`, or its `dois` if it
 * has none. */
export function referencesOf(data: { references?: Reference[], dois?: string[] }): Reference[] {
    return data.references ?? referencesFromDois(data.dois ?? []);
}
