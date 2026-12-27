import type {Profile} from "zoomdata";

import {estimateLabelWidth, labelText} from "@/utils/label";
import {svg, type SvgNode} from "@/utils/svg";
import {axisTicks} from "@/utils/ticks";

/**
 * Plots of the cross-sections of a zoomable map that line up with it: the
 * profile along x lies below the map, the one along y to its right, and both
 * share the position axis of the map. A feature of a profile is then straight
 * below, or beside, the same feature of the map.
 *
 * This rests on what zoomdata promises its hosts (its README, "What a host can
 * rely on"): in the plain view, `visibleImageRect()` is the image position of
 * the edges of the canvas, and value `i` of a profile stands for the pixels
 * `positions[i]` to `positions[i] + stride`.
 */

/** Between the map and the plot area of a panel, in pixels */
export const PANEL_GAP = 8;
/** Size of the plot area across the line, i.e. along the value axis */
export const PANEL_PLOT = 88;
/** Width of the column right of the map that holds the y panel */
export const PANEL_SIDE = 152;
/** Height of the row below the map that holds the x panel */
export const PANEL_BOTTOM = 132;
/** Height of the row above the map (the color bar), where the y panel labels its values */
export const PANEL_TOP = 36;

const FONT_SIZE = 11;
const TICK = 4;
/** Least room between two labels next to each other */
const LABEL_GAP = 4;
const TEXT_COLOR = "#212529";
const FRAME_COLOR = "#adb5bd";
const GRID_COLOR = "#e9ecef";
const PROFILE_COLOR = "#1f77b4";
/** Color of the crosshair, which zoomdata draws */
const CROSSHAIR_COLOR = "rgb(255, 75, 75)";

export interface PanelSpec {
    /** Direction of the line. The "x" panel lies below the map, the "y" panel to its right. */
    axis: "x" | "y";
    /** Length of the edge of the map the panel lies along, in pixels of the screen */
    length: number;
    /** Image positions that show at the two ends of that edge */
    positionDomain: [number, number];
    /** Values at the two ends of the value axis */
    valueDomain: [number, number];
    profile: Profile;
    /** Position of the crosshair along the line, in image pixels */
    crosshair: number;
    /** Size of the map along the line, in image pixels */
    extent: number;
    /** Unit of the position axis, and its length in image pixels */
    unit: string;
    pixelsPerUnit: number;
    /** What the values are, with their unit, e.g. "Height (nm)"; names the value axis */
    valueLabel?: string | null;
}

function px(value: number): number {
    return Math.round(value * 100) / 100;
}

/**
 * The panel of one cross-section, as an SVG tree.
 *
 * The x panel is `length + PANEL_SIDE` wide and `PANEL_BOTTOM` high; its plot
 * area starts at its left edge and is as wide as the map. The y panel is
 * `PANEL_SIDE` wide and `PANEL_TOP + length` high; its plot area starts
 * `PANEL_TOP` below its top edge and is as high as the map.
 */
