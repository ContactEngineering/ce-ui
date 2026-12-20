<script setup lang="ts">
/* The Data source tab of the measurement page: the data file, the channel of
   the file that holds the heights, and what the measurement is (name, date,
   size, description). Its fields are edited together with those of the
   Instrument and Filters tabs (see `useMeasurementEditor`). */

import {computed} from "vue";
import {BButton, BFormCheckbox, BFormInput, BFormSelect} from "bootstrap-vue-next";

import {formatDateTime, formatSignificant, prettyBytes} from "@/utils/formatting";
import {paperSection} from "@/utils/references";
import {channelChoices, LENGTH_UNITS} from "@/utils/topography";

import TipTapEditor from "@/components/manager/TipTapEditor.vue";
import ChoiceList from "@/components/ui/ChoiceList.vue";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";

const props = defineProps<{
    topography: any,
    editing: boolean,
    // The edit is being saved
    saving?: boolean,
    // The user may re-process the measurement
    editable: boolean
}>();

const emit = defineEmits(["reprocess"]);

const _channels = computed(() => channelChoices(props.topography));

// The number of data points, e.g. "512 × 512 points", or null if the file has not been read
function dataPoints(topography: any): string | null {
    const {resolution_x: x, resolution_y: y} = topography;
    if (typeof x !== "number") {
        return null;
    }
    return typeof y === "number" ? `${x} × ${y} points` : `${x} points`;
}

const _file = computed(() => {
    const datafile = props.topography.datafile;
    return [
        {label: "Format", value: props.topography.datafile_format, link: "/file-formats/"},
        {label: "Size", value: datafile?.size == null ? null : prettyBytes(datafile.size)},
        {label: "Uploaded", value: formatDateTime(datafile?.created ?? props.topography.creation_datetime)},
        {label: "Data", value: dataPoints(props.topography)}
    ].filter(entry => entry.value != null);
});

/* Physical sizes are cropped to 4 significant figures for reading; editing
   shows them in full. */
function sizeModel(field: string) {
    return computed({
        get() {
            const value = props.topography[field];
            return value == null || props.editing ? value : parseFloat(formatSignificant(value));
        },
        set(value) {
            props.topography[field] = value;
        }
    });
}

const _sizeX = sizeModel("size_x");
const _sizeY = sizeModel("size_y");

// Required for the measurement to be analyzed: highlighted while missing
function missing(field: string) {
    return {"bg-danger-subtle": props.topography[field] == null};
}

</script>

