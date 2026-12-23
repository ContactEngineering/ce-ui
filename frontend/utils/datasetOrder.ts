/* How the dataset list is sorted: by which field, and in which direction. */

export type OrderField = "created_at" | "updated_at" | "name";

/* The values are fields of the v2 `order` parameter */
export const ORDER_FIELD_CHOICES: {text: string, value: OrderField}[] = [
    {text: "Date created", value: "created_at"},
    {text: "Last modified", value: "updated_at"},
    {text: "Name", value: "name"}
];

function isDate(field: OrderField): boolean {
    return field !== "name";
}

/** The direction a field starts with: the newest first, names from A to Z. */
export function defaultDescending(field: OrderField): boolean {
    return isDate(field);
}

/** The v2 `order` parameter, e.g. `-created_at` for the newest first. */
export function orderParameter(field: OrderField, descending: boolean): string {
    return descending ? `-${field}` : field;
}

/** What a direction means for a field, and the icon that shows it. */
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
