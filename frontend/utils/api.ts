/**
 * Helpers for talking to the topobank REST API.
 */

/** Serialize a subjects dictionary (e.g. {surface: [123]}) for use in a URL. */
export function subjectsToBase64(subjects: any): string {
    return btoa(JSON.stringify(subjects));
}

/** Inverse of `subjectsToBase64`. */
export function subjectsFromBase64(subjects: string): any {
    return JSON.parse(atob(subjects));
}

/** Extract the numeric object id from an API URL such as "/manager/api/surface/123/". */
export function getIdFromUrl(url: string): number {
    const s = url.split('/');
    return Number(s[s.length - 2]);
}

/** The subset of axios `fetchAll` uses, so that tests can pass a fake. */
export interface GetClient {
    get(url: string): Promise<{ data: any }>;
}

/** Every item of a paginated (limit/offset) list, following `next`. */
export async function fetchAll<T>(client: GetClient, url: string): Promise<T[]> {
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
