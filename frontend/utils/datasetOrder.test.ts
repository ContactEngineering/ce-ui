import {describe, expect, it} from "vitest";

import {
    defaultDescending,
    describeDirection,
    isOrderField,
    ORDER_FIELD_CHOICES,
    orderParameter
} from "@/utils/datasetOrder";

describe("dataset order", () => {
    it("starts with the newest datasets", () => {
        const field = ORDER_FIELD_CHOICES[0].value;
        expect(orderParameter(field, defaultDescending(field))).toBe("-date");
    });

    it("starts dates with the newest and names with A", () => {
        expect(defaultDescending("date")).toBe(true);
        expect(defaultDescending("name")).toBe(false);
    });

    it("builds the order parameter of the API", () => {
        expect(orderParameter("date", false)).toBe("date");
        expect(orderParameter("date", true)).toBe("-date");
        expect(orderParameter("name", false)).toBe("name");
        expect(orderParameter("name", true)).toBe("-name");
    });

    it("names the direction by what it means for the field", () => {
        expect(describeDirection("date", true).label).toBe("Newest first");
        expect(describeDirection("date", false).label).toBe("Oldest first");
        expect(describeDirection("name", false).label).toBe("A to Z");
        expect(describeDirection("name", true).label).toBe("Z to A");
    });

    it("has a different icon for every direction", () => {
        const icons = [true, false].flatMap(descending =>
            (["date", "name"] as const).map(field => describeDirection(field, descending).icon));
        expect(new Set(icons).size).toBe(4);
    });

    it("tells its fields from what a browser may have stored", () => {
        expect(isOrderField("date")).toBe(true);
        expect(isOrderField("name")).toBe(true);
        // The fields of the list before it had one date
        expect(isOrderField("created_at")).toBe(false);
        expect(isOrderField(undefined)).toBe(false);
    });
});
