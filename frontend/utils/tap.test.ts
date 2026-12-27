import {describe, expect, it} from "vitest";

import {TapDetector} from "@/utils/tap";

const at = (clientX: number, clientY: number, pointerId = 1, button = 0) => ({clientX, clientY, pointerId, button});

describe("TapDetector", () => {
    it("takes a press that hardly moves for a click", () => {
        const taps = new TapDetector();
        taps.down(at(10, 10));
        taps.move(at(11, 12));
        expect(taps.up(at(11, 12))).toBe(true);
    });

    it("does not take a drag for a click, even if it returns", () => {
        const taps = new TapDetector();
        taps.down(at(10, 10));
        taps.move(at(50, 10));
        expect(taps.up(at(10, 10))).toBe(false);
        taps.down(at(10, 10));
        expect(taps.up(at(50, 10))).toBe(false);
    });

    it("does not take a pinch for a click", () => {
        const taps = new TapDetector();
        taps.down(at(10, 10, 1));
        taps.down(at(90, 90, 2));
        expect(taps.up(at(10, 10, 1))).toBe(false);
        expect(taps.up(at(90, 90, 2))).toBe(false);
        // The next one counts again
        taps.down(at(10, 10, 3));
        expect(taps.up(at(10, 10, 3))).toBe(true);
    });

    it("ignores other buttons, cancelled presses and releases without a press", () => {
        const taps = new TapDetector();
        taps.down(at(10, 10, 1, 2));
        expect(taps.up(at(10, 10, 1, 2))).toBe(false);
        taps.down(at(10, 10));
        taps.cancel(at(10, 10));
        expect(taps.up(at(10, 10))).toBe(false);
    });
});