<template>
    <!-- The data file -->
    <section class="mb-4">
        <div class="data-file rounded border p-3">
            <div class="d-flex flex-wrap align-items-start gap-2 mb-2">
                <i class="fa-regular fa-file-lines fs-3 text-body-secondary me-1" aria-hidden="true"></i>
                <div class="me-auto text-break">
                    <div class="fw-semibold">{{ topography.datafile?.filename ?? "Data file" }}</div>
                    <div class="small text-body-secondary">The file this measurement was read from</div>
                </div>
                <BButton v-if="topography.datafile?.file"
                         size="sm"
                         variant="outline-secondary"
                         :href="topography.datafile.file">
                    <i class="fa-solid fa-download me-1" aria-hidden="true"></i>Download
                </BButton>
                <BButton v-if="editable"
                         size="sm"
                         variant="outline-secondary"
                         :disabled="editing || saving"
                         title="Read the file again: its metadata, channels and previews"
                         @click="emit('reprocess')">
                    <i class="fa-solid fa-rotate me-1" aria-hidden="true"></i>Read again
                </BButton>
            </div>
            <dl class="data-file-facts mb-0 small">
                <div v-for="entry in _file" :key="entry.label">
                    <dt class="fw-normal text-body-secondary">{{ entry.label }}</dt>
                    <dd class="mb-0">
                        <a v-if="entry.link" :href="entry.link" class="badge bg-warning text-decoration-none"
                           title="Supported file formats">{{ entry.value }}</a>
                        <template v-else>{{ entry.value }}</template>
                    </dd>
                </div>
            </dl>
        </div>
    </section>

    <!-- The channel of the file the heights come from -->
    <section class="mb-4">
        <h3 class="h6 mb-1">
            Data channel
            <HelpTooltip
                label="What is a data channel?"
                text="A measurement file can contain several data channels — for example height, deflection/error, phase, or separate forward and backward scans. This selects which channel provides the surface-height data for this measurement."/>
        </h3>
        <p class="small text-body-secondary mb-2">
            <template v-if="_channels.length === 0">
                The channels of the file are listed once it has been read.
            </template>
            <template v-else-if="_channels.length === 1">
                The file holds a single data channel.
            </template>
            <template v-else>
                The file holds {{ _channels.length }} data channels; the heights of the measurement come from the
                highlighted one.<template v-if="!editing && editable"> Edit to choose another.</template>
            </template>
        </p>
        <ChoiceList v-if="_channels.length > 0"
                    v-model="topography.data_source"
                    name="data-source"
                    aria-label="Data channel"
                    min-width="14rem"
                    :options="_channels"
                    :disabled="!editing"/>
    </section>

    <!-- What the measurement is -->
    <section class="mb-4">
        <h3 class="h6 mb-2">Measurement</h3>
        <div class="row g-3">
            <div class="col-md-8">
                <label for="measurement-name" class="form-label small mb-1">Name</label>
                <BFormInput id="measurement-name"
                            v-model="topography.name"
                            :disabled="!editing"/>
            </div>
            <div class="col-md-4">
                <label for="measurement-date" class="form-label small mb-1">Date</label>
                <BFormInput id="measurement-date"
                            v-model="topography.measurement_date"
                            type="date"
                            :disabled="!editing"/>
            </div>
            <div class="col-md-8">
                <label for="measurement-size" class="form-label small mb-1">
                    Physical size
                    <HelpTooltip
                        text="The real-world extent of the scanned area (width × height, or length for a line scan). This sets the length scale for every analysis. It is read from the data file when available."/>
                </label>
                <div class="input-group">
                    <BFormInput id="measurement-size"
                                v-model="_sizeX"
                                type="number"
                                step="any"
                                aria-label="Size in x"
                                :class="missing('size_x')"
                                :disabled="!editing || !topography.size_editable"/>
                    <template v-if="topography.resolution_y != null">
                        <span class="input-group-text">&times;</span>
                        <BFormInput v-model="_sizeY"
                                    type="number"
                                    step="any"
                                    aria-label="Size in y"
                                    :class="missing('size_y')"
                                    :disabled="!editing || !topography.size_editable"/>
                    </template>
                    <BFormSelect v-model="topography.unit"
                                 class="unit-select"
                                 aria-label="Unit"
                                 :options="LENGTH_UNITS"
                                 :class="missing('unit')"
                                 :disabled="!editing || !topography.unit_editable"/>
                </div>
                <div v-if="editing && !topography.size_editable" class="form-text">
                    The data file gives the size, so it cannot be changed.
                </div>
            </div>
            <div class="col-md-4">
                <label for="measurement-height-scale" class="form-label small mb-1">
                    Height scale
                    <HelpTooltip
                        text="Factor that converts the raw values in the data file into physical heights. Usually read from the file — override only if you know the correct scaling."/>
                </label>
                <BFormInput id="measurement-height-scale"
                            v-model="topography.height_scale"
                            type="number"
                            step="any"
                            :class="missing('height_scale')"
                            :disabled="!editing || !topography.height_scale_editable"/>
            </div>
            <div class="col-12">
                <BFormCheckbox v-model="topography.is_periodic"
                               :disabled="!editing || !topography.is_periodic_editable">
                    Data is periodic
                    <HelpTooltip
                        text="Tick this if the surface repeats seamlessly at its edges (e.g. a simulated periodic cell). It changes how spectral analyses treat the boundaries: non-periodic data is windowed to avoid artifacts."
                        :link-url="paperSection('as4-3')"
                        link-text="Windowing (§4.3)"/>
                </BFormCheckbox>
            </div>
        </div>
    </section>

    <section>
        <h3 class="h6 mb-2">Description</h3>
        <TipTapEditor v-if="editing || topography.description"
                      v-model="topography.description"
                      :disabled="!editing"
                      :framed="editing"
                      :toolbar="editing"/>
        <p v-else class="text-body-secondary fst-italic mb-0">No description.</p>
    </section>
</template>

<style scoped>
.data-file {
    background-color: var(--bs-tertiary-bg);
}

.data-file-facts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 2rem;
}

.unit-select {
    max-width: 6rem;
}
</style>
