import {describe, expect, it} from "vitest";

import {
    canReorder,
    measurementOrderRequest,
    measurementOrderUrl,
    moveAnnouncement,
    moveItem
} from "@/utils/measurementOrder";

const measurement = (id: number, extra: any = {}) => ({id, name: `m${id}`, ...extra});

describe("moveItem", () => {
    it("moves an item up and down", () => {
        expect(moveItem([3, 1, 2], 1, 0)).toEqual([1, 3, 2]);
        expect(moveItem([3, 1, 2], 0, 2)).toEqual([1, 2, 3]);
        expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    });

    it("leaves the input alone", () => {
        const items = [3, 1, 2];
        moveItem(items, 0, 2);
        expect(items).toEqual([3, 1, 2]);
    });

    it("ignores moves beyond either end", () => {
        expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
        expect(moveItem([1, 2, 3], 2, 3)).toEqual([1, 2, 3]);
        expect(moveItem([1, 2, 3], 1, 1)).toEqual([1, 2, 3]);
    });
});

describe("canReorder", () => {
    it("needs at least two measurements", () => {
        expect(canReorder([])).toBe(false);
        expect(canReorder([measurement(1)])).toBe(false);
        expect(canReorder([measurement(1), measurement(2)])).toBe(true);
    });

    it("waits for uploads and deletions to finish", () => {
        const uploading = measurement(2, {
            file: new Blob(["x"]),
            datafile: {upload_instructions: {method: "POST"}}
        });
        expect(canReorder([measurement(1), uploading])).toBe(false);
        expect(canReorder([measurement(1), null])).toBe(false);
        // Uploaded: the server may still send instructions, but there is no file
        const uploaded = measurement(2, {datafile: {upload_instructions: {method: "POST"}}});
        expect(canReorder([measurement(1), uploaded])).toBe(true);
    });
});

describe("measurementOrderRequest", () => {
    it("lists the ids in page order", () => {
        expect(measurementOrderRequest([measurement(3), measurement(1), measurement(2)]))
            .toEqual({measurements: [3, 1, 2]});
    });
});

describe("measurementOrderUrl", () => {
    it("appends the route to the dataset URL", () => {
        expect(measurementOrderUrl("/manager/v2/surface/5/"))
            .toBe("/manager/v2/surface/5/measurement-order/");
        expect(measurementOrderUrl("https://ce.org/manager/v2/surface/5"))
            .toBe("https://ce.org/manager/v2/surface/5/measurement-order/");
    });
});

describe("moveAnnouncement", () => {
    it("counts positions from one", () => {
        expect(moveAnnouncement("scan.txt", 0, 3)).toBe("Moved scan.txt to position 1 of 3.");
    });
});
