import {describe, expect, it} from "vitest";

import {reserveSpaceForFixedHeader} from "@/utils/layout";

// Plain stand-ins: the tests run without a DOM
function header(height: number): any {
    return {getBoundingClientRect: () => ({height})};
}

function page(): any {
    return {style: {paddingTop: ""}};
}

class FakeObserver {
    static last: FakeObserver;
    observed: unknown[] = [];
    disconnected = false;

    constructor(public callback: () => void) {
        FakeObserver.last = this;
    }

    observe(el: unknown) {
        this.observed.push(el);
    }

    disconnect() {
        this.disconnected = true;
    }
}

describe("reserveSpaceForFixedHeader", () => {
    it("reserves the measured height, rounded up", () => {
        const target = page();
        reserveSpaceForFixedHeader(header(104.2), target, FakeObserver as any);
        expect(target.style.paddingTop).toBe("105px");
    });

    it("follows the header when it changes height", () => {
        const target = page();
        const el = header(105);
        reserveSpaceForFixedHeader(el, target, FakeObserver as any);
        expect(FakeObserver.last.observed).toEqual([el]);

        // Breadcrumbs wrap onto a second line
        el.getBoundingClientRect = () => ({height: 147});
        FakeObserver.last.callback();
        expect(target.style.paddingTop).toBe("147px");
    });

    it("stops and hands back to the stylesheet on cleanup", () => {
        const target = page();
        const stop = reserveSpaceForFixedHeader(header(120), target, FakeObserver as any);
        stop();
        expect(FakeObserver.last.disconnected).toBe(true);
        expect(target.style.paddingTop).toBe("");
    });

    it("still sets the height once without ResizeObserver", () => {
        const target = page();
        reserveSpaceForFixedHeader(header(130), target, undefined);
        expect(target.style.paddingTop).toBe("130px");
    });
});
