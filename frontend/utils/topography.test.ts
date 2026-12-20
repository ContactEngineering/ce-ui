import {describe, expect, it} from "vitest";

import {
    channelChoices,
    DATA_HISTORY_CHOICES,
    DATA_HISTORY_NOT_SPECIFIED,
    dataHistoryDiffersFromDetected,
    dataHistoryLabel,
    describeAppliedBy,
    describeDetrend,
    describeMeasurementResolution,
    describeMeasurementSize,
    describeProcessingParameters,
    describeProcessingSteps,
    describeRequestError,
    DETREND_CHOICES,
    detrendChoices,
    emptyTopography,
    filterTopographyForPatchRequest,
    isLineScan,
    MAX_PARAMETERS_LENGTH
} from "@/utils/topography";

describe("emptyTopography", () => {
    it("has no server-side representation and no data", () => {
        const t = emptyTopography();
        expect(t.url).toBeNull();
        expect(t.name).toBeNull();
        expect(t.tags).toEqual([]);
        expect(t.size_editable).toBe(true);
        expect(t.unit_editable).toBe(true);
        expect(t.height_scale_editable).toBe(true);
    });

    it("yields an empty patch", () => {
        expect(filterTopographyForPatchRequest(emptyTopography())).toEqual({tags: []});
    });
});

describe("filterTopographyForPatchRequest", () => {
    it("keeps writable non-null entries and drops everything else", () => {
        const patch = filterTopographyForPatchRequest({
            url: "/manager/api/topography/1/",  // not writable
            name: "measurement",
            description: null,  // null entries are dropped
            thumbnail: "abc",  // not writable
            detrend_mode: "center"
        });
        expect(patch).toEqual({name: "measurement", detrend_mode: "center"});
    });

    it("honors editability flags", () => {
        const topography = {
            size_x: 1,
            size_y: 2,
            unit: "nm",
            height_scale: 1.5,
            is_periodic: true,
            size_editable: false,
            unit_editable: false,
            height_scale_editable: false,
            is_periodic_editable: false
        };
        expect(filterTopographyForPatchRequest(topography)).toEqual({});
        expect(filterTopographyForPatchRequest({
            ...topography,
            size_editable: true,
            unit_editable: true,
            height_scale_editable: true,
            is_periodic_editable: true
        })).toEqual({
            size_x: 1,
            size_y: 2,
            unit: "nm",
            height_scale: 1.5,
            is_periodic: true
        });
    });
});

describe("describeDetrend", () => {
    it("names the slope in each lateral direction", () => {
        expect(describeDetrend({slope_x: 0.0025, slope_y: 0.0071}, "µm"))
            .toBe("slope 0.0025 in x, slope 0.0071 in y");
    });

    it("names the radius with the lateral unit", () => {
        expect(describeDetrend({slope_x: 0.5, radius_x: 50}, "µm"))
            .toBe("slope 0.5 in x, radius 50 µm in x");
    });

    it("switches to exponential notation below a thousandth", () => {
        expect(describeDetrend({slope_x: 2.5e-7}, "µm")).toBe("slope 2.5×10⁻⁷ in x");
    });

    it("omits what the fit does not determine", () => {
        // A line scan has no y component, and a flat direction has no radius
        expect(describeDetrend({slope_x: 0.5}, "µm")).toBe("slope 0.5 in x");
    });

    it("has no description when no trend was fitted", () => {
        // A mode that only subtracts the mean
        expect(describeDetrend({}, "µm")).toBeNull();
    });

    it("has no description for a measurement that has not been inspected", () => {
        expect(describeDetrend(null, "µm")).toBeNull();
        expect(describeDetrend(undefined, "µm")).toBeNull();
    });

    it("leaves the unit off when the measurement has none", () => {
        expect(describeDetrend({radius_x: 50}, null)).toBe("radius 50 in x");
    });
});

describe("data history", () => {
    it("offers the three histories and leaving it unspecified", () => {
        expect(DATA_HISTORY_CHOICES.map(c => c.value)).toEqual(
            [DATA_HISTORY_NOT_SPECIFIED, "raw", "instrument-processed", "manually-processed"]);
        expect(DATA_HISTORY_CHOICES.map(c => c.text)).toEqual([
            "Not specified",
            "Raw measurement",
            "Automatically post-processed by my instrument",
            "Manually post-processed"
        ]);
    });

    it("is sent when chosen", () => {
        expect(filterTopographyForPatchRequest({data_history: "manually-processed"}))
            .toEqual({data_history: "manually-processed"});
    });

    it("is sent when reset to unspecified, which the API stores as unknown", () => {
        expect(filterTopographyForPatchRequest({data_history: DATA_HISTORY_NOT_SPECIFIED}))
            .toEqual({data_history: ""});
    });

    it("is left unchanged when null, e.g. in batch editing", () => {
        expect(filterTopographyForPatchRequest({...emptyTopography(), data_history: null}))
            .toEqual({tags: []});
    });
});

