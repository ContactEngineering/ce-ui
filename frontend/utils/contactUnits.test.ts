import {describe, expect, it} from "vitest";

import {
    canShowDimensional,
    CONTACT_AREA_QUANTITY,
    contactModulusFromKwargs,
    contactModulusInPa,
    effectiveUnitMode,
    gapQuantity,
    lengthFactorToM,
    loadIsForce,
    loadQuantity,
    pressureDistributionAxes,
    pressureFactorToPa,
    scaleDistributionDensity,
    scaleDistributionValues
} from "@/utils/contactUnits";

/** A result of a calculation with E* = 2 GPa on a 10 µm × 10 µm scan with h_rms = 0.5 µm. */
const RESULT = {
    unit: "µm",
    elastic_modulus: 2,
    elastic_modulus_unit: "GPa",
    rms_height: 0.5,
    scan_area: 100,
    mean_pressures: [0.001, 0.01],
    mean_forces: [0.1, 1],
    mean_gaps: [2, 1],
    total_contact_areas: [0.01, 0.1]
};

const withModulus = (substrate: string | null) => ({
    kwargs: {substrate, elastic_modulus: 2, elastic_modulus_unit: "GPa"}
});
const withoutModulus = (substrate: string | null) => ({kwargs: {substrate, elastic_modulus: null}});

function expectClose(actual: number[], expected: number[]) {
    expect(actual).toHaveLength(expected.length);
    actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 12 - Math.round(Math.log10(Math.abs(expected[i])))));
}

describe("unit factors", () => {
    it("converts pressure units to pascal", () => {
        expect(pressureFactorToPa("GPa")).toBe(1e9);
        expect(pressureFactorToPa("MPa")).toBe(1e6);
        expect(pressureFactorToPa("Pa")).toBe(1);
        expect(pressureFactorToPa("E*")).toBeNull();
        expect(pressureFactorToPa(null)).toBeNull();
    });

    it("converts length units to metres", () => {
        expect(lengthFactorToM("µm")).toBeCloseTo(1e-6, 20);
        expect(lengthFactorToM("um")).toBeCloseTo(1e-6, 20);
        expect(lengthFactorToM("m")).toBe(1);
        expect(lengthFactorToM("furlong")).toBeNull();
    });
});

describe("contactModulusFromKwargs", () => {
    it("reads E* and its unit", () => {
        expect(contactModulusFromKwargs({elastic_modulus: 2, elastic_modulus_unit: "MPa"}))
            .toEqual({value: 2, unit: "MPa"});
    });

    it("defaults the unit to GPa like the backend", () => {
        expect(contactModulusFromKwargs({elastic_modulus: 2})).toEqual({value: 2, unit: "GPa"});
    });

    it("treats a missing or invalid E* as unknown", () => {
        expect(contactModulusFromKwargs(null)).toBeNull();
        expect(contactModulusFromKwargs({})).toBeNull();
        expect(contactModulusFromKwargs({elastic_modulus: null})).toBeNull();
        expect(contactModulusFromKwargs({elastic_modulus: 0})).toBeNull();
        expect(contactModulusFromKwargs({elastic_modulus: "2"})).toBeNull();
    });

    it("converts E* to pascal", () => {
        expect(contactModulusInPa({value: 2, unit: "GPa"})).toBe(2e9);
        expect(contactModulusInPa({value: 2, unit: "psi"})).toBeNull();
        expect(contactModulusInPa(null)).toBeNull();
    });
});

describe("mode selection", () => {
    it("offers the dimensional view only if every analysis has E*", () => {
        expect(canShowDimensional([withModulus("periodic"), withModulus("periodic")])).toBe(true);
        expect(canShowDimensional([withModulus("periodic"), withoutModulus("periodic")])).toBe(false);
        expect(canShowDimensional([{kwargs: {elastic_modulus: 2, elastic_modulus_unit: "psi"}}])).toBe(false);
        expect(canShowDimensional([{}])).toBe(false);
        expect(canShowDimensional([])).toBe(false);
    });

    it("defaults to dimensional when E* is known", () => {
        expect(effectiveUnitMode(true, null)).toBe("dimensional");
        expect(effectiveUnitMode(true, "nondimensional")).toBe("nondimensional");
    });

    it("is nondimensional when E* is unknown, whatever was requested", () => {
        expect(effectiveUnitMode(false, null)).toBe("nondimensional");
        expect(effectiveUnitMode(false, "dimensional")).toBe("nondimensional");
    });

    it("reports the load as a force only for dimensional nonperiodic calculations", () => {
        expect(loadIsForce("dimensional", [withModulus("nonperiodic")])).toBe(true);
        expect(loadIsForce("nondimensional", [withModulus("nonperiodic")])).toBe(false);
        expect(loadIsForce("dimensional", [withModulus("periodic")])).toBe(false);
        expect(loadIsForce("dimensional", [withModulus("nonperiodic"), withModulus("periodic")])).toBe(false);
        expect(loadIsForce("dimensional", [withModulus(null)])).toBe(false);
        expect(loadIsForce("dimensional", [])).toBe(false);
    });
});

