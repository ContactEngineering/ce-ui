/**
 * Loading the selected datasets.
 *
 * The selection is kept in the browser and survives signing out, so it can hold
 * datasets that the current user may not see, or that were deleted meanwhile.
 */

export interface LoadedSelection {
    /** The datasets that could be loaded, in the order of the selection */
    datasets: any[];
    /** How many the user has no access to, or that do not exist any more */
    nbInaccessible: number;
    /** How many could not be loaded for another reason, e.g. the network */
    nbFailed: number;
}

/**
 * Load each dataset of the selection. One that cannot be loaded does not keep
 * the others from being shown.
 *
 * @param ids The ids of the selected datasets.
 * @param load Fetches one dataset; rejects with an axios error.
 */
export async function loadSelection(ids: number[], load: (id: number) => Promise<any>): Promise<LoadedSelection> {
    const loaded: LoadedSelection = {datasets: [], nbInaccessible: 0, nbFailed: 0};
    for (const result of await Promise.allSettled(ids.map(load))) {
        if (result.status === "fulfilled") {
            loaded.datasets.push(result.value);
        } else if ([401, 403, 404].includes(result.reason?.response?.status)) {
            loaded.nbInaccessible++;
        } else {
            loaded.nbFailed++;
        }
    }
    return loaded;
}

/** Why the list is shorter than the selection, or null if it is not. */
export function describeMissing(loaded: LoadedSelection): string | null {
    const datasets = (count: number) => `${count} selected dataset${count === 1 ? "" : "s"}`;
    const sentences = [];
    if (loaded.nbInaccessible > 0) {
        sentences.push(`You do not have access to ${datasets(loaded.nbInaccessible)}.`);
    }
    if (loaded.nbFailed > 0) {
        sentences.push(`${datasets(loaded.nbFailed)} could not be loaded.`);
    }
    return sentences.length > 0 ? sentences.join(" ") : null;
}
