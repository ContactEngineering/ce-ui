import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {mockGet} = vi.hoisted(() => ({mockGet: vi.fn()}));

vi.mock("axios", () => ({
    default: {
        get: mockGet
    }
}));

import {
    countMetadataValues,
    fetchFileMetadata,
    filterMetadataRows,
    formatMetadataValue,
    metadataRows,
    metadataSource
} from "@/utils/metadata";

const FOLDER = "/files/folder/7/";
const withMetadata = {
    "squeezed.nc": {file: "https://storage/squeezed.nc"},
    "metadata.json": {file: "https://storage/metadata.json"},
    "index.json": {file: "https://storage/index.json"}
};
const withoutMetadata = {
    "squeezed.nc": {file: "https://storage/squeezed.nc"},
    "index.json": {file: "https://storage/index.json"}
};

describe("metadataSource", () => {
    it("points at metadata.json where there is one", () => {
        expect(metadataSource(withMetadata, null)).toEqual({url: "https://storage/metadata.json"});
    });

    it("tells why there is none", () => {
        expect(metadataSource(withoutMetadata, {steps: {squeezed: {}, metadata: {version: "1"}}}))
            .toEqual({state: "none"});
        expect(metadataSource(withoutMetadata, {steps: {metadata: {error: "Boom"}}}))
            .toEqual({state: "failed", error: "Boom"});
        expect(metadataSource(withoutMetadata, {steps: {squeezed: {}}})).toEqual({state: "not-processed"});
        expect(metadataSource(null, null)).toEqual({state: "not-processed"});
    });
});

describe("fetchFileMetadata", () => {
    const fetchMock = vi.fn();

    beforeEach(() => {
        mockGet.mockReset();
        fetchMock.mockReset();
        vi.stubGlobal("fetch", fetchMock);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    const respond = (body: any) => ({ok: true, json: async () => body});

    it("reads metadata.json from the object store", async () => {
        mockGet.mockResolvedValue({data: withMetadata});
        fetchMock.mockResolvedValue(respond({Scanner: {"Scan size": 10}}));
        expect(await fetchFileMetadata({derived: FOLDER})).toEqual({
            state: "available",
            metadata: {Scanner: {"Scan size": 10}},
            url: "https://storage/metadata.json"
        });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledWith("https://storage/metadata.json");
    });

    it("reads the index only when there is no metadata.json", async () => {
        mockGet.mockResolvedValue({data: withoutMetadata});
        fetchMock.mockResolvedValue(respond({steps: {metadata: {version: "1"}}}));
        expect(await fetchFileMetadata({derived: FOLDER})).toEqual({state: "none"});
        expect(fetchMock).toHaveBeenCalledWith("https://storage/index.json");
    });

    it("has nothing to read without a derived folder", async () => {
        expect(await fetchFileMetadata({derived: null})).toEqual({state: "not-processed"});
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("tells that values are missing without which the file is not processed", async () => {
        expect(await fetchFileMetadata({derived: null, is_metadata_complete: false})).toEqual({state: "incomplete"});
        // Processed before the metadata step was added, and incomplete since
        mockGet.mockResolvedValue({data: withoutMetadata});
        fetchMock.mockResolvedValue(respond({steps: {squeezed: {}}}));
        expect(await fetchFileMetadata({derived: FOLDER, is_metadata_complete: false})).toEqual({state: "incomplete"});
        // Complete, so processing it again does extract the metadata
        expect(await fetchFileMetadata({derived: null, is_metadata_complete: true})).toEqual({state: "not-processed"});
    });

    it("shows the metadata there is, even if values are missing", async () => {
        mockGet.mockResolvedValue({data: withMetadata});
        fetchMock.mockResolvedValue(respond({Scanner: 1}));
        expect((await fetchFileMetadata({derived: FOLDER, is_metadata_complete: false})).state).toBe("available");
    });

    it("reports a failed request", async () => {
        mockGet.mockResolvedValue({data: withMetadata});
        fetchMock.mockResolvedValue({ok: false, status: 403});
        await expect(fetchFileMetadata({derived: FOLDER})).rejects.toThrow("HTTP 403");
    });
});

describe("metadataRows", () => {
    const metadata = {
        "Scan size": 10,
        Scanner: {"Tip radius": "10 nm", Gains: [1, 2, 3]},
        Channels: [{Name: "Height"}, {Name: "Phase"}],
        Empty: null
    };

    it("lists groups before their entries, in the order of the file", () => {
        expect(metadataRows(metadata).map(row => [row.path.join("/"), row.depth, row.value])).toEqual([
            ["Scan size", 0, "10"],
            ["Scanner", 0, null],
            ["Scanner/Tip radius", 1, "10 nm"],
            ["Scanner/Gains", 1, "1, 2, 3"],
            ["Channels", 0, null],
            ["Channels/[0]", 1, null],
            ["Channels/[0]/Name", 2, "Height"],
            ["Channels/[1]", 1, null],
            ["Channels/[1]/Name", 2, "Phase"],
            ["Empty", 0, "—"]
        ]);
        expect(countMetadataValues(metadataRows(metadata))).toBe(6);
    });

    it("lists a long list item by item", () => {
        const rows = metadataRows({Values: Array.from({length: 20}, (_, i) => i)});
        expect(rows[0].value).toBeNull();
        expect(rows).toHaveLength(21);
    });

    it("shows a header that is a single value", () => {
        expect(metadataRows("Plain text header")).toEqual(
            [{path: [""], depth: 0, key: "", value: "Plain text header"}]);
    });

    it("formats missing and plain values", () => {
        expect([null, undefined, "", 0, false, "x"].map(formatMetadataValue))
            .toEqual(["—", "—", "—", "0", "false", "x"]);
    });
});

describe("filterMetadataRows", () => {
    const rows = metadataRows({
        Scanner: {"Tip radius": "10 nm", Mode: "Tapping"},
        Stage: {Mode: "Closed loop", Tilt: 0},
        Operator: "Ada"
    });
    const paths = (filtered: any[]) => filtered.map(row => row.path.join("/"));

    it("keeps everything without a query", () => {
        expect(filterMetadataRows(rows, "  ")).toBe(rows);
    });

    it("shows matching keys and values under their groups", () => {
        expect(paths(filterMetadataRows(rows, "mode"))).toEqual(
            ["Scanner", "Scanner/Mode", "Stage", "Stage/Mode"]);
        expect(paths(filterMetadataRows(rows, "TAPPING"))).toEqual(["Scanner", "Scanner/Mode"]);
    });

    it("shows a matching group with all of its entries", () => {
        expect(paths(filterMetadataRows(rows, "stage"))).toEqual(["Stage", "Stage/Mode", "Stage/Tilt"]);
    });

    it("finds nothing where nothing matches", () => {
        expect(filterMetadataRows(rows, "voltage")).toEqual([]);
    });
});
