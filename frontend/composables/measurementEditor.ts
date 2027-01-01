/* Editing the fields of a measurement on its page. The fields are spread over
   several tabs (Data source, Instrument, Filters), which share one edit: a
   change made in one tab is saved, or discarded, together with those made in
   the others. */

import axios from "axios";
import {cloneDeep} from "lodash";
import {ref, type Ref} from "vue";

import {useToast} from "@/composables/toast";
import {describeRequestError, filterTopographyForPatchRequest} from "@/utils/topography";

export function useMeasurementEditor(topography: Ref<any>) {
    const toast = useToast();

    const editing = ref(false);
    const saving = ref(false);

    // The measurement as it was when the edit started, restored on discard
    let saved: any = null;

    function edit() {
        saved = cloneDeep(topography.value);
        editing.value = true;
    }

    function discard() {
        editing.value = false;
        if (saved != null) {
            topography.value = saved;
            saved = null;
        }
    }

    async function save() {
        editing.value = false;
        saving.value = true;
        try {
            const response = await axios.patch(topography.value.url,
                                               filterTopographyForPatchRequest(topography.value));
            topography.value = response.data;
        } catch (error) {
            toast.create({
                title: "Failed to save changes",
                body: describeRequestError(error),
                variant: "danger"
            })?.show();
            if (saved != null) {
                topography.value = saved;
            }
        } finally {
            saved = null;
            saving.value = false;
        }
    }

    return {editing, saving, edit, save, discard};
}

export type MeasurementEditor = ReturnType<typeof useMeasurementEditor>;
