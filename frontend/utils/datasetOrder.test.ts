import {describe, expect, it} from "vitest";

import {defaultDescending, describeDirection, ORDER_FIELD_CHOICES, orderParameter} from "@/utils/datasetOrder";

describe("dataset order", () => {
    it("starts with the newest datasets", () => {
        const field = ORDER_FIELD_CHOICES[0].value;
        expect(orderParameter(field, defaultDescending(field))).toBe("-created_at");
    });

    it("starts dates with the newest and names with A", () => {
        expect(defaultDescending("created_at")).toBe(true);
        expect(defaultDescending("updated_at")).toBe(true);
        expect(defaultDescending("name")).toBe(false);
    });

    it("builds the order parameter of the API", () => {
        expect(orderParameter("created_at", false)).toBe("created_at");
        expect(orderParameter("updated_at", true)).toBe("-updated_at");
        expect(orderParameter("name", false)).toBe("name");
        expect(orderParameter("name", true)).toBe("-name");
    });

    it("names the direction by what it means for the field", () => {
        expect(describeDirection("created_at", true).label).toBe("Newest first");
        expect(describeDirection("updated_at", false).label).toBe("Oldest first");
        expect(describeDirection("name", false).label).toBe("A to Z");
        expect(describeDirection("name", true).label).toBe("Z to A");
    });

    it("has a different icon for every direction", () => {
        const icons = [true, false].flatMap(descending =>
            (["created_at", "name"] as const).map(field => describeDirection(field, descending).icon));
        expect(new Set(icons).size).toBe(4);
    });
});
