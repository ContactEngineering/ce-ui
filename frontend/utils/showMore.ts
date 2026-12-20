/* Lists that grow in place: the arithmetic behind `ShowMore.vue` and the
   requests of the lists that fetch their rows from the server. */

/** How many entries the next click adds: a full step, or what is left. */
export function nextStep(shown: number, total: number, step: number): number {
    return Math.max(0, Math.min(step, total - shown));
}

/**
 * The requests, as `[offset, limit]`, that fetch the first `count` rows again.
 *
 * A list that has grown is refreshed as a whole, so that it keeps its length,
 * but the server caps how many rows one request may ask for.
 */
export function refreshRequests(count: number, maxLimit: number): [number, number][] {
    const requests: [number, number][] = [];
    for (let offset = 0; offset < count; offset += maxLimit) {
        requests.push([offset, Math.min(maxLimit, count - offset)]);
    }
    return requests;
}
