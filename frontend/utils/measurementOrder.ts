/* The order of the measurements of a dataset, which users can change on the
   dataset page (ce-ui#304). The server stores it; measurements are listed,
   exported and plotted in that order. */

import {hasFileToUpload} from "@/utils/topographyState";

/* A copy of `items` with the item at `from` moved to index `to`. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
    const result = [...items];
    if (from < 0 || from >= items.length || to < 0 || to >= items.length) {
        return result;
    }
    const [item] = result.splice(from, 1);
    result.splice(to, 0, item);
    return result;
}

/* True if the measurements on the page can be reordered: there are at least
   two, and none is being deleted or still uploading (the server only accepts
   an order that lists every measurement it has). */
export function canReorder(topographies: any[]): boolean {
    return topographies.length > 1
        && topographies.every(t => t != null && t.id != null && !hasFileToUpload(t));
}

/* The positions in `items` that put them back into the order of `ids`, the
   measurement ids as they were listed before. Measurements that `ids` does
   not list, i.e. those created since, follow in their current order, which
   is where the server puts a new measurement. */
export function restoreOrder(items: any[], ids: number[]): number[] {
    const rank = new Map(ids.map((id, position) => [id, position]));
    const rankOf = (index: number) => rank.get(items[index]?.id) ?? ids.length;
    return items.map((_, index) => index)
        .sort((a, b) => rankOf(a) - rankOf(b) || a - b);
}

/* The request body that stores the order of `topographies`. */
export function measurementOrderRequest(topographies: any[]): { measurements: number[] } {
    return {measurements: topographies.map(t => t.id)};
}

/* The route that stores the order of the measurements of a dataset, given
   the URL of its v2 representation. */
export function measurementOrderUrl(surfaceUrl: string): string {
    return `${surfaceUrl.endsWith("/") ? surfaceUrl : `${surfaceUrl}/`}measurement-order/`;
}

/* What screen readers announce after a measurement was moved. */
export function moveAnnouncement(name: string, to: number, count: number): string {
    return `Moved ${name} to position ${to + 1} of ${count}.`;
}
