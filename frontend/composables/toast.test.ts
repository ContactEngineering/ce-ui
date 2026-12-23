import {beforeEach, describe, expect, it, vi} from "vitest";

const create = vi.fn();
vi.mock("bootstrap-vue-next", () => ({useToast: () => ({create})}));

import {useToast} from "@/composables/toast";

describe("useToast", () => {
    beforeEach(() => create.mockClear());

    it("shows toasts at the bottom right, away from the toolbars", () => {
        useToast().create({props: {body: "Saved"}});
        expect(create.mock.calls[0][0].position).toBe("bottom-end");
    });

    it("keeps errors longer than other toasts", () => {
        useToast().create({variant: "danger"});
        useToast().create({variant: "success"});
        const [error, success] = create.mock.calls.map(call => call[0].modelValue);
        expect(error).toBeGreaterThan(success);
    });

    it("leaves what the caller asks for", () => {
        useToast().create({position: "top-start", modelValue: true});
        expect(create.mock.calls[0][0]).toEqual({position: "top-start", modelValue: true});
    });
});
