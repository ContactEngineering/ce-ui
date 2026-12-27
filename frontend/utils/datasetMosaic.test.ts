import {describe, expect, it} from "vitest";

import {mosaicOf} from "@/utils/datasetMosaic";

const measurements = (count: number) =>
    Array.from({length: count}, (_, index) => ({id: index + 1, thumbnail_url: `/thumbnail/${index + 1}`}));

describe("mosaicOf", () => {
    it("has a cell for every measurement that fits", () => {
        const mosaic = mosaicOf(measurements(6));
        expect(mosaic.cells.map(cell => cell.id)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(mosaic.more).toBe(0);
    });

    it("gives up the last cell to count the rest", () => {
        const mosaic = mosaicOf(measurements(12));
        expect(mosaic.cells.map(cell => cell.id)).toEqual([1, 2, 3, 4, 5]);
        expect(mosaic.more).toBe(7);
    });

    it("is empty for a dataset without measurements", () => {
        expect(mosaicOf([])).toEqual({cells: [], more: 0});
    });

    it("reads the thumbnail of either representation", () => {
        expect(mosaicOf([{id: 1, thumbnail_url: "/a"}, {id: 2, thumbnail: {file: "/b"}}, {id: 3}]).cells)
            .toEqual([
                {id: 1, url: "/a", failed: false},
                {id: 2, url: "/b", failed: false},
                {id: 3, url: null, failed: false}
            ]);
    });

    it("marks a measurement whose processing failed", () => {
        expect(mosaicOf([{id: 1, task_state: "fa", thumbnail_url: "/stale"}]).cells)
            .toEqual([{id: 1, url: null, failed: true}]);
    });
});
