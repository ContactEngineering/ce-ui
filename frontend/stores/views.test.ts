import {beforeEach, describe, expect, it} from "vitest";
import {createPinia, setActivePinia} from "pinia";

import {useViewMode, useViewStore} from "@/stores/views";

describe("useViewMode", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
    });

    it("shows the default view until one is picked", () => {
        expect(useViewMode("dataset-measurements").value).toBe("list");
        expect(useViewMode("dataset-measurements", "grid").value).toBe("grid");
    });

    it("remembers the view that was picked, per page", () => {
        const measurements = useViewMode("dataset-measurements");
        measurements.value = "grid";
        expect(measurements.value).toBe("grid");
        expect(useViewMode("dataset-measurements").value).toBe("grid");
        expect(useViewMode("other-page").value).toBe("list");
        expect(useViewStore().viewModes).toEqual({"dataset-measurements": "grid"});
    });

    it("drops the entry when the default is picked again", () => {
        const measurements = useViewMode("dataset-measurements");
        measurements.value = "grid";
        measurements.value = "list";
        expect(useViewStore().viewModes).toEqual({});
    });

    it("knows the compact grid", () => {
        useViewMode("dataset-measurements").value = "compact";
        expect(useViewMode("dataset-measurements").value).toBe("compact");
    });

    it("ignores a stored value it does not know", () => {
        (useViewStore().viewModes as any)["dataset-measurements"] = "table";
        expect(useViewMode("dataset-measurements").value).toBe("list");
    });
});
