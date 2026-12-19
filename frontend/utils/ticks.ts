/**
 * Tick positions and their labels for linear and logarithmic axes.
 *
 * No axis ever falls back to e-notation (`1.0e-6`): numbers that are awkward as
 * plain decimals are written as powers of ten, and the choice is made for the
 * whole tick set so that one axis never mixes the two notations.
 */

import {scaleLinear} from "d3-scale";

import {exponentialLabel, type LabelRun, MINUS} from "@/utils/label";

export type AxisType = "linear" | "log";

export interface MajorTick {
    value: number;
    label: LabelRun[];
}

export interface AxisTicks {
    major: MajorTick[];
    /** Positions of the unlabelled ticks in between. */
    minor: number[];
}

/** Plain decimals are used while the largest tick stays inside this range. */
const PLAIN_MIN = 1e-3;
const PLAIN_MAX = 1e5;

/** `10^exponent` without the rounding error `Math.pow` has for negative exponents. */
function powerOfTen(exponent: number): number {
    return Number(`1e${exponent}`);
}

/**
 * Labels for an equidistant set of ticks.
 *
 * @param values The tick values.
 * @param step The distance between neighbouring ticks, which sets the precision.
 * @returns One label per tick.
 */
export function linearTickLabels(values: number[], step: number): LabelRun[][] {
    const maxAbsolute = Math.max(0, ...values.map(Math.abs));
    if (maxAbsolute === 0) {
        return values.map(() => [{text: "0"}]);
    }
    const stepExponent = step > 0 && isFinite(step) ? Math.floor(Math.log10(step) + 1e-9) : 0;
    if (maxAbsolute >= PLAIN_MIN && maxAbsolute < PLAIN_MAX) {
        const decimals = Math.min(20, Math.max(0, -stepExponent));
        return values.map(value => {
            let text = value.toFixed(decimals);
            if (Number(text) === 0) {
                text = (0).toFixed(decimals);  // no "-0"
            }
            return [{text: text.replace("-", MINUS)}];
        });
    }
    // Enough decimal places in the mantissa to tell neighbouring ticks apart
    const decimals = Math.min(8, Math.max(0, Math.floor(Math.log10(maxAbsolute) + 1e-9) - stepExponent));
    return values.map(value => exponentialLabel(value, decimals));
}

/**
 * The distance between ticks that D3 chooses for an interval: 1, 2 or 5 times
 * a power of ten (this is `tickStep` of d3-array).
 *
 * @returns The spacing, or null if the interval is empty.
 */
function tickSpacing(lower: number, upper: number, count: number): number | null {
    const raw = (upper - lower) / count;
    if (!(raw > 0) || !isFinite(raw)) {
        return null;
    }
    const power = Math.floor(Math.log10(raw));
    const error = raw / powerOfTen(power);
    const factor = error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.sqrt(2) ? 2 : 1;
    return factor * powerOfTen(power);
}

/**
 * Ticks of a linear axis.
 *
 * @param start Lower end of the axis.
 * @param end Upper end of the axis.
 * @param count The number of labelled ticks to aim for.
 */
export function linearTicks(start: number, end: number, count: number): AxisTicks {
    const [lower, upper] = start <= end ? [start, end] : [end, start];
    const values = scaleLinear().domain([lower, upper]).ticks(Math.max(1, count));
    if (values.length < 2) {
        // A lone tick has no neighbour to measure the precision against; the
        // spacing D3 chose for the axis is what it was rounded to
        const spacing = tickSpacing(lower, upper, Math.max(1, count));
        return {
            major: values.map(value => ({value, label: linearTickLabels([value], spacing ?? (Math.abs(value) || 1))[0]})),
            minor: []
        };
    }
    const step = values[1] - values[0];
    const labels = linearTickLabels(values, step);

    // Steps are 1, 2 or 5 times a power of ten; a step of 2 divides into
    // quarters more naturally than into fifths.
    const leadingDigit = Math.round(step / Math.pow(10, Math.floor(Math.log10(step) + 1e-9)));
    const subdivisions = leadingDigit === 2 ? 4 : 5;
    const minor: number[] = [];
    for (let i = -1; i < values.length; i++) {
        const from = values[0] + i * step;
        for (let j = 1; j < subdivisions; j++) {
            const value = from + j * step / subdivisions;
            if (value >= lower && value <= upper) {
                minor.push(value);
            }
        }
    }
    return {major: values.map((value, index) => ({value, label: labels[index]})), minor};
}

/**
 * Ticks of a logarithmic axis: whole decades, labelled as powers of ten, with
 * unlabelled ticks at 2…9 times each of them. An axis spanning less than two
 * decades has too few of those to read values off, so it is ticked like a
 * linear one instead.
 *
 * @param start Lower end of the axis; has to be positive.
 * @param end Upper end of the axis; has to be positive.
 * @param count The number of labelled ticks to aim for.
 */
export function logTicks(start: number, end: number, count: number): AxisTicks {
    const [lower, upper] = start <= end ? [start, end] : [end, start];
    if (!(lower > 0) || !isFinite(upper)) {
        return {major: [], minor: []};
    }
    const firstDecade = Math.ceil(Math.log10(lower) - 1e-9);
    const lastDecade = Math.floor(Math.log10(upper) + 1e-9);
    const nbDecades = lastDecade - firstDecade + 1;
    if (nbDecades < 2) {
        return linearTicks(lower, upper, count);
    }

    const stride = Math.max(1, Math.ceil(nbDecades / Math.max(1, count)));
    const major: MajorTick[] = [];
    const minor: number[] = [];
    for (let exponent = firstDecade; exponent <= lastDecade; exponent++) {
        // Anchoring the stride at zero keeps the labelled decades in place
        // while the axis is panned
        if (exponent % stride === 0) {
            major.push({value: powerOfTen(exponent), label: exponentialLabel(powerOfTen(exponent))});
        } else {
            minor.push(powerOfTen(exponent));
        }
    }
    if (stride === 1) {
        for (let exponent = firstDecade - 1; exponent <= lastDecade; exponent++) {
            for (let multiple = 2; multiple <= 9; multiple++) {
                const value = multiple * powerOfTen(exponent);
                if (value >= lower && value <= upper) {
                    minor.push(value);
                }
            }
        }
    }
    return {major, minor};
}

/** Ticks of an axis of the given type. */
export function axisTicks(type: AxisType, start: number, end: number, count: number): AxisTicks {
    return type === "log" ? logTicks(start, end, count) : linearTicks(start, end, count);
}
