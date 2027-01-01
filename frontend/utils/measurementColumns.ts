/* The optional columns of the measurement table of a dataset: fields of the
   measurements that the user can choose to show, and edit in place, one
   measurement at a time or for all selected ones at once. Grouped as on the
   measurement page (Data source, Instrument, Filters). */

import {
    channelChoices,
    type Choice,
    DATA_HISTORY_CHOICES,
    DATA_HISTORY_NOT_SPECIFIED,
    DETREND_CHOICES,
    detrendChoices,
    INSTRUMENT_TYPE_CHOICES,
    UNDEFINED_DATA_CHOICES
} from "@/utils/topography";
import {formatSignificant} from "@/utils/formatting";

export type ColumnType = "select" | "text" | "number" | "date" | "checkbox" | "readonly";

export interface MeasurementColumn {
    key: string;
    label: string;
    group: "Data source" | "Instrument" | "Filters";
    type: ColumnType;
    // The value of the field of a measurement, as the control shows it
    get: (topography: any) => any;
    // The request that sets the field to `value`
    patch?: (value: any) => any;
    // Choices of a select, for one measurement (or, without one, for a batch)
    options?: (topography: any | null) => Choice[];
    // Whether this measurement lets the field be changed; the file may fix it
    editable?: (topography: any) => boolean;
    // The value as text, for a measurement that cannot be edited
    format?: (topography: any) => string;
}

function label(options: Choice[], value: any): string {
    return options.find(option => option.value === value)?.text ?? (value == null ? "—" : String(value));
}

function instrumentParameter(topography: any): string {
    const parameters = topography.instrument_parameters ?? {};
    const parameter = topography.instrument_type === "microscope-based" ? parameters.resolution
        : topography.instrument_type === "contact-based" ? parameters.tip_radius : null;
    if (parameter?.value == null) {
        return "—";
    }
    return `${parameter.value} ${parameter.unit ?? ""}`.trim();
}

export const MEASUREMENT_COLUMNS: MeasurementColumn[] = [
    {
        key: "measurement_date",
        label: "Date",
        group: "Data source",
        type: "date",
        get: t => t.measurement_date,
        patch: value => ({measurement_date: value})
    },
    {
        key: "data_source",
        label: "Data channel",
        group: "Data source",
        type: "select",
        get: t => t.data_source,
        patch: value => ({data_source: value}),
        // Channels differ from file to file; no batch
        options: t => t == null ? [] : channelChoices(t),
        editable: t => (t.channel_names?.length ?? 0) > 1,
        format: t => label(channelChoices(t), t.data_source)
    },
    {
        key: "height_scale",
        label: "Height scale",
        group: "Data source",
        type: "number",
        get: t => t.height_scale,
        patch: value => ({height_scale: value}),
        editable: t => t.height_scale_editable === true,
        format: t => t.height_scale == null ? "—" : formatSignificant(t.height_scale)
    },
    {
        key: "is_periodic",
        label: "Periodic",
        group: "Data source",
        type: "checkbox",
        get: t => t.is_periodic,
        patch: value => ({is_periodic: value}),
        editable: t => t.is_periodic_editable === true,
        format: t => t.is_periodic ? "yes" : "no"
    },
    {
        key: "instrument_name",
        label: "Instrument name",
        group: "Instrument",
        type: "text",
        get: t => t.instrument_name,
        patch: value => ({instrument_name: value})
    },
    {
        key: "instrument_type",
        label: "Kind of instrument",
        group: "Instrument",
        type: "select",
        get: t => t.instrument_type,
        patch: value => ({instrument_type: value}),
        options: () => INSTRUMENT_TYPE_CHOICES
    },
    {
        key: "instrument_parameter",
        label: "Resolution / tip radius",
        group: "Instrument",
        type: "readonly",
        get: t => instrumentParameter(t),
        format: t => instrumentParameter(t)
    },
    {
        key: "data_history",
        label: "Data history",
        group: "Instrument",
        type: "select",
        get: t => t.data_history ?? DATA_HISTORY_NOT_SPECIFIED,
        patch: value => ({data_history: value}),
        options: () => DATA_HISTORY_CHOICES
    },
    {
        key: "detrend_mode",
        label: "Detrending",
        group: "Filters",
        type: "select",
        get: t => t.detrend_mode,
        patch: value => ({detrend_mode: value}),
        // A batch offers every mode; line scans refuse the scan line modes
        options: t => t == null ? DETREND_CHOICES : detrendChoices(t)
    },
    {
        key: "fill_undefined_data_mode",
        label: "Undefined data",
        group: "Filters",
        type: "select",
        get: t => t.fill_undefined_data_mode,
        patch: value => ({fill_undefined_data_mode: value}),
        options: () => UNDEFINED_DATA_CHOICES
    }
];

export const COLUMN_GROUPS = ["Data source", "Instrument", "Filters"] as const;

export function columnByKey(key: string): MeasurementColumn | undefined {
    return MEASUREMENT_COLUMNS.find(column => column.key === key);
}

/** Whether a column can be changed for this measurement. */
export function isCellEditable(column: MeasurementColumn, topography: any): boolean {
    return column.patch != null && column.type !== "readonly" && (column.editable?.(topography) ?? true);
}

/** Whether a column can be set for several measurements at once. */
export function isBatchEditable(column: MeasurementColumn): boolean {
    return column.patch != null && column.type !== "readonly"
        && (column.type !== "select" || (column.options?.(null).length ?? 0) > 0);
}

/**
 * The selected measurements a batch value applies to: those that let the field
 * be changed and accept the value (no scan line alignment for a line scan).
 * The others are left alone and counted, so the user can be told.
 */
export function batchTargets(column: MeasurementColumn, topographies: any[], value: any): {
    targets: any[],
    skipped: number
} {
    const targets = topographies.filter(t => isCellEditable(column, t)
        && (column.type !== "select" || column.options!(t).some(option => option.value === value)));
    return {targets, skipped: topographies.length - targets.length};
}

/**
 * How many rows of the table to show: a first page, and more on request. The
 * dataset is loaded in full (the bandwidth plot needs all of it); only the
 * rendering is limited.
 */
export const PAGE_SIZE = 50;

export function shownCount(total: number, requested: number): number {
    return Math.min(total, Math.max(requested, PAGE_SIZE));
}
