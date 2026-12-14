import {formatExponential, formatSignificant} from "@/utils/formatting";

/**
 * Helpers for working with topography (measurement) API objects.
 */

/**
 * An empty topography object, used as a template for batch editing where only
 * the fields that were actually filled in are sent to the server.
 */
export function emptyTopography(): any {
    return {
        url: null,  // There is no representation of this topography on the server side
        name: null,
        channel_names: null,
        description: null,
        measurement_date: null,
        size_editable: true,
        size_x: null,
        size_y: null,
        unit_editable: true,
        unit: null,
        height_scale_editable: true,
        height_scale: null,
        fill_undefined_surface_mode: null,
        detrend_mode: null,
        scan_line_alignment: null,
        scan_line_alignment_degree: null,
        is_periodic: null,
        instrument_name: null,
        instrument_type: null,
        instrument_parameters: null,
        data_history: null,
        // How the data was processed, as its data file says: read-only, never
        // sent (see `filterTopographyForPatchRequest`)
        detected_data_history: null,
        data_processing_steps: null,
        thumbnail: null,
        tags: []
    };
}

/**
 * What has been done to the data of a measurement before it was uploaded, as
 * stored in its `data_history`. The empty string is the choice of leaving it
 * unspecified: the API stores it as null (unknown), while a null in the PATCH
 * request means "leave unchanged" (see `filterTopographyForPatchRequest`).
 */
export const DATA_HISTORY_NOT_SPECIFIED = '';

export const DATA_HISTORY_CHOICES = [
    {value: DATA_HISTORY_NOT_SPECIFIED, text: 'Not specified'},
    {value: 'raw', text: 'Raw measurement'},
    {value: 'instrument-processed', text: 'Automatically post-processed by my instrument'},
    {value: 'manually-processed', text: 'Manually post-processed'}
];

/**
 * The label of a data history (`DATA_HISTORY_CHOICES`), or null for one that is
 * unknown or not specified.
 */
export function dataHistoryLabel(value: string | null | undefined): string | null {
    if (value == null || value === DATA_HISTORY_NOT_SPECIFIED) {
        return null;
    }
    const choice = DATA_HISTORY_CHOICES.find(c => c.value === value);
    return choice == null ? null : choice.text;
}

/**
 * Whether the data history a user chose differs from the one the data file
 * says (`detected_data_history`). Only a choice can differ: a history that is
 * not specified, or a file that says nothing, does not.
 */
export function dataHistoryDiffersFromDetected(chosen: string | null | undefined,
                                               detected: string | null | undefined): boolean {
    return dataHistoryLabel(chosen) != null && dataHistoryLabel(detected) != null
        && chosen !== detected;
}

/** A processing step as the data file lists it (`data_processing_steps`). */
export interface ProcessingStep {
    name: string;
    applied_by?: "instrument" | "software" | null;
    software?: string | null;
    parameters?: Record<string, any> | null;
}

/** A processing step, described for display. */
export interface ProcessingStepDescription {
    name: string;
    /** Who applied it, e.g. "by the instrument" or "in Gwyddion"; null if unknown */
    appliedBy: string | null;
    /** Its parameters, e.g. "order 1, cutoff 2.5 µm"; null if there are none */
    parameters: string | null;
}

/** The longest description of a step's parameters, beyond which it is cut */
export const MAX_PARAMETERS_LENGTH = 120;

/**
 * Describe who applied a processing step: the instrument, or a software,
 * named where the file names it.
 */
export function describeAppliedBy(step: ProcessingStep): string | null {
    const software = typeof step.software === "string" && step.software.trim() !== ""
        ? step.software.trim() : null;
    if (step.applied_by === "instrument") {
        return software == null ? "by the instrument" : `by the instrument (${software})`;
    }
    if (step.applied_by === "software" || software != null) {
        return software == null ? "in software" : `in ${software}`;
    }
    return null;
}

function formatParameterValue(value: any): string {
    if (value == null) {
        return "–";
    }
    if (typeof value === "boolean") {
        return value ? "yes" : "no";
    }
    if (typeof value === "number") {
        return Number.isInteger(value) && Math.abs(value) < 1e6
            ? String(value) : formatQuantity(value);
    }
    if (Array.isArray(value)) {
        return `[${value.map(formatParameterValue).join(", ")}]`;
    }
    if (typeof value === "object") {
        return `{${formatParameters(value)}}`;
    }
    return String(value);
}

function formatParameters(parameters: Record<string, any>): string {
    return Object.entries(parameters)
        .map(([key, value]) => `${key.replace(/_/g, " ")} ${formatParameterValue(value)}`)
        .join(", ");
}

/**
 * Describe the parameters of a processing step compactly, e.g.
 * "order 1, cutoff 2.5×10⁻³, robust yes"; cut to `MAX_PARAMETERS_LENGTH`.
 * Null where there are none.
 */
