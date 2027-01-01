import {describe, expect, it} from "vitest";

import {orderStepsByPressure} from "@/utils/contactDownload";

/* Steps computed in non-monotonic pressure order, listed in yet another order */
const RESULT = {
    unit: "µm",
    mean_pressures: [0.1, null, 0.3, 0.2, 0.1],
    mean_forces: [1, null, 3, 2, 1],
    total_contact_areas: [0.04, 0.02, 0.0, 0.03, 0.01],
    converged: [true, false, true, true, true],
    data_paths: ["step-4", "step-2", "step-0", "step-3", "step-1"]
};

describe("orderStepsByPressure", () => {
    it("orders by pressure, NaN last, ties in order of computation", () => {
        const ordered = orderStepsByPressure(RESULT);
        expect(ordered.computation_steps).toEqual([1, 4, 3, 0, 2]);
        expect(ordered.mean_pressures).toEqual([0.1, 0.1, 0.2, 0.3, null]);
        expect(ordered.mean_forces).toEqual([1, 1, 2, 3, null]);
        expect(ordered.total_contact_areas).toEqual([0.01, 0.04, 0.03, 0.0, 0.02]);
        expect(ordered.converged).toEqual([true, true, true, true, false]);
        expect(ordered.unit).toBe("µm");
    });

    it("numbers the steps consecutively in that order", () => {
        expect(orderStepsByPressure(RESULT).data_paths).toEqual(["step-0", "step-1", "step-2", "step-3", "step-4"]);
    });

    it("leaves the result it is given untouched", () => {
        orderStepsByPressure(RESULT);
        expect(RESULT.data_paths[0]).toBe("step-4");
    });

    it("leaves results without steps alone", () => {
        const result = {mean_pressures: []};
        expect(orderStepsByPressure(result)).toBe(result);
    });
});
