import {describe, expect, it} from "vitest";
import {isProxy, ref} from "vue";

import {
    authorsFromJson,
    authorsToJson,
    copyAuthors,
    emptyAffiliation,
    emptyAuthor,
    formatAuthorList,
    isPristineAuthorList,
    isValidOrcidId,
    isValidRorId,
    validateAuthors
} from "@/utils/authors";

function author(firstName: string, lastName: string, orcidId: string = "") {
    const a = emptyAuthor();
    a.person.firstName = firstName;
    a.person.lastName = lastName;
    a.person.orcidId = orcidId;
    return a;
}

describe("isValidOrcidId", () => {
    it("accepts well-formed ORCID iDs", () => {
        expect(isValidOrcidId("0000-0002-1825-0097")).toBe(true);
        expect(isValidOrcidId("0000-0002-1825-009X")).toBe(true);
    });

    it("rejects malformed ORCID iDs", () => {
        expect(isValidOrcidId("0000-0002-1825-09")).toBe(false);
        expect(isValidOrcidId("0000000218250097")).toBe(false);
        expect(isValidOrcidId("")).toBe(false);
    });
});

describe("isValidRorId", () => {
    it("accepts well-formed ROR iDs", () => {
        expect(isValidRorId("05x2bcf33")).toBe(true);
    });

    it("rejects malformed ROR iDs", () => {
        expect(isValidRorId("15x2bcf33")).toBe(false);  // must start with 0
        expect(isValidRorId("05x2bcf3")).toBe(false);  // too short
        expect(isValidRorId("")).toBe(false);
    });
});

describe("validateAuthors", () => {
    it("accepts a complete author without ORCID iD", () => {
        const authors = [author("Ada", "Lovelace")];
        expect(validateAuthors(authors)).toBe(true);
        expect(authors[0].person.firstNameValid).toBe(true);
        expect(authors[0].person.lastNameValid).toBe(true);
        expect(authors[0].person.orcidIdValid).toBe(true);
    });

    it("rejects missing names and flags the offending fields", () => {
        const authors = [author("", "Lovelace")];
        expect(validateAuthors(authors)).toBe(false);
        expect(authors[0].person.firstNameValid).toBe(false);
        expect(authors[0].person.lastNameValid).toBe(true);
    });

    it("rejects malformed ORCID iDs", () => {
        expect(validateAuthors([author("Ada", "Lovelace", "not-an-orcid")])).toBe(false);
        expect(validateAuthors([author("Ada", "Lovelace", "0000-0002-1825-0097")])).toBe(true);
    });

    it("validates affiliations", () => {
        const a = author("Ada", "Lovelace");
        a.affiliations.push(emptyAffiliation());
        expect(validateAuthors([a])).toBe(false);  // affiliation name missing
        a.affiliations[0].name = "University of London";
        expect(validateAuthors([a])).toBe(true);
        a.affiliations[0].rorId = "invalid";
        expect(validateAuthors([a])).toBe(false);
    });
});

describe("formatAuthorList", () => {
    it("joins authors with commas", () => {
        expect(formatAuthorList([author("Ada", "Lovelace"), author("Charles", "Babbage")]))
            .toBe("Ada Lovelace, Charles Babbage");
    });
});

