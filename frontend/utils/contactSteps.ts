/**
 * The steps of contact mechanics calculations, as a list to choose from.
 *
 * A calculation is a series of steps, one per load, and each step has results
 * of its own: maps of the contact, the pressure, the displacement and the gap,
 * and their distributions. The card shows the results of one step at a time.
 * A step is picked as a point of the summary plots or from a menu, which this
 * module describes.
 */

import {formatExponential, formatPercentage, formatSignificant} from "@/utils/formatting";
import type {ContactResult, SummaryQuantity} from "@/utils/contactUnits";

/** One step of one calculation. */
export interface ContactStep {
    /** Name of the data source of the calculation, "analysis-<id>". */
    sourceName: string;
    /** Index of the step in the columns of the result. */
    index: number;
    /** Directory of the results of the step, below the folder of the analysis. */
    dataPath: string;
    /** Whether the solver converged. */
    converged: boolean;
    /** Fractional contact area; NaN if missing. */
    area: number;
    /** Load in the displayed unit; NaN if missing. */
    load: number;
}

/** The steps of one calculation, i.e. of one measurement. */
export interface ContactStepGroup {
    sourceName: string;
    /** Name of the measurement or digital surface twin. */
    subjectName: string;
    steps: ContactStep[];
}

interface StepDataSource {
    sourceName: string;
    subjectName?: string | null;
    url?: string | null;
}

/**
 * The steps of the calculations whose results have arrived, by calculation in
 * the order of the data sources, each sorted by load.
 *
 * @param dataSources The data sources of the summary plots.
 * @param results The `result.json` of the data sources, by URL.
 * @param load The load quantity in the displayed unit.
 * @param area The contact area quantity.
 */
export function contactStepGroups(dataSources: StepDataSource[],
                                  results: Map<string, ContactResult>,
                                  load: SummaryQuantity,
                                  area: SummaryQuantity): ContactStepGroup[] {
    const groups: ContactStepGroup[] = [];
    for (const dataSource of dataSources) {
        const data = dataSource.url == null ? undefined : results.get(dataSource.url);
        const paths = data?.data_paths;
        if (data == null || !Array.isArray(paths)) {
            continue;
        }
        const loads = load.values(data);
        const areas = area.values(data);
        const converged = Array.isArray(data.converged) ? data.converged : [];
        const steps: ContactStep[] = [];
        for (const [index, dataPath] of paths.entries()) {
            // A step that was not calculated has no directory
            if (typeof dataPath !== "string") {
                continue;
            }
            steps.push({
                sourceName: dataSource.sourceName,
                index,
                dataPath,
                converged: converged[index] !== false,
                area: areas[index] ?? NaN,
                load: loads[index] ?? NaN
            });
        }
        // Steps without a load come last, in the order they were calculated
        steps.sort((a, b) => (Number.isNaN(a.load) ? Infinity : a.load) - (Number.isNaN(b.load) ? Infinity : b.load)
            || a.index - b.index);
        groups.push({
            sourceName: dataSource.sourceName,
            subjectName: dataSource.subjectName ?? dataSource.sourceName,
            steps
        });
    }
    return groups;
}

/** The step with the given data source and index, or null. */
export function findContactStep(groups: ContactStepGroup[],
                                sourceName: string | null | undefined,
                                index: number | null | undefined): ContactStep | null {
    return groups.find(group => group.sourceName === sourceName)?.steps.find(step => step.index === index) ?? null;
}

/** A value with its unit: plain where that is short, as a power of ten otherwise. */
function formatValue(value: number, unit: string | null): string {
    const magnitude = Math.abs(value);
    const text = magnitude !== 0 && (magnitude < 0.01 || magnitude >= 10000)
        ? formatExponential(value, 2)
        : formatSignificant(value, 3);
    return unit == null ? text : `${text} ${unit}`;
}

/** The contact area of a step, e.g. "Contact area 4.2%". */
export function stepAreaLabel(step: ContactStep): string {
    return `Contact area ${formatPercentage(step.area) ?? "unknown"}`;
}

/** The load of a step, e.g. "p/E* = 1.3×10⁻³" or "F = 2.5 N"; null if it is not known. */
export function stepLoadLabel(step: ContactStep, load: SummaryQuantity): string | null {
    return Number.isFinite(step.load) ? `${load.symbol} = ${formatValue(step.load, load.unit)}` : null;
}
