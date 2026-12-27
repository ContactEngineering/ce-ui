import {describe, expect, it} from "vitest";

import {
    availableGroups,
    groupOf,
    SHARING_GROUPS,
    sharingParameter,
    shownGroups,
    toggleGroup
} from "@/utils/sharingStatus";

describe("groups of the dataset list", () => {
    it("shows signed-in users everything to begin with", () => {
        expect(shownGroups(undefined, false)).toEqual(["mine", "shared", "public"]);
        expect(sharingParameter(shownGroups(undefined, false))).toBe("mine,shared,public");
    });

    it("shows anonymous visitors only published datasets (ce-ui#308)", () => {
        expect(availableGroups(true)).toEqual(["public"]);
        expect(shownGroups(undefined, true)).toEqual(["public"]);
        // Whatever a browser stored while its user was signed in
        expect(shownGroups(["mine", "shared"], true)).toEqual(["public"]);
        expect(sharingParameter(shownGroups(["mine"], true))).toBe("public");
    });

    it("keeps a stored choice, in the order of the buttons", () => {
        expect(shownGroups(["public", "mine"], false)).toEqual(["mine", "public"]);
    });

    it("drops what is not a group", () => {
        expect(shownGroups(["own", "mine"], false)).toEqual(["mine"]);
        expect(shownGroups(["own"], false)).toEqual(["mine", "shared", "public"]);
        expect(shownGroups("mine", false)).toEqual(["mine", "shared", "public"]);
        expect(shownGroups([], false)).toEqual(["mine", "shared", "public"]);
    });

    it("switches a group on and off", () => {
        expect(toggleGroup(["mine", "shared", "public"], "shared")).toEqual(["mine", "public"]);
        expect(toggleGroup(["public"], "mine")).toEqual(["mine", "public"]);
    });

    it("keeps the last group on", () => {
        expect(toggleGroup(["public"], "public")).toEqual(["public"]);
    });

    it("joins the groups for the API", () => {
        expect(sharingParameter(["mine", "public"])).toBe("mine,public");
    });

    it("marks a dataset by what the API says about it", () => {
        expect(groupOf({sharing_status: "own"})?.value).toBe("mine");
        expect(groupOf({sharing_status: "shared"})?.value).toBe("shared");
        expect(groupOf({sharing_status: "published"})?.value).toBe("public");
        expect(groupOf({})).toBeNull();
        expect(groupOf(null)).toBeNull();
    });

    it("has an icon and a label of its own for every group", () => {
        expect(new Set(SHARING_GROUPS.map(group => group.icon)).size).toBe(3);
        expect(new Set(SHARING_GROUPS.map(group => group.label)).size).toBe(3);
    });
});
