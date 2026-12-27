import {describe, expect, it} from "vitest";

import {keepViewsOnce, storeView, takeView} from "@/utils/keptView";

function memory() {
    const items = new Map<string, string>();
    return {
        items,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key)
    };
}

describe("kept views", () => {
    it("hands a view to the page that was stepped to", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        keepViewsOnce(store);
        expect(takeView("map", store)).toEqual({zoom: 3});
    });

    it("hands it over once", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        keepViewsOnce(store);
        takeView("map", store);
        expect(takeView("map", store)).toBeNull();
        expect(store.items.size).toBe(0);
    });

    it("does not hand over a view nobody asked to keep", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        expect(takeView("map", store)).toBeNull();
        // ...nor later, after a step from a page that stored none
        keepViewsOnce(store);
        expect(takeView("map", store)).toBeNull();
    });

    it("keeps the views of different things apart", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        keepViewsOnce(store);
        expect(takeView("plot", store, false)).toBeNull();
        expect(takeView("map", store)).toEqual({zoom: 3});
    });

    it("forgets a view that is stored as nothing", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        storeView("map", null, store);
        keepViewsOnce(store);
        expect(takeView("map", store)).toBeNull();
    });

    it("makes do without storage, and with one that fails", () => {
        expect(() => keepViewsOnce(null)).not.toThrow();
        expect(() => storeView("map", {zoom: 3}, null)).not.toThrow();
        expect(takeView("map", null)).toBeNull();
        const broken = {
            getItem: () => "not JSON {",
            setItem: () => {
                throw new Error("full");
            },
            removeItem: () => undefined
        };
        expect(() => storeView("map", {zoom: 3}, broken)).not.toThrow();
        expect(takeView("map", broken)).toBeNull();
    });
});
