import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import {effectScope, ref} from "vue";

import {useLasting} from "@/composables/lasting";

describe("useLasting", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("says nothing of what is over quickly", () => {
        const loading = ref(false);
        const lasting = useLasting(() => loading.value, 300);
        loading.value = true;
        vi.advanceTimersByTime(299);
        expect(lasting.value).toBe(false);
        loading.value = false;
        vi.advanceTimersByTime(1000);
        expect(lasting.value).toBe(false);
    });

    it("tells what goes on for longer, until it is over", () => {
        const loading = ref(false);
        const lasting = useLasting(() => loading.value, 300);
        loading.value = true;
        vi.advanceTimersByTime(300);
        expect(lasting.value).toBe(true);
        loading.value = false;
        expect(lasting.value).toBe(false);
    });

    it("counts from what is going on at the start", () => {
        const lasting = useLasting(() => true, 300);
        expect(lasting.value).toBe(false);
        vi.advanceTimersByTime(300);
        expect(lasting.value).toBe(true);
    });

    it("starts to wait again after a break, however short", () => {
        const loading = ref(true);
        const lasting = useLasting(() => loading.value, 300);
        vi.advanceTimersByTime(200);
        loading.value = false;
        loading.value = true;
        vi.advanceTimersByTime(200);
        expect(lasting.value).toBe(false);
        vi.advanceTimersByTime(100);
        expect(lasting.value).toBe(true);
    });

    it("stops waiting with the component", () => {
        const scope = effectScope();
        const lasting = scope.run(() => useLasting(() => true, 300))!;
        scope.stop();
        vi.advanceTimersByTime(1000);
        expect(lasting.value).toBe(false);
    });
});
