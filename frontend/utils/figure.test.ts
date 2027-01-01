import {describe, expect, it} from "vitest";

import {
    barAt,
    buildFigure,
    dataDomain,
    type Domain,
    isValidDomain,
    legendItems,
    nearestPoint,
    panDomain,
    subDomain,
    zoomDomain
} from "@/utils/figure";
import {estimateLabelWidth} from "@/utils/label";
import {serializeSvg, type SvgNode} from "@/utils/svg";

function findAll(node: SvgNode, tag: string): SvgNode[] {
    const found = node.tag === tag ? [node] : [];
    return [...found, ...(node.children ?? []).flatMap(child => findAll(child, tag))];
}

function textOf(node: SvgNode): string {
    return node.text ?? (node.children ?? []).map(textOf).join("");
}

const base = {id: "test", width: 600, height: 300};

describe("dataDomain", () => {
    it("spans the data with some space on both sides", () => {
        expect(dataDomain([0, 5, 10], "linear")).toEqual([-0.5, 10.5]);
    });

    it("pads a logarithmic axis in decades", () => {
        const [lower, upper] = dataDomain([1, 100], "log");
        expect(lower).toBeCloseTo(Math.pow(10, -0.1));
        expect(upper).toBeCloseTo(Math.pow(10, 2.1));
    });

    it("ignores what cannot be shown", () => {
        expect(dataDomain([null, NaN, Infinity, 0, 10], "linear")).toEqual([-0.5, 10.5]);
        const [lower] = dataDomain([-1, 0, 1, 100], "log");
        expect(lower).toBeCloseTo(Math.pow(10, -0.1));
    });

    it("gives a single value room", () => {
        expect(dataDomain([10], "linear")).toEqual([9, 11]);
        expect(dataDomain([0], "linear")).toEqual([-0.5, 0.5]);
        const [lower, upper] = dataDomain([1], "log");
        expect(lower).toBeCloseTo(Math.pow(10, -0.5));
        expect(upper).toBeCloseTo(Math.pow(10, 0.5));
    });

    it("falls back to a default without data", () => {
        expect(dataDomain([], "linear")).toEqual([0, 1]);
        expect(dataDomain([], "log")).toEqual([0.1, 10]);
    });
});

describe("panDomain, zoomDomain and subDomain", () => {
    it("pans by a fraction of the domain", () => {
        expect(panDomain([0, 10], "linear", 0.5)).toEqual([5, 15]);
        const [lower, upper] = panDomain([1, 100], "log", 0.5);
        expect(lower).toBeCloseTo(10);
        expect(upper).toBeCloseTo(1000);
    });

    it("zooms around an anchor", () => {
        expect(zoomDomain([0, 10], "linear", 0.5, 0)).toEqual([0, 5]);
        expect(zoomDomain([0, 10], "linear", 0.5, 0.5)).toEqual([2.5, 7.5]);
        const [lower, upper] = zoomDomain([1, 10000], "log", 0.5, 1);
        expect(lower).toBeCloseTo(100);
        expect(upper).toBeCloseTo(10000);
    });

    it("cuts out a part of the domain, whichever way the box was drawn", () => {
        expect(subDomain([0, 10], "linear", 0.2, 0.5)).toEqual([2, 5]);
        expect(subDomain([0, 10], "linear", 0.5, 0.2)).toEqual([2, 5]);
        const [lower, upper] = subDomain([1, 10000], "log", 0.25, 0.5);
        expect(lower).toBeCloseTo(10);
        expect(upper).toBeCloseTo(100);
    });

    it("stops zooming out before a logarithmic axis overflows", () => {
        // As twenty notches of the mouse wheel, and back
        let domain: Domain = [1e-12, 1];
        for (let i = 0; i < 20; i++) {
            domain = zoomDomain(domain, "log", Math.exp(0.2), 0.5);
            expect(isValidDomain(domain, "log")).toBe(true);
        }
        for (let i = 0; i < 20; i++) {
            domain = zoomDomain(domain, "log", Math.exp(-0.2), 0.5);
            expect(isValidDomain(domain, "log")).toBe(true);
        }
        expect(domain[0]).toBeGreaterThan(0);
        expect(domain[1]).toBeLessThan(Infinity);
    });

    it("stops zooming in before the domain collapses to a point", () => {
        let domain: Domain = [1000, 1001];
        for (let i = 0; i < 100; i++) {
            domain = zoomDomain(domain, "linear", 0.5, 0.5);
        }
        expect(isValidDomain(domain, "linear")).toBe(true);
        expect(domain[1]).toBeGreaterThan(domain[0]);
    });

    it("tells which domains an axis can show", () => {
        expect(isValidDomain([1, 10], "log")).toBe(true);
        expect(isValidDomain([0, 10], "log")).toBe(false);
        expect(isValidDomain([1, Infinity], "log")).toBe(false);
        expect(isValidDomain([NaN, 1], "linear")).toBe(false);
        expect(isValidDomain([0, 10], "linear")).toBe(true);
        expect(isValidDomain([5, 5], "linear")).toBe(false);
    });
});

