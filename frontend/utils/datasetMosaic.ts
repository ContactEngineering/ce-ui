/* The mosaic of measurements on a tile of the dataset grid. */

export interface MosaicCell {
    id: number | string;
    // Null if the measurement has no thumbnail (yet)
    url: string | null;
    // Processing the measurement failed, so there will be none
    failed: boolean;
}

/**
 * The cells of a mosaic with room for `size` of them: a cell for each
 * measurement if they all fit, or else one cell less, with `more` counting the
 * measurements that are left for the last cell to announce ("+7").
 *
 * The v2 measurement summary carries a flat `thumbnail_url`; the full v1
 * representation nests it as `thumbnail.file`.
 */
export function mosaicOf(measurements: any[], size: number = 6): {cells: MosaicCell[], more: number} {
    const shown = measurements.length > size ? measurements.slice(0, size - 1) : measurements;
    return {
        cells: shown.map(measurement => {
            const failed = measurement.task_state === "fa";
            return {
                id: measurement.id,
                url: failed ? null : measurement.thumbnail_url ?? measurement.thumbnail?.file ?? null,
                failed
            };
        }),
        more: measurements.length - shown.length
    };
}
