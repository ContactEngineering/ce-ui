import {describe, expect, it} from "vitest";

import {buildFigure} from "@/utils/figure";
import {profileFigure, sharedValueDomain} from "@/utils/mapProfile";

// 10 x 8 pixels of 1 µm
const scale = {size: {Width: 10, Height: 8}, pixelsPerMeter: {Width: 1e6, Height: 1e6}};

function profile(values: number[], positions: number[], stride: number) {
    return {values: Float64Array.from(values), positions: Float64Array.from(positions), stride, level: 0};
}

describe("profileFigure", () => {
    it("places values in the middle of the pixels they stand for", () => {
        const {xAxis, yAxis, series} = profileFigure(profile([1, 2, 3], [0, 4, 8], 4), "x", 5, scale, "Height (nm)");
        const line = series[series.length - 1];
        // The last block is cut off by the edge of the map
        expect(line.x).toEqual([2, 6, 9]);
        expect(line.y).toEqual([1, 2, 3]);
        expect(xAxis).toEqual({label: "x (µm)", domain: [0, 10]});
        expect(yAxis.label).toBe("Height (nm)");
    });

    it("can share its value axis with other profiles", () => {
        const profiles = [profile([1, 2, NaN], [0, 1, 2], 1), profile([-3, 7], [0, 1], 1)];
        const domain = sharedValueDomain(profiles);
        expect(domain[0]).toBeLessThan(-3);
        expect(domain[0]).toBeGreaterThan(-4);
        expect(domain[1]).toBeGreaterThan(7);
        expect(profileFigure(profiles[0], "x", 0, scale, null, domain).yAxis.domain).toEqual(domain);
        // Without data there is still an axis
        expect(sharedValueDomain([profile([NaN], [0], 1)])).toEqual([0, 1]);
    });

    it("marks the value at the crosshair, on top of the line", () => {
        const {series} = profileFigure(profile([1, 2, 3], [0, 4, 8], 4), "x", 5, scale, null);
        expect(series).toHaveLength(2);
        expect(series[0]).toMatchObject({x: [6], y: [2], line: false});
    });

    it("has no mark if the crosshair is out of view", () => {
        expect(profileFigure(profile([1, 2], [4, 5], 1), "x", 2, scale, null).series).toHaveLength(1);
    });

    it("leaves gaps where there is no data", () => {
        const {series} = profileFigure(profile([1, NaN, 3], [0, 1, 2], 1), "y", 1, scale, null);
        expect(series).toHaveLength(1);
        expect(series[0].y).toEqual([1, null, 3]);
    });

    it("counts pixels where their size is not known", () => {
        const {xAxis} = profileFigure(profile([1, 2], [0, 1], 1), "y", 0, {...scale, pixelsPerMeter: null}, null);
        expect(xAxis).toEqual({label: "y (px)", domain: [0, 2]});
    });

    it("can be drawn, also without any values", () => {
        const size = {id: "test", width: 400, height: 200};
        expect(() => buildFigure({...size, ...profileFigure(profile([], [], 1), "x", 0, scale, null)})).not.toThrow();
        expect(() => buildFigure({...size, ...profileFigure(profile([NaN], [0], 1), "x", 0, scale, null)})).not.toThrow();
    });
});
