import {defineStore} from "pinia";

/**
 * What the dataset list shows and how it is sorted, as the user left it.
 *
 * Persisted to local storage like the view of a page (`stores/views.ts`), so a
 * reload, or coming back from a dataset, returns to the same list. What is
 * stored is checked when read (`shownGroups`, `isOrderField`): it may be from
 * an older release or from another user of the same browser.
 *
 * Not part of the address of the page, so a link does not carry it
 * (ContactEngineering/ce-ui#473).
 */
export const useDatasetListStore = defineStore("datasetList", {
    state: () => ({
        // The groups shown (`SharingGroup`); null until the user chooses
        groups: null as string[] | null,
        // `OrderField` and direction; null until the user chooses
        orderField: null as string | null,
        descending: null as boolean | null
    }),
    persist: true
});
