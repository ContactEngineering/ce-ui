/**
 * Author metadata handling for the publication wizard.
 */

export interface Person {
    firstName: string;
    firstNameValid: boolean | null;
    lastName: string;
    lastNameValid: boolean | null;
    orcidId: string;
    orcidIdValid: boolean | null;
}

export interface Affiliation {
    name: string;
    nameValid: boolean | null;
    rorId: string;
    rorIdValid: boolean | null;
}

export interface Author {
    person: Person;
    affiliations: Affiliation[];
}

const orcidIdRegex = /^(\d{4}-){3}\d{3}(\d|X)$/;
const rorIdRegex = /^0[a-z|0-9]{6}[0-9]{2}$/;

export function isValidOrcidId(orcidId: string): boolean {
    return orcidIdRegex.test(orcidId);
}

export function isValidRorId(rorId: string): boolean {
    return rorIdRegex.test(rorId);
}

export function emptyPerson(): Person {
    return {
        firstName: "",
        firstNameValid: null,
        lastName: "",
        lastNameValid: null,
        orcidId: "",
        orcidIdValid: null
    };
}

export function emptyAuthor(): Author {
    return {
        person: emptyPerson(),
        affiliations: []
    };
}

export function emptyAffiliation(): Affiliation {
    return {
        name: "",
        nameValid: null,
        rorId: "",
        rorIdValid: null
    };
}

/**
 * Validate an author list in place: the `*Valid` flags of each author and
 * affiliation are updated (they drive the highlighting of the input fields).
 *
 * @returns true if all authors and affiliations are valid.
 */
export function validateAuthors(authors: Author[]): boolean {
    for (const author of authors) {
        author.person.firstNameValid = author.person.firstName !== "";
        author.person.lastNameValid = author.person.lastName !== "";
        author.person.orcidIdValid =
            author.person.orcidId === "" || isValidOrcidId(author.person.orcidId);
        for (const affiliation of author.affiliations) {
            affiliation.nameValid = affiliation.name !== "";
            affiliation.rorIdValid =
                affiliation.rorId === "" || isValidRorId(affiliation.rorId);
        }
    }
    return authors.every(x =>
        x.person.firstNameValid &&
        x.person.lastNameValid &&
        x.person.orcidIdValid &&
        x.affiliations.every(y => y.nameValid && y.rorIdValid));
}

/** Format an author list the way it will appear in the citation. */
export function formatAuthorList(authors: Author[]): string {
    return authors
        .map(author => `${author.person.firstName} ${author.person.lastName}`)
        .join(", ");
}

/**
 * Affiliation as stored by the backend (`authors_json` of a publication) and
 * as expected by the publish endpoint.
 */
export interface AffiliationJson {
    name: string;
    ror_id?: string | null;
}

/**
 * Author as stored by the backend (`authors_json` of a publication) and as
 * expected by the publish endpoint.
 */
export interface AuthorJson {
    first_name: string;
    last_name: string;
    orcid_id?: string | null;
    affiliations?: AffiliationJson[] | null;
}

/** Convert authors from the wizard to the structure the publish endpoint expects. */
export function authorsToJson(authors: Author[]): AuthorJson[] {
    return authors.map(author => ({
        first_name: author.person.firstName,
        last_name: author.person.lastName,
        orcid_id: author.person.orcidId,
        affiliations: author.affiliations.map(affiliation => ({
            name: affiliation.name,
            ror_id: affiliation.rorId
        }))
    }));
}

/**
 * Convert the authors of a publication (`authors_json`) to wizard authors, for
 * prefilling the authors of a new version. Optional identifiers the backend
 * stores as null become empty strings, and validation flags are reset so that
 * nothing is highlighted before the user continues.
 */
export function authorsFromJson(authors: AuthorJson[] | null | undefined): Author[] {
    return (authors ?? []).map(author => ({
        person: {
            ...emptyPerson(),
            firstName: author.first_name ?? "",
            lastName: author.last_name ?? "",
            orcidId: author.orcid_id ?? ""
        },
        affiliations: (author.affiliations ?? []).map(affiliation => ({
            ...emptyAffiliation(),
            name: affiliation.name ?? "",
            rorId: affiliation.ror_id ?? ""
        }))
    }));
}

/**
 * A copy of `authors` that shares no object with them, made of plain objects.
 * `structuredClone` cannot copy a list held by Vue, which is a reactive proxy.
 */
export function copyAuthors(authors: Author[]): Author[] {
    return authors.map(({person, affiliations}) => ({
        person: {...person},
        affiliations: affiliations.map(affiliation => ({...affiliation}))
    }));
}

/**
 * Whether an author list is still as the wizard starts it: a single author
 * with nothing filled in. Prefilled authors only replace such a list, so that
 * nothing the user has typed is overwritten.
 */
export function isPristineAuthorList(authors: Author[]): boolean {
    if (authors.length !== 1) {
        return false;
    }
    const [{person, affiliations}] = authors;
    return person.firstName === "" && person.lastName === "" &&
        person.orcidId === "" && affiliations.length === 0;
}
