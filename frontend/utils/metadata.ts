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

function startsWith(path: string[], prefix: string[]): boolean {
    return prefix.length <= path.length && prefix.every((key, index) => path[index] === key);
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
    const matches = rows.filter(row => row.key.toLocaleLowerCase().includes(needle)
        || (row.value ?? "").toLocaleLowerCase().includes(needle));
    const matchedGroups = matches.filter(row => row.value === null).map(row => row.path);
    return rows.filter(row =>
        // A match, or inside a matching group
        matches.includes(row) || matchedGroups.some(group => startsWith(row.path, group))
        // A group above a match
        || (row.value === null && matches.some(match => startsWith(match.path, row.path))));
}
