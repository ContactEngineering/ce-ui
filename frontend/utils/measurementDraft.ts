/* The changes made to the measurements of a dataset in the edit mode of its
   table, before they are saved: per measurement, the new value of each changed
   column. Nothing is written to the server until the edit is saved, and
   discarding it throws the draft away (docs/ui-design.md, "Editing"). */

import type {MeasurementColumn} from "@/utils/measurementColumns";

// New values by column key, by measurement id
export type MeasurementDraft = Record<number, Record<string, any>>;

/** The value a cell shows while editing: the draft's, or the measurement's own. */
export function draftValue(draft: MeasurementDraft, topography: any, column: MeasurementColumn): any {
    const changes = draft[topography.id];
    return changes != null && column.key in changes ? changes[column.key] : column.get(topography);
}

/** Whether the draft changes this cell. */
export function isChanged(draft: MeasurementDraft, topography: any, column: MeasurementColumn): boolean {
    return column.key in (draft[topography.id] ?? {});
}

/**
 * Put a value into the draft. A value equal to the measurement's own takes the
 * change back out, so that setting a field back counts as no change.
 */
export function setDraftValue(draft: MeasurementDraft, topography: any, column: MeasurementColumn, value: any) {
    const changes = {...(draft[topography.id] ?? {})};
    if (value === column.get(topography)) {
        delete changes[column.key];
    } else {
        changes[column.key] = value;
    }
    if (Object.keys(changes).length === 0) {
        delete draft[topography.id];
    } else {
        draft[topography.id] = changes;
    }
}

/** The body of the one request that saves the changes to a measurement. */
export function draftPatch(changes: Record<string, any>,
                           columnByKey: (key: string) => MeasurementColumn | undefined): Record<string, any> {
    return Object.entries(changes).reduce((body, [key, value]) => {
        const column = columnByKey(key);
        return column?.patch == null ? body : {...body, ...column.patch(value)};
    }, {} as Record<string, any>);
}

/** How many fields the draft changes, over all measurements. */
export function changeCount(draft: MeasurementDraft): number {
    return Object.values(draft).reduce((count, changes) => count + Object.keys(changes).length, 0);
}

/** Whether two lists of measurements are in a different order. */
export function orderChanged(before: any[], after: any[]): boolean {
    const ids = (list: any[]) => list.filter(t => t?.id != null).map(t => t.id);
    const [a, b] = [ids(before), ids(after)];
    return a.length !== b.length || a.some((id, index) => id !== b[index]);
}
