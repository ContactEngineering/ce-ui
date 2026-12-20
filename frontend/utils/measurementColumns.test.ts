import {describe, expect, it} from "vitest";

import {
    batchTargets,
    columnByKey,
    isBatchEditable,
    isCellEditable,
    PAGE_SIZE,
    shownCount
} from "@/utils/measurementColumns";

const map = {url: "/t/1/", resolution_x: 10, resolution_y: 10, detrend_mode: "height"};
const lineScan = {url: "/t/2/", resolution_x: 10, resolution_y: null, detrend_mode: "height"};

describe("measurement columns", () => {
    it("lets the file fix a field", () => {
        const heightScale = columnByKey("height_scale")!;
        expect(isCellEditable(heightScale, {height_scale_editable: true})).toBe(true);
        expect(isCellEditable(heightScale, {height_scale_editable: false})).toBe(false);
    });

    it("offers a data channel only for a file with several", () => {
        const channel = columnByKey("data_source")!;
        expect(isCellEditable(channel, {channel_names: [["Height", "m"]]})).toBe(false);
        expect(isCellEditable(channel, {channel_names: [["Height", "m"], ["Phase", null]]})).toBe(true);
        // Channels differ between files
        expect(isBatchEditable(channel)).toBe(false);
    });

    it("never edits a column that only shows a value", () => {
        const parameter = columnByKey("instrument_parameter")!;
        expect(isCellEditable(parameter, {})).toBe(false);
        expect(parameter.get({instrument_type: "contact-based", instrument_parameters: {tip_radius: {value: 30, unit: "nm"}}}))
            .toBe("30 nm");
        expect(parameter.get({instrument_type: "undefined"})).toBe("—");
    });

    it("leaves out the measurements a batch value does not fit", () => {
        const detrend = columnByKey("detrend_mode")!;
        expect(isBatchEditable(detrend)).toBe(true);
        const {targets, skipped} = batchTargets(detrend, [map, lineScan], "scan-line-x");
        expect(targets).toEqual([map]);
        expect(skipped).toBe(1);
        expect(batchTargets(detrend, [map, lineScan], "curvature").skipped).toBe(0);
    });

    it("patches only the field", () => {
        expect(columnByKey("detrend_mode")!.patch!("curvature")).toEqual({detrend_mode: "curvature"});
    });
});

describe("shownCount", () => {
    it("shows a first page, then as many as requested", () => {
        expect(shownCount(126, 0)).toBe(PAGE_SIZE);
        expect(shownCount(126, 100)).toBe(100);
        expect(shownCount(126, 1000)).toBe(126);
        expect(shownCount(10, 0)).toBe(10);
    });
});
