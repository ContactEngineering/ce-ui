import {beforeEach, describe, expect, it, vi} from "vitest";

const {mockGet} = vi.hoisted(() => ({mockGet: vi.fn()}));

vi.mock("axios", () => ({
    default: {
        get: mockGet
    }
}));

import {
    deepZoomFolderUrl,
    derivedFolderUrl,
    fetchDerivedInventory,
    fileUrl,
    squeezedDatafileUrl,
    thumbnailUrl
} from "@/utils/derived";

const FOLDER = "/files/folder/7/";

const inventory = {
    "squeezed.nc": {file: "https://storage/squeezed.nc"},
    "thumbnail.jpeg": {file: "https://storage/thumbnail.jpeg"},
    "dzi.json": {file: "https://storage/dzi.json"},
    "dzi_files/0/0_0.jpg": {file: "https://storage/dzi_files/0/0_0.jpg"},
    "index.json": {file: "https://storage/index.json"}
};

beforeEach(() => {
    mockGet.mockReset();
});

describe("derivedFolderUrl", () => {
    it("takes the v1 link (a URL) and the v2 link ({id, url})", () => {
        expect(derivedFolderUrl({derived: FOLDER})).toBe(FOLDER);
        expect(derivedFolderUrl({derived: {id: 7, url: FOLDER}})).toBe(FOLDER);
    });

    it("is null without a folder, or from an API that does not link it", () => {
        expect(derivedFolderUrl({derived: null})).toBeNull();
        expect(derivedFolderUrl({})).toBeNull();
        expect(derivedFolderUrl(null)).toBeNull();
    });
});

describe("deepZoomFolderUrl", () => {
    it("reads the deep zoom images from the derived folder", () => {
        expect(deepZoomFolderUrl({derived: FOLDER, deepzoom: FOLDER})).toBe(FOLDER);
        expect(deepZoomFolderUrl({derived: {id: 7, url: FOLDER}, deepzoom: {id: 7, url: FOLDER}}))
            .toBe(FOLDER);
    });

    it("is null if the measurement has no deep zoom images", () => {
        expect(deepZoomFolderUrl({derived: FOLDER, deepzoom: null})).toBeNull();
        expect(deepZoomFolderUrl({derived: null, deepzoom: null})).toBeNull();
    });

    it("falls back to the deep zoom folder from an API that does not link `derived`", () => {
        expect(deepZoomFolderUrl({deepzoom: "/files/folder/3/"})).toBe("/files/folder/3/");
        expect(deepZoomFolderUrl({deepzoom: null})).toBeNull();
    });
});

describe("inventory lookups", () => {
    it("finds files by name", () => {
        expect(fileUrl(inventory, "squeezed.nc")).toBe("https://storage/squeezed.nc");
        expect(fileUrl(inventory, "pyramid.ozx")).toBeNull();
        expect(fileUrl(null, "squeezed.nc")).toBeNull();
    });

    it("finds the thumbnail whatever its format", () => {
        expect(thumbnailUrl(inventory)).toBe("https://storage/thumbnail.jpeg");
        expect(thumbnailUrl({"thumbnail.png": {file: "https://storage/thumbnail.png"}}))
            .toBe("https://storage/thumbnail.png");
        expect(thumbnailUrl({"squeezed.nc": {file: "x"}})).toBeNull();
        expect(thumbnailUrl(null)).toBeNull();
    });
});

describe("fetchDerivedInventory", () => {
    it("fetches the derived folder", async () => {
        mockGet.mockResolvedValue({data: inventory});
        expect(await fetchDerivedInventory({derived: FOLDER})).toEqual(inventory);
        expect(mockGet).toHaveBeenCalledWith(FOLDER);
    });

    it("fetches nothing if there is no folder", async () => {
        expect(await fetchDerivedInventory({derived: null})).toBeNull();
        expect(mockGet).not.toHaveBeenCalled();
    });
});

describe("squeezedDatafileUrl", () => {
    it("takes squeezed.nc from the derived folder", async () => {
        mockGet.mockResolvedValue({data: inventory});
        expect(await squeezedDatafileUrl({
            derived: FOLDER,
            squeezed_datafile: {file: "https://storage/old.nc"}
        })).toBe("https://storage/squeezed.nc");
        expect(mockGet).toHaveBeenCalledWith(FOLDER);
    });

    it("is null if the derived folder lacks squeezed.nc", async () => {
        mockGet.mockResolvedValue({data: {"thumbnail.jpeg": {file: "x"}}});
        expect(await squeezedDatafileUrl({derived: FOLDER})).toBeNull();
    });

    it("falls back to `squeezed_datafile` from an API that does not link `derived`", async () => {
        expect(await squeezedDatafileUrl({squeezed_datafile: {file: "https://storage/old.nc"}}))
            .toBe("https://storage/old.nc");
        expect(await squeezedDatafileUrl({squeezed_datafile: null})).toBeNull();
        expect(mockGet).not.toHaveBeenCalled();
    });

    it("passes on a failed request for the folder", async () => {
        mockGet.mockRejectedValue(new Error("Network Error"));
        await expect(squeezedDatafileUrl({derived: FOLDER})).rejects.toThrow("Network Error");
    });
});
