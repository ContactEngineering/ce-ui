import axios from "axios";

/**
 * The files that processing derived from a measurement's data file.
 *
 * All of them lie in one folder, the measurement's `derived` folder, under names
 * fixed by the processing steps that write them. The API links the folder as
 * `derived` (a URL in v1, `{id, url}` in v2); fetching it gives the inventory,
 * `{filename: manifest}`, where each manifest carries the file's URL as `file`.
 *
 * Older versions of the API do not link the folder but serve the thumbnail,
 * squeezed datafile and deep zoom folder as fields of their own; the helpers
 * below fall back to those.
 */

/** Name of the squeezed datafile (NetCDF, variables `x` and `heights` for a line scan) */
export const SQUEEZED_FILENAME = "squeezed.nc";
/** Stem of the thumbnail's name (`thumbnail.<format>`) */
export const THUMBNAIL_STEM = "thumbnail";
/** Name of the descriptor of the deep zoom images */
export const DEEPZOOM_FILENAME = "dzi.json";
/** Name of the metadata in the header of the data file, as its reader reports it */
export const METADATA_FILENAME = "metadata.json";
/** Name of the index of the derived folder: its files, and the steps that wrote them */
export const INDEX_FILENAME = "index.json";

export type Inventory = Record<string, { file?: string | null }>;

/* A link as the API gives it: a URL (v1), or `{id, url}` (v2). */
function linkUrl(link: any): string | null {
    if (link == null) {
        return null;
    }
    if (typeof link === "string") {
        return link;
    }
    return link.url ?? null;
}

/**
 * URL of the derived folder of a measurement, or null if the API does not
 * link it (an older API, or a measurement that was never processed).
 */
export function derivedFolderUrl(topography: any): string | null {
    return linkUrl(topography?.derived);
}

/**
 * URL of the folder that holds the deep zoom images (`dzi.json` and
 * `dzi_files/...`) of a measurement, or null if it has none.
 *
 * The API serves `deepzoom` as long as the derived folder holds `dzi.json`, so
 * it tells whether there are deep zoom images without fetching the inventory;
 * the images themselves are read from the derived folder where it is linked.
 */
export function deepZoomFolderUrl(topography: any): string | null {
    const deepzoom = linkUrl(topography?.deepzoom);
    if (deepzoom == null) {
        return null;
    }
    return derivedFolderUrl(topography) ?? deepzoom;
}

/** URL of the file `filename` in `inventory`, or null if there is none. */
export function fileUrl(inventory: Inventory | null, filename: string): string | null {
    return inventory?.[filename]?.file ?? null;
}

/** URL of the thumbnail (`thumbnail.<format>`) in `inventory`, or null. */
export function thumbnailUrl(inventory: Inventory | null): string | null {
    if (inventory == null) {
        return null;
    }
    const name = Object.keys(inventory)
        .filter(filename => filename.startsWith(`${THUMBNAIL_STEM}.`))
        .sort()[0];
    return name == null ? null : fileUrl(inventory, name);
}

/** Fetch the inventory of the derived folder of a measurement, or null if the
 *  API does not link the folder. */
export async function fetchDerivedInventory(topography: any): Promise<Inventory | null> {
    const url = derivedFolderUrl(topography);
    if (url == null) {
        return null;
    }
    const response = await axios.get(url);
    return response.data;
}

/**
 * URL of the squeezed datafile of a measurement, or null if there is none
 * (e.g. its processing step failed). Read from the derived folder where the API
 * links it, from `squeezed_datafile` otherwise.
 */
export async function squeezedDatafileUrl(topography: any): Promise<string | null> {
    if (derivedFolderUrl(topography) != null) {
        return fileUrl(await fetchDerivedInventory(topography), SQUEEZED_FILENAME);
    }
    return topography?.squeezed_datafile?.file ?? null;
}
