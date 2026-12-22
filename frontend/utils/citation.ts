/**
 * Citations of the works that analyses ask to be cited, in the compact style of
 * physics journals:
 *
 *     T. D. B. Jacobs, T. Junge, L. Pastewka, Surf. Topogr.: Metrol. Prop. 5,
 *     013001 (2017)
 *
 * The analysis cards receive them as `references` (topobank-rest-api). topobank
 * formats each citation and passes it on in segments, each plain, italic
 * (journal or book) or bold (volume of a journal), so that it can be set the way
 * journals do. A work that topobank does not know has no citation and is cited
 * by its link, or as recorded if it has no DOI.
 */

export interface CitationSegment {
    text: string;
    style: "italic" | "bold" | null;
}

export interface Reference {
    /** The reference as the analysis recorded it: a DOI or, for a work without
     * one, a short citation */
    doi: string;
    /** The link that resolves the DOI to the work; null if it is not a DOI */
    url: string | null;
    /** The citation of the work; null if it is not known */
    citation: CitationSegment[] | null;
}

/** The citation as plain text, or the reference as recorded if the work is not
 * known. */
export function citationText(reference: Reference): string {
    if (reference.citation == null) {
        return reference.doi;
    }
    return reference.citation.map(segment => segment.text).join("");
}

/** The citation as plain text followed by the link to the work. A work that is
 * not known is cited by its link, or as recorded if it has no DOI. */
export function cite(reference: Reference): string {
    if (reference.citation == null) {
        return reference.url ?? reference.doi;
    }
    const text = citationText(reference);
    return reference.url == null ? text : `${text}, ${reference.url}`;
}

function isDoi(reference: string): boolean {
    return reference.trim().startsWith("10.");
}

/** References from the bare entries an analysis recorded, without citations;
 * for responses that list no `references`. */
export function referencesFromDois(dois: string[]): Reference[] {
    return dois.map(doi => ({
        doi,
        url: isDoi(doi) ? `https://doi.org/${doi.trim()}` : null,
        citation: null,
    }));
}

/** The references of a card's response: its `references`, or its `dois` if it
 * has none. */
export function referencesOf(data: { references?: Reference[], dois?: string[] }): Reference[] {
    return data.references ?? referencesFromDois(data.dois ?? []);
}
