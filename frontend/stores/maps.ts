import {computed, type WritableComputedRef} from "vue";
import {defineStore} from "pinia";

import {type ColormapName, DEFAULT_COLORMAP, isColormapName} from "@/utils/colormaps";

/**
 * How zoomable maps are shown. Persisted to local storage like the view modes
 * (see `stores/views.ts`), and one choice for all maps, so that they stay
 * comparable.
 */
export const useMapStore = defineStore("maps", {
    state: () => ({
        // The colormap the user picked, or null for the default
        colormap: null as ColormapName | null
    }),
    persist: true
});

/** Two-way binding for the colormap of zoomable maps. */
export function useColormap(): WritableComputedRef<ColormapName> {
    const maps = useMapStore();
    return computed({
        get(): ColormapName {
            return isColormapName(maps.colormap) ? maps.colormap : DEFAULT_COLORMAP;
        },
        set(name: ColormapName) {
            // Maps follow a changed default until the user picks another one
            maps.colormap = name === DEFAULT_COLORMAP ? null : name;
        }
    });
}
