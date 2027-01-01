import {describe, expect, it} from "vitest";

import {PANEL_BOTTOM, PANEL_GAP, PANEL_PLOT, PANEL_SIDE, PANEL_TOP, profilePanel, type PanelSpec} from "@/utils/mapPanels";
import {serializeSvg, type SvgNode} from "@/utils/svg";

// A map of 200 x 100 pixels of 0.5 µm, shown at 3 screen pixels per image pixel
// and moved so that image position (20, 10) is in the top left corner
const view = {k: 3, x: -60, y: -30};
const canvas = {width: 450, height: 240};
const rect = {x0: 20, y0: 10, x1: 170, y1: 90};

function spec(axis: "x" | "y", overrides: Partial<PanelSpec> = {}): PanelSpec {
    const horizontal = axis === "x";
    const from = horizontal ? rect.x0 : rect.y0;
    const to = horizontal ? rect.x1 : rect.y1;
    const positions = Float64Array.from({length: (to - from) / 2}, (_, i) => from + 2 * i);
    return {
        axis,
        length: horizontal ? canvas.width : canvas.height,
        positionDomain: [from, to],
        valueDomain: [-10, 10],
        profile: {positions, values: positions.map(p => p % 20 - 10), stride: 2, level: 0},
        crosshair: horizontal ? 51 : 31,
        extent: horizontal ? 200 : 100,
        unit: "µm",
        pixelsPerUnit: 2,
        ...overrides
    };
}

function find(node: SvgNode, test: (node: SvgNode) => boolean): SvgNode[] {
    return [...(test(node) ? [node] : []), ...(node.children ?? []).flatMap(child => find(child, test))];
}

const crosshairLine = (panel: SvgNode) => find(panel, node => node.attrs?.["data-crosshair"] != null)[0];
const plotArea = (panel: SvgNode) => find(panel, node => node.tag === "svg")[1];
const texts = (panel: SvgNode) => find(panel, node => node.tag === "text").map(node => node.text);

