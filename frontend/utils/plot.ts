/**
 * Pure helpers for organizing plot data sources into selectable categories
 * with assigned colors and line styles (used by the Plot component).
 */

import {interpolatePlasma} from "d3-scale-chromatic";

/** Number of steps the palettes are sampled at. */
const PALETTE_SIZE = 256;

function hexByte(value: number): string {
    return Math.round(value).toString(16).padStart(2, "0");
}

/** Black to white; parents (surfaces) are drawn in black and greys. */
export const GREYS: readonly string[] = Array.from({length: PALETTE_SIZE}, (_, i) => {
    const level = hexByte(255 * i / (PALETTE_SIZE - 1));
    return `#${level}${level}${level}`;
});

/** The Plasma colormap; children (measurements) are told apart by it. */
export const PLASMA: readonly string[] = Array.from({length: PALETTE_SIZE}, (_, i) => {
    // D3 reports the color as "#rrggbb" already, but that is not part of its
    // documented contract, so normalize whatever CSS color comes back.
    const color = interpolatePlasma(i / (PALETTE_SIZE - 1));
    const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
    return rgb == null ? color : `#${hexByte(Number(rgb[1]))}${hexByte(Number(rgb[2]))}${hexByte(Number(rgb[3]))}`;
});

export interface Category {
    /** Name of the data-source key that defines this category, e.g. "seriesName". */
    key: string;
    /** Human-readable title, e.g. "Data series". */
    title: string;
}

export interface CategoryElement {
    title: string;
    color: string | null;
    dash: string | null;
    /** Whether this element is a child of another element (e.g. a measurement of a surface). */
    hasParent: boolean;
    /** Initial visibility of the data sources belonging to this element. */
    visible: boolean;
}

export const DASHES = ['solid', 'dashed', 'dotted', 'dotdash', 'dashdot'];

/**
 * For each category, create the list of unique elements found in the data
 * sources. For a category with key "seriesName", each data source must carry
 * `seriesName` (the element title), `seriesNameIndex` (its position in the
 * element list) and optionally `seriesNameHasParent`.
 */
export function buildCategoryElements(categories: Category[], dataSources: any[]): CategoryElement[][] {
    return categories.map(category => {
        const elements: CategoryElement[] = [];
        for (const dataSource of dataSources) {
            if (!(category.key in dataSource)) {
                throw new Error(`Key '${category.key}' not found in data source '${dataSource.name}'.`);
            }

            const elementIndex = dataSource[category.key + 'Index'];

            // Skip if this element has been seen before
            if (elements[elementIndex] != null) continue;

            const hasParent = dataSource[category.key + 'HasParent'];
            elements[elementIndex] = {
                title: dataSource[category.key],
                color: null,
                dash: null,
                hasParent: hasParent == null ? false : hasParent,
                // Default to showing a data source if it has no 'visible' attribute
                visible: dataSource.visible == null || dataSource.visible
            };
        }
        return elements;
    });
}

/**
 * Assign colors to the elements of the first category. Parent elements
 * (surfaces) are colored from `parentPalette`, child elements (measurements)
 * from `childPalette`; if there are no children, parents also use
 * `childPalette`.
 */
export function assignElementColors(elements: CategoryElement[],
                                    parentPalette: readonly string[],
                                    childPalette: readonly string[]): void {
    const nbChildren = elements.filter(e => e.hasParent).length;
    const nbParents = elements.length - nbChildren;

    let parentIndex = 0;
    let childIndex = 0;
    for (const element of elements) {
        if (element.hasParent) {
            element.color = childPalette[Math.trunc(childIndex * childPalette.length / nbChildren)];
            childIndex++;
        } else {
            const palette = nbChildren === 0 ? childPalette : parentPalette;
            element.color = palette[Math.trunc(parentIndex * palette.length / nbParents)];
            parentIndex++;
        }
    }
}

/** A parent element with its children, or (without a parent) loose elements. */
export interface CategoryGroup<T extends { hasParent: boolean } = CategoryElement> {
    parent: T | null;
    children: T[];
}

/**
 * Arrange the elements of a category by the hierarchy their order encodes: an
 * element that is a child belongs to the closest parent before it. Without any
 * child, all elements form a single group that has no parent.
 */
export function groupCategoryElements<T extends { hasParent: boolean }>(elements: T[]): CategoryGroup<T>[] {
    if (!elements.some(element => element.hasParent)) {
        return [{parent: null, children: elements}];
    }
    const groups: CategoryGroup<T>[] = [];
    let current: CategoryGroup<T> | null = null;
    for (const element of elements) {
        if (!element.hasParent) {
            current = {parent: element, children: []};
            groups.push(current);
        } else {
            if (current == null) {
                current = {parent: null, children: []};
                groups.push(current);
            }
            current.children.push(element);
        }
    }
    return groups;
}

/**
 * Narrow groups down to the elements whose title contains a search text,
 * ignoring case. A group whose parent matches keeps all of its children; one
 * with nothing left is dropped. An empty search keeps everything.
 */
