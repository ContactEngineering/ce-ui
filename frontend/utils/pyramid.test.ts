import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

const {mockGet} = vi.hoisted(() => ({mockGet: vi.fn()}));

vi.mock("axios", () => ({
    default: {
        get: mockGet
    }
}));

import {fetchInventory, fetchPyramid, forgetInventories, INVENTORY_LIFETIME, renewableUrl} from "@/utils/pyramid";

const FOLDER = "/files/folder/7/";

beforeEach(() => {
    mockGet.mockReset();
    forgetInventories();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

function stubIndex(index: any, ok = true) {
    const mockFetch = vi.fn(async () => ({ok, json: async () => index}));
    vi.stubGlobal("fetch", mockFetch);
    return mockFetch;
}

describe("fetchPyramid", () => {
    it("finds the pyramid of a measurement", async () => {
        mockGet.mockResolvedValue({data: {"pyramid.ozx": {file: "https://storage/a.ozx?sig=1"}}});
        const pyramid = await fetchPyramid(FOLDER);
        expect(mockGet).toHaveBeenCalledWith(FOLDER);
        expect(pyramid.state).toBe("available");
        expect(await (pyramid as any).source.url()).toBe("https://storage/a.ozx?sig=1");
        // The URL is known already
        expect(mockGet).toHaveBeenCalledOnce();
    });

    it("finds the pyramid of one map among those of a result", async () => {
        mockGet.mockResolvedValue({
            data: {
                "step-0/dzi/gap/pyramid.ozx": {file: "https://storage/gap.ozx"},
                "step-0/dzi/pressure/pyramid.ozx": {file: "https://storage/pressure.ozx"}
            }
        });
        const pyramid = await fetchPyramid(FOLDER, "step-0/dzi/pressure/");
        expect(await (pyramid as any).source.url()).toBe("https://storage/pressure.ozx");
        expect((await fetchPyramid(FOLDER, "step-1/dzi/pressure/")).state).toBe("missing");
    });

    it("tells that there is none, without a request if there is no folder", async () => {
        expect(await fetchPyramid(null)).toEqual({state: "missing", error: null});
        expect(mockGet).not.toHaveBeenCalled();

        // Processed when the JPEG images were still written, but no pyramid
        mockGet.mockResolvedValue({data: {"dzi.json": {file: "https://storage/dzi.json"}}});
        expect(await fetchPyramid(FOLDER)).toEqual({state: "missing", error: null});
    });

    it("tells why creating it failed", async () => {
        mockGet.mockResolvedValue({data: {"index.json": {file: "https://storage/index.json"}}});
        const mockFetch = stubIndex({steps: {pyramid: {error: "Data has no defined points."}}});
        expect(await fetchPyramid(FOLDER)).toEqual({state: "missing", error: "Data has no defined points."});
        expect(mockFetch).toHaveBeenCalledWith("https://storage/index.json");

        stubIndex({steps: {thumbnail: {}}});
        expect(await fetchPyramid(FOLDER)).toEqual({state: "missing", error: null});
        stubIndex(null, false);
        expect(await fetchPyramid(FOLDER)).toEqual({state: "missing", error: null});
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
        expect(await fetchPyramid(FOLDER)).toEqual({state: "missing", error: null});
    });

    it("passes on a failed request for the folder", async () => {
        mockGet.mockRejectedValue(new Error("Network Error"));
        await expect(fetchPyramid(FOLDER)).rejects.toThrow("Network Error");
    });
});

describe("fetchInventory", () => {
    const first = {"step-0/dzi/gap/pyramid.ozx": {file: "https://storage/gap.ozx?sig=1"}};
    const second = {
        ...first,
        "step-1/dzi/gap/pyramid.ozx": {file: "https://storage/gap-1.ozx?sig=2"}
    };

    it("lists a folder once for requests at the same time and soon after", async () => {
        mockGet.mockResolvedValue({data: first});
        const [a, b] = await Promise.all([fetchInventory(FOLDER, {now: 0}), fetchInventory(FOLDER, {now: 5})]);
        expect(a).toBe(b);
        expect(await fetchInventory(FOLDER, {now: INVENTORY_LIFETIME - 1})).toBe(a);
        expect(mockGet).toHaveBeenCalledOnce();
    });

    it("lists it again later, on request, and for another folder", async () => {
        mockGet.mockResolvedValueOnce({data: first}).mockResolvedValue({data: second});
        expect(await fetchInventory(FOLDER, {now: 0})).toEqual(first);
        expect(await fetchInventory(FOLDER, {now: INVENTORY_LIFETIME})).toEqual(second);
        expect(mockGet).toHaveBeenCalledTimes(2);
        await fetchInventory(FOLDER, {now: INVENTORY_LIFETIME + 1, fresh: true});
        expect(mockGet).toHaveBeenCalledTimes(3);
        await fetchInventory("/files/folder/8/", {now: INVENTORY_LIFETIME + 2});
        expect(mockGet).toHaveBeenCalledTimes(4);
    });

    it("does not keep a request that failed", async () => {
        mockGet.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({data: first});
        await expect(fetchInventory(FOLDER, {now: 0})).rejects.toThrow("offline");
        expect(await fetchInventory(FOLDER, {now: 1})).toEqual(first);
    });

    it("is asked again for a map that a listing from before does not have", async () => {
        mockGet.mockResolvedValueOnce({data: first}).mockResolvedValue({data: second});
        expect((await fetchPyramid(FOLDER, "step-0/dzi/gap/")).state).toBe("available");
        // Written since
        const pyramid = await fetchPyramid(FOLDER, "step-1/dzi/gap/");
        expect(pyramid.state).toBe("available");
        expect(mockGet).toHaveBeenCalledTimes(2);
        // A map that is missing from a new listing is missing
        stubIndex({});
        mockGet.mockClear();
        forgetInventories();
        expect((await fetchPyramid(FOLDER, "step-2/dzi/gap/")).state).toBe("missing");
        expect(mockGet).toHaveBeenCalledOnce();
    });
});

describe("renewableUrl", () => {
    it("asks for a fresh URL once the old one was rejected", async () => {
        const source = renewableUrl(FOLDER, "pyramid.ozx", "old");
        expect(await source.url()).toBe("old");

        mockGet.mockResolvedValue({data: {"pyramid.ozx": {file: "new"}}});
        source.invalidate();
        // Requests that need it at the same time share one
        expect(await Promise.all([source.url(), source.url()])).toEqual(["new", "new"]);
        expect(await source.url()).toBe("new");
        expect(mockGet).toHaveBeenCalledOnce();
    });

    it("keeps a renewal that is under way when the old URL is rejected again", async () => {
        const source = renewableUrl(FOLDER, "pyramid.ozx", "old");
        mockGet.mockResolvedValue({data: {"pyramid.ozx": {file: "new"}}});
        source.invalidate();
        const first = source.url();
        source.invalidate();
        expect(await Promise.all([first, source.url()])).toEqual(["new", "new"]);
        expect(mockGet).toHaveBeenCalledOnce();
        // Once it has arrived, the new URL can be rejected in turn
        source.invalidate();
        await source.url();
        expect(mockGet).toHaveBeenCalledTimes(2);
    });

    it("asks again after a failure, and tells if the file is gone", async () => {
        const source = renewableUrl(FOLDER, "pyramid.ozx", "old");
        source.invalidate();
        mockGet.mockRejectedValueOnce(new Error("Network Error"));
        await expect(source.url()).rejects.toThrow("Network Error");
        mockGet.mockResolvedValueOnce({data: {}});
        await expect(source.url()).rejects.toThrow("no longer exists");
        mockGet.mockResolvedValueOnce({data: {"pyramid.ozx": {file: "new"}}});
        expect(await source.url()).toBe("new");
    });
});
