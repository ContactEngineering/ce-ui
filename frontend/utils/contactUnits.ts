/**
 * Units of the contact mechanics card.
 *
 * Contact mechanics calculations are carried out in units of the contact
 * modulus E*: pressures are stored as p/E*, mean gaps as u/h_rms. If the user
 * gave a value for E* when starting the calculation, the card shows physical
 * quantities in SI units (Pa, N, m) by default and offers the nondimensional
 * view as an alternative. For a calculation with free (nonperiodic) boundaries
 * the nominal pressure F/A0 has no direct physical meaning, so the load is
 * then shown as the total force.
 */

import {LENGTH_UNIT_EXPONENTS} from "@/utils/units";

export type ContactUnitMode = "dimensional" | "nondimensional";

/** Decimal exponent (relative to pascal) of the pressure units we understand. */
export const PRESSURE_UNIT_EXPONENTS: { [unit: string]: number } = {
    "TPa": 12,
    "GPa": 9,
    "MPa": 6,
    "kPa": 3,
    "Pa": 0,
};

/** Unit string under which the backend reports quantities in units of E*. */
const CONTACT_MODULUS_UNIT = "E*";

/** Physical value of the contact modulus E*, as given for a calculation. */
export interface ContactModulus {
    value: number;
    unit: string;
}

/** Factor converting a pressure in `unit` to pascal, or null if `unit` is unknown. */
export function pressureFactorToPa(unit: string | null | undefined): number | null {
    if (unit == null || !(unit in PRESSURE_UNIT_EXPONENTS)) {
        return null;
    }
    return 10 ** PRESSURE_UNIT_EXPONENTS[unit];
}

/** Factor converting a length in `unit` to metres, or null if `unit` is unknown. */
export function lengthFactorToM(unit: string | null | undefined): number | null {
    if (unit == null || !(unit in LENGTH_UNIT_EXPONENTS)) {
        return null;
    }
    return 10 ** LENGTH_UNIT_EXPONENTS[unit];
}

/**
 * The contact modulus given in a set of workflow parameters, or null if none
 * (or an unusable one) was given.
 */
export function contactModulusFromKwargs(kwargs: Record<string, unknown> | null | undefined): ContactModulus | null {
    const value = kwargs?.elastic_modulus;
    // The backend's default unit, applied when the parameter is absent
    const unit = kwargs?.elastic_modulus_unit ?? "GPa";
    if (typeof value !== "number" || !isFinite(value) || value <= 0 || typeof unit !== "string") {
        return null;
    }
    return {value, unit};
}

/** E* in pascal, or null if its unit is not a known pressure unit. */
export function contactModulusInPa(modulus: ContactModulus | null | undefined): number | null {
    if (modulus == null) {
        return null;
    }
    const factor = pressureFactorToPa(modulus.unit);
    return factor == null ? null : modulus.value * factor;
}

/**
 * Whether the dimensional view can be offered for a set of analyses: every one
 * of them must have been run with an E* that converts to SI. A single analysis
 * without E* turns it off for the whole card, since all curves share the axes.
 */
export function canShowDimensional(analyses: { kwargs?: Record<string, unknown> | null }[]): boolean {
    return analyses.length > 0
        && analyses.every(analysis => contactModulusInPa(contactModulusFromKwargs(analysis.kwargs)) != null);
}

/**
 * The mode the card shows: the user's choice if the dimensional view is
 * available, dimensional by default, nondimensional if E* is unknown.
 */
export function effectiveUnitMode(dimensionalAvailable: boolean,
                                  requested: ContactUnitMode | null | undefined): ContactUnitMode {
    if (!dimensionalAvailable) {
        return "nondimensional";
    }
    return requested ?? "dimensional";
}

/**
 * Whether the load is reported as a total force: only for dimensional display
 * of calculations that all have free (nonperiodic) boundaries. Calculations
 * whose boundary conditions were chosen automatically (`substrate` null) or
 * that mix boundary conditions keep the mean pressure, which is well defined
 * for both.
 */
export function loadIsForce(mode: ContactUnitMode,
                            analyses: { kwargs?: Record<string, unknown> | null }[]): boolean {
    return mode === "dimensional"
        && analyses.length > 0
        && analyses.every(analysis => analysis.kwargs?.substrate === "nonperiodic");
}

/** The parts of a contact mechanics `result.json` this module reads. */
export interface ContactResult {
    unit?: string | null;
    elastic_modulus?: number | null;
    elastic_modulus_unit?: string | null;
    rms_height?: number | null;
    scan_area?: number | null;
    // JSON has no NaN: a value that is not finite is stored as null
    mean_pressures?: (number | null)[];
    mean_forces?: (number | null)[];
    mean_gaps?: (number | null)[];
    total_contact_areas?: (number | null)[];

    [key: string]: unknown;
}

/** A quantity of the summary plots and the CSV download. */
export interface SummaryQuantity {
    /** Column key in the CSV download. */
    key: string;
    /** Column title in the CSV download. */
    title: string;
    /** Axis label (LaTeX math, see `parseLabel`). */
    axisLabel: string;
    /** Symbol in running text, e.g. "p/E*". */
    symbol: string;
    /** Unit in running text; null for a quantity without one. */
    unit: string | null;
    /** Values of one result in the displayed unit; missing ones are null or NaN. */
    values: (data: ContactResult) => (number | null)[];
}

/**
 * Scale `values`, or turn them into NaN if no factor is available. A missing
 * value (null) becomes NaN too, and not zero, as `factor * null` would.
 */