describe("summary quantities", () => {
    it("are the stored values when nondimensional", () => {
        const load = loadQuantity("nondimensional", false);
        expect(load.axisLabel).toBe("$$p/E^*$$");
        expect(load.values(RESULT)).toEqual(RESULT.mean_pressures);
        const gap = gapQuantity("nondimensional");
        expect(gap.axisLabel).toBe("$$u/h_\\text{rms}$$");
        expect(gap.values(RESULT)).toEqual(RESULT.mean_gaps);
    });

    it("ignores the force flag when nondimensional", () => {
        expect(loadQuantity("nondimensional", true).key).toBe("mean_pressures");
    });

    it("gives the mean pressure in pascal", () => {
        const load = loadQuantity("dimensional", false);
        expect(load.title).toBe("Mean pressure p (Pa)");
        expect(load.axisLabel).toBe("$$p\\text{ (Pa)}$$");
        expectClose(load.values(RESULT), [2e6, 2e7]);
    });

    it("gives the total force in newton", () => {
        const load = loadQuantity("dimensional", true);
        expect(load.title).toBe("Total force F (N)");
        expect(load.axisLabel).toBe("$$F\\text{ (N)}$$");
        // F = p A0 = 2e6 Pa × 1e-10 m² = 2e-4 N
        expectClose(load.values(RESULT), [2e-4, 2e-3]);
    });

    it("derives the force from pressure and scan area if mean_forces is absent", () => {
        const {mean_forces, ...result} = RESULT;
        expectClose(loadQuantity("dimensional", true).values(result), [2e-4, 2e-3]);
    });

    it("converts E* given in other units", () => {
        const result = {...RESULT, elastic_modulus: 500, elastic_modulus_unit: "MPa"};
        expectClose(loadQuantity("dimensional", false).values(result), [5e5, 5e6]);
    });

    it("gives the mean gap in metres", () => {
        const gap = gapQuantity("dimensional");
        expect(gap.title).toBe("Mean gap u (m)");
        // u = 2 h_rms = 1 µm
        expectClose(gap.values(RESULT), [1e-6, 5e-7]);
    });

    it("yields NaN rather than wrong numbers if a result lacks what the conversion needs", () => {
        const result = {...RESULT, elastic_modulus: null, unit: "furlong"};
        expect(loadQuantity("dimensional", false).values(result).every(isNaN)).toBe(true);
        expect(loadQuantity("dimensional", true).values(result).every(isNaN)).toBe(true);
        expect(gapQuantity("dimensional").values(result).every(isNaN)).toBe(true);
    });

    it("keeps missing values missing instead of turning them into zero", () => {
        // A value that is not finite arrives as null
        const result = {...RESULT, mean_pressures: [0.002, null], mean_forces: [0.0002, null],
            mean_gaps: [null, 1]};
        const {mean_forces, ...withoutForces} = result;
        for (const values of [
            loadQuantity("dimensional", false).values(result),
            loadQuantity("dimensional", true).values(result),
            loadQuantity("dimensional", true).values(withoutForces),
            gapQuantity("dimensional").values(result).slice().reverse(),
        ]) {
            expect(values[0]).toBeGreaterThan(0);
            expect(values[1]).toBeNaN();
        }
        expect(scaleDistributionValues([1, null], 2)).toEqual([2, NaN]);
        expect(scaleDistributionDensity([null, 1], 2)).toEqual([NaN, 0.5]);
    });

    it("keeps the contact area dimensionless", () => {
        expect(CONTACT_AREA_QUANTITY.values(RESULT)).toEqual(RESULT.total_contact_areas);
    });
});

describe("pressureDistributionAxes", () => {
    const modulus = {value: 2, unit: "GPa"};

    it("labels the axes by mode", () => {
        expect(pressureDistributionAxes("dimensional", modulus).xAxisLabel).toBe("$$p\\text{ (Pa)}$$");
        expect(pressureDistributionAxes("nondimensional", modulus).xAxisLabel).toBe("$$p/E^*$$");
    });

    it("converts a distribution stored in the unit of E*", () => {
        // This is what the backend writes when E* was given
        expect(pressureDistributionAxes("dimensional", modulus).factor("GPa")).toBe(1e9);
        expect(pressureDistributionAxes("nondimensional", modulus).factor("GPa")).toBe(0.5);
    });

    it("converts a distribution stored in another pressure unit", () => {
        expect(pressureDistributionAxes("nondimensional", modulus).factor("MPa")).toBeCloseTo(5e-4, 15);
    });

    it("converts a distribution stored in units of E*", () => {
        // This is what the backend writes when no E* was given, and what older
        // results without `pressureUnit` hold
        expect(pressureDistributionAxes("nondimensional", null).factor("E*")).toBe(1);
        expect(pressureDistributionAxes("nondimensional", null).factor(undefined)).toBe(1);
        expect(pressureDistributionAxes("dimensional", modulus).factor("E*")).toBe(2e9);
    });

    it("reports conversions that are impossible", () => {
        expect(pressureDistributionAxes("nondimensional", null).factor("GPa")).toBeNull();
        expect(pressureDistributionAxes("dimensional", null).factor("E*")).toBeNull();
        expect(pressureDistributionAxes("dimensional", modulus).factor("psi")).toBeNull();
    });

    it("converts a pressure unit the frontend does not know if E* has the same unit", () => {
        expect(pressureDistributionAxes("nondimensional", {value: 4, unit: "psi"}).factor("psi")).toBe(0.25);
    });

    it("scales values and divides the density by the same factor", () => {
        expect(scaleDistributionValues([1, 2], 10)).toEqual([10, 20]);
        expect(scaleDistributionDensity([1, 2], 10)).toEqual([0.1, 0.2]);
        expect(scaleDistributionValues([1], null).every(isNaN)).toBe(true);
        expect(scaleDistributionDensity(undefined, 2)).toEqual([]);
    });
});
