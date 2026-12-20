import {describe, expect, it} from "vitest";

import {
    type Attachment,
    fileExtension,
    fileIcon,
    filenameProblem,
    filterAttachments,
    isUploaded,
    sortAttachments,
    stemSelection,
    totalSize,
    MAX_FILENAME_LENGTH,
    uniqueFilename,
} from "./attachments";

function attachment(filename: string, extra: Partial<Attachment> = {}): Attachment {
    return {
        url: `/files/manifest/${filename}/`,
        id: 1,
        filename,
        file: `/media/${filename}`,
        created: "2026-12-01T10:00:00Z",
        ...extra,
    };
}

describe("fileExtension", () => {
    it("is the lower-case extension without the dot", () => {
        expect(fileExtension("Report.PDF")).toBe("pdf");
        expect(fileExtension("archive.tar.gz")).toBe("gz");
    });

    it("is empty for a name without one, or a dot file", () => {
        expect(fileExtension("README")).toBe("");
        expect(fileExtension(".bashrc")).toBe("");
    });
});

describe("fileIcon", () => {
    it("is chosen by the extension", () => {
        expect(fileIcon("spec.pdf")).toBe("fa-file-pdf");
        expect(fileIcon("photo.JPG")).toBe("fa-file-image");
        expect(fileIcon("data.csv")).toBe("fa-file-csv");
    });

    it("falls back to a plain file", () => {
        expect(fileIcon("unknown.xyz")).toBe("fa-file");
        expect(fileIcon("README")).toBe("fa-file");
    });
});

describe("isUploaded", () => {
    it("is false while the file has not arrived", () => {
        expect(isUploaded(attachment("a.txt"))).toBe(true);
        expect(isUploaded(attachment("a.txt", {file: null}))).toBe(false);
    });
});

describe("filterAttachments", () => {
    const list = [
        attachment("Spec sheet.pdf"),
        attachment("photo.png", {note: "Defect near the SPECimen edge"}),
        attachment("notes.txt"),
    ];

    it("matches the name and the note, ignoring case", () => {
        expect(filterAttachments(list, "spec").map(a => a.filename))
            .toEqual(["Spec sheet.pdf", "photo.png"]);
    });

    it("keeps everything for an empty query", () => {
        expect(filterAttachments(list, "  ")).toBe(list);
    });
});

describe("sortAttachments", () => {
    const list = [
        attachment("b10.txt", {size: 5, created: "2026-12-03T00:00:00Z"}),
        attachment("b9.txt", {size: null, created: "2026-12-01T00:00:00Z"}),
        attachment("A.txt", {size: 100, created: "2026-12-02T00:00:00Z"}),
    ];
    const names = (l: Attachment[]) => l.map(a => a.filename);

    it("sorts names naturally and case-insensitively", () => {
        expect(names(sortAttachments(list, "name"))).toEqual(["A.txt", "b9.txt", "b10.txt"]);
        expect(names(sortAttachments(list, "name", false))).toEqual(["b10.txt", "b9.txt", "A.txt"]);
    });

    it("puts files of unknown size last in either direction", () => {
        expect(names(sortAttachments(list, "size"))).toEqual(["b10.txt", "A.txt", "b9.txt"]);
        expect(names(sortAttachments(list, "size", false))).toEqual(["A.txt", "b10.txt", "b9.txt"]);
    });

    it("sorts by upload time", () => {
        expect(names(sortAttachments(list, "created", false))).toEqual(["b10.txt", "A.txt", "b9.txt"]);
    });

    it("leaves its argument alone", () => {
        sortAttachments(list, "name");
        expect(names(list)).toEqual(["b10.txt", "b9.txt", "A.txt"]);
    });
});

describe("totalSize", () => {
    it("adds the sizes that are known", () => {
        expect(totalSize([attachment("a", {size: 3}), attachment("b", {size: null}),
            attachment("c", {size: 4})])).toBe(7);
    });
});

describe("uniqueFilename", () => {
    it("keeps a free name", () => {
        expect(uniqueFilename("a.txt", new Set(["b.txt"]))).toBe("a.txt");
    });

    it("numbers a taken name before its extension", () => {
        expect(uniqueFilename("a.txt", new Set(["a.txt", "a (2).txt"]))).toBe("a (3).txt");
        expect(uniqueFilename("README", new Set(["README"]))).toBe("README (2)");
    });

    it("shortens the name to make room for the counter", () => {
        const long = "a".repeat(251) + ".txt";
        const unique = uniqueFilename(long, new Set([long]));
        expect(unique).toBe("a".repeat(247) + " (2).txt");
        expect(unique.length).toBe(MAX_FILENAME_LENGTH);
        expect(filenameProblem(unique, new Set([long]))).toBeNull();
    });

    it("shortens an extension too long to leave room", () => {
        const long = "a." + "b".repeat(253);
        const unique = uniqueFilename(long, new Set([long]));
        expect(unique).toBe(long.slice(0, 251) + " (2)");
        expect(unique.length).toBe(MAX_FILENAME_LENGTH);
    });

    it("does not split a character outside the basic plane", () => {
        const long = "\u{1F600}".repeat(125) + "a.txt";  // 255 code units; 247 cuts a pair
        const unique = uniqueFilename(long, new Set([long]));
        expect(unique.endsWith(" (2).txt")).toBe(true);
        expect(unique).toBe("\u{1F600}".repeat(123) + " (2).txt");
        expect(/[\uD800-\uDBFF] \(/.test(unique)).toBe(false);
    });
});

describe("filenameProblem", () => {
    const taken = new Set(["a.txt", "b.txt"]);

    it("accepts a free name and the attachment's own name", () => {
        expect(filenameProblem("c.txt", taken, "a.txt")).toBeNull();
        expect(filenameProblem("a.txt", taken, "a.txt")).toBeNull();
    });

    it("rejects empty names, paths and taken names", () => {
        expect(filenameProblem("  ", taken)).toMatch(/empty/);
        expect(filenameProblem("x/y.txt", taken)).toMatch(/slash/);
        expect(filenameProblem("x\\y.txt", taken)).toMatch(/slash/);
        expect(filenameProblem("..", taken)).toMatch(/reserved/);
        expect(filenameProblem("b.txt", taken, "a.txt")).toMatch(/Another/);
        expect(filenameProblem("x".repeat(256), taken)).toMatch(/255/);
    });
});

describe("stemSelection", () => {
    it("selects the name without the extension", () => {
        expect(stemSelection("spec sheet.pdf")).toEqual([0, 10]);
        expect(stemSelection("README")).toEqual([0, 6]);
        expect(stemSelection(".env")).toEqual([0, 4]);
    });
});
