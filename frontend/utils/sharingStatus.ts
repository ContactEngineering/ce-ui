/* The "Show" filter of the dataset list: the groups of datasets, of which any
   number can be shown together. The values are the API's (`sharing_status`
   takes several, separated by commas, and lists their union). */

export type SharingGroup = "mine" | "shared" | "public";

export interface SharingGroupChoice {
    value: SharingGroup;
    label: string;
    // What the group contains, for a tooltip
    title: string;
    icon: string;
}

/* The groups overlap: a dataset I published is mine and public. */
export const SHARING_GROUPS: SharingGroupChoice[] = [
    {
        value: "mine",
        label: "Mine",
        title: "Datasets I created, published or not",
        icon: "fa-user"
    },
    {
        value: "shared",
        label: "Shared with me",
        title: "Unpublished datasets of others that I have access to",
        icon: "fa-user-group"
    },
    {
        value: "public",
        label: "Public",
        title: "Published datasets",
        icon: "fa-globe"
    }
];

const ALL: SharingGroup[] = SHARING_GROUPS.map(group => group.value);

/* Visitors who are not signed in own nothing and have nothing shared with
   them: they can only see published datasets (ce-ui#308). */
export function availableGroups(isAnonymous: boolean): SharingGroup[] {
    return isAnonymous ? ["public"] : ALL;
}

/**
 * The groups that are shown, in the order of `SHARING_GROUPS`, from a choice
 * that may come out of the browser's storage: values that are no groups, or
 * not available to this visitor, are dropped, and a choice that leaves nothing
 * shows everything available.
 */
export function shownGroups(chosen: unknown, isAnonymous: boolean): SharingGroup[] {
    const available = availableGroups(isAnonymous);
    const groups = Array.isArray(chosen)
        ? available.filter(group => chosen.includes(group))
        : [];
    return groups.length > 0 ? groups : available;
}

/**
 * The groups after switching one on or off. The last group that is on stays
 * on: a list of nothing is not something to choose.
 */
export function toggleGroup(groups: SharingGroup[], group: SharingGroup): SharingGroup[] {
    if (!groups.includes(group)) {
        return ALL.filter(value => value === group || groups.includes(value));
    }
    return groups.length > 1 ? groups.filter(value => value !== group) : groups;
}

/* The `sharing_status` query parameter of the API */
export function sharingParameter(groups: SharingGroup[]): string {
    return groups.join(",");
}

/**
 * The group a list marks a dataset with, from the `sharing_status` the API
 * gives it ("own", "shared" or "published"). A published dataset is public
 * first, also if it is the user's own.
 */
export function groupOf(dataset: any): SharingGroupChoice | null {
    const value = {own: "mine", shared: "shared", published: "public"}[dataset?.sharing_status as string];
    return SHARING_GROUPS.find(group => group.value === value) ?? null;
}
