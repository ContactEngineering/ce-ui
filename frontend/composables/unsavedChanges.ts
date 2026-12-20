/* Leaving a page while an edit is open asks first: the browser shows its own
   "Leave site? Changes you made may not be saved" (docs/ui-design.md,
   "Editing"). Every editor registers its own condition. */

import {onBeforeUnmount, onMounted} from "vue";

export function useUnsavedChanges(hasUnsavedChanges: () => boolean) {
    function onBeforeUnload(event: BeforeUnloadEvent) {
        if (hasUnsavedChanges()) {
            event.preventDefault();
            // Older browsers show the dialog only when a value is returned
            event.returnValue = "";
        }
    }

    onMounted(() => window.addEventListener("beforeunload", onBeforeUnload));
    onBeforeUnmount(() => window.removeEventListener("beforeunload", onBeforeUnload));
}