describe("buildFigure", () => {
    it("maps the domain onto the plot area", () => {
        const figure = buildFigure({...base, xAxis: {domain: [0, 10]}, yAxis: {domain: [0, 1]}});
        const area = figure.plotArea;
        expect(figure.xScale(0)).toBeCloseTo(area.left);
        expect(figure.xScale(10)).toBeCloseTo(area.left + area.width);
        // Pixels count from the top
        expect(figure.yScale(0)).toBeCloseTo(area.top + area.height);
        expect(figure.yScale(1)).toBeCloseTo(area.top);
        expect(area.left + area.width).toBeLessThan(600);
        expect(area.top + area.height).toBeLessThan(300);
    });

    it("makes room for long tick labels at the right end of the x axis", () => {
        // Zoomed in far enough that the labels need many decimals, with the
        // last tick at the very end of the axis
        const figure = buildFigure({...base, xAxis: {domain: [1000, 1000.00002]}, yAxis: {domain: [0, 1]}});
        const labels = findAll(figure.svg, "text").filter(node => node.attrs["text-anchor"] === "middle");
        expect(labels.map(textOf)).toContain("1000.000020");
        for (const label of labels) {
            const halfWidth = estimateLabelWidth([{text: textOf(label)}], 16) / 2;
            expect(Number(label.attrs.x) + halfWidth).toBeLessThanOrEqual(600);
        }
    });

    it("derives the domain from the data", () => {
        const figure = buildFigure({...base, series: [{x: [0, 10], y: [1, 3]}]});
        expect(figure.xDomain).toEqual([-0.5, 10.5]);
        expect(figure.yDomain).toEqual([0.9, 3.1]);
    });

    it("draws a line and all markers of a series with one path each", () => {
        const figure = buildFigure({
            ...base, series: [{x: [0, 1, 2], y: [0, 1, 0], marker: "circle", color: "#ff0000", dash: "dashed"}]
        });
        const paths = findAll(figure.svg, "path");
        expect(paths).toHaveLength(2);
        expect(paths[0].attrs).toMatchObject({fill: "none", stroke: "#ff0000", "stroke-dasharray": "6"});
        expect(paths[1].attrs).toMatchObject({fill: "#ff0000"});
        // Three circles
        expect(String(paths[1].attrs.d).match(/M/g)).toHaveLength(3);
    });

    it("groups markers by opacity", () => {
        const figure = buildFigure({
            ...base,
            series: [{x: [0, 1, 2], y: [0, 1, 0], line: false, marker: "circle", pointAlpha: [1, 0.3, 1]}]
        });
        const paths = findAll(figure.svg, "path");
        expect(paths.map(path => path.attrs.opacity)).toEqual([null, 0.3]);
    });

    it("breaks the line at values that cannot be shown", () => {
        const figure = buildFigure({
            ...base, yAxis: {type: "log"}, series: [{x: [1, 2, 3, 4, 5], y: [1, 10, 0, 10, 1]}]
        });
        const [line] = findAll(figure.svg, "path");
        expect(String(line.attrs.d).match(/M/g)).toHaveLength(2);
    });

    it("leaves out hidden series", () => {
        const figure = buildFigure({...base, series: [{x: [0, 1], y: [0, 1], visible: false}]});
        expect(findAll(figure.svg, "path")).toHaveLength(0);
        // ...but they still count towards the domain, so that toggling a
        // series does not rescale the plot
        expect(figure.xDomain).toEqual([-0.05, 1.05]);
    });

    it("labels the axes, typesetting formulas", () => {
        const figure = buildFigure({
            ...base, xAxis: {label: "Height (nm)"}, yAxis: {label: "$$A/A_0$$"}, series: [{x: [0, 1], y: [0, 1]}]
        });
        const texts = findAll(figure.svg, "text");
        expect(texts.map(textOf)).toContain("Height (nm)");
        const formula = texts.find(text => textOf(text) === "A/A0");
        expect(formula.attrs.transform).toMatch(/^rotate\(-90 /);
        const subscript = formula.children[formula.children.length - 1];
        expect(subscript.attrs.dy).toBeGreaterThan(0);
        expect(subscript.attrs["font-size"]).toBeLessThan(16);
    });

    it("returns the baseline to where it was after a superscript", () => {
        const figure = buildFigure({...base, xAxis: {label: "PSD (nm³) of x"}});
        const label = findAll(figure.svg, "text").find(text => textOf(text) === "PSD (nm3) of x");
        const shifts = label.children.map(child => Number(child.attrs.dy ?? 0));
        expect(shifts[1]).toBeLessThan(0);
        expect(shifts.reduce((a, b) => a + b, 0)).toBeCloseTo(0);
    });

    it("places a secondary axis through the primary scale", () => {
        const figure = buildFigure({
            ...base,
            xAxis: {type: "log", domain: [1, 1000]},
            secondaryXAxis: {
                label: "Wavelength", fromPrimary: q => 2 * Math.PI / q, toPrimary: w => 2 * Math.PI / w
            }
        });
        const texts = findAll(figure.svg, "text");
        expect(texts.map(textOf)).toContain("Wavelength");
        // λ = 1 belongs above q = 2π
        const one = texts.filter(text => textOf(text) === "1").find(text => Number(text.attrs.y) < figure.plotArea.top);
        expect(Number(one.attrs.x)).toBeCloseTo(figure.xScale(2 * Math.PI), 1);
        // and the plot leaves room for the axis
        expect(figure.plotArea.top).toBeGreaterThan(buildFigure(base).plotArea.top);
    });

    it("draws bars and can hide an axis, the grid and the frame", () => {
        const spec = {
            ...base,
            xAxis: {type: "log" as const},
            yAxis: {visible: false},
            bars: [{x0: 1, x1: 100, y0: -0.5, y1: 0.5, color: "#00ff00"}, {x0: 1, x1: NaN, y0: 0, y1: 1, color: "#f00"}],
            grid: false,
            frame: false
        };
        const figure = buildFigure(spec);
        const filled = findAll(figure.svg, "rect").filter(rect => rect.attrs.fill === "#00ff00");
        expect(filled).toHaveLength(1);
        expect(Number(filled[0].attrs.width)).toBeCloseTo(figure.xScale(100) - figure.xScale(1), 1);
        // A bar with a missing end is not drawn
        expect(findAll(figure.svg, "rect").filter(rect => rect.attrs.fill === "#f00")).toHaveLength(0);
        // No y axis means no room is reserved for it
        expect(figure.plotArea.left).toBeLessThan(buildFigure({...spec, yAxis: {}}).plotArea.left);
    });

    it("shows a legend with one entry per label of the visible series", () => {
        const series = [
            {x: [0], y: [0], legendLabel: "a", color: "#111111"},
            {x: [0], y: [0], legendLabel: "a"},
            {x: [0], y: [0], legendLabel: "b", visible: false},
            {x: [0], y: [0], legendLabel: "c"},
            {x: [0], y: [0]}
        ];
        expect(legendItems(series).map(item => item.label)).toEqual(["a", "c"]);
        expect(legendItems(series)[0].color).toBe("#111111");

        const without = findAll(buildFigure({...base, series}).svg, "text").map(textOf);
        const withLegend = findAll(buildFigure({...base, series, legend: {location: "top_left"}}).svg, "text")
            .map(textOf);
        expect(without).not.toContain("c");
        expect(withLegend).toContain("c");
        expect(withLegend).not.toContain("b");
    });

    it("writes physical dimensions and the font for a file meant for print", () => {
        const figure = buildFigure({
            ...base, physicalSize: {width: "85mm", height: "53mm"}, fontFamily: "Helvetica, Arial, sans-serif"
        });
        expect(figure.svg.attrs).toMatchObject({
            width: "85mm", height: "53mm", viewBox: "0 0 600 300", "font-family": "Helvetica, Arial, sans-serif"
        });
        expect(serializeSvg(figure.svg)).toContain('xmlns="http://www.w3.org/2000/svg"');
    });

    it("is styled by attributes only, so the file does not depend on a stylesheet", () => {
        const figure = buildFigure({
            ...base, xAxis: {label: "x"}, series: [{x: [0, 1], y: [0, 1], marker: "cross"}],
            legend: {location: "top_right"}
        });
        const text = serializeSvg(figure.svg);
        expect(text).not.toContain("class=");
        expect(text).not.toContain("style=");
    });
});

describe("nearestPoint", () => {
    const figure = buildFigure({...base, xAxis: {domain: [0, 10]}, yAxis: {domain: [0, 10]}});
    const series = [
        {x: [5, 8], y: [5, 8]},
        {x: [5, 2], y: [5, 2]},
        {x: [1], y: [9], visible: false}
    ];

    it("finds the closest point within reach", () => {
        const hit = nearestPoint(figure, series, figure.xScale(2) + 3, figure.yScale(2) - 3, 10);
        expect(hit).toMatchObject({seriesIndex: 1, pointIndex: 1});
        expect(hit.x).toBeCloseTo(figure.xScale(2));
    });

    it("prefers the series drawn on top among coincident points", () => {
        expect(nearestPoint(figure, series, figure.xScale(5), figure.yScale(5), 10))
            .toMatchObject({seriesIndex: 0, pointIndex: 0});
    });

    it("finds nothing far from any point or on a hidden series", () => {
        expect(nearestPoint(figure, series, figure.xScale(6.5), figure.yScale(1), 10)).toBeNull();
        expect(nearestPoint(figure, series, figure.xScale(1), figure.yScale(9), 10)).toBeNull();
    });
});

describe("barAt", () => {
    const figure = buildFigure({...base, xAxis: {domain: [0, 10]}, yAxis: {domain: [0, 10]}});
    const bars = [
        {x0: 1, x1: 9, y0: 1, y1: 2, color: "a"},
        {x0: 1, x1: 4, y0: 1, y1: 2, color: "b"},
        {x0: 1, x1: NaN, y0: 3, y1: 4, color: "c"}
    ];

    it("finds the topmost bar under a position", () => {
        expect(barAt(figure, bars, figure.xScale(2), figure.yScale(1.5))).toBe(1);
        expect(barAt(figure, bars, figure.xScale(6), figure.yScale(1.5))).toBe(0);
    });

    it("finds nothing beside the bars", () => {
        expect(barAt(figure, bars, figure.xScale(6), figure.yScale(5))).toBeNull();
        expect(barAt(figure, bars, figure.xScale(2), figure.yScale(3.5))).toBeNull();
    });
});
