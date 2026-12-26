import {beforeEach, describe, expect, it} from "vitest";
import {createPinia, setActivePinia} from "pinia";

import {useColormap, useMapStore} from "@/stores/maps";

describe("useColormap", () => {
    beforeEach(() => {
        setActivePinia(createPinia());
    });

    it("is the default until one is picked", () => {
        expect(useColormap().value).toBe("viridis");
    });

    it("holds for all maps", () => {
        useColormap().value = "plasma";
        expect(useColormap().value).toBe("plasma");
        expect(useMapStore().colormap).toBe("plasma");
    });

    it("drops the entry when the default is picked again", () => {
        useColormap().value = "plasma";
        useColormap().value = "viridis";
        expect(useMapStore().colormap).toBeNull();
    });

    it("ignores a stored value it does not know", () => {
        (useMapStore() as any).colormap = "jet";
        expect(useColormap().value).toBe("viridis");
    });
});
