import {describe, expect, it} from "vitest";

import {labelText} from "@/utils/label";
import {axisTicks, linearTickLabels, linearTicks, logTicks} from "@/utils/ticks";

const texts = (ticks: { major: { label: any }[] }) => ticks.major.map(tick => labelText(tick.label));

describe("linearTickLabels", () => {
    it("uses plain decimals at the precision of the step", () => {
        expect(linearTickLabels([0, 25, 50], 25).map(labelText)).toEqual(["0", "25", "50"]);
        expect(linearTickLabels([0, 0.5, 1], 0.5).map(labelText)).toEqual(["0.0", "0.5", "1.0"]);
    });

    it("uses a proper minus sign and never a negative zero", () => {
        expect(linearTickLabels([-50, 0, 50], 50).map(labelText)).toEqual(["−50", "0", "50"]);
        expect(linearTickLabels([-0.1, -1e-17, 0.1], 0.1).map(labelText)).toEqual(["−0.1", "0.0", "0.1"]);
    });

    it("switches the whole set to powers of ten outside the plain range", () => {
        expect(linearTickLabels([0, 1e-6, 2e-6], 1e-6).map(labelText)).toEqual(["0", "10⁻⁶", "2×10⁻⁶"]);
        expect(linearTickLabels([1e6, 2e6], 1e6).map(labelText)).toEqual(["10⁶", "2×10⁶"]);
    });

    it("keeps enough digits to tell neighbouring ticks apart", () => {
        expect(linearTickLabels([1.0001e6, 1.0002e6], 100).map(labelText)).toEqual(["1.0001×10⁶", "1.0002×10⁶"]);
    });

    it("labels an all-zero set", () => {
        expect(linearTickLabels([0], 1).map(labelText)).toEqual(["0"]);
    });
});

describe("linearTicks", () => {
    it("puts labelled ticks at round values with unlabelled ones in between", () => {
        const ticks = linearTicks(0, 100, 5);
        expect(ticks.major.map(tick => tick.value)).toEqual([0, 20, 40, 60, 80, 100]);
        expect(texts(ticks)).toEqual(["0", "20", "40", "60", "80", "100"]);
        expect(ticks.minor).toContain(5);
        expect(ticks.minor).not.toContain(20);
        expect(ticks.minor.every(value => value >= 0 && value <= 100)).toBe(true);
    });

    it("does not care about the direction of the interval", () => {
        expect(linearTicks(100, 0, 5).major.map(tick => tick.value)).toEqual([0, 20, 40, 60, 80, 100]);
    });

    it("continues the unlabelled ticks beyond the outermost labelled ones", () => {
        const ticks = linearTicks(-3, 13, 2);
        expect(ticks.major.map(tick => tick.value)).toEqual([0, 10]);
        expect(ticks.minor).toContain(-2);
        expect(ticks.minor).toContain(12);
    });

    it("labels a lone tick with the precision of the tick spacing", () => {
        const ticks = linearTicks(1.1, 1.9, 2);
        expect(ticks.major.map(tick => tick.value)).toEqual([1.5]);
        expect(texts(ticks)).toEqual(["1.5"]);
        // The same on a logarithmic axis spanning less than two decades
        expect(texts(logTicks(1.1, 1.9, 2))).toEqual(["1.5"]);
        // and for a value far from one
        expect(texts(linearTicks(1.1e-7, 1.9e-7, 2))).toEqual(["1.5×10⁻⁷"]);
    });
});

describe("logTicks", () => {
    it("labels whole decades as powers of ten", () => {
        const ticks = logTicks(0.5, 2000, 10);
        expect(ticks.major.map(tick => tick.value)).toEqual([1, 10, 100, 1000]);
        expect(texts(ticks)).toEqual(["1", "10¹", "10²", "10³"]);
    });

    it("has exact decades below one", () => {
        expect(logTicks(1e-9, 1e-6, 10).major.map(tick => tick.value)).toEqual([1e-9, 1e-8, 1e-7, 1e-6]);
    });

    it("puts unlabelled ticks at the multiples of each decade", () => {
        const ticks = logTicks(0.5, 200, 10);
        expect(ticks.minor).toEqual(expect.arrayContaining([0.5, 0.9, 2, 9, 20, 90, 200]));
        expect(ticks.minor).not.toContain(0.4);
        expect(ticks.minor).not.toContain(300);
    });

    it("labels every few decades if there are too many", () => {
        const ticks = logTicks(1e-12, 1e12, 5);
        expect(ticks.major.map(tick => Math.round(Math.log10(tick.value)))).toEqual([-10, -5, 0, 5, 10]);
        // The decades in between are still marked
        expect(ticks.minor).toContain(1e-9);
    });

    it("ticks an axis within one decade like a linear one", () => {
        const ticks = logTicks(2e-7, 8e-7, 6);
        expect(ticks.major.length).toBeGreaterThan(2);
        expect(texts(ticks)).toContain("4×10⁻⁷");
    });

    it("gives no ticks for an interval a logarithmic axis cannot show", () => {
        expect(logTicks(0, 10, 5)).toEqual({major: [], minor: []});
        expect(logTicks(-1, 10, 5)).toEqual({major: [], minor: []});
    });
});

describe("axisTicks", () => {
    it("dispatches on the axis type", () => {
        expect(axisTicks("log", 1, 1000, 10).major.map(tick => tick.value)).toEqual([1, 10, 100, 1000]);
        expect(axisTicks("linear", 0, 2, 2).major.map(tick => tick.value)).toEqual([0, 1, 2]);
    });
});
