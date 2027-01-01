import {describe, expect, it} from "vitest";

import {computeColorbarTicks, fitColorbarTicks} from "@/utils/colorbar";

describe("computeColorbarTicks", () => {
    it("produces at most maxTicks ticks", () => {
        expect(computeColorbarTicks(0, 1).length).toBeLessThanOrEqual(15);
        expect(computeColorbarTicks(0, 1, 5).length).toBeLessThanOrEqual(5);
        expect(computeColorbarTicks(-123.4, 567.8).length).toBeLessThanOrEqual(15);
    });

    it("places ticks strictly inside the bar, ordered by increasing value", () => {
        const ticks = computeColorbarTicks(0, 1);
        expect(ticks.length).toBeGreaterThan(0);
        for (const tick of ticks) {
            expect(tick.relpos).toBeGreaterThan(0);
            expect(tick.relpos).toBeLessThan(100);
        }
        // Increasing values sit closer to the top of the bar, i.e. relpos decreases
        const positions = ticks.map(t => t.relpos);
        expect(positions).toEqual([...positions].sort((a, b) => b - a));
    });

    it("uses round tick values", () => {
        const ticks = computeColorbarTicks(0, 1);
        // Range 1 => tick distance 0.1 => labels with one fraction digit
        expect(ticks.map(t => t.label)).toEqual(
            ["0.1", "0.2", "0.3", "0.4", "0.5", "0.6", "0.7", "0.8", "0.9"]);
    });

    it("labels integer ranges without fraction digits", () => {
        const ticks = computeColorbarTicks(0, 100);
        expect(ticks[0].label).toBe("10");
        expect(ticks[ticks.length - 1].label).toBe("90");
    });

    it("handles ranges not starting at zero", () => {
        const ticks = computeColorbarTicks(-0.5, 0.5);
        expect(ticks.some(t => t.label === "0.0")).toBe(true);
    });
});

describe("fitColorbarTicks", () => {
    // Seven pixels per character
    const labelWidth = (label: string) => 7 * label.length;
    const overlap = (ticks: {relpos: number, label: string}[], width: number) => ticks.some((tick, i) => i > 0
        && Math.abs(tick.relpos - ticks[i - 1].relpos) / 100 * width
        < (labelWidth(tick.label) + labelWidth(ticks[i - 1].label)) / 2);

    it("keeps the ticks of a wide bar", () => {
        expect(fitColorbarTicks(-70, 75, 380, labelWidth)).toEqual(computeColorbarTicks(-70, 75, 8));
    });

    it("leaves ticks out where long labels would overlap", () => {
        // Pressures in Pa on a narrow map
        expect(overlap(computeColorbarTicks(0, 7e6, 8), 190)).toBe(true);
        const ticks = fitColorbarTicks(0, 7e6, 190, labelWidth);
        expect(ticks.length).toBeGreaterThan(0);
        expect(ticks.length).toBeLessThan(computeColorbarTicks(0, 7e6, 8).length);
        expect(overlap(ticks, 190)).toBe(false);
    });

    it("still returns what it has for a bar without room", () => {
        expect(fitColorbarTicks(0, 7e6, 10, labelWidth).length).toBeLessThanOrEqual(1);
    });
});
