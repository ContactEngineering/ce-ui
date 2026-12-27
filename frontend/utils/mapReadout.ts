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
 * The unit for positions on a map, and its length in pixels along x and y. The
 * unit suits the size of the map, so that it is the same everywhere on it; it
 * is the pixel if the size of one is not known.
 */
export function mapUnit({size, pixelsPerMeter}: MapScale): {unit: string, pixels: {x: number, y: number}} {
    if (pixelsPerMeter == null) {
        return {unit: "px", pixels: {x: 1, y: 1}};
    }
    const extent = Math.max(size.Width / pixelsPerMeter.Width, size.Height / pixelsPerMeter.Height);
    const [unit, meters] = LENGTH_UNITS.find(([, m]) => extent >= m) ?? LENGTH_UNITS[LENGTH_UNITS.length - 1];
    return {unit, pixels: {x: pixelsPerMeter.Width * meters, y: pixelsPerMeter.Height * meters}};
}

/**
 * Position on a map, measured from its top left corner. See
 * `mapUnit` for the unit.
 */
export function formatMapPosition(x: number, y: number, scale: MapScale): {x: string, y: string} {
    if (scale.pixelsPerMeter == null) {
        return {x: `${Math.floor(x)} px`, y: `${Math.floor(y)} px`};
    }
    const {unit, pixels} = mapUnit(scale);
    return {
        x: `${formatCoordinate(x / pixels.x)} ${unit}`,
        y: `${formatCoordinate(y / pixels.y)} ${unit}`
    };
}

/** Value of a map with its unit; "no data" where it is undefined. */
export function formatMapValue(value: number, unit: string | null): string {
    if (!isFinite(value)) {
        return "no data";
    }
    return unit == null || unit === "" ? formatCoordinate(value) : `${formatCoordinate(value)} ${unit}`;
}

/**
 * Name of the quantity a map shows, from the title of its color bar: the
 * title without its unit, e.g. "Displacement" for "Displacement (µm)".
 * "Height" for a map without a title.
 */
export function quantityName(title: string | null | undefined): string {
    const name = (title ?? "").replace(/\s*\([^()]*\)\s*$/, "").trim();
    return name === "" ? "Height" : name;
}