export function profilePanel(spec: PanelSpec): SvgNode {
    const {axis, length, profile, crosshair, extent, pixelsPerUnit} = spec;
    const [p0, p1] = spec.positionDomain;
    const [v0, v1] = spec.valueDomain;
    const horizontal = axis === "x";

    // Along the edge of the map, and across it from the lowest value
    const along = (position: number) => (position - p0) / (p1 - p0) * length;
    const across = (value: number) => (value - v0) / (v1 - v0) * PANEL_PLOT;
    // The plot area within the panel
    const area = horizontal
        ? {x: 0, y: PANEL_GAP, width: length, height: PANEL_PLOT}
        : {x: PANEL_GAP, y: PANEL_TOP, width: PANEL_PLOT, height: length};
    // A point of the plot area, relative to its top left corner: values grow
    // upwards below the map, and away from the map beside it
    const point = (a: number, c: number): [number, number] => horizontal ? [a, PANEL_PLOT - c] : [c, a];

    const text = {"font-size": FONT_SIZE, fill: TEXT_COLOR};
    const line = (from: [number, number], to: [number, number], attrs: Record<string, string | number>) =>
        svg("line", {
            x1: px(area.x + from[0]), y1: px(area.y + from[1]), x2: px(area.x + to[0]), y2: px(area.y + to[1]),
            ...attrs
        });
    const thin = {"stroke-width": 1, "shape-rendering": "crispEdges"};

    const grid: SvgNode[] = [];
    const axes: SvgNode[] = [];

    // Positions, labelled on the side away from the map
    const positionTicks = axisTicks("linear", p0 / pixelsPerUnit, p1 / pixelsPerUnit,
        Math.max(2, Math.floor(length / 70)));
    for (const tick of positionTicks.major) {
        const a = along(tick.value * pixelsPerUnit);
        if (a < 0 || a > length) {
            continue;
        }
        grid.push(line(point(a, 0), point(a, PANEL_PLOT), {stroke: GRID_COLOR, ...thin}));
        if (horizontal) {
            axes.push(line([a, PANEL_PLOT], [a, PANEL_PLOT + TICK], {stroke: TEXT_COLOR, ...thin}));
            axes.push(svg("text", {
                x: px(area.x + a), y: area.y + PANEL_PLOT + TICK + 3 + 0.75 * FONT_SIZE, "text-anchor": "middle", ...text
            }, labelText(tick.label)));
        } else {
            axes.push(line([PANEL_PLOT, a], [PANEL_PLOT + TICK, a], {stroke: TEXT_COLOR, ...thin}));
            axes.push(svg("text", {
                x: area.x + PANEL_PLOT + TICK + 3, y: px(area.y + a + 0.35 * FONT_SIZE), "text-anchor": "start", ...text
            }, labelText(tick.label)));
        }
    }
    const title = `${axis} (${spec.unit})`;
    if (horizontal) {
        axes.push(svg("text", {
            x: px(length / 2), y: PANEL_BOTTOM - 4, "text-anchor": "middle", ...text
        }, title));
    } else {
        const x = PANEL_SIDE - 4;
        const y = px(area.y + length / 2);
        axes.push(svg("text", {x, y, transform: `rotate(-90 ${x} ${y})`, "text-anchor": "middle", ...text}, title));
    }

    // Values, labelled at the end of the panel: right of the plot below the
    // map, and above the plot beside it
    // How far the labels of the values reach, to put the name of the axis behind them
    let labelWidth = 0;
    // Beside the map the labels stand next to each other: one that would
    // touch the one before it is left out, and its tick stays
    let labelEnd = -Infinity;
    for (const tick of axisTicks("linear", v0, v1, horizontal ? 3 : 2).major) {
        const c = across(tick.value);
        if (c < 0 || c > PANEL_PLOT) {
            continue;
        }
        grid.push(line(point(0, c), point(length, c), {stroke: GRID_COLOR, ...thin}));
        labelWidth = Math.max(labelWidth, estimateLabelWidth(tick.label, FONT_SIZE));
        if (horizontal) {
            axes.push(line([length, PANEL_PLOT - c], [length + TICK, PANEL_PLOT - c], {stroke: TEXT_COLOR, ...thin}));
            axes.push(svg("text", {
                x: px(length + TICK + 3), y: px(area.y + PANEL_PLOT - c + 0.35 * FONT_SIZE), "text-anchor": "start",
                ...text
            }, labelText(tick.label)));
        } else {
            axes.push(line([c, 0], [c, -TICK], {stroke: TEXT_COLOR, ...thin}));
            const width = estimateLabelWidth(tick.label, FONT_SIZE);
            if (c - width / 2 >= labelEnd + LABEL_GAP) {
                axes.push(svg("text", {
                    x: px(area.x + c), y: area.y - TICK - 3, "text-anchor": "middle", "data-tick": "value", ...text
                }, labelText(tick.label)));
                labelEnd = c + width / 2;
            }
        }
    }

    if (spec.valueLabel) {
        if (horizontal) {
            // Behind the labels, reading upwards like the axis
            const x = px(length + TICK + 3 + labelWidth + 10 + 0.75 * FONT_SIZE);
            const y = area.y + PANEL_PLOT / 2;
            axes.push(svg("text", {
                x, y, transform: `rotate(-90 ${x} ${y})`, "text-anchor": "middle", "data-axis": "value", ...text
            }, spec.valueLabel));
        } else {
            // Above the labels, in the row of the color bar
            axes.push(svg("text", {
                x: area.x + PANEL_PLOT / 2, y: area.y - TICK - 3 - FONT_SIZE - 4, "text-anchor": "middle",
                "data-axis": "value", ...text
            }, spec.valueLabel));
        }
    }

    // The profile: a value in the middle of the pixels it stands for, with
    // gaps where there is no data
    const {values, positions, stride} = profile;
    let path = "";
    let drawing = false;
    let marked: [number, number] | null = null;
    for (let i = 0; i < values.length; i++) {
        const end = Math.min(positions[i] + stride, extent);
        if (!isFinite(values[i])) {
            drawing = false;
            continue;
        }
        const [x, y] = point(along((positions[i] + end) / 2), across(values[i]));
        path += `${drawing ? "L" : "M"}${px(x)} ${px(y)}`;
        drawing = true;
        if (positions[i] <= crosshair && crosshair < end) {
            marked = [x, y];
        }
    }
    const plot: SvgNode[] = [];
    if (path !== "") {
        plot.push(svg("path", {
            d: path, fill: "none", stroke: PROFILE_COLOR, "stroke-width": 1.5, "stroke-linejoin": "round"
        }));
    }
    // The lines of the crosshair on the map go on through the panel
    const a = along(crosshair);
    if (a >= 0 && a <= length) {
        const [from, to] = [point(a, 0), point(a, PANEL_PLOT)];
        plot.push(svg("line", {
            x1: px(from[0]), y1: px(from[1]), x2: px(to[0]), y2: px(to[1]),
            stroke: CROSSHAIR_COLOR, "stroke-width": 1.5, "stroke-dasharray": "6 4", "data-crosshair": axis
        }));
    }
    if (marked != null) {
        plot.push(svg("circle", {
            cx: px(marked[0]), cy: px(marked[1]), r: 4.5, fill: CROSSHAIR_COLOR, stroke: "white", "stroke-width": 1
        }));
    }

    const width = horizontal ? length + PANEL_SIDE : PANEL_SIDE;
    const height = horizontal ? PANEL_BOTTOM : PANEL_TOP + length;
    return svg("svg", {
        width: px(width), height: px(height), viewBox: `0 0 ${px(width)} ${px(height)}`, overflow: "visible",
        role: "img", "aria-label": `Cross-section along ${axis}`
    }, [
        ...grid,
        // A nested SVG cuts the profile off at the plot area
        svg("svg", {x: area.x, y: area.y, width: px(area.width), height: px(area.height)}, plot),
        svg("rect", {
            x: area.x + 0.5, y: area.y + 0.5, width: px(Math.max(0, area.width - 1)),
            height: px(Math.max(0, area.height - 1)), fill: "none", stroke: FRAME_COLOR, ...thin
        }),
        ...axes
    ]);
}
