import {interpolateRdBu} from "d3-scale-chromatic";
import {Palettes} from "zoomdata";

/**
 * The colormaps a zoomable map can be shown in. Menu, color bar and map all
 * take their colors from `colormapPalette`, so that they agree.
 *
 * The sequential ones are zoomdata's. The diverging one, from blue for low
 * values over white to red for high ones (ColorBrewer's RdBu, reversed), is
 * made here: it says something only with white at zero, see `colormapRange`.
 */
export type ColormapName = keyof typeof Palettes | "blueWhiteRed";

export const DEFAULT_COLORMAP: ColormapName = "viridis";

/**
 * The ones the user can choose from, in the order the menu lists them. A few
 * that differ clearly: zoomdata has more (plasma, magma), which look much like
 * inferno. A map with fixed colors can still use any of them.
 */
export const COLORMAPS: {name: ColormapName, label: string}[] = [
    {name: "viridis", label: "Viridis"},
    {name: "inferno", label: "Inferno"},
    {name: "blueWhiteRed", label: "Blue–white–red"},
    {name: "grayscale", label: "Grayscale"}
];

/** Whether the user can choose this colormap */
export function isColormapName(name: unknown): name is ColormapName {
    return COLORMAPS.some(colormap => colormap.name === name);
}

/** Whether a colormap runs from one color over a neutral middle to another */
export function isDiverging(name: ColormapName): boolean {
    return name === "blueWhiteRed";
}

/* The colors of d3 are "rgb(r, g, b)"; zoomdata takes 32-bit integers 0xAABBGGRR */
function toAbgr(color: string): number {
    const [r, g, b] = color.match(/\d+/g).map(Number);
    return (0xff << 24) | (b << 16) | (g << 8) | r;
}

/**
 * The colors of a colormap from its lowest to its highest, as zoomdata takes
 * them: 32-bit integers 0xAABBGGRR.
 */
export function colormapPalette(name: ColormapName, n: number = 256): number[] {
    if (name === "blueWhiteRed") {
        // RdBu runs from red to blue
        return Array.from({length: n}, (_, i) => toAbgr(interpolateRdBu(1 - i / (n - 1))));
    }
    return Palettes[name](n);
}

/**
 * The values at the two ends of a colormap, for data from `min` to `max`. A
 * diverging colormap is centered on zero if the data lies on both sides of
 * it, so that its neutral middle means zero and its two colors mean below and
 * above; any other spans the data.
 */
export function colormapRange(name: ColormapName, [min, max]: [number, number]): [number, number] {
    if (isDiverging(name) && min < 0 && max > 0) {
        const extreme = Math.max(-min, max);
        return [-extreme, extreme];
    }
    return [min, max];
}

/* CSS color of a palette entry */
function cssColor(abgr: number): string {
    return `rgb(${abgr & 0xff}, ${(abgr >> 8) & 0xff}, ${(abgr >> 16) & 0xff})`;
}

/**
 * CSS gradient of a colormap, from its lowest to its highest color.
 *
 * @param name The colormap.
 * @param direction Where the highest color is.
 */
export function colormapGradient(name: ColormapName, direction: "to top" | "to right" = "to top"): string {
    return `linear-gradient(${direction}, ${colormapPalette(name, 17).map(cssColor).join(", ")})`;
}
