import type {Profile} from "zoomdata";

import {dataDomain, type Domain, type FigureAxis, type FigureSeries} from "@/utils/figure";
import {mapUnit, type MapScale} from "@/utils/mapReadout";

/** Color of the crosshair, which zoomdata draws */
const CROSSHAIR_COLOR = "rgb(255, 75, 75)";
const PROFILE_COLOR = "#1f77b4";

export interface ProfileFigure {
    xAxis: FigureAxis;
    yAxis: FigureAxis;
    series: FigureSeries[];
}

/**
 * One value axis for several profiles, so that their plots can be compared.
 */
export function sharedValueDomain(profiles: Profile[]): Domain {
    return dataDomain(profiles.flatMap(profile => Array.from(profile.values)), "linear");
}

/**
 * Plot of a cross-section of a map: its values over the position along the
 * line, with a mark where the crosshair is.
 *
 * @param profile Values along the line, over the part of the map in view.
 * @param axis Direction of the line.
 * @param crosshair Position of the crosshair along the line, in pixels.
 * @param scale Size of the map and of its pixels.
 * @param valueLabel What the values are, with their unit.
 * @param valueDomain The values at the ends of the value axis; fitted to the
 *     profile if missing.
 */
export function profileFigure(profile: Profile, axis: "x" | "y", crosshair: number,
                              scale: MapScale, valueLabel: string | null,
                              valueDomain: Domain | null = null): ProfileFigure {
    const {unit, pixels} = mapUnit(scale);
    const perUnit = pixels[axis];
    const extent = axis === "x" ? scale.size.Width : scale.size.Height;
    const {values, positions, stride} = profile;

    // A value stands for `stride` pixels, or what is left of them at the edge
    const ends = Array.from(positions, position => Math.min(position + stride, extent));
    const x = ends.map((end, i) => (positions[i] + end) / 2 / perUnit);
    // A line has gaps where there is no data
    const y = Array.from(values, value => isFinite(value) ? value : null);
    const series: FigureSeries[] = [{x, y, color: PROFILE_COLOR, lineWidth: 1.5}];

    const marked = ends.findIndex((end, i) => positions[i] <= crosshair && crosshair < end);
    if (marked >= 0 && y[marked] != null) {
        // The first series is drawn on top
        series.unshift({
            x: [x[marked]], y: [y[marked]], color: CROSSHAIR_COLOR, line: false, marker: "circle", markerSize: 9
        });
    }
    return {
        xAxis: {
            label: `${axis} (${unit})`,
            // Exactly the part in view, so that the plot lines up with the map
            domain: ends.length > 0 ? [positions[0] / perUnit, ends[ends.length - 1] / perUnit] : null
        },
        yAxis: {label: valueLabel, domain: valueDomain},
        series
    };
}
