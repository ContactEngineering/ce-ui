/* What the dataset list is sorted by; the values are the API's `order` keys. */

// `date` is the one date of a dataset: the latest of when it was created,
// modified and published (see `datasetDate` in `datasetSummary.ts`)
export type OrderField = "date" | "name";

export const ORDER_FIELD_CHOICES: {text: string, value: OrderField}[] = [
    {text: "Date", value: "date"},
    {text: "Name", value: "name"}
];

export function isOrderField(value: unknown): value is OrderField {
    return ORDER_FIELD_CHOICES.some(choice => choice.value === value);
}

function isDate(field: OrderField): boolean {
    return field !== "name";
}

/* The direction a field starts in: dates with the newest, names with A */
export function defaultDescending(field: OrderField): boolean {
    return isDate(field);
}

/* The `order` query parameter of the API */
export function orderParameter(field: OrderField, descending: boolean): string {
    return descending ? `-${field}` : field;
}

/* What a direction means for a field, and the icon that shows it */
export function describeDirection(field: OrderField, descending: boolean): {label: string, icon: string} {
    if (isDate(field)) {
        return descending
            ? {label: "Newest first", icon: "fa-arrow-down-wide-short"}
            : {label: "Oldest first", icon: "fa-arrow-down-short-wide"};
    }
    return descending
        ? {label: "Z to A", icon: "fa-arrow-down-z-a"}
        : {label: "A to Z", icon: "fa-arrow-down-a-z"};
}
