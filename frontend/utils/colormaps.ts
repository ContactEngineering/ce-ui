import {Palettes} from "zoomdata";

/**
 * The colormaps a zoomable map can be shown in. The colours come from
 * zoomdata, which draws the map, so that menu, color bar and map agree.
 */
export type ColormapName = keyof typeof Palettes;

export const DEFAULT_COLORMAP: ColormapName = "viridis";

/** In the order the menu lists them */
export const COLORMAPS: {name: ColormapName, label: string}[] = [
    {name: "viridis", label: "Viridis"},
    {name: "plasma", label: "Plasma"},
    {name: "inferno", label: "Inferno"},
    {name: "magma", label: "Magma"},
    {name: "grayscale", label: "Grayscale"}
];

export function isColormapName(name: unknown): name is ColormapName {
    return COLORMAPS.some(colormap => colormap.name === name);
}

/* CSS color of a palette entry, a 32-bit integer 0xAABBGGRR */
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
    return `linear-gradient(${direction}, ${Palettes[name](17).map(cssColor).join(", ")})`;
}
