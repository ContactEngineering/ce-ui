import {describe, expect, it} from "vitest";

import {discardViews, keepViewsFor, openPage, opensHere, StepIntent, storeView, takeView} from "@/utils/keptView";

function memory() {
    const items = new Map<string, string>();
    return {
        items,
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => void items.set(key, value),
        removeItem: (key: string) => void items.delete(key)
    };
}

/* Leave page A for `path` with the arrows, the map of A storing its view */
function step(store: ReturnType<typeof memory>, path: string) {
    keepViewsFor(path, store);
    storeView("map", {zoom: 3}, store);
}

describe("kept views", () => {
    it("hands a view to the page that was stepped to", () => {
        const store = memory();
        step(store, "/b/");
        openPage("/b/", store);
        expect(takeView("map")).toEqual({zoom: 3});
    });

    it("hands it over once", () => {
        const store = memory();
        step(store, "/b/");
        openPage("/b/", store);
        takeView("map");
        expect(takeView("map")).toBeNull();
        // ...and not again after a reload
        expect(store.items.size).toBe(0);
        openPage("/b/", store);
        expect(takeView("map")).toBeNull();
    });

    it("hands it to a map that is shown only later", () => {
        const store = memory();
        step(store, "/b/");
        openPage("/b/", store);
        // Nothing is read from storage any more
        store.items.set("kept-views", "{}");
        expect(takeView("map")).toEqual({zoom: 3});
    });

    it("does not hand over a view nobody asked to keep", () => {
        const store = memory();
        storeView("map", {zoom: 3}, store);
        openPage("/b/", store);
        expect(takeView("map")).toBeNull();
        expect(store.items.size).toBe(0);
    });

    it("leaves nothing behind on a page without a map", () => {
        // From map A with the arrows to line scan B, then to map C directly
        const store = memory();
        step(store, "/b/");
        openPage("/b/", store);
        openPage("/c/", store);
        expect(takeView("map")).toBeNull();
    });

    it("does not hand over after a step that did not happen", () => {
        // Opened in another tab, or cancelled: this tab stays, and is reloaded
        const store = memory();
        step(store, "/b/");
        openPage("/a/", store);
        expect(takeView("map")).toBeNull();
        // Nor to the page asked for, if that is opened later
        openPage("/b/", store);
        expect(takeView("map")).toBeNull();
    });

    it("discards what a page left when the one before is shown again", () => {
        // From line scan A to map B, zoom, Back: A is shown from the cache.
        // Then with the arrow to B, A having no map to store a view
        const store = memory();
        storeView("map", {zoom: 3}, store);
        discardViews(store);
        keepViewsFor("/b/", store);
        openPage("/b/", store);
        expect(takeView("map")).toBeNull();
        expect(() => discardViews(null)).not.toThrow();
    });

    it("keeps the views of different things apart", () => {
        const store = memory();
        keepViewsFor("/b/", store);
        storeView("map", {zoom: 3}, store);
        storeView("plot", {range: [0, 1]}, store);
        storeView("other", {x: 1}, store);
        storeView("other", null, store);
        openPage("/b/", store);
        expect(takeView("plot")).toEqual({range: [0, 1]});
        expect(takeView("map")).toEqual({zoom: 3});
        expect(takeView("other")).toBeNull();
    });

    it("makes do without storage, and with one that fails", () => {
        expect(() => keepViewsFor("/b/", null)).not.toThrow();
        expect(() => storeView("map", {zoom: 3}, null)).not.toThrow();
        expect(() => openPage("/b/", null)).not.toThrow();
        expect(takeView("map")).toBeNull();
        const broken = {
            getItem: (key: string) => key === "kept-views-for" ? "/b/" : "not JSON {",
            setItem: () => {
                throw new Error("full");
            },
            removeItem: () => undefined
        };
        expect(() => storeView("map", {zoom: 3}, broken)).not.toThrow();
        expect(() => openPage("/b/", broken)).not.toThrow();
        expect(takeView("map")).toBeNull();
    });
});

describe("opensHere", () => {
    const click = {button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false};

    it("is the plain click", () => {
        expect(opensHere(click)).toBe(true);
    });

    it("is not a click that opens the link elsewhere", () => {
        expect(opensHere({...click, ctrlKey: true})).toBe(false);
        expect(opensHere({...click, metaKey: true})).toBe(false);
        expect(opensHere({...click, shiftKey: true})).toBe(false);
        expect(opensHere({...click, altKey: true})).toBe(false);
        expect(opensHere({...click, button: 1})).toBe(false);
    });
});

describe("StepIntent", () => {
    /* The page goes: its map stores the view, then the next page opens */
    function goTo(intent: StepIntent, store: ReturnType<typeof memory>, path: string) {
        intent.leaving();
        storeView("map", {zoom: 3}, store);
        intent.left(store);
        openPage(path, store);
        return takeView("map");
    }

    it("asks the page stepped to when the page goes by the click", () => {
        const store = memory();
        const intent = new StepIntent();
        intent.intend("/b/");
        expect(goTo(intent, store, "/b/")).toEqual({zoom: 3});
    });

    it("asks for nothing without a click", () => {
        const store = memory();
        expect(goTo(new StepIntent(), store, "/b/")).toBeNull();
    });

    it("forgets a step that was cancelled, also for the same page opened otherwise", () => {
        // Next from A is cancelled; then the address of B is typed
        const store = memory();
        const intent = new StepIntent();
        intent.intend("/b/");
        intent.leaving();
        expect(store.items.size).toBe(0);
        expect(goTo(intent, store, "/b/")).toBeNull();
    });

    it("steps after a cancelled step if the arrow is clicked again", () => {
        const store = memory();
        const intent = new StepIntent();
        intent.intend("/b/");
        intent.leaving();
        intent.intend("/b/");
        expect(goTo(intent, store, "/b/")).toEqual({zoom: 3});
    });

    it("forgets the step when the page is shown again", () => {
        const store = memory();
        const intent = new StepIntent();
        intent.intend("/b/");
        intent.clear();
        expect(goTo(intent, store, "/b/")).toBeNull();
    });
});
