import {formatCoordinate} from "@/utils/formatting";

/**
 * Text for the point of a zoomable map under the pointer.
 */

const LENGTH_UNITS: [string, number][] = [
    ["m", 1], ["mm", 1e-3], ["µm", 1e-6], ["nm", 1e-9], ["pm", 1e-12]
];

export interface MapScale {
    /** Size of the map in pixels */
    size: {Width: number, Height: number};
    /** Null if the size of a pixel is not known */
    pixelsPerMeter: {Width: number, Height: number} | null;
}

/**
 * Position on a map, measured from its top left corner. Both coordinates are
 * in the unit that suits the size of the map, so that it does not change while
 * the pointer moves; in pixels if the size of a pixel is not known.
 */
export function formatMapPosition(x: number, y: number, {size, pixelsPerMeter}: MapScale): {x: string, y: string} {
    if (pixelsPerMeter == null) {
        return {x: `${Math.floor(x)} px`, y: `${Math.floor(y)} px`};
    }
    const extent = Math.max(size.Width / pixelsPerMeter.Width, size.Height / pixelsPerMeter.Height);
    const [unit, meters] = LENGTH_UNITS.find(([, m]) => extent >= m) ?? LENGTH_UNITS[LENGTH_UNITS.length - 1];
    const format = (pixels: number, perMeter: number) =>
        `${formatCoordinate(pixels / perMeter / meters)} ${unit}`;
    return {x: format(x, pixelsPerMeter.Width), y: format(y, pixelsPerMeter.Height)};
}

/** Value of a map with its unit; "no data" where it is undefined. */
export function formatMapValue(value: number, unit: string | null): string {
    if (!isFinite(value)) {
        return "no data";
    }
    return unit == null || unit === "" ? formatCoordinate(value) : `${formatCoordinate(value)} ${unit}`;
}
