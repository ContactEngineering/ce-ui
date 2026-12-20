import {computed, type WritableComputedRef} from "vue";
import {defineStore} from "pinia";

/**
 * How a page lays out a list it can show in more than one way, e.g. the
 * measurements of a dataset as a list, as a grid of thumbnails or as a
 * compact grid of small thumbnails.
 *
 * Persisted to local storage like the open tabs (see `stores/tabs.ts`), so the
 * choice survives a reload and holds for every dataset, and keyed by the kind
 * of page, not the object shown on it.
 */
export type ViewMode = "list" | "grid" | "compact";

const VIEW_MODES: ViewMode[] = ["list", "grid", "compact"];

export const useViewStore = defineStore("views", {
    state: () => ({
        // View modes, keyed by page. A page that is missing here shows its
        // default view.
        viewModes: {} as { [pageKey: string]: ViewMode }
    }),
    persist: true
});

/**
 * Two-way binding for the view mode of a page.
 *
 * @param pageKey Identifies the list, e.g. "dataset-measurements".
 * @param defaultMode The view shown until the user picks one.
 * @returns The view mode, writable. Setting the default removes the entry, so
 *     that a page follows a changed default until the user picks the other
 *     view.
 */
export function useViewMode(pageKey: string, defaultMode: ViewMode = "list"): WritableComputedRef<ViewMode> {
    const views = useViewStore();
    return computed({
        get(): ViewMode {
            const mode = views.viewModes[pageKey];
            return VIEW_MODES.includes(mode) ? mode : defaultMode;
        },
        set(mode: ViewMode) {
            if (mode === defaultMode) {
                delete views.viewModes[pageKey];
            } else {
                views.viewModes[pageKey] = mode;
            }
        }
    });
}
