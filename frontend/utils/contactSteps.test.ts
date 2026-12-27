import {describe, expect, it} from "vitest";

import {contactStepGroups, findContactStep, stepAreaLabel, stepLoadLabel} from "@/utils/contactSteps";
import {CONTACT_AREA_QUANTITY, loadQuantity} from "@/utils/contactUnits";

const nondimensional = loadQuantity("nondimensional", false);

const dataSources = [
    {sourceName: "analysis-1", subjectName: "Scan A", url: "a.json"},
    {sourceName: "analysis-2", subjectName: "Scan B", url: "b.json"},
    {sourceName: "analysis-3", subjectName: "Scan C", url: "c.json"}
];

const results = new Map([
    ["a.json", {
        // Stored in the order of calculation, which is not that of the load
        mean_pressures: [0.02, 0.0005, null],
        total_contact_areas: [0.4, 0.012, null],
        converged: [true, false, true],
        data_paths: ["step-0", "step-1", "step-2"]
    }],
    ["b.json", {
        mean_pressures: [0.1, 0.2],
        total_contact_areas: [0.5, 0.9],
        converged: [true, true],
        data_paths: ["step-0", null]
    }]
]);

describe("contactStepGroups", () => {
    const groups = contactStepGroups(dataSources, results, nondimensional, CONTACT_AREA_QUANTITY);

    it("lists the calculations whose results have arrived, in the order of the data sources", () => {
        expect(groups.map(group => group.subjectName)).toEqual(["Scan A", "Scan B"]);
    });

    it("sorts the steps by load, those without a load last, and keeps their index", () => {
        expect(groups[0].steps.map(step => step.index)).toEqual([1, 0, 2]);
        expect(groups[0].steps[0]).toEqual({
            sourceName: "analysis-1",
            index: 1,
            dataPath: "step-1",
            converged: false,
            area: 0.012,
            load: 0.0005
        });
        expect(groups[0].steps[2].load).toBeNaN();
    });

    it("leaves out steps without results", () => {
        expect(groups[1].steps.map(step => step.index)).toEqual([0]);
    });

    it("finds a step by data source and index", () => {
        expect(findContactStep(groups, "analysis-1", 0)?.dataPath).toBe("step-0");
        expect(findContactStep(groups, "analysis-2", 1)).toBeNull();
        expect(findContactStep(groups, "analysis-9", 0)).toBeNull();
        expect(findContactStep(groups, null, null)).toBeNull();
    });

    it("is empty before any result has arrived", () => {
        expect(contactStepGroups(dataSources, new Map(), nondimensional, CONTACT_AREA_QUANTITY)).toEqual([]);
    });
});

describe("the labels of a step", () => {
    const [group] = contactStepGroups(dataSources, results, nondimensional, CONTACT_AREA_QUANTITY);
    const [light, heavy, unknown] = group.steps;

    it("name the contact area in percent", () => {
        expect(stepAreaLabel(light)).toBe("Contact area 1.2%");
        expect(stepAreaLabel(heavy)).toBe("Contact area 40%");
        expect(stepAreaLabel(unknown)).toBe("Contact area unknown");
    });

    it("name the load with its symbol, small values as a power of ten", () => {
        expect(stepLoadLabel(light, nondimensional)).toBe("p/E* = 5×10⁻⁴");
        expect(stepLoadLabel(heavy, nondimensional)).toBe("p/E* = 0.02");
        expect(stepLoadLabel(unknown, nondimensional)).toBeNull();
    });

    it("name the unit of a load that has one", () => {
        const force = loadQuantity("dimensional", true);
        expect(stepLoadLabel({...heavy, load: 2.5}, force)).toBe("F = 2.5 N");
        expect(stepLoadLabel({...heavy, load: 123456}, force)).toBe("F = 1.23×10⁵ N");
    });
});
