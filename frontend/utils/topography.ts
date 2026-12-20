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
 * The detrend modes (`detrend_mode`). The scan line modes align the scan lines
 * of a map, running along x or y: each line loses its offset and tilt, and
 * neighbouring lines are aligned; then the mean height is subtracted.
 */
export const DETREND_CHOICES = [
    {value: 'center', text: 'No detrending, but subtract mean height'},
    {value: 'height', text: 'Remove tilt'},
    {value: 'curvature', text: 'Remove curvature and tilt'},
    {value: 'scan-line-x', text: 'Align scan lines along x (remove offset and tilt of each line)'},
    {value: 'scan-line-y', text: 'Align scan lines along y (remove offset and tilt of each line)'}
];

/** Detrend modes for maps only: a line scan has a single scan line. */
export const MAP_ONLY_DETREND_MODES = ['scan-line-x', 'scan-line-y'];

/**
 * Whether a measurement is known to be a line scan. Only once its file has been
 * read (it has a resolution); never for the template of a batch edit, which has
 * no `url`.
 */
export function isLineScan(topography: any): boolean {
    return topography.url != null && topography.resolution_x != null
        && topography.resolution_y == null;
}

/** The detrend modes a measurement can have: no scan line modes for line scans. */
export function detrendChoices(topography: any): {value: string, text: string}[] {
    return isLineScan(topography)
        ? DETREND_CHOICES.filter(c => !MAP_ONLY_DETREND_MODES.includes(c.value))
        : DETREND_CHOICES;
}

/**
 * A message for a failed request: the server's reasons where it gives them
 * (e.g. "detrend_mode: ..." for a value it refuses), else the error itself.
 */
export function describeRequestError(error: any): string {
    const data = error?.response?.data;
    if (data != null && typeof data === 'object' && !Array.isArray(data)) {
        const parts = Object.entries(data).map(([key, value]) => {
            const text = Array.isArray(value) ? value.join(' ') : String(value);
            return key === 'non_field_errors' || key === 'detail' ? text : `${key}: ${text}`;
        });
        if (parts.length > 0) {
            return parts.join('; ');
        }
    }
    return String(error);
}

/**
 * Reduce a topography object to the subset of non-null entries that may be
 * sent in a PATCH request, honoring the server-side editability flags. A detrend
 * mode for maps only is left out for line scans, which the server refuses it
 * for, so that a batch edit that chooses one leaves them alone.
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

    const patch: any = {};
    for (const e of writeableEntries) {
        if (topography[e] != null) {
            patch[e] = topography[e];
        }
    }
    if (MAP_ONLY_DETREND_MODES.includes(patch.detrend_mode) && isLineScan(topography)) {
        delete patch.detrend_mode;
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

/** An option of a `ChoiceList`: a value, its label and an optional explanation. */
export interface Choice {
    value: any;
    text: string;
    description?: string;
}

/** The lateral units a measurement can be given in. */
export const LENGTH_UNITS: Choice[] = ['km', 'm', 'mm', 'µm', 'nm', 'Å', 'pm'].map(unit => ({value: unit, text: unit}));

/** The kinds of instrument (`instrument_type`), and what each means for reliability. */
export const INSTRUMENT_TYPE_CHOICES: Choice[] = [
    {
        value: 'undefined',
        text: 'Unknown type',
        description: 'All length scales of the data are considered reliable.'
    },
    {
        value: 'microscope-based',
        text: 'Microscope',
        description: 'Features smaller than the lateral resolution of the instrument are unreliable.'
    },
    {
        value: 'contact-based',
        text: 'Contact-based (stylus or AFM)',
        description: 'Features sharper than the tip of the probe are unreliable.'
    }
];

/** How undefined data points are treated (`fill_undefined_data_mode`). */
export const UNDEFINED_DATA_CHOICES: Choice[] = [
    {
        value: 'do-not-fill',
        text: 'Leave undefined',
        description: 'Data points without a measured value stay undefined.'
    },
    {
        value: 'harmonic',
        text: 'Interpolate',
        description: 'Gaps are filled with a smooth (harmonic) interpolation of the data around them.'
    }
];

/**
 * The data channels of a measurement's file (`channel_names`, a list of
 * `[name, unit]`), as choices for its `data_source`, which is the index of the
 * channel. A channel without a unit holds data whose unit the file does not
 * give.
 */
export function channelChoices(topography: any): Choice[] {
    const channels = topography?.channel_names;
    if (!Array.isArray(channels)) {
        return [];
    }
    return channels.map(([name, unit]: [string, string | null], index: number) => ({
        value: index,
        text: name,
        description: unit == null ? 'No unit given' : `Unit: ${unit}`
    }));
}

/**
 * The physical size of a measurement for a tile of the grid view, e.g.
 * "10 × 5 µm" for a map or "100 µm" for a line scan.
 *
 * @returns The size, or null if the measurement has none yet.
 */
export function describeMeasurementSize(topography: any): string | null {
    const sizeX = topography?.size_x;
    if (typeof sizeX !== "number") {
        return null;
    }
    const sizeY = topography.size_y;
    const extent = typeof sizeY === "number"
        ? `${formatSignificant(sizeX, 3)} × ${formatSignificant(sizeY, 3)}`
        : formatSignificant(sizeX, 3);
    return topography.unit == null ? extent : `${extent} ${topography.unit}`;
}

/**
 * The number of data points of a measurement for a tile of the grid view, e.g.
 * "512 × 512 points" for a map or "1000 points" for a line scan.
 *
 * @returns The resolution, or null if the measurement has none yet.
 */
export function describeMeasurementResolution(topography: any): string | null {
    const resolutionX = topography?.resolution_x;
    if (typeof resolutionX !== "number") {
        return null;
    }
    const resolutionY = topography.resolution_y;
    return typeof resolutionY === "number"
        ? `${resolutionX} × ${resolutionY} points`
        : `${resolutionX} points`;
}