describe("detected data history", () => {
    it("is labeled as the choices are", () => {
        expect(dataHistoryLabel("instrument-processed"))
            .toBe("Automatically post-processed by my instrument");
        expect(dataHistoryLabel("raw")).toBe("Raw measurement");
    });

    it("has no label where it is unknown", () => {
        expect(dataHistoryLabel(null)).toBeNull();
        expect(dataHistoryLabel(undefined)).toBeNull();
        expect(dataHistoryLabel(DATA_HISTORY_NOT_SPECIFIED)).toBeNull();
        expect(dataHistoryLabel("cooked")).toBeNull();
    });

    it("differs from a different choice of the user", () => {
        expect(dataHistoryDiffersFromDetected("raw", "manually-processed")).toBe(true);
        expect(dataHistoryDiffersFromDetected("raw", "raw")).toBe(false);
    });

    it("does not differ where either is unknown", () => {
        expect(dataHistoryDiffersFromDetected(null, "raw")).toBe(false);
        expect(dataHistoryDiffersFromDetected(DATA_HISTORY_NOT_SPECIFIED, "raw")).toBe(false);
        expect(dataHistoryDiffersFromDetected("raw", null)).toBe(false);
    });

    it("is not sent, nor are the steps", () => {
        const topography = {
            ...emptyTopography(),
            data_history: "raw",
            detected_data_history: "raw",
            data_processing_steps: [{name: "plane fit"}]
        };
        expect(emptyTopography()).toHaveProperty("detected_data_history", null);
        expect(emptyTopography()).toHaveProperty("data_processing_steps", null);
        expect(filterTopographyForPatchRequest(topography))
            .toEqual({data_history: "raw", tags: []});
    });
});

describe("processing steps", () => {
    it("tell who applied them", () => {
        expect(describeAppliedBy({name: "x", applied_by: "instrument"})).toBe("by the instrument");
        expect(describeAppliedBy({name: "x", applied_by: "instrument", software: "NanoScope"}))
            .toBe("by the instrument (NanoScope)");
        expect(describeAppliedBy({name: "x", applied_by: "software", software: "Gwyddion"}))
            .toBe("in Gwyddion");
        expect(describeAppliedBy({name: "x", applied_by: "software"})).toBe("in software");
        expect(describeAppliedBy({name: "x", software: "Gwyddion"})).toBe("in Gwyddion");
        expect(describeAppliedBy({name: "x"})).toBeNull();
    });

    it("describe their parameters compactly", () => {
        expect(describeProcessingParameters({order: 1, cutoff_wavelength: 0.0000025, robust: true}))
            .toBe("order 1, cutoff wavelength 2.5×10⁻⁶, robust yes");
        expect(describeProcessingParameters({direction: "x", size: [3, 3], window: {kind: "hann"}}))
            .toBe("direction x, size [3, 3], window {kind hann}");
        expect(describeProcessingParameters({scale: 1.23456, missing: null}))
            .toBe("scale 1.23, missing –");
    });

    it("have no description of parameters where there are none", () => {
        expect(describeProcessingParameters(null)).toBeNull();
        expect(describeProcessingParameters({})).toBeNull();
        expect(describeProcessingParameters([1, 2])).toBeNull();
        expect(describeProcessingParameters("order 1")).toBeNull();
    });

    it("cut long parameters", () => {
        const parameters = Object.fromEntries(
            Array.from({length: 40}, (_, i) => [`parameter${i}`, i]));
        const text = describeProcessingParameters(parameters)!;
        expect(text.length).toBe(MAX_PARAMETERS_LENGTH);
        expect(text.endsWith("…")).toBe(true);
    });

    it("are described in order, leaving out what is no step", () => {
        expect(describeProcessingSteps([
            {name: "plane fit", applied_by: "software", software: "Gwyddion", parameters: {order: 1}},
            null,
            {applied_by: "instrument"},
            {name: "line leveling", applied_by: "instrument"}
        ])).toEqual([
            {name: "plane fit", appliedBy: "in Gwyddion", parameters: "order 1"},
            {name: "line leveling", appliedBy: "by the instrument", parameters: null}
        ]);
    });

    it("are none where the file says nothing", () => {
        expect(describeProcessingSteps(null)).toEqual([]);
        expect(describeProcessingSteps(undefined)).toEqual([]);
        expect(describeProcessingSteps("plane fit")).toEqual([]);
    });
});