function scaled(values: (number | null)[] | undefined, factor: number | null): number[] {
    return (values ?? []).map(value => factor == null || value == null ? NaN : factor * value);
}

/** E* of a result in pascal. */
function resultModulusInPa(data: ContactResult): number | null {
    if (data.elastic_modulus == null) {
        return null;
    }
    return contactModulusInPa({value: data.elastic_modulus, unit: data.elastic_modulus_unit ?? "GPa"});
}

/** Total force of a result in units of E*·unit². */
function forcesInModulusUnits(data: ContactResult): (number | null)[] | undefined {
    if (data.mean_forces != null) {
        return data.mean_forces;
    }
    const scanArea = data.scan_area;
    return scanArea == null ? undefined : data.mean_pressures?.map(value => value == null ? null : value * scanArea);
}

/** The load quantity (x axis of "contact area vs load", y axis of "load vs displacement"). */
export function loadQuantity(mode: ContactUnitMode, force: boolean): SummaryQuantity {
    if (mode === "nondimensional") {
        return {
            key: "mean_pressures",
            title: "Normalized pressure p/E*",
            axisLabel: "$$p/E^*$$",
            symbol: "p/E*",
            unit: null,
            values: data => data.mean_pressures ?? []
        };
    }
    if (force) {
        return {
            key: "total_force",
            title: "Total force F (N)",
            axisLabel: "$$F\\text{ (N)}$$",
            symbol: "F",
            unit: "N",
            values: data => {
                const modulus = resultModulusInPa(data);
                const length = lengthFactorToM(data.unit);
                return scaled(forcesInModulusUnits(data),
                    modulus == null || length == null ? null : modulus * length * length);
            }
        };
    }
    return {
        key: "mean_pressure",
        title: "Mean pressure p (Pa)",
        axisLabel: "$$p\\text{ (Pa)}$$",
        symbol: "p",
        unit: "Pa",
        values: data => scaled(data.mean_pressures, resultModulusInPa(data))
    };
}

/** The fractional contact area, which is dimensionless in either mode. */
export const CONTACT_AREA_QUANTITY: SummaryQuantity = {
    key: "total_contact_areas",
    title: "Fractional contact area A/A0",
    axisLabel: "$$A/A_0$$",
    symbol: "A/A₀",
    unit: null,
    values: data => data.total_contact_areas ?? []
};

/** The mean gap (x axis of "load vs displacement"). */
export function gapQuantity(mode: ContactUnitMode): SummaryQuantity {
    if (mode === "nondimensional") {
        return {
            key: "mean_gaps",
            title: "Normalized mean gap u/h_rms",
            axisLabel: "$$u/h_\\text{rms}$$",
            symbol: "u/h_rms",
            unit: null,
            values: data => data.mean_gaps ?? []
        };
    }
    return {
        key: "mean_gap",
        title: "Mean gap u (m)",
        axisLabel: "$$u\\text{ (m)}$$",
        symbol: "u",
        unit: "m",
        values: data => {
            const length = lengthFactorToM(data.unit);
            return scaled(data.mean_gaps,
                data.rms_height == null || length == null ? null : data.rms_height * length);
        }
    };
}

/** Axes of the pressure distribution. */
export interface PressureDistributionAxes {
    xAxisLabel: string;
    yAxisLabel: string;
    /**
     * Factor converting the pressures stored in `distributions.json` (in
     * `pressureUnit`) into the displayed unit; the probability density is
     * divided by it. Null if the conversion is impossible.
     */
    factor: (pressureUnit: string | null | undefined) => number | null;
}

/**
 * Axes of the pressure distribution of one calculation step.
 *
 * The backend writes this distribution in units of E* if no E* was given and
 * in the unit of E* (e.g. GPa) otherwise, as reported by `pressureUnit`.
 *
 * @param mode The displayed mode.
 * @param modulus E* of the analysis the step belongs to, if given.
 */
export function pressureDistributionAxes(mode: ContactUnitMode,
                                         modulus: ContactModulus | null): PressureDistributionAxes {
    const dimensional = mode === "dimensional";
    return {
        xAxisLabel: dimensional ? "$$p\\text{ (Pa)}$$" : "$$p/E^*$$",
        yAxisLabel: dimensional ? "$$P(p)\\text{ (Pa}^{-1}\\text{)}$$" : "$$P(p/E^*)$$",
        factor: pressureUnit => {
            const inModulusUnits = pressureUnit == null || pressureUnit === CONTACT_MODULUS_UNIT;
            if (dimensional) {
                return inModulusUnits ? contactModulusInPa(modulus) : pressureFactorToPa(pressureUnit);
            }
            if (inModulusUnits) {
                return 1;
            }
            if (modulus == null) {
                return null;
            }
            if (pressureUnit === modulus.unit) {
                return 1 / modulus.value;
            }
            const from = pressureFactorToPa(pressureUnit);
            const modulusInPa = contactModulusInPa(modulus);
            return from == null || modulusInPa == null ? null : from / modulusInPa;
        }
    };
}

/** Pressures of a distribution in the displayed unit. */
export function scaleDistributionValues(values: (number | null)[] | undefined, factor: number | null): number[] {
    return scaled(values, factor);
}

/** Probability density of a distribution in the displayed unit. */
export function scaleDistributionDensity(values: (number | null)[] | undefined, factor: number | null): number[] {
    return scaled(values, factor == null ? null : 1 / factor);
}
