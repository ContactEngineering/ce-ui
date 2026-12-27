import {describe, expect, it} from "vitest";
import {Palettes} from "zoomdata";

import {COLORMAPS, colormapGradient, DEFAULT_COLORMAP, isColormapName} from "@/utils/colormaps";

describe("COLORMAPS", () => {
    it("offers palettes of zoomdata, each once", () => {
        const names = COLORMAPS.map(c => c.name);
        expect(new Set(names).size).toBe(names.length);
        for (const name of names) {
            expect(Object.keys(Palettes)).toContain(name);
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