describe("authorsFromJson", () => {
    it("maps the stored authors of a publication to wizard authors", () => {
        const authors = authorsFromJson([
            {
                first_name: "Hermione",
                last_name: "Granger",
                orcid_id: "9999-9999-9999-999X",
                affiliations: [{name: "Hogwarts", ror_id: null}]
            },
            {
                first_name: "Harry",
                last_name: "Potter",
                orcid_id: null,
                affiliations: [{name: "University of Freiburg", ror_id: "0245cg223"}]
            }
        ]);

        expect(authors).toEqual([
            {
                person: {
                    firstName: "Hermione", firstNameValid: null,
                    lastName: "Granger", lastNameValid: null,
                    orcidId: "9999-9999-9999-999X", orcidIdValid: null
                },
                affiliations: [{name: "Hogwarts", nameValid: null, rorId: "", rorIdValid: null}]
            },
            {
                person: {
                    firstName: "Harry", firstNameValid: null,
                    lastName: "Potter", lastNameValid: null,
                    orcidId: "", orcidIdValid: null
                },
                affiliations: [{
                    name: "University of Freiburg", nameValid: null,
                    rorId: "0245cg223", rorIdValid: null
                }]
            }
        ]);
    });

    it("tolerates missing optional fields and missing input", () => {
        expect(authorsFromJson([{first_name: "A", last_name: "B"}])).toEqual([
            {...author("A", "B"), affiliations: []}
        ]);
        expect(authorsFromJson(null)).toEqual([]);
        expect(authorsFromJson(undefined)).toEqual([]);
    });

    it("round-trips through authorsToJson", () => {
        const json = [
            {
                first_name: "Harry",
                last_name: "Potter",
                orcid_id: "9999-9999-9999-9999",
                affiliations: [
                    {name: "University of Freiburg", ror_id: "0245cg223"},
                    {name: "Hogwarts", ror_id: ""}
                ]
            }
        ];
        expect(authorsToJson(authorsFromJson(json))).toEqual(json);
    });

    it("prefills authors that pass validation", () => {
        const authors = authorsFromJson([
            {first_name: "A", last_name: "B", orcid_id: null,
             affiliations: [{name: "Hogwarts", ror_id: null}]}
        ]);
        expect(validateAuthors(authors)).toBe(true);
    });
});

describe("authorsToJson", () => {
    it("maps wizard authors to the structure the publish endpoint expects", () => {
        const a = author("Jane", "Doe", "0000-0002-1825-0097");
        a.affiliations.push({...emptyAffiliation(), name: "Uni", rorId: "0245cg223"});
        expect(authorsToJson([a, author("John", "Roe")])).toEqual([
            {
                first_name: "Jane",
                last_name: "Doe",
                orcid_id: "0000-0002-1825-0097",
                affiliations: [{name: "Uni", ror_id: "0245cg223"}]
            },
            {first_name: "John", last_name: "Roe", orcid_id: "", affiliations: []}
        ]);
    });
});

describe("isPristineAuthorList", () => {
    it("is true for the list the wizard starts with", () => {
        expect(isPristineAuthorList([emptyAuthor()])).toBe(true);
    });

    it("is false once anything was entered", () => {
        expect(isPristineAuthorList([author("Jane", "")])).toBe(false);
        expect(isPristineAuthorList([author("", "", "0000-0002-1825-0097")])).toBe(false);
        const withAffiliation = emptyAuthor();
        withAffiliation.affiliations.push(emptyAffiliation());
        expect(isPristineAuthorList([withAffiliation])).toBe(false);
        expect(isPristineAuthorList([emptyAuthor(), emptyAuthor()])).toBe(false);
        expect(isPristineAuthorList([])).toBe(false);
    });
});

describe("copyAuthors", () => {
    it("copies a list held by Vue, which structuredClone cannot", () => {
        const held = ref(authorsFromJson([
            {first_name: "Ada", last_name: "Lovelace", affiliations: [{name: "Analytical Engines"}]}
        ]));
        expect(() => structuredClone(held.value)).toThrow();
        const copy = copyAuthors(held.value);
        expect(copy).toEqual(held.value);
        expect(isProxy(copy)).toBe(false);
        expect(isProxy(copy[0].person)).toBe(false);
        expect(isProxy(copy[0].affiliations[0])).toBe(false);
    });

    it("shares no object with the list it copies", () => {
        const authors = authorsFromJson([
            {first_name: "Ada", last_name: "Lovelace", affiliations: [{name: "Analytical Engines"}]}
        ]);
        const copy = copyAuthors(authors);
        copy[0].person.firstName = "Augusta";
        copy[0].affiliations[0].name = "Babbage & Co";
        copy[0].affiliations.push(emptyAffiliation());
        expect(authors[0].person.firstName).toBe("Ada");
        expect(authors[0].affiliations).toEqual([
            {...emptyAffiliation(), name: "Analytical Engines"}
        ]);
    });
});
