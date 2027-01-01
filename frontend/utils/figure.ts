/**
 * Builds a plot as an SVG tree.
 *
 * `buildFigure` is a pure function from a description of the plot — axes, data
 * series, bars, legend, size — to the `SvgNode` tree that draws it, together
 * with the scales needed to relate pointer positions to data. D3 supplies the
 * scales and the path generator; nothing here touches the DOM. The same tree is
 * rendered by Vue on screen and serialized for the SVG download (see `svg.ts`).
 *
 * To keep the tree small enough for plots with hundreds of series, all markers
 * of a series are drawn by a single `<path>` rather than by one element each.
 */

import {scaleLinear, scaleLog} from "d3-scale";
import {line as d3Line} from "d3-shape";

import {estimateLabelWidth, type LabelRun, parseLabel, SCRIPT_SCALE} from "@/utils/label";
import {dashArray} from "@/utils/plot";
import {svg, type SvgNode} from "@/utils/svg";
import {type AxisTicks, axisTicks, type AxisType} from "@/utils/ticks";

export type {AxisType} from "@/utils/ticks";

export type Domain = [number, number];

export interface FigureAxis {
    label?: string | null;
    type?: AxisType | null;
    /** The interval shown; derived from the data if missing. */
    domain?: Domain | null;
    /** Whether ticks and labels are drawn (default true). */
    visible?: boolean;
}

/** A second x axis above the plot, showing a function of the primary one. */
export interface SecondaryAxis {
    label: string;
    /** Value on the secondary axis at a position of the primary axis. */
    fromPrimary: (value: number) => number;
    /** Position on the primary axis of a value of the secondary axis. */
    toPrimary: (value: number) => number;
}

export type Marker = "circle" | "cross";

export interface FigureSeries {
    x: ArrayLike<number | null>;
    y: ArrayLike<number | null>;
    color?: string;
    /** Whether the points are connected (default true). */
    line?: boolean;
    lineWidth?: number;
    /** Named dash pattern, see `dashArray`. */
    dash?: string | null;
    /** Opacity of the line, and of the markers unless `pointAlpha` is given. */
    alpha?: number;
    /** Opacity of each individual marker. */
    pointAlpha?: ArrayLike<number> | null;
    marker?: Marker | null;
    /** Diameter of the markers. */
    markerSize?: number;
    visible?: boolean;
    /** Series sharing a label share one legend entry. */
    legendLabel?: string | null;
}

/** A filled rectangle in data coordinates. */
export interface FigureBar {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    color: string;
}

export type LegendLocation = "top_right" | "top_left" | "bottom_right" | "bottom_left";

export interface LegendItem {
    label: string;
    color: string;
    /** A filled swatch, as for bars, rather than a line sample. */
    swatch?: boolean;
    dash?: string | null;
    lineWidth?: number;
    alpha?: number;
    marker?: Marker | null;
}

export interface FigureLegend {
    location: LegendLocation;
    title?: string | null;
    /** Explicit entries; derived from the visible series if missing. */
    items?: LegendItem[];
}

export interface FigureSpec {
    /** Unique within the page; namespaces the ids inside the SVG. */
    id: string;
    width: number;
    height: number;
    /** `width`/`height` attributes with units ("85mm") for a file meant for print. */
    physicalSize?: { width: string, height: string } | null;
    xAxis?: FigureAxis;
    yAxis?: FigureAxis;
    secondaryXAxis?: SecondaryAxis | null;
    /** The first series is drawn on top and listed first in the legend. */
    series?: FigureSeries[];
    bars?: FigureBar[];
    legend?: FigureLegend | null;
    grid?: boolean;
    frame?: boolean;
    fontSize?: number;
    /** Left to the surrounding page if missing. */
    fontFamily?: string | null;
}

export interface Rectangle {
    left: number;
    top: number;
    width: number;
    height: number;
}

export type Scale = (value: number) => number;