describe("scan line detrend modes", () => {
    const map = {url: "/manager/api/topography/1/", resolution_x: 10, resolution_y: 12};
    const lineScan = {url: "/manager/api/topography/2/", resolution_x: 10, resolution_y: null};

    it("knows a line scan once its file has been read", () => {
        expect(isLineScan(lineScan)).toBe(true);
        expect(isLineScan(map)).toBe(false);
        // Not read yet: unknown, so not a line scan
        expect(isLineScan({...lineScan, resolution_x: null})).toBe(false);
        // The template of a batch edit
        expect(isLineScan(emptyTopography())).toBe(false);
    });

    it("are offered for maps but not for line scans", () => {
        expect(detrendChoices(map)).toEqual(DETREND_CHOICES);
        expect(detrendChoices(map).map(c => c.value)).toContain("scan-line-x");
        expect(detrendChoices(lineScan).map(c => c.value)).toEqual(["center", "height", "curvature"]);
    });

    it("are sent for maps and batch edits", () => {
        expect(filterTopographyForPatchRequest({...map, detrend_mode: "scan-line-y"}))
            .toEqual({detrend_mode: "scan-line-y"});
        expect(filterTopographyForPatchRequest({...emptyTopography(), detrend_mode: "scan-line-x"}))
            .toEqual({detrend_mode: "scan-line-x", tags: []});
    });

    it("are left out for line scans, other modes are not", () => {
        expect(filterTopographyForPatchRequest({...lineScan, name: "line", detrend_mode: "scan-line-x"}))
            .toEqual({name: "line"});
        expect(filterTopographyForPatchRequest({...lineScan, detrend_mode: "height"}))
            .toEqual({detrend_mode: "height"});
    });
});

describe("describeRequestError", () => {
    it("gives the server's reasons", () => {
        const error = {response: {data: {detrend_mode: ['"scan-line-x" is not a valid choice.']}}};
        expect(describeRequestError(error)).toBe('detrend_mode: "scan-line-x" is not a valid choice.');
        expect(describeRequestError({response: {data: {detail: "Not found."}}})).toBe("Not found.");
    });

    it("falls back to the error itself", () => {
        expect(describeRequestError(new Error("Network Error"))).toBe("Error: Network Error");
        expect(describeRequestError({response: {data: "<html>"}, toString: () => "AxiosError"}))
            .toBe("AxiosError");
    });
});

describe("describeMeasurementSize", () => {
    it("names both sides of a map and the length of a line scan", () => {
        expect(describeMeasurementSize({size_x: 10, size_y: 5.123456, unit: "µm"})).toBe("10 \u00d7 5.12 µm");
        expect(describeMeasurementSize({size_x: 100, size_y: null, unit: "nm"})).toBe("100 nm");
        expect(describeMeasurementSize({size_x: 2, size_y: 2, unit: null})).toBe("2 \u00d7 2");
    });

    it("has nothing to say without a size", () => {
        expect(describeMeasurementSize({size_x: null, unit: "m"})).toBeNull();
        expect(describeMeasurementSize(null)).toBeNull();
    });
});

describe("describeMeasurementResolution", () => {
    it("counts the points of a map and of a line scan", () => {
        expect(describeMeasurementResolution({resolution_x: 512, resolution_y: 256})).toBe("512 \u00d7 256 points");
        expect(describeMeasurementResolution({resolution_x: 1000, resolution_y: null})).toBe("1000 points");
        expect(describeMeasurementResolution({resolution_x: null})).toBeNull();
    });
});

describe("channelChoices", () => {
    it("offers each channel of the file by its index", () => {
        expect(channelChoices({channel_names: [["Height", "nm"], ["Phase", null]]})).toEqual([
            {value: 0, text: "Height", description: "Unit: nm"},
            {value: 1, text: "Phase", description: "No unit given"}
        ]);
    });

    it("offers nothing for a measurement whose file has not been read", () => {
        expect(channelChoices({channel_names: null})).toEqual([]);
        expect(channelChoices(null)).toEqual([]);
    });
});
