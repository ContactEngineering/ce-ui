import {describe, expect, it} from "vitest";

import {queueFilterChoices} from "@/utils/taskQueues";

describe("queueFilterChoices", () => {
    it("offers all queues first, then the server's in order", () => {
        expect(queueFilterChoices(["manager", "analysis"], "")).toEqual([
            {text: "All queues", value: ""},
            {text: "analysis", value: "analysis"},
            {text: "manager", value: "manager"}
        ]);
    });

    it("offers nothing to choose from while the queues are unknown", () => {
        expect(queueFilterChoices(null, "")).toHaveLength(1);
        expect(queueFilterChoices(undefined, "")).toHaveLength(1);
    });

    it("keeps the selected queue, once", () => {
        expect(queueFilterChoices(null, "analysis").map(c => c.value)).toEqual(["", "analysis"]);
        expect(queueFilterChoices(["analysis"], "analysis").map(c => c.value))
            .toEqual(["", "analysis"]);
    });
});
