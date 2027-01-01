import {describe, expect, it} from "vitest";

import {formatMapPosition, formatMapValue, quantityName} from "@/utils/mapReadout";

const size = {Width: 500, Height: 250};

describe("formatMapPosition", () => {
    it("uses the unit that suits the size of the map", () => {
        // 500 pixels are 100 µm
        const scale = {size, pixelsPerMeter: {Width: 5e6, Height: 5e6}};
        expect(formatMapPosition(250, 125, scale)).toEqual({x: "50 µm", y: "25 µm"});
        // The unit stays the same for a small coordinate
        expect(formatMapPosition(0.5, 0, scale)).toEqual({x: "0.1 µm", y: "0 µm"});
    });

    it("heeds pixels that are not square", () => {
        const scale = {size, pixelsPerMeter: {Width: 5e6, Height: 1e7}};
        expect(formatMapPosition(100, 100, scale)).toEqual({x: "20 µm", y: "10 µm"});
    });

    it("counts pixels where their size is not known", () => {
        expect(formatMapPosition(12.7, 3.2, {size, pixelsPerMeter: null})).toEqual({x: "12 px", y: "3 px"});
    });
});

describe("formatMapValue", () => {
    it("states the unit if there is one", () => {
        expect(formatMapValue(35.23456, "nm")).toBe("35.23 nm");
        expect(formatMapValue(0.5, null)).toBe("0.5");
        expect(formatMapValue(0.5, "")).toBe("0.5");
    });

    it("says where there is no data", () => {
        expect(formatMapValue(NaN, "nm")).toBe("no data");
    });
});

describe("quantityName", () => {
    it("is the title of the color bar without its unit", () => {
        expect(quantityName("Displacement (µm)")).toBe("Displacement");
        expect(quantityName("Pressure (E*)")).toBe("Pressure");
        expect(quantityName("Gap")).toBe("Gap");
    });

    it("keeps brackets that are part of the name", () => {
        expect(quantityName("Height (detrended) (nm)")).toBe("Height (detrended)");
    });

    it("is the height for a map without a title", () => {
        expect(quantityName(null)).toBe("Height");
        expect(quantityName("")).toBe("Height");
        expect(quantityName("(nm)")).toBe("Height");
    });
});
