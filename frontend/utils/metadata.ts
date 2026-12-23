/* The metadata in the header of a measurement's data file, as its reader
   reports it: written by the processing step `metadata` into the derived folder
   as `metadata.json`, and shown on the measurement page (FileMetadata). */

import {fetchDerivedInventory, fileUrl, INDEX_FILENAME, type Inventory, METADATA_FILENAME} from "@/utils/derived";

/** The name of the processing step that writes `metadata.json` */
export const METADATA_STEP = "metadata";

export type FileMetadata =
    // The header, and the URL of the file it came from
    | {state: "available", metadata: any, url: string}
    // The reader reports no metadata for the format of the file
    | {state: "none"}
    // The size, unit or height scale of the measurement is missing; until they
    // are set, processing ends before the step that writes the metadata
    | {state: "incomplete"}
    // The measurement has not been processed since the step was added
    | {state: "not-processed"}
    // The step failed for this measurement
    | {state: "failed", error: string};

/**
 * What a measurement's derived folder says about its file metadata, before the
 * file itself is read: where the file is, or why there is none.
 *
 * @param inventory The derived folder, `{filename: manifest}`, or null if the
 *     measurement has none.
 * @param index Its `index.json`, or null if it has none.
 */
export function metadataSource(inventory: Inventory | null, index: any): {url: string} | Exclude<FileMetadata, {state: "available"}> {
    const url = fileUrl(inventory, METADATA_FILENAME);
    if (url != null) {
        return {url};
    }
    const step = index?.steps?.[METADATA_STEP];
    if (step == null) {
        return {state: "not-processed"};
    }
    if (step.error != null) {
        return {state: "failed", error: String(step.error)};
    }
    return {state: "none"};
}

/* A bare `fetch`, not axios, for files in the object store: our axios adds the
   CSRF header to every request, which on a cross-origin URL costs a preflight
   request and hands the token to a third party. */
async function fetchJson(url: string): Promise<any> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
}

/** The file metadata of a measurement, or why it has none. */
export async function fetchFileMetadata(topography: any): Promise<FileMetadata> {
    const inventory = await fetchDerivedInventory(topography);
    const indexUrl = fileUrl(inventory, INDEX_FILENAME);
    const source = metadataSource(inventory,
        fileUrl(inventory, METADATA_FILENAME) == null && indexUrl != null ? await fetchJson(indexUrl) : null);
    if (!("url" in source)) {
        // Processing it again would end at the same point
        if (source.state === "not-processed" && topography.is_metadata_complete === false) {
            return {state: "incomplete"};
        }
        return source;
    }
    return {state: "available", metadata: await fetchJson(source.url), url: source.url};
}

/** A line of the metadata table: a group (an object or a list) or a value. */
export interface MetadataRow {
    // The keys from the top down to this entry; list items as "[0]", "[1]", ...
    path: string[];
    // How deep the entry is nested, 0 at the top
    depth: number;
    // The last key of the path
    key: string;
    // The value as text, or null for a group
    value: string | null;
}

// Lists of at most this many plain values are shown on one line
const INLINE_LIST_LENGTH = 16;

function isPlain(value: any): boolean {
    return value === null || ["string", "number", "boolean"].includes(typeof value);
}

/** A plain value as text; an empty or missing value as a dash. */
export function formatMetadataValue(value: any): string {
    if (value === null || value === undefined || value === "") {
        return "—";
    }
    return String(value);
}

/**
 * The metadata as table rows, in the order of the file: every object or list
 * is a group followed by its entries, one level deeper. A short list of plain
 * values is one value, its items separated by commas.
 */
export function metadataRows(metadata: any, path: string[] = []): MetadataRow[] {
    const rows: MetadataRow[] = [];
    const entries: [string, any][] = Array.isArray(metadata)
        ? metadata.map((item, index) => [`[${index}]`, item])
        : metadata != null && typeof metadata === "object"
            ? Object.entries(metadata)
            : [["", metadata]];
    for (const [key, value] of entries) {
        const entryPath = [...path, key];
        const depth = path.length;
        if (Array.isArray(value) && value.length <= INLINE_LIST_LENGTH && value.every(isPlain)) {
            rows.push({path: entryPath, depth, key, value: value.map(formatMetadataValue).join(", ")});
        } else if (value != null && typeof value === "object") {
            rows.push({path: entryPath, depth, key, value: null});
            rows.push(...metadataRows(value, entryPath));
        } else {
            rows.push({path: entryPath, depth, key, value: formatMetadataValue(value)});
        }
    }
    return rows;
}

/** The number of values (rows that are not groups). */
export function countMetadataValues(rows: MetadataRow[]): number {
    return rows.filter(row => row.value !== null).length;
}

// A path as one string, to look it up in a set; keys cannot contain NUL
function pathKey(path: string[]): string {
    return path.join("\u0000");
}

/**
 * The rows that match `query` (part of a key or a value, ignoring case), with
 * the groups above them, so that each match is shown where it is. A matching
 * group is shown with all of its entries.
 */
export function filterMetadataRows(rows: MetadataRow[], query: string): MetadataRow[] {
    const needle = query.trim().toLocaleLowerCase();
    if (needle === "") {
        return rows;
    }
    const matches = new Set(rows.filter(row => row.key.toLocaleLowerCase().includes(needle)
        || (row.value ?? "").toLocaleLowerCase().includes(needle)));
    // Sets of path keys, so that each row looks up only its own ancestors and
    // the search stays linear in the number of rows
    const matchedGroups = new Set<string>();
    const aboveMatch = new Set<string>();
    for (const match of matches) {
        if (match.value === null) {
            matchedGroups.add(pathKey(match.path));
        }
        for (let length = 1; length < match.path.length; length++) {
            aboveMatch.add(pathKey(match.path.slice(0, length)));
        }
    }
    const insideMatchedGroup = (path: string[]) => {
        for (let length = 1; length < path.length; length++) {
            if (matchedGroups.has(pathKey(path.slice(0, length)))) {
                return true;
            }
        }
        return false;
    };
    return rows.filter(row =>
        // A match, or inside a matching group
        matches.has(row) || insideMatchedGroup(row.path)
        // A group above a match
        || (row.value === null && aboveMatch.has(pathKey(row.path))));
}
