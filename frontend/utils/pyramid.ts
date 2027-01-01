import axios from "axios";
import type {UrlSource} from "zoomdata";

import {fileUrl, INDEX_FILENAME, type Inventory} from "@/utils/derived";

/**
 * Zoomable maps: a single file, `pyramid.ozx` (a zipped OME-Zarr), holds the
 * values of a map at every zoom level. The viewer (zoomdata) reads the parts it
 * shows with HTTP range requests.
 *
 * The file of a measurement is written by the processing step `pyramid` into
 * its derived folder; workflows write one per map into the folder of their
 * result. Files processed, and results calculated, before we wrote pyramids do
 * not have one until they are processed or calculated again.
 */

/** Name of the file that holds the zoomable map */
export const PYRAMID_FILENAME = "pyramid.ozx";
/** The name of the processing step that writes it for a measurement */
export const PYRAMID_STEP = "pyramid";

export type PyramidState =
    | {state: "available", source: UrlSource}
    // There is no zoomable map. `error` is why its last creation failed, or
    // null if it was not attempted.
    | {state: "missing", error: string | null};

/** How long an inventory is used again, in milliseconds: far shorter than its URLs are valid */
export const INVENTORY_LIFETIME = 60000;

const inventories = new Map<string, {at: number, inventory: Promise<Inventory>}>();

/**
 * The files of a folder, with URLs that expire.
 *
 * Listing a folder is slow, and several maps of one folder, as the steps of a
 * contact calculation have them, are read at once and one after the other: an
 * inventory is used again for a minute. `fresh` asks for a new one, which a
 * URL that expired needs.
 */
export function fetchInventory(folderUrl: string,
                               {fresh = false, now = Date.now()}: {fresh?: boolean, now?: number} = {}):
    Promise<Inventory> {
    const cached = inventories.get(folderUrl);
    if (!fresh && cached != null && now - cached.at < INVENTORY_LIFETIME) {
        return cached.inventory;
    }
    const inventory: Promise<Inventory> = axios.get(folderUrl).then(response => response.data);
    const entry = {at: now, inventory};
    inventories.set(folderUrl, entry);
    // A request that failed is not an inventory
    inventory.catch(() => {
        if (inventories.get(folderUrl) === entry) {
            inventories.delete(folderUrl);
        }
    });
    return inventory;
}

/** Forget the inventories, for tests */
export function forgetInventories() {
    inventories.clear();
}

/**
 * Where the viewer finds a file of a folder: at `url` at first, and once
 * storage rejects that because it has expired, at the URL a new inventory of
 * the folder states.
 */
export function renewableUrl(folderUrl: string, filename: string, url: string): UrlSource {
    let current: Promise<string> | null = Promise.resolve(url);
    // A new inventory is being fetched
    let renewing = false;
    const renew = async () => {
        const renewed = fileUrl(await fetchInventory(folderUrl, {fresh: true}), filename);
        if (renewed == null) {
            throw new Error("The zoomable map no longer exists. Please reload the page.");
        }
        return renewed;
    };
    return {
        url() {
            if (current == null) {
                renewing = true;
                const request = renew().finally(() => {
                    renewing = false;
                });
                current = request;
                // Ask again next time if this failed
                request.catch(() => {
                    if (current === request) {
                        current = null;
                    }
                });
            }
            return current;
        },
        invalidate() {
            // The URL that is on its way is not the one that was rejected
            if (!renewing) {
                current = null;
            }
        }
    };
}

/* Why the processing step failed that should have written the pyramid, or null:
   a bare `fetch`, as the file is in the object store (see `utils/metadata`). */
async function fetchStepError(inventory: Inventory): Promise<string | null> {
    const indexUrl = fileUrl(inventory, INDEX_FILENAME);
    if (indexUrl == null) {
        return null;
    }
    try {
        const response = await fetch(indexUrl);
        const error = response.ok ? (await response.json())?.steps?.[PYRAMID_STEP]?.error : null;
        return error == null ? null : String(error);
    } catch {
        // Only an explanation is lost
        return null;
    }
}

/**
 * The zoomable map in a folder, or why there is none.
 *
 * @param folderUrl The folder, or null if there is none (a measurement that
 *     was never processed).
 * @param prefix Path of the map within the folder, ending in "/", or "".
 */
export async function fetchPyramid(folderUrl: string | null, prefix: string = ""): Promise<PyramidState> {
    if (folderUrl == null) {
        return {state: "missing", error: null};
    }
    const filename = `${prefix}${PYRAMID_FILENAME}`;
    const known = inventories.has(folderUrl);
    let inventory = await fetchInventory(folderUrl);
    let url = fileUrl(inventory, filename);
    if (url == null && known) {
        // The map may have been written since the folder was listed
        inventory = await fetchInventory(folderUrl, {fresh: true});
        url = fileUrl(inventory, filename);
    }
    if (url == null) {
        return {state: "missing", error: await fetchStepError(inventory)};
    }
    return {state: "available", source: renewableUrl(folderUrl, filename, url)};
}
