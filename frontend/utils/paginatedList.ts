import axios from "axios";
import {onBeforeUnmount, ref, watch} from "vue";

import {refreshRequests} from "@/utils/showMore";

// The most rows the staff endpoints hand out per request (`MAX_PAGE_SIZE` in
// `ce_ui/views.py`)
const MAX_LIMIT = 100;

/**
 * Shared fetch logic for the searchable staff dashboards, whose lists grow in
 * place: `load` starts a list over, `loadMore` appends the next rows and
 * `refresh` fetches the rows shown once more (docs/ui-design.md, "Long
 * lists"). A page that polls refreshes quietly: `isLoading` stays false, so
 * that nothing the user is working with is disabled or covered meanwhile.
 *
 * Search boxes fire a request per keystroke unless they are throttled, and the
 * responses can come back out of order. This debounces the query, aborts the
 * request still in flight, and tags each request with a sequence number so a
 * superseded response can never overwrite a newer one.
 */
export function usePaginatedList(apiUrl: string, options: {
    pageSize?: number,
    searchDelay?: number,
    ordering?: string,
    extraParams?: () => Record<string, string | string[]>
} = {}) {
    // How many rows a list starts with, and how many `loadMore` adds
    const pageSize = options.pageSize ?? 25;
    const searchDelay = options.searchDelay ?? 300;

    const items = ref<any[]>([]);
    const count = ref<number>(0);
    const isLoading = ref<boolean>(false);
    // The request under way adds rows rather than replacing the list
    const isLoadingMore = ref<boolean>(false);
    const errorMessage = ref<string | null>(null);
    const searchTerm = ref<string>("");
    // `null` means "use the server default", which for the task dashboard is
    // running-tasks-first.
    const ordering = ref<string | null>(options.ordering ?? null);

    let searchDelayTimer: ReturnType<typeof setTimeout> | null = null;
    let requestSequence = 0;
    let abortController: AbortController | null = null;

    function queryUrl(offset: number, limit: number): string {
        const params = new URLSearchParams();
        params.append("offset", String(offset));
        params.append("limit", String(limit));
        if (ordering.value != null) {
            params.append("ordering", ordering.value);
        }
        if (searchTerm.value.trim().length > 0) {
            params.append("search", searchTerm.value.trim());
        }
        for (const [key, value] of Object.entries(options.extraParams?.() ?? {})) {
            for (const entry of Array.isArray(value) ? value : [value]) {
                params.append(key, entry);
            }
        }
        return `${apiUrl}?${params.toString()}`;
    }

    /* Issue the requests, given as `[offset, limit]`, and put their rows, in
       order, in place of the list or at its end. If the first rows of a new
       query (`restart`) cannot be fetched, the list is emptied: the rows shown
       belong to the previous query, and more of the new one must not be
       appended to them. A `quiet` request does not show as loading, and its
       answer, an error included, is dropped if `discard` says so when it
       arrives. */
    function fetch(requests: [number, number][], append: boolean, restart: boolean = false,
                   quiet: boolean = false, discard: (() => boolean) | null = null) {
        const requestId = ++requestSequence;
        if (abortController != null) {
            abortController.abort();
        }
        abortController = new AbortController();
        const signal = abortController.signal;
        if (!quiet) {
            isLoading.value = true;
            isLoadingMore.value = append;
        }

        Promise.all(requests.map(([offset, limit]) => axios.get(queryUrl(offset, limit), {signal})))
            .then(responses => {
                if (requestId !== requestSequence) {
                    return;  // superseded by a newer request
                }
                if (discard?.()) {
                    return;  // the rows shown stay; the next refresh catches up
                }
                const rows = responses.flatMap(response => response.data.results);
                items.value = append ? [...items.value, ...rows] : rows;
                count.value = responses[responses.length - 1].data.count;
                errorMessage.value = null;
                isLoading.value = false;
                isLoadingMore.value = false;
            })
            .catch(error => {
                if (requestId !== requestSequence || axios.isCancel(error)) {
                    return;
                }
                if (discard?.()) {
                    return;  // an alert would move the rows the user is on
                }
                errorMessage.value = error.response?.data?.detail ?? String(error);
                if (restart) {
                    items.value = [];
                    count.value = 0;
                }
                isLoading.value = false;
                isLoadingMore.value = false;
            });
    }

    /** Start the list over, with its first rows. */
    function load() {
        fetch([[0, pageSize]], false, true);
    }

    /** Append the next rows. Does nothing while a request is under way. */
    function loadMore() {
        if (isLoading.value || items.value.length >= count.value) {
            return;
        }
        fetch([[items.value.length, pageSize]], true);
    }

    /**
     * Fetch the rows shown once more, so that the list keeps its length.
     *
     * With `quiet`, for a page that polls, the list does not show as loading
     * and the rows are replaced in place. A quiet refresh gives way to any
     * request the user is waiting for: it would abort it. Its answer is dropped
     * if `discard` returns true when it arrives: the user may have started on
     * the rows while the request was under way.
     */
    function refresh(refreshOptions: { quiet?: boolean, discard?: () => boolean } = {}) {
        const quiet = refreshOptions.quiet ?? false;
        if (isLoadingMore.value || (quiet && isLoading.value)) {
            return;  // would abort it; the next refresh catches up
        }
        fetch(refreshRequests(Math.max(items.value.length, pageSize), MAX_LIMIT), false, false, quiet,
              quiet ? refreshOptions.discard ?? null : null);
    }

    function sortBy(field: string) {
        // Clicking the active column flips the direction.
        ordering.value = ordering.value === field ? `-${field}` : field;
        load();
    }

    watch(searchTerm, () => {
        if (searchDelayTimer != null) {
            clearTimeout(searchDelayTimer);
        }
        searchDelayTimer = setTimeout(() => load(), searchDelay);
    });

    onBeforeUnmount(() => {
        if (searchDelayTimer != null) {
            clearTimeout(searchDelayTimer);
        }
        abortController?.abort();
    });

    return {
        items, count, pageSize, isLoading, isLoadingMore, errorMessage,
        searchTerm, ordering, load, loadMore, refresh, sortBy
    };
}

/** Format an ISO timestamp for the dashboards, or a dash if it is absent. */
export function formatTimestamp(value: string | null): string {
    if (value == null) {
        return "–";
    }
    return new Date(value).toLocaleString();
}

/** Format a byte count as a human-readable size. */
export function formatBytes(value: number | null): string {
    if (value == null) {
        return "–";
    }
    const units = ["B", "kB", "MB", "GB", "TB"];
    let size = value;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit++;
    }
    return `${size.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