export function describeProcessingParameters(parameters: any): string | null {
    if (parameters == null || typeof parameters !== "object" || Array.isArray(parameters)
        || Object.keys(parameters).length === 0) {
        return null;
    }
    const text = formatParameters(parameters);
    return text.length > MAX_PARAMETERS_LENGTH
        ? `${text.slice(0, MAX_PARAMETERS_LENGTH - 1)}…` : text;
}

/**
 * Describe the processing steps a data file lists (`data_processing_steps`),
 * in their order. Entries that are no step (without a name) are left out.
 * Empty where there are none, or the file says nothing (null).
 */
export function describeProcessingSteps(steps: any): ProcessingStepDescription[] {
    if (!Array.isArray(steps)) {
        return [];
    }
    return steps
        .filter(step => step != null && typeof step.name === "string" && step.name !== "")
        .map(step => ({
            name: step.name,
            appliedBy: describeAppliedBy(step),
            parameters: describeProcessingParameters(step.parameters)
        }));
}

/**
 * Scan line alignment levels each scan line of a map and aligns it with its
 * neighbours, before undefined data is filled in and the map is detrended.
 * Off, or the direction the scan lines run in (usually the fast scan
 * direction).
 */
export const SCAN_LINE_ALIGNMENT_CHOICES = [
    {value: 'off', text: 'Do not align scan lines'},
    {value: 'x', text: 'Align scan lines running along x'},
    {value: 'y', text: 'Align scan lines running along y'}
];

/** What is subtracted from each scan line: the degree of a polynomial. */
export const SCAN_LINE_ALIGNMENT_DEGREE_CHOICES = [
    {value: 0, text: 'Offset'},
    {value: 1, text: 'Offset and tilt'},
    {value: 2, text: 'Offset, tilt and bow'}
];

/**
 * Whether a measurement is known to be a line scan, which has a single scan
 * line and therefore nothing to align. Only once its file has been read (it has
 * a resolution); never for the template of a batch edit, which has no `url`.
 */
export function isLineScan(topography: any): boolean {
    return topography.url != null && topography.resolution_x != null
        && topography.resolution_y == null;
}

/**
 * Reduce a topography object to the subset of non-null entries that may be
 * sent in a PATCH request, honoring the server-side editability flags. The scan
 * line alignment is left out for line scans, which the server refuses to align,
 * so that a batch edit that turns it on leaves them alone.
 */
export function filterTopographyForPatchRequest(topography: any): any {
    const writeableEntries: string[] = [
        'description', 'instrument_name', 'instrument_parameters', 'instrument_type', 'measurement_date', 'name',
        'tags', 'detrend_mode', 'fill_undefined_data_mode', 'data_source', 'data_history'
    ];
    if (topography.size_editable) {
        writeableEntries.push('size_x', 'size_y');
    }
    if (topography.unit_editable) {
        writeableEntries.push('unit');
    }
    if (topography.height_scale_editable) {
        writeableEntries.push('height_scale');
    }
    if (topography.is_periodic_editable) {
        writeableEntries.push('is_periodic');
    }
    if (!isLineScan(topography)) {
        writeableEntries.push('scan_line_alignment', 'scan_line_alignment_degree');
    }

    const patch: any = {};
    for (const e of writeableEntries) {
        if (topography[e] != null) {
            patch[e] = topography[e];
        }
    }
    return patch;
}

/**
 * Describe the trend that detrending subtracted from a measurement.
 *
 * The backend fits the trend while reading the file and reports only the
 * components its detrend mode determines: a measurement that merely has its mean
 * subtracted has none, a line scan has no y component, and a direction the fit
 * found to be flat has no radius.
 *
 * @param parameters The `detrend_parameters` of the measurement, as reported by
 *     the API. Null for a measurement that has not been inspected.
 * @param unit The lateral unit of the measurement, in which radii are given.
 * @returns A description such as "slope 2.5×10⁻³ in x, radius 50 µm in x", or
 *     null when no trend was fitted.
 */
export function describeDetrend(parameters: any, unit: string | null | undefined): string | null {
    if (parameters == null) {
        return null;
    }
    const parts: string[] = [];
    for (const direction of ["x", "y"]) {
        const slope = parameters[`slope_${direction}`];
        if (slope != null) {
            parts.push(`slope ${formatQuantity(slope)} in ${direction}`);
        }
    }
    for (const direction of ["x", "y"]) {
        const radius = parameters[`radius_${direction}`];
        if (radius != null) {
            const withUnit = unit == null ? formatQuantity(radius) : `${formatQuantity(radius)} ${unit}`;
            parts.push(`radius ${withUnit} in ${direction}`);
        }
    }
    return parts.length === 0 ? null : parts.join(", ");
}

/* Plain decimals stay readable down to about a thousandth; below that they turn
   into a row of zeros, which is where the site's exponential notation takes over. */
function formatQuantity(value: number): string {
    return Math.abs(value) >= 1e-3 ? formatSignificant(value, 3) : formatExponential(value, 2);
}
