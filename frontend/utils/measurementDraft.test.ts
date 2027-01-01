import {describe, expect, it} from "vitest";

import type {MeasurementColumn} from "@/utils/measurementColumns";
import {
    changeCount,
    draftPatch,
    draftValue,
    isChanged,
    type MeasurementDraft,
    orderChanged,
    setDraftValue
} from "@/utils/measurementDraft";

const heightScale = {
    key: "height_scale",
    label: "Height scale",
    type: "number",
    get: (t: any) => t.height_scale,
    patch: (value: any) => ({height_scale: value})
} as unknown as MeasurementColumn;

const periodic = {
    key: "is_periodic",
    label: "Periodic",
    type: "checkbox",
    get: (t: any) => t.is_periodic,
    patch: (value: any) => ({is_periodic: value})
} as unknown as MeasurementColumn;

const columns: Record<string, MeasurementColumn> = {height_scale: heightScale, is_periodic: periodic};

const measurement = {id: 7, height_scale: 1.5, is_periodic: false};

describe("measurement draft", () => {
    it("shows the measurement's own value until it is changed", () => {
        const draft: MeasurementDraft = {};

        expect(draftValue(draft, measurement, heightScale)).toBe(1.5);
        expect(isChanged(draft, measurement, heightScale)).toBe(false);
    });

    it("shows and counts a changed value", () => {
        const draft: MeasurementDraft = {};

        setDraftValue(draft, measurement, heightScale, 2);
        setDraftValue(draft, measurement, periodic, true);

        expect(draftValue(draft, measurement, heightScale)).toBe(2);
        expect(isChanged(draft, measurement, heightScale)).toBe(true);
        expect(changeCount(draft)).toBe(2);
    });

    it("forgets a change that is set back to the measurement's value", () => {
        const draft: MeasurementDraft = {};

        setDraftValue(draft, measurement, heightScale, 2);
        setDraftValue(draft, measurement, heightScale, 1.5);

        expect(draft).toEqual({});
        expect(changeCount(draft)).toBe(0);
    });

    it("saves all changes to a measurement in one request", () => {
        expect(draftPatch({height_scale: 2, is_periodic: true}, key => columns[key]))
            .toEqual({height_scale: 2, is_periodic: true});
    });

    it("leaves out what no column knows how to save", () => {
        expect(draftPatch({nonsense: 1}, key => columns[key])).toEqual({});
    });
});

describe("orderChanged", () => {
    const a = {id: 1}, b = {id: 2}, c = {id: 3};

    it("is false for the same order", () => {
        expect(orderChanged([a, b, c], [a, b, c])).toBe(false);
    });

    it("is true when two measurements swapped", () => {
        expect(orderChanged([a, b, c], [a, c, b])).toBe(true);
    });

    it("ignores uploads that have no id yet", () => {
        expect(orderChanged([a, b], [a, {name: "new"}, b])).toBe(false);
    });
});
