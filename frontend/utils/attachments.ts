/**
 * Helpers for the file manager of attachments: the files users attach to a
 * dataset or a measurement. The API lists a folder as `{filename: manifest}`.
 */

export interface Attachment {
    url: string;
    id: number;
    filename: string;
    file: string | null;
    size?: number | null;
    note?: string;
    created: string;
    updated?: string;
    uploaded_by?: string | null;
    upload_confirmed?: string | null;
}

export type AttachmentSortKey = "name" | "size" | "created";

const ICONS: [string[], string][] = [
    [["pdf"], "fa-file-pdf"],
    [["png", "jpg", "jpeg", "gif", "webp", "tif", "tiff", "bmp", "svg"], "fa-file-image"],
    [["doc", "docx", "odt", "rtf"], "fa-file-word"],
    [["xls", "xlsx", "ods"], "fa-file-excel"],
    [["ppt", "pptx", "odp"], "fa-file-powerpoint"],
    [["csv", "tsv"], "fa-file-csv"],
    [["zip", "gz", "tgz", "bz2", "xz", "7z", "rar", "tar"], "fa-file-zipper"],
    [["mp4", "mov", "avi", "mkv", "webm"], "fa-file-video"],
    [["txt", "md", "log", "dat"], "fa-file-lines"],
    [["py", "m", "ipynb", "json", "yaml", "yml", "xml", "html", "js", "ts", "c", "cpp", "h"], "fa-file-code"],
];

/** The extension of a file name, lower case and without the dot ("" for none). */
export function fileExtension(filename: string): string {
    const dot = filename.lastIndexOf(".");
    return dot > 0 ? filename.slice(dot + 1).toLowerCase() : "";
}

/** The FontAwesome icon class for a file, chosen by its extension. */
export function fileIcon(filename: string): string {
    const extension = fileExtension(filename);
    for (const [extensions, icon] of ICONS) {
        if (extensions.includes(extension)) {
            return icon;
        }
    }
    return "fa-file";
}

/** Whether the upload of an attachment has arrived in storage. */
export function isUploaded(attachment: Attachment): boolean {
    return attachment.file != null;
}

/** Attachments whose name or note contains `query`, ignoring case. */
export function filterAttachments(attachments: Attachment[], query: string): Attachment[] {
    const needle = query.trim().toLowerCase();
    if (needle === "") {
        return attachments;
    }
    return attachments.filter(a =>
        a.filename.toLowerCase().includes(needle)
        || (a.note ?? "").toLowerCase().includes(needle));
}

const collator = new Intl.Collator(undefined, {numeric: true, sensitivity: "base"});

/**
 * Attachments sorted by `key`; a copy, the argument is left alone. Ties, and
 * files whose size is not known, are ordered by name.
 */
export function sortAttachments(attachments: Attachment[], key: AttachmentSortKey,
                                ascending: boolean = true): Attachment[] {
    const byName = (a: Attachment, b: Attachment) => collator.compare(a.filename, b.filename);
    const compare = (a: Attachment, b: Attachment): number => {
        if (key === "size") {
            // Unknown sizes go last whatever the direction
            if (a.size == null || b.size == null) {
                return a.size == null && b.size == null ? 0 : (a.size == null ? 1 : -1) * (ascending ? 1 : -1);
            }
            return a.size - b.size;
        }
        if (key === "created") {
            return Date.parse(a.created) - Date.parse(b.created);
        }
        return byName(a, b);
    };
    return [...attachments].sort((a, b) => {
        const order = (ascending ? 1 : -1) * compare(a, b);
        return order !== 0 ? order : byName(a, b);
    });
}

/** The total size of the attachments whose size is known. */
export function totalSize(attachments: Attachment[]): number {
    return attachments.reduce((sum, a) => sum + (a.size ?? 0), 0);
}

/** The longest name an attachment may have. */
export const MAX_FILENAME_LENGTH = 255;

// The first `length` characters of `text`, without splitting a surrogate pair
function truncate(text: string, length: number): string {
    const cut = text.slice(0, length);
    return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/**
 * `filename`, or the first of "name (2).ext", "name (3).ext", ... that is not
 * in `taken`; how a second upload of a file with the same name is stored. The
 * name is shortened to make room for the counter, so that a name of the
 * longest length allowed stays within it; an extension too long to leave any
 * room is shortened with the rest.
 */
export function uniqueFilename(filename: string, taken: Set<string>): string {
    if (!taken.has(filename)) {
        return filename;
    }
    const dot = filename.lastIndexOf(".");
    const stem = dot > 0 ? filename.slice(0, dot) : filename;
    const suffix = dot > 0 ? filename.slice(dot) : "";
    for (let n = 2; ; n++) {
        const counter = ` (${n})`;
        const room = MAX_FILENAME_LENGTH - counter.length - suffix.length;
        const candidate = room > 0
            ? `${truncate(stem, room)}${counter}${suffix}`
            : `${truncate(filename, MAX_FILENAME_LENGTH - counter.length)}${counter}`;
        if (!taken.has(candidate)) {
            return candidate;
        }
    }
}

/**
 * Why `filename` cannot be the new name of an attachment, or null if it can.
 * `taken` are the names in the folder; `current` is the attachment's own name.
 */
export function filenameProblem(filename: string, taken: Set<string>,
                                current: string | null = null): string | null {
    const name = filename.trim();
    if (name === "") {
        return "The name cannot be empty.";
    }
    if (name.includes("/") || name.includes("\\")) {
        return "The name cannot contain a slash.";
    }
    if (name === "." || name === "..") {
        return "This name is reserved.";
    }
    if (name.length > MAX_FILENAME_LENGTH) {
        return `The name is longer than ${MAX_FILENAME_LENGTH} characters.`;
    }
    if (name !== current && taken.has(name)) {
        return "Another attachment has this name.";
    }
    return null;
}

/**
 * The part of a file name to select when it is renamed: the name without its
 * extension, so that typing replaces the name and keeps the type.
 */
export function stemSelection(filename: string): [number, number] {
    const dot = filename.lastIndexOf(".");
    return [0, dot > 0 ? dot : filename.length];
}
