import {describe, expect, it} from "vitest";
import {Palettes} from "zoomdata";

import {
    colormapGradient,
    colormapPalette,
    colormapRange,
    COLORMAPS,
    DEFAULT_COLORMAP,
    isColormapName,
    isDiverging
} from "@/utils/colormaps";

describe("COLORMAPS", () => {
    it("offers each colormap once, and has the colors of each", () => {
        const names = COLORMAPS.map(c => c.name);
        expect(new Set(names).size).toBe(names.length);
        for (const name of names) {
            expect(colormapPalette(name, 16)).toHaveLength(16);
        }
    });

    it("no longer offers plasma and magma", () => {
        expect(isColormapName("plasma")).toBe(false);
        expect(isColormapName("magma")).toBe(false);
        // A map with fixed colors can still have them
        expect(colormapGradient("magma")).toMatch(/^linear-gradient/);
    });

    it("contains the default", () => {
        expect(isColormapName(DEFAULT_COLORMAP)).toBe(true);
    });
});

describe("isColormapName", () => {
    it("rejects what is not a colormap", () => {
        expect(isColormapName("jet")).toBe(false);
        expect(isColormapName(undefined)).toBe(false);
        expect(isColormapName("toString")).toBe(false);
    });
});

describe("colormapPalette", () => {
    it("passes on the palettes of zoomdata", () => {
        expect(colormapPalette("viridis", 8)).toEqual(Palettes.viridis(8));
    });

    it("runs from blue over white to red, opaque, in the format of zoomdata", () => {
        const palette = colormapPalette("blueWhiteRed", 257);
        const rgba = (abgr: number) => [abgr & 0xff, (abgr >> 8) & 0xff, (abgr >> 16) & 0xff, abgr >>> 24];
        const [low, middle, high] = [rgba(palette[0]), rgba(palette[128]), rgba(palette[256])];
        expect(low[2]).toBeGreaterThan(low[0] + 50);
        expect(high[0]).toBeGreaterThan(high[2] + 50);
        expect(Math.min(...middle.slice(0, 3))).toBeGreaterThan(230);
        expect([low[3], middle[3], high[3]]).toEqual([255, 255, 255]);
        // Signed, like the entries of zoomdata's palettes
        expect(Math.sign(palette[0])).toBe(Math.sign(Palettes.viridis(2)[0]));
    });
});

describe("colormapRange", () => {
    it("centers a diverging colormap on zero", () => {
        expect(isDiverging("blueWhiteRed")).toBe(true);
        expect(colormapRange("blueWhiteRed", [-70, 40])).toEqual([-70, 70]);
        expect(colormapRange("blueWhiteRed", [-10, 40])).toEqual([-40, 40]);
    });

    it("spans the data if it lies on one side of zero", () => {
        expect(colormapRange("blueWhiteRed", [0, 40])).toEqual([0, 40]);
        expect(colormapRange("blueWhiteRed", [-40, -5])).toEqual([-40, -5]);
    });

    it("spans the data for any other colormap", () => {
        expect(isDiverging("viridis")).toBe(false);
        expect(colormapRange("viridis", [-70, 40])).toEqual([-70, 40]);
    });
});

describe("colormapGradient", () => {
    it("runs from the lowest to the highest color", () => {
        const gradient = colormapGradient("viridis");
        expect(gradient).toMatch(/^linear-gradient\(to top, rgb\(68, 1, 84\), /);
        expect(gradient).toMatch(/, rgb\(25[34], 231, 3[67]\)\)$/);
    });

    it("can run to the right", () => {
        expect(colormapGradient("grayscale", "to right"))
            .toMatch(/^linear-gradient\(to right, rgb\(0, 0, 0\), .*, rgb\(255, 255, 255\)\)$/);
    });
});
