import {describe, expect, it} from "vitest";

import {hasSelectionWithin, interactionTracker} from "@/utils/interaction";

/** A clock the test sets. */
function clock() {
    const state = {time: 1000};
    return {state, now: () => state.time};
}

describe("interactionTracker", () => {
    it("is not busy before the user did anything", () => {
        expect(interactionTracker(3000, clock().now).isBusy()).toBe(false);
    });

    it("is busy for the quiet period after the last thing the user did", () => {
        const {state, now} = clock();
        const tracker = interactionTracker(3000, now);

        tracker.touch();
        state.time += 2999;
        expect(tracker.isBusy()).toBe(true);
        state.time += 1;
        expect(tracker.isBusy()).toBe(false);
    });

    it("counts the quiet period from the latest of several actions", () => {
        const {state, now} = clock();
        const tracker = interactionTracker(3000, now);

        tracker.touch();
        state.time += 2000;
        tracker.touch();
        state.time += 2000;
        expect(tracker.isBusy()).toBe(true);
    });

    it("stays busy while a pointer button is held, however long", () => {
        const {state, now} = clock();
        const tracker = interactionTracker(3000, now);

        tracker.press();
        state.time += 60000;
        expect(tracker.isBusy()).toBe(true);
    });

    it("is busy for the quiet period after the button is released", () => {
        const {state, now} = clock();
        const tracker = interactionTracker(3000, now);

        tracker.press();
        state.time += 60000;
        tracker.release();
        expect(tracker.isBusy()).toBe(true);
        state.time += 3000;
        expect(tracker.isBusy()).toBe(false);
    });
});

describe("hasSelectionWithin", () => {
    const root = {} as unknown as Node;
    const elsewhere = {} as unknown as Node;

    /** A selection of ranges, each given by the nodes it intersects. */
    function selection(ranges: Node[][], isCollapsed: boolean = false) {
        return {
            isCollapsed,
            rangeCount: ranges.length,
            getRangeAt: (i: number) => ({intersectsNode: (node: Node) => ranges[i].includes(node)})
        } as unknown as Selection;
    }

    it("finds a selection that reaches into the part of the page", () => {
        expect(hasSelectionWithin(root, selection([[root]]))).toBe(true);
    });

    it("finds a selection that starts before the part of the page and ends after it", () => {
        // Neither end is inside, but the range covers it
        expect(hasSelectionWithin(root, selection([[elsewhere, root]]))).toBe(true);
    });

    it("looks at every range of the selection", () => {
        expect(hasSelectionWithin(root, selection([[elsewhere], [root]]))).toBe(true);
    });

    it("ignores a selection elsewhere on the page", () => {
        expect(hasSelectionWithin(root, selection([[elsewhere]]))).toBe(false);
    });

    it("ignores a caret, which selects nothing", () => {
        expect(hasSelectionWithin(root, selection([[root]], true))).toBe(false);
    });

    it("finds nothing without a selection or without the part of the page", () => {
        expect(hasSelectionWithin(root, null)).toBe(false);
        expect(hasSelectionWithin(root, selection([]))).toBe(false);
        expect(hasSelectionWithin(null, selection([[root]]))).toBe(false);
    });
});
