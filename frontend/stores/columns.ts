import {computed, type WritableComputedRef} from "vue";
import {defineStore} from "pinia";

/**
 * The optional columns a table shows, keyed by the kind of table. Persisted to
 * local storage like the open tabs and view modes, so the choice holds for
 * every dataset and survives a reload.
 */
export const useColumnStore = defineStore("columns", {
    state: () => ({
        columns: {} as { [tableKey: string]: string[] }
    }),
    persist: true
});

/** Two-way binding for the keys of the optional columns of a table. */
export function useShownColumns(tableKey: string): WritableComputedRef<string[]> {
    const store = useColumnStore();
    return computed({
        get(): string[] {
            return store.columns[tableKey] ?? [];
        },
        set(keys: string[]) {
            store.columns[tableKey] = keys;
        }
    });
}