describe("profilePanel", () => {
    it("is as long as the edge of the map it lies along", () => {
        const x = profilePanel(spec("x"));
        expect(x.attrs).toMatchObject({width: canvas.width + PANEL_SIDE, height: PANEL_BOTTOM});
        expect(plotArea(x).attrs).toEqual({x: 0, y: PANEL_GAP, width: canvas.width, height: PANEL_PLOT});

        const y = profilePanel(spec("y"));
        expect(y.attrs).toMatchObject({width: PANEL_SIDE, height: PANEL_TOP + canvas.height});
        expect(plotArea(y).attrs).toEqual({x: PANEL_GAP, y: PANEL_TOP, width: PANEL_PLOT, height: canvas.height});
    });

    it("continues the crosshair of the map", () => {
        // Where the map shows the crosshair: screen = k * image + offset
        const x = crosshairLine(profilePanel(spec("x")));
        expect(x.attrs.x1).toBeCloseTo(view.k * 51 + view.x, 6);
        expect(x.attrs.x2).toBe(x.attrs.x1);
        expect([x.attrs.y1, x.attrs.y2]).toEqual([PANEL_PLOT, 0]);

        const y = crosshairLine(profilePanel(spec("y")));
        expect(y.attrs.y1).toBeCloseTo(view.k * 31 + view.y, 6);
        expect(y.attrs.y2).toBe(y.attrs.y1);
        expect([y.attrs.x1, y.attrs.x2]).toEqual([0, PANEL_PLOT]);
    });

    it("draws a value in the middle of its pixels, where the map shows them", () => {
        const path = find(profilePanel(spec("x")), node => node.tag === "path")[0].attrs.d as string;
        // The first value stands for image pixels 20 and 21, and is 0 - 10
        expect(path.startsWith(`M${view.k * 21 + view.x} ${PANEL_PLOT}`)).toBe(true);
        // Beside the map, values grow away from it
        const sideways = find(profilePanel(spec("y")), node => node.tag === "path")[0].attrs.d as string;
        expect(sideways.startsWith(`M${PANEL_PLOT / 2} ${view.k * 11 + view.y}`)).toBe(true);
    });

    it("marks the value at the crosshair", () => {
        const [mark] = find(profilePanel(spec("x")), node => node.tag === "circle");
        // Pixels 50 and 51 share a value, drawn between them
        expect(mark.attrs.cx).toBeCloseTo(view.k * 51 + view.x, 6);
    });

    it("leaves gaps where there is no data, and no mark there", () => {
        const base = spec("x");
        const values = base.profile.values.map((value, i) => i === 15 ? NaN : value);
        const panel = profilePanel({...base, profile: {...base.profile, values}});
        const path = find(panel, node => node.tag === "path")[0].attrs.d as string;
        expect(path.match(/M/g)).toHaveLength(2);
        expect(find(panel, node => node.tag === "circle")).toHaveLength(0);
    });

    it("labels positions in the unit of the map and names the axis", () => {
        // Image pixels 20 to 170 are 10 to 85 µm
        const labels = texts(profilePanel(spec("x")));
        expect(labels).toContain("x (µm)");
        expect(labels).toContain("20");
        expect(labels).toContain("80");
        expect(labels).not.toContain("100");
        expect(texts(profilePanel(spec("y")))).toContain("y (µm)");
    });

    it("names the value axis, with its unit", () => {
        const named = (axis: "x" | "y") => profilePanel(spec(axis, {valueLabel: "Height (nm)"}));
        const title = (panel: SvgNode) => find(panel, node => node.attrs?.["data-axis"] === "value")[0];
        // Below the map: right of the plot and its labels, inside the panel, reading upwards
        const x = title(named("x"));
        expect(x.text).toBe("Height (nm)");
        expect(x.attrs.x).toBeGreaterThan(canvas.width + 10);
        expect(x.attrs.x).toBeLessThan(canvas.width + PANEL_SIDE);
        expect(x.attrs.transform).toContain("rotate(-90");
        // Beside the map: above the plot, inside the panel
        const y = title(named("y"));
        expect(y.text).toBe("Height (nm)");
        expect(y.attrs.y).toBeLessThan(PANEL_TOP - 10);
        expect(y.attrs.y).toBeGreaterThan(8);
        // Without a name there is none
        expect(title(profilePanel(spec("x")))).toBeUndefined();
    });

    it("leaves out value labels that would touch, beside the map", () => {
        const labels = (valueDomain: [number, number]) => find(
            profilePanel(spec("y", {valueDomain})), node => node.attrs?.["data-tick"] === "value");
        // Short labels all fit
        expect(labels([-10, 10]).length).toBeGreaterThan(1);
        // Long ones do not: pressures that differ in the seventh digit
        const long = labels([1000000, 1000002]);
        expect(long.length).toBeGreaterThan(0);
        const spans = long.map(node => {
            const width = 0.56 * 11 * [...node.text!].length;
            return [(node.attrs.x as number) - width / 2, (node.attrs.x as number) + width / 2];
        });
        for (let i = 1; i < spans.length; i++) {
            expect(spans[i][0]).toBeGreaterThanOrEqual(spans[i - 1][1]);
        }
        // Every tick is still marked
        const marks = (valueDomain: [number, number]) => find(profilePanel(spec("y", {valueDomain})),
            node => node.tag === "line" && node.attrs.y2 === PANEL_TOP - 4 && node.attrs.y1 === PANEL_TOP).length;
        expect(marks([1000000, 1000002])).toBeGreaterThan(long.length);
    });

    it("has no crosshair if it is out of view, and survives an empty profile", () => {
        expect(crosshairLine(profilePanel(spec("x", {crosshair: 180})))).toBeUndefined();
        const empty = {positions: new Float64Array(0), values: new Float64Array(0), stride: 1, level: 0};
        expect(() => serializeSvg(profilePanel(spec("y", {profile: empty})))).not.toThrow();
    });
});