export interface Figure {
    svg: SvgNode;
    /** The area the data is drawn in, in pixels of the SVG. */
    plotArea: Rectangle;
    xDomain: Domain;
    yDomain: Domain;
    xType: AxisType;
    yType: AxisType;
    /** Map data coordinates to pixels of the SVG. */
    xScale: Scale;
    yScale: Scale;
}

const TEXT_COLOR = "#212529";
const GRID_COLOR = "#e5e5e5";
const DEFAULT_COLOR = "#1f77b4";
const MAJOR_TICK_LENGTH = 6;
const MINOR_TICK_LENGTH = 3;
/** Space added on each side of the data when a domain is derived from it. */
const DOMAIN_PADDING = 0.05;

/** Round a pixel coordinate; two decimals are plenty and keep the files small. */
function px(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Whether a value can be shown on an axis of the given type. */
function isPlottable(value: number | null | undefined, type: AxisType): value is number {
    return typeof value === "number" && isFinite(value) && (type !== "log" || value > 0);
}

/* Coordinates in which an axis is drawn linearly */
function toAxisSpace(value: number, type: AxisType): number {
    return type === "log" ? Math.log10(value) : value;
}

function fromAxisSpace(value: number, type: AxisType): number {
    return type === "log" ? Math.pow(10, value) : value;
}

/**
 * The interval an axis has to span to show all of `values`, with a little
 * space on both sides.
 */
export function dataDomain(values: Iterable<number | null>, type: AxisType): Domain {
    let lower = Infinity;
    let upper = -Infinity;
    for (const value of values) {
        if (isPlottable(value, type)) {
            const v = toAxisSpace(value, type);
            lower = Math.min(lower, v);
            upper = Math.max(upper, v);
        }
    }
    if (lower > upper) {
        // Nothing to show
        return type === "log" ? [0.1, 10] : [0, 1];
    }
    let padding = (upper - lower) * DOMAIN_PADDING;
    if (padding === 0) {
        padding = type === "log" ? 0.5 : (Math.abs(lower) * 0.1 || 0.5);
    }
    return [fromAxisSpace(lower - padding, type), fromAxisSpace(upper + padding, type)];
}

/**
 * Whether an axis of the given type can show a domain: both ends finite (and
 * positive on a logarithmic axis) and far enough apart to be told apart.
 */
export function isValidDomain(domain: Domain, type: AxisType): boolean {
    if (!domain.every(value => isPlottable(value, type))) {
        return false;
    }
    const lower = toAxisSpace(domain[0], type);
    const upper = toAxisSpace(domain[1], type);
    return isFinite(lower) && isFinite(upper)
        && upper - lower > 1e-12 * Math.max(Math.abs(lower), Math.abs(upper));
}

/* The new domain if the axis can show it, else the one it replaces. Zooming
   out far enough overflows a logarithmic axis to 0 and infinity, and zooming
   in far enough collapses any axis to a point; the view stops there instead. */
function validOr(domain: Domain, type: AxisType, current: Domain): Domain {
    return isValidDomain(domain, type) ? domain : current;
}

/**
 * Shift a domain by a fraction of its length, as dragging the plot does.
 */
export function panDomain(domain: Domain, type: AxisType, fraction: number): Domain {
    const lower = toAxisSpace(domain[0], type);
    const upper = toAxisSpace(domain[1], type);
    const shift = (upper - lower) * fraction;
    return validOr([fromAxisSpace(lower + shift, type), fromAxisSpace(upper + shift, type)], type, domain);
}

/**
 * Scale a domain around a fixed point.
 *
 * @param domain The current domain.
 * @param type The type of the axis.
 * @param factor By how much the domain grows (> 1) or shrinks (< 1).
 * @param anchor The point that stays where it is, as a fraction of the domain.
 */
export function zoomDomain(domain: Domain, type: AxisType, factor: number, anchor: number): Domain {
    const lower = toAxisSpace(domain[0], type);
    const upper = toAxisSpace(domain[1], type);
    const fixed = lower + (upper - lower) * anchor;
    return validOr([
        fromAxisSpace(fixed + (lower - fixed) * factor, type),
        fromAxisSpace(fixed + (upper - fixed) * factor, type)
    ], type, domain);
}

/** The part of a domain between two fractions of its length. */
export function subDomain(domain: Domain, type: AxisType, from: number, to: number): Domain {
    const lower = toAxisSpace(domain[0], type);
    const upper = toAxisSpace(domain[1], type);
    return validOr([
        fromAxisSpace(lower + (upper - lower) * Math.min(from, to), type),
        fromAxisSpace(lower + (upper - lower) * Math.max(from, to), type)
    ], type, domain);
}

function* seriesValues(spec: FigureSpec, axis: "x" | "y"): Iterable<number | null> {
    for (const series of spec.series ?? []) {
        const values = series[axis];
        for (let i = 0; i < values.length; i++) {
            yield values[i];
        }
    }
    for (const bar of spec.bars ?? []) {
        yield bar[`${axis}0`];
        yield bar[`${axis}1`];
    }
}

function makeScale(type: AxisType, domain: Domain, range: [number, number]): Scale {
    const scale = type === "log" ? scaleLog() : scaleLinear();
    scale.domain(domain).range(range);
    return value => scale(value);
}

/** A `<text>` element typeset from label runs. */
export function textNode(runs: LabelRun[], fontSize: number, attrs: Record<string, string | number | null>): SvgNode {
    if (runs.every(run => !run.italic && run.script == null)) {
        return svg("text", attrs, runs.map(run => run.text).join(""));
    }
    // `dy` moves the baseline for everything that follows, so each run states
    // how far its baseline is from that of the run before it.
    let offset = 0;
    const children = runs.map(run => {
        const target = run.script === "sup" ? -0.38 * fontSize : run.script === "sub" ? 0.2 * fontSize : 0;
        const dy = target - offset;
        offset = target;
        return svg("tspan", {
            dy: dy === 0 ? null : px(dy),
            "font-size": run.script == null ? null : px(fontSize * SCRIPT_SCALE),
            "font-style": run.italic ? "italic" : null,
        }, run.text);
    });
    return svg("text", attrs, children);
}

/* Path drawing one marker at every given position */
function markerPath(marker: Marker, positions: [number, number][], size: number): string {
    const r = px(size / 2);
    const parts: string[] = [];
    for (const [x, y] of positions) {
        if (marker === "circle") {
            parts.push(`M${px(x + r)},${px(y)}a${r},${r} 0 1,0 ${-2 * r},0a${r},${r} 0 1,0 ${2 * r},0z`);
        } else {
            parts.push(`M${px(x - r)},${px(y - r)}l${2 * r},${2 * r}m${-2 * r},0l${2 * r},${-2 * r}`);
        }
    }
    return parts.join("");
}

function markerAttributes(marker: Marker, color: string, alpha: number): Record<string, string | number | null> {
    const opacity = alpha === 1 ? null : alpha;
    return marker === "circle"
        ? {fill: color, stroke: color, "stroke-width": 1, opacity}
        : {fill: "none", stroke: color, "stroke-width": 1.5, opacity};
}

function drawSeries(series: FigureSeries, xScale: Scale, yScale: Scale, xType: AxisType,
                    yType: AxisType): SvgNode[] {
    const nodes: SvgNode[] = [];
    const color = series.color ?? DEFAULT_COLOR;
    const alpha = series.alpha ?? 1;
    const n = Math.min(series.x.length, series.y.length);
    const defined = (i: number) => isPlottable(series.x[i], xType) && isPlottable(series.y[i], yType);
    const indices = Array.from({length: n}, (_, i) => i);

    if (series.line !== false) {
        const generator = d3Line<number>()
            .defined(defined)
            .x(i => xScale(series.x[i] as number))
            .y(i => yScale(series.y[i] as number));
        generator.digits?.(2);
        const path = generator(indices);
        if (path != null) {
            const dash = dashArray(series.dash);
            nodes.push(svg("path", {
                d: path,
                fill: "none",
                stroke: color,
                "stroke-width": series.lineWidth ?? 1,
                "stroke-dasharray": dash === "none" ? null : dash,
                "stroke-linejoin": "round",
                opacity: alpha === 1 ? null : alpha,
            }));
        }
    }

    if (series.marker != null) {
        // One path per opacity, so that a series with a handful of distinct
        // opacities (converged or not) still needs only a handful of elements
        const positionsByAlpha = new Map<number, [number, number][]>();
        for (const i of indices) {
            if (!defined(i)) {
                continue;
            }
            const pointAlpha = series.pointAlpha == null ? alpha : Math.round(series.pointAlpha[i] * 100) / 100;
            let positions = positionsByAlpha.get(pointAlpha);
            if (positions == null) {
                positions = [];
                positionsByAlpha.set(pointAlpha, positions);
            }
            positions.push([xScale(series.x[i] as number), yScale(series.y[i] as number)]);
        }
        for (const [pointAlpha, positions] of positionsByAlpha) {
            nodes.push(svg("path", {
                d: markerPath(series.marker, positions, series.markerSize ?? 10),
                ...markerAttributes(series.marker, color, pointAlpha),
            }));
        }
    }
    return nodes;
}

/** The legend entries of the visible series, one per distinct label. */
export function legendItems(series: FigureSeries[]): LegendItem[] {
    const items: LegendItem[] = [];
    const seen = new Set<string>();
    for (const s of series) {
        if (s.visible === false || s.legendLabel == null || seen.has(s.legendLabel)) {
            continue;
        }
        seen.add(s.legendLabel);
        items.push({
            label: s.legendLabel,
            color: s.color ?? DEFAULT_COLOR,
            dash: s.line === false ? null : (s.dash ?? "solid"),
            lineWidth: s.lineWidth ?? 1,
            alpha: s.alpha ?? 1,
            marker: s.marker ?? null,
        });
    }
    return items;
}

function drawLegend(legend: FigureLegend, items: LegendItem[], area: Rectangle, fontSize: number): SvgNode | null {
    if (items.length === 0) {
        return null;
    }
    const size = fontSize * 0.85;
    const padding = size * 0.6;
    const rowHeight = size * 1.45;
    const sampleWidth = size * 2.2;
    const gap = size * 0.5;
    const labels = items.map(item => parseLabel(item.label));
    const title = legend.title == null ? null : parseLabel(legend.title);
    const textWidth = Math.max(
        ...labels.map(label => sampleWidth + gap + estimateLabelWidth(label, size)),
        title == null ? 0 : estimateLabelWidth(title, size) * 1.08);
    const width = textWidth + 2 * padding;
    const height = (items.length + (title == null ? 0 : 1)) * rowHeight + 2 * padding;
    const margin = 10;
    const left = legend.location.endsWith("left") ? area.left + margin : area.left + area.width - margin - width;
    const top = legend.location.startsWith("top") ? area.top + margin : area.top + area.height - margin - height;

    const children: SvgNode[] = [svg("rect", {
        x: px(left), y: px(top), width: px(width), height: px(height),
        fill: "#ffffff", "fill-opacity": 0.92, stroke: GRID_COLOR, "stroke-width": 1,
    })];
    let row = 0;
    if (title != null) {
        children.push(textNode(title, size, {
            x: px(left + padding), y: px(top + padding + 0.5 * rowHeight + 0.35 * size),
            "font-size": px(size), "font-weight": "bold", fill: TEXT_COLOR,
        }));
        row++;
    }
    for (const [index, item] of items.entries()) {
        const centre = top + padding + (row + 0.5) * rowHeight;
        const opacity = item.alpha == null || item.alpha === 1 ? null : item.alpha;
        if (item.swatch) {
            children.push(svg("rect", {
                x: px(left + padding), y: px(centre - size * 0.4), width: px(sampleWidth), height: px(size * 0.8),
                fill: item.color,
            }));
        } else {
            if (item.dash != null) {
                const dash = dashArray(item.dash);
                children.push(svg("line", {
                    x1: px(left + padding), x2: px(left + padding + sampleWidth), y1: px(centre), y2: px(centre),
                    stroke: item.color, "stroke-width": item.lineWidth ?? 1,
                    "stroke-dasharray": dash === "none" ? null : dash, opacity,
                }));
            }
            if (item.marker != null) {
                children.push(svg("path", {
                    d: markerPath(item.marker, [[left + padding + sampleWidth / 2, centre]], size * 0.6),
                    ...markerAttributes(item.marker, item.color, item.alpha ?? 1),
                }));
            }
        }
        children.push(textNode(labels[index], size, {
            x: px(left + padding + sampleWidth + gap), y: px(centre + 0.35 * size),
            "font-size": px(size), fill: TEXT_COLOR,
        }));
        row++;
    }
    return svg("g", {}, children);
}

/** How many labelled ticks fit on an axis of the given length. */
function tickCount(length: number, spacing: number): number {
    return Math.max(2, Math.min(10, Math.floor(length / spacing)));
}

/**
 * Build the SVG of a plot.
 *
 * @param spec What to draw.
 * @returns The SVG tree, and the geometry needed to interact with it.
 */
export function buildFigure(spec: FigureSpec): Figure {
    const fontSize = spec.fontSize ?? 16;
    const xType: AxisType = spec.xAxis?.type === "log" ? "log" : "linear";
    const yType: AxisType = spec.yAxis?.type === "log" ? "log" : "linear";
    const xVisible = spec.xAxis?.visible !== false;
    const yVisible = spec.yAxis?.visible !== false;
    const xLabel = parseLabel(spec.xAxis?.label);
    const yLabel = parseLabel(spec.yAxis?.label);
    const secondary = spec.secondaryXAxis ?? null;
    const secondaryLabel = parseLabel(secondary?.label);

    const xDomain = spec.xAxis?.domain ?? dataDomain(seriesValues(spec, "x"), xType);
    const yDomain = spec.yAxis?.domain ?? dataDomain(seriesValues(spec, "y"), yType);

    // Distances that position the pieces of an axis
    const tickGap = 0.3 * fontSize;  // between a tick and its label
    const labelGap = 0.6 * fontSize;  // between the tick labels and the axis label
    const lineHeight = 1.2 * fontSize;
    const ascent = 0.75 * fontSize;  // from the baseline to the top of the digits
    const padding = 0.5 * fontSize;

    // The vertical margins do not depend on the ticks, so they come first; the
    // left margin has to make room for the widest tick label of the y axis.
    const axisHeight = MAJOR_TICK_LENGTH + tickGap + lineHeight;
    const bottom = padding + (xVisible ? axisHeight : 0) + (xLabel.length > 0 ? labelGap + lineHeight : 0);
    const top = secondary == null
        ? padding + 0.5 * fontSize
        : padding + axisHeight + labelGap + lineHeight;
    const plotHeight = Math.max(10, spec.height - top - bottom);

    const yTicks: AxisTicks = yVisible
        ? axisTicks(yType, yDomain[0], yDomain[1], tickCount(plotHeight, 2.8 * fontSize))
        : {major: [], minor: []};
    const yTickLabelWidth = Math.max(0, ...yTicks.major.map(tick => estimateLabelWidth(tick.label, fontSize)));
    const left = padding
        + (yVisible ? MAJOR_TICK_LENGTH + tickGap + yTickLabelWidth : 0)
        + (yLabel.length > 0 ? labelGap + lineHeight : 0);

    // The ticks of the x axes, which depend on the width of the plot
    const secondaryEnds = secondary == null ? null : [secondary.fromPrimary(xDomain[0]), secondary.fromPrimary(xDomain[1])];
    const xAxesTicks = (width: number): { primary: AxisTicks, secondary: AxisTicks | null } => ({
        primary: xVisible
            ? axisTicks(xType, xDomain[0], xDomain[1], tickCount(width, 5.5 * fontSize))
            : {major: [], minor: []},
        secondary: secondaryEnds != null && secondaryEnds.every(end => isPlottable(end, xType))
            ? axisTicks(xType, secondaryEnds[0], secondaryEnds[1], tickCount(width, 5.5 * fontSize))
            : null,
    });
    // The tick labels of the x axes are centred on their ticks, so the last one
    // sticks out to the right of the plot by up to half its width. The ticks
    // depend on the width that is left, so they are chosen a second time if
    // the labels turn out to need more room than first assumed.
    const rightFor = (ticks: { primary: AxisTicks, secondary: AxisTicks | null }) => padding + Math.max(
        1.5 * fontSize,
        ...[...ticks.primary.major, ...(ticks.secondary?.major ?? [])]
            .map(tick => estimateLabelWidth(tick.label, fontSize) / 2));
    let right = padding + 1.5 * fontSize;
    let xAxisTicks = xAxesTicks(Math.max(10, spec.width - left - right));
    if (rightFor(xAxisTicks) > right) {
        right = rightFor(xAxisTicks);
        xAxisTicks = xAxesTicks(Math.max(10, spec.width - left - right));
        right = Math.max(right, rightFor(xAxisTicks));
    }
    const plotWidth = Math.max(10, spec.width - left - right);
    const area: Rectangle = {left, top, width: plotWidth, height: plotHeight};

    const xScale = makeScale(xType, xDomain, [left, left + plotWidth]);
    const yScale = makeScale(yType, yDomain, [top + plotHeight, top]);

    const xTicks: AxisTicks = xAxisTicks.primary;

    const grid: SvgNode[] = [];
    const axes: SvgNode[] = [];
    const tickAttributes = {stroke: TEXT_COLOR, "stroke-width": 1, "shape-rendering": "crispEdges"};
    const gridAttributes = {stroke: GRID_COLOR, "stroke-width": 1, "shape-rendering": "crispEdges"};
    const yBottom = top + plotHeight;

    // x axis
    for (const tick of xTicks.major) {
        const x = px(xScale(tick.value));
        if (spec.grid !== false) {
            grid.push(svg("line", {x1: x, x2: x, y1: px(top), y2: px(yBottom), ...gridAttributes}));
        }
        axes.push(svg("line", {x1: x, x2: x, y1: px(yBottom), y2: px(yBottom + MAJOR_TICK_LENGTH), ...tickAttributes}));
        axes.push(textNode(tick.label, fontSize, {
            x, y: px(yBottom + MAJOR_TICK_LENGTH + tickGap + ascent),
            "text-anchor": "middle", "font-size": px(fontSize), fill: TEXT_COLOR,
        }));
    }
    for (const value of xTicks.minor) {
        const x = px(xScale(value));
        axes.push(svg("line", {x1: x, x2: x, y1: px(yBottom), y2: px(yBottom + MINOR_TICK_LENGTH), ...tickAttributes}));
    }
    if (xLabel.length > 0) {
        axes.push(textNode(xLabel, fontSize, {
            x: px(left + plotWidth / 2),
            y: px(yBottom + (xVisible ? axisHeight : 0) + labelGap + ascent),
            "text-anchor": "middle", "font-size": px(fontSize), fill: TEXT_COLOR,
        }));
    }
    if (spec.frame === false && xVisible) {
        axes.push(svg("line", {x1: px(left), x2: px(left + plotWidth), y1: px(yBottom), y2: px(yBottom), ...tickAttributes}));
    }

    // y axis
    for (const tick of yTicks.major) {
        const y = px(yScale(tick.value));
        if (spec.grid !== false) {
            grid.push(svg("line", {x1: px(left), x2: px(left + plotWidth), y1: y, y2: y, ...gridAttributes}));
        }
        axes.push(svg("line", {x1: px(left - MAJOR_TICK_LENGTH), x2: px(left), y1: y, y2: y, ...tickAttributes}));
        axes.push(textNode(tick.label, fontSize, {
            x: px(left - MAJOR_TICK_LENGTH - tickGap), y: px(y + 0.35 * fontSize),
            "text-anchor": "end", "font-size": px(fontSize), fill: TEXT_COLOR,
        }));
    }
    for (const value of yTicks.minor) {
        const y = px(yScale(value));
        axes.push(svg("line", {x1: px(left - MINOR_TICK_LENGTH), x2: px(left), y1: y, y2: y, ...tickAttributes}));
    }
    if (yLabel.length > 0) {
        const x = px(padding + ascent);
        const y = px(top + plotHeight / 2);
        axes.push(textNode(yLabel, fontSize, {
            x, y, transform: `rotate(-90 ${x} ${y})`,
            "text-anchor": "middle", "font-size": px(fontSize), fill: TEXT_COLOR,
        }));
    }
    if (spec.frame === false && yVisible) {
        axes.push(svg("line", {x1: px(left), x2: px(left), y1: px(top), y2: px(yBottom), ...tickAttributes}));
    }

    // Secondary x axis above the plot. Its ticks are chosen in its own units
    // and placed through the primary scale, so the two axes agree exactly for
    // any mapping between them, not just for one that is linear on screen.
    if (secondary != null) {
        const ticks = xAxisTicks.secondary;
        if (ticks != null) {
            for (const tick of ticks.major) {
                const x = px(xScale(secondary.toPrimary(tick.value)));
                axes.push(svg("line", {x1: x, x2: x, y1: px(top - MAJOR_TICK_LENGTH), y2: px(top), ...tickAttributes}));
                axes.push(textNode(tick.label, fontSize, {
                    x, y: px(top - MAJOR_TICK_LENGTH - tickGap - 0.2 * fontSize),
                    "text-anchor": "middle", "font-size": px(fontSize), fill: TEXT_COLOR,
                }));
            }
            for (const value of ticks.minor) {
                const x = px(xScale(secondary.toPrimary(value)));
                axes.push(svg("line", {x1: x, x2: x, y1: px(top - MINOR_TICK_LENGTH), y2: px(top), ...tickAttributes}));
            }
        }
        axes.push(textNode(secondaryLabel, fontSize, {
            x: px(left + plotWidth / 2), y: px(top - axisHeight - labelGap - 0.2 * fontSize),
            "text-anchor": "middle", "font-size": px(fontSize), fill: TEXT_COLOR,
        }));
    }

    // Data, clipped to the plot area
    const clipId = `${spec.id}-clip`;
    const data: SvgNode[] = [];
    for (const bar of spec.bars ?? []) {
        if (![bar.x0, bar.x1].every(value => isPlottable(value, xType))
            || ![bar.y0, bar.y1].every(value => isPlottable(value, yType))) {
            continue;
        }
        const x0 = xScale(bar.x0), x1 = xScale(bar.x1), y0 = yScale(bar.y0), y1 = yScale(bar.y1);
        data.push(svg("rect", {
            x: px(Math.min(x0, x1)), y: px(Math.min(y0, y1)),
            width: px(Math.abs(x1 - x0)), height: px(Math.abs(y1 - y0)),
            // Without anti-aliasing, bars that touch do not show a seam
            fill: bar.color, "shape-rendering": "crispEdges",
        }));
    }
    const series = spec.series ?? [];
    for (let i = series.length - 1; i >= 0; i--) {
        if (series[i].visible !== false) {
            data.push(...drawSeries(series[i], xScale, yScale, xType, yType));
        }
    }

    const children: SvgNode[] = [
        svg("defs", {}, [svg("clipPath", {id: clipId}, [
            svg("rect", {x: px(left), y: px(top), width: px(plotWidth), height: px(plotHeight)})
        ])]),
        svg("rect", {x: 0, y: 0, width: px(spec.width), height: px(spec.height), fill: "#ffffff"}),
        svg("g", {}, grid),
        svg("g", {"clip-path": `url(#${clipId})`}, data),
    ];
    if (spec.frame !== false) {
        children.push(svg("rect", {
            x: px(left), y: px(top), width: px(plotWidth), height: px(plotHeight),
            fill: "none", ...tickAttributes,
        }));
    }
    children.push(svg("g", {}, axes));
    if (spec.legend != null) {
        const legend = drawLegend(spec.legend, spec.legend.items ?? legendItems(series), area, fontSize);
        if (legend != null) {
            children.push(svg("g", {"clip-path": `url(#${clipId})`}, [legend]));
        }
    }

    return {
        svg: svg("svg", {
            width: spec.physicalSize?.width ?? px(spec.width),
            height: spec.physicalSize?.height ?? px(spec.height),
            viewBox: `0 0 ${px(spec.width)} ${px(spec.height)}`,
            "font-family": spec.fontFamily ?? null,
        }, children),
        plotArea: area,
        xDomain, yDomain, xType, yType, xScale, yScale,
    };
}

/** A data point found under the pointer. */
export interface PointHit {
    seriesIndex: number;
    pointIndex: number;
    /** Position of the point in pixels of the SVG. */
    x: number;
    y: number;
}

/**
 * Find the data point closest to a position.
 *
 * @param figure The figure, which supplies the scales.
 * @param series The series drawn in it.
 * @param x Horizontal position in pixels of the SVG.
 * @param y Vertical position in pixels of the SVG.
 * @param maxDistance How far away a point may be to count.
 * @returns The closest point of a visible series, or null if none is close
 *     enough. Among equally close points the series drawn on top wins.
 */
export function nearestPoint(figure: Pick<Figure, "xScale" | "yScale" | "xType" | "yType">,
                             series: FigureSeries[], x: number, y: number, maxDistance: number): PointHit | null {
    let best: PointHit | null = null;
    let bestDistance = maxDistance * maxDistance;
    for (const [seriesIndex, s] of series.entries()) {
        if (s.visible === false) {
            continue;
        }
        const n = Math.min(s.x.length, s.y.length);
        for (let i = 0; i < n; i++) {
            if (!isPlottable(s.x[i], figure.xType) || !isPlottable(s.y[i], figure.yType)) {
                continue;
            }
            const pointX = figure.xScale(s.x[i] as number);
            const pointY = figure.yScale(s.y[i] as number);
            const distance = (pointX - x) * (pointX - x) + (pointY - y) * (pointY - y);
            if (distance < bestDistance || (best == null && distance <= bestDistance)) {
                bestDistance = distance;
                best = {seriesIndex, pointIndex: i, x: pointX, y: pointY};
            }
        }
    }
    return best;
}

/** The index of the topmost bar at a position, or null. */
export function barAt(figure: Pick<Figure, "xScale" | "yScale" | "xType" | "yType">, bars: FigureBar[],
                      x: number, y: number): number | null {
    for (let i = bars.length - 1; i >= 0; i--) {
        const bar = bars[i];
        if (![bar.x0, bar.x1].every(value => isPlottable(value, figure.xType))
            || ![bar.y0, bar.y1].every(value => isPlottable(value, figure.yType))) {
            continue;
        }
        const x0 = figure.xScale(bar.x0), x1 = figure.xScale(bar.x1);
        const y0 = figure.yScale(bar.y0), y1 = figure.yScale(bar.y1);
        if (x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)) {
            return i;
        }
    }
    return null;
}