export function filterCategoryGroups<T extends { hasParent: boolean, title: string }>(
    groups: CategoryGroup<T>[], search: string): CategoryGroup<T>[] {
    const needle = search.trim().toLowerCase();
    if (needle === "") {
        return groups;
    }
    const matches = (element: T) => String(element.title).toLowerCase().includes(needle);
    return groups
        .map(group => group.parent != null && matches(group.parent)
            ? group
            : {parent: group.parent, children: group.children.filter(matches)})
        .filter(group => group.children.length > 0 || (group.parent != null && matches(group.parent)));
}

/**
 * SVG `stroke-dasharray` of a named line dash, used for the lines of a plot
 * and for the samples of them in the plot controls. The patterns are in
 * pixels; an unknown or solid dash gives "none".
 */
const DASH_ARRAYS: Record<string, string> = {
    solid: "none",
    dashed: "6",
    dotted: "2 4",
    dotdash: "2 4 6 4",
    dashdot: "6 4 2 4",
};

export function dashArray(dash: string | null | undefined): string {
    return (dash != null && DASH_ARRAYS[dash]) || "none";
}

/**
 * Assign line styles to the elements of the second category, cycling through
 * the available dash patterns.
 */
export function assignElementDashes(elements: CategoryElement[],
                                    dashes: readonly string[] = DASHES): void {
    for (const [elementIndex, element] of elements.entries()) {
        element.dash = dashes[elementIndex % dashes.length];
    }
}

/**
 * The dash a data source's line is drawn with: a data source can pin its own
 * `dash`, bypassing the one cycled for its element of the second category.
 */
export function seriesDash(dataSource: any, element: CategoryElement | null): string {
    return dataSource.dash ?? element?.dash ?? 'solid';
}

/**
 * Make each element of a category carry the dash its data sources are actually
 * drawn with (see `seriesDash`), so that the sample shown in the plot controls
 * matches the plot. The first data source of an element decides.
 */
export function applySeriesDashes(elements: CategoryElement[], category: Category,
                                  dataSources: any[]): void {
    const done = new Set<number>();
    for (const dataSource of dataSources) {
        const elementIndex = dataSource[category.key + 'Index'];
        const element = elements[elementIndex];
        if (element == null || done.has(elementIndex)) continue;
        done.add(elementIndex);
        element.dash = seriesDash(dataSource, element);
    }
}

/**
 * Find a label for the legend of a plot. Data sources can carry an explicit
 * `legendLabel`; otherwise the value of the first category is used, with
 * child elements prefixed to indicate nesting.
 *
 * Note: It is not solved yet to get the legend items in the correct order to
 * display sublevels only for the correct data series and not for others, and
 * at the same time have the same colors and dashes for same subjects over
 * different analysis functions. We therefore only prefix by the first
 * category.
 */
export function legendLabel(dataSource: any, categories: Category[]): string {
    if (dataSource.legendLabel != null) {
        return dataSource.legendLabel;
    }
    if (categories.length === 0) {
        return dataSource.source_name;
    }
    let label = dataSource[categories[0].key];
    if (dataSource.hasParent === true) {
        label = "└─ " + label;
    }
    return label;
}

/** A plot of the Plot component: which columns of the fetched data it shows. */
export interface PlotDefinition {
    title?: string | null;
    /** Extract the x values from the fetched data (default: its `x`). */
    xData?: ((data: any) => (number | null)[]) | null;
    /** Extract the y values from the fetched data (default: its `y`). */
    yData?: ((data: any) => (number | null)[]) | null;
    /** Further columns to keep per point: name here → key in the fetched data. */
    auxiliaryDataColumns?: Record<string, string> | null;
    /** Opacity of each point. */
    alphaData?: ((data: any) => number[]) | null;
    xAxisType?: string | null;
    yAxisType?: string | null;
    xAxisLabel?: string | null;
    yAxisLabel?: string | null;
}

export interface PlotColumns {
    x: (number | null)[];
    y: (number | null)[];
    alpha: number[] | null;
    /** The auxiliary columns, by the name the plot gave them. */
    auxiliary: Record<string, unknown[]>;
}

/**
 * The columns one plot shows of the data fetched for one data source, in the
 * units of the plot axes (a data source can carry scale factors that convert
 * it to them).
 */
export function plotColumns(plot: PlotDefinition, dataSource: any, data: any): PlotColumns {
    const scale = (values: (number | null)[] | null | undefined, factor: number | null | undefined) => {
        const array = Array.from(values ?? []);
        return factor == null ? array : array.map(value => value == null ? null : factor * value);
    };
    const auxiliary: Record<string, unknown[]> = {};
    for (const [name, key] of Object.entries(plot.auxiliaryDataColumns ?? {})) {
        auxiliary[name] = data[key] ?? [];
    }
    return {
        x: scale(plot.xData == null ? data.x : plot.xData(data), dataSource.xScaleFactor),
        y: scale(plot.yData == null ? data.y : plot.yData(data), dataSource.yScaleFactor),
        alpha: plot.alphaData == null ? null : plot.alphaData(data),
        auxiliary
    };
}
