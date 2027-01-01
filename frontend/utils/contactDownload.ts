/**
 * Order of the calculation steps of a contact mechanics result in downloads.
 *
 * The steps of a calculation are stored in the order they were computed, in
 * directories `step-0`, `step-1`, ... numbered in that order, which need not be
 * the order of their pressures. Downloads present them in order of increasing
 * mean pressure, numbered consecutively in that order. The ZIP archive, which
 * is bundled on the server, renames the step directories alike, so the CSV and
 * the archive agree on the number of each step.
 */

/** Entries of a result.json that hold one value per calculation step. */
const PER_STEP_KEYS = [
    "mean_pressures",
    "mean_forces",
    "total_contact_areas",
    "mean_displacements",
    "mean_gaps",
    "converged",
    "data_paths"
];

const STEP_DIRECTORY = /^step-(\d+)$/;

/** Position of a step in the order of computation, from the name of its directory. */
function computationStep(dataPath: unknown, index: number): number {
    const directory = String(dataPath).replace(/\/+$/, "").split("/").pop() ?? "";
    const match = STEP_DIRECTORY.exec(directory);
    return match ? parseInt(match[1], 10) : index;
}

/**
 * Reorder the per-step entries of a result.json by increasing mean pressure.
 *
 * Steps without a finite mean pressure come last; steps of equal pressure keep
 * the order in which they were computed. `data_paths` is renumbered to the
 * directory names of the ZIP download, and `computation_steps` gives each
 * step's position in the order of computation.
 */
export function orderStepsByPressure(data: Record<string, any>): Record<string, any> {
    const dataPaths = data?.data_paths;
    if (!Array.isArray(dataPaths) || dataPaths.length === 0) {
        return data;
    }
    const nbSteps = dataPaths.length;
    const computationSteps = dataPaths.map(computationStep);
    const pressure = (i: number): number | null => {
        const value = data.mean_pressures?.[i];
        return typeof value === "number" && Number.isFinite(value) ? value : null;
    };
    const order = Array.from({length: nbSteps}, (_, i) => i).sort((i, j) => {
        const pi = pressure(i);
        const pj = pressure(j);
        if (pi !== pj) {
            if (pi == null) return 1;
            if (pj == null) return -1;
            return pi - pj;
        }
        return computationSteps[i] - computationSteps[j];
    });

    const ordered: Record<string, any> = {...data};
    for (const key of PER_STEP_KEYS) {
        const values = data[key];
        if (Array.isArray(values) && values.length === nbSteps) {
            ordered[key] = order.map(i => values[i]);
        }
    }
    ordered.data_paths = order.map((_, k) => `step-${k}`);
    ordered.computation_steps = order.map(i => computationSteps[i]);
    return ordered;
}
