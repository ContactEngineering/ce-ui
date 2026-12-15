/**
 * The recycle bin: deleted datasets and measurements, which can be restored
 * until they are removed for good (topobank#1024).
 */

export const DELETED_DATASETS_URL = "/manager/v2/deleted-surface/";
export const DELETED_MEASUREMENTS_URL = "/manager/v2/deleted-topography/";

export interface DeletedBy {
    id: number;
    name: string;
}

export interface DeletedItem {
    id: number;
    name: string;
    deleted_at: string;
    deleted_by: DeletedBy | null;
    permanently_deleted_at: string;
    restore_url: string;
}

export interface DeletedDataset extends DeletedItem {
    /** Measurements deleted together with the dataset, restored with it */
    nb_measurements: number;
}

export interface DeletedMeasurement extends DeletedItem {
    surface: string;
    surface_name: string;
}

/** The subset of axios used here, so that tests can pass a fake. */
export interface HttpClient {
    get(url: string): Promise<{ data: any }>;
    post(url: string): Promise<{ data: any }>;
}

/** Every item of a paginated (limit/offset) list, following `next`. */
export async function fetchAll<T>(client: HttpClient, url: string): Promise<T[]> {
    const items: T[] = [];
    let next: string | null = url;
    while (next != null) {
        const response = await client.get(next);
        const data = response.data;
        if (Array.isArray(data)) {
            // Not paginated
            return data;
        }
        items.push(...data.results);
        next = data.next ?? null;
    }
    return items;
}

export interface RestoreOutcome {
    ok: boolean;
    /** The restored item's API URL, if restored */
    url?: string;
    /** Why it could not be restored, if not */
    message?: string;
}

/** Restore `item`. Never throws: a failure is reported in the outcome. */
export async function restoreItem(client: HttpClient, item: DeletedItem): Promise<RestoreOutcome> {
    try {
        const response = await client.post(item.restore_url);
        return {ok: true, url: response.data?.url};
    } catch (error: any) {
        const status = error?.response?.status;
        const data = error?.response?.data;
        if (data?.message) {
            return {ok: false, message: data.message};
        }
        // Checked before `detail`, which on a 404 is only DRF's "Not found."
        if (status === 404) {
            return {
                ok: false,
                message: "It is no longer in the recycle bin: it was restored or removed for good meanwhile."
            };
        }
        if (data?.detail) {
            // DRF's errors, e.g. the reason for a 403
            return {ok: false, message: data.detail};
        }
        return {ok: false, message: error?.message ?? String(error)};
    }
}

/**
 * Numbers requests so that only the response to the latest one is used.
 * `begin()` starts a request and returns a function that tells whether it is
 * still the latest.
 */
export function createRequestSequence(): { begin(): () => boolean } {
    let latest = 0;
    return {
        begin() {
            const id = ++latest;
            return () => id === latest;
        }
    };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Whole days until `permanentlyDeletedAt`, rounded up, and never negative. */
export function daysLeft(permanentlyDeletedAt: string, now: Date = new Date()): number {
    const ms = new Date(permanentlyDeletedAt).getTime() - now.getTime();
    return Math.max(0, Math.ceil(ms / MS_PER_DAY));
}

/** E.g. "in 3 days", "in 1 day", "today". */
export function removalCountdown(permanentlyDeletedAt: string, now: Date = new Date()): string {
    const days = daysLeft(permanentlyDeletedAt, now);
    if (days === 0) {
        return "today";
    }
    return days === 1 ? "in 1 day" : `in ${days} days`;
}

/** What restoring a dataset brings back, e.g. "with 3 measurements". */
export function datasetContents(dataset: DeletedDataset): string {
    const n = dataset.nb_measurements;
    if (n === 0) {
        return "no measurements";
    }
    return n === 1 ? "1 measurement" : `${n} measurements`;
}
