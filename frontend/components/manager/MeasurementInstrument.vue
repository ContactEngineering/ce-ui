<script setup lang="ts">
/* The Instrument tab of the measurement page: the instrument the data was
   measured with, which decides which length scales of it are reliable, and
   what was done to the data before it was uploaded. */

import {computed} from "vue";
import {BFormInput, BFormSelect} from "bootstrap-vue-next";

import {paperSection} from "@/utils/references";
import {
    DATA_HISTORY_CHOICES,
    DATA_HISTORY_NOT_SPECIFIED,
    dataHistoryDiffersFromDetected,
    dataHistoryLabel,
    describeProcessingSteps,
    INSTRUMENT_TYPE_CHOICES,
    LENGTH_UNITS
} from "@/utils/topography";

import ChoiceList from "@/components/ui/ChoiceList.vue";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";

const props = defineProps<{
    topography: any,
    editing: boolean
}>();

/* One of the instrument parameters, `{resolution: {value, unit}}` or
   `{tip_radius: {value, unit}}`, as a model. */
function parameterModel(parameter: string, key: string) {
    return computed({
        get() {
            return props.topography.instrument_parameters?.[parameter]?.[key] ?? null;
        },
        set(value) {
            const parameters = props.topography.instrument_parameters ?? {};
            props.topography.instrument_parameters = {
                ...parameters,
                [parameter]: {...parameters[parameter], [key]: value}
            };
        }
    });
}

const _resolutionValue = parameterModel("resolution", "value");
const _resolutionUnit = parameterModel("resolution", "unit");
const _tipRadiusValue = parameterModel("tip_radius", "value");
const _tipRadiusUnit = parameterModel("tip_radius", "unit");

// The parameter that limits the reliability of the chosen kind of instrument
const _parameter = computed(() => {
    switch (props.topography.instrument_type) {
        case "microscope-based":
            return {
                label: "Lateral resolution",
                help: "The smallest lateral feature this microscope can resolve. Features finer than this are flagged as unreliable in scale-dependent analyses.",
                value: _resolutionValue,
                unit: _resolutionUnit,
                placeholder: "300"
            };
        case "contact-based":
            return {
                label: "Probe tip radius",
                help: "Radius of the scanning probe tip. The tip cannot follow features sharper than itself, so smaller scales are flagged as unreliable.",
                value: _tipRadiusValue,
                unit: _tipRadiusUnit,
                placeholder: "30"
            };
        default:
            return null;
    }
});

// An unknown data history (null) is shown as "Not specified"
const _dataHistory = computed({
    get() {
        return props.topography.data_history ?? DATA_HISTORY_NOT_SPECIFIED;
    },
    set(value) {
        props.topography.data_history = value;
    }
});

const _detectedDataHistory = computed(() => dataHistoryLabel(props.topography.detected_data_history));
const _dataHistoryDiffers = computed(() => dataHistoryDiffersFromDetected(props.topography.data_history,
                                                                          props.topography.detected_data_history));
const _processingSteps = computed(() => describeProcessingSteps(props.topography.data_processing_steps));

</script>

<template>
    <section class="mb-4">
        <div class="row g-3">
            <div class="col-lg-6">
                <label for="instrument-name" class="form-label small mb-1">Instrument name</label>
                <BFormInput id="instrument-name"
                            v-model="topography.instrument_name"
                            placeholder="Not given"
                            :disabled="!editing"/>
            </div>
        </div>
    </section>

    <section class="mb-4">
        <h3 class="h6 mb-1">
            Kind of instrument
            <HelpTooltip
                text="Determines how measurement reliability is estimated: unknown type (all scales treated as reliable), microscope (limited by lateral resolution), or contact/AFM (limited by the probe tip radius)."
                :link-url="paperSection('as4-9')"
                link-text="Reliability analysis (§4.9)"/>
        </h3>
        <p class="small text-body-secondary mb-2">
            Decides which length scales of the data are reliable.
        </p>
        <ChoiceList v-model="topography.instrument_type"
                    name="instrument-type"
                    aria-label="Kind of instrument"
                    min-width="13rem"
                    :options="INSTRUMENT_TYPE_CHOICES"
                    :disabled="!editing"/>
        <div v-if="_parameter != null" class="row mt-3">
            <div class="col-lg-6">
                <label for="instrument-parameter" class="form-label small mb-1">
                    {{ _parameter.label }}
                    <HelpTooltip
                        :text="_parameter.help"
                        :link-url="paperSection('as4-9')"
                        link-text="Reliability analysis (§4.9)"/>
                </label>
                <div class="input-group">
                    <BFormInput id="instrument-parameter"
                                v-model="_parameter.value.value"
                                type="number"
                                step="any"
                                :placeholder="_parameter.placeholder"
                                :disabled="!editing"/>
                    <BFormSelect v-model="_parameter.unit.value"
                                 class="unit-select"
                                 aria-label="Unit"
                                 :options="LENGTH_UNITS"
                                 :disabled="!editing"/>
                </div>
            </div>
        </div>
    </section>

    <section>
        <h3 class="h6 mb-2">Data history</h3>
        <div class="row g-3">
            <div class="col-lg-6">
                <label for="data-history" class="form-label small mb-1">
                    Processing before upload
                    <HelpTooltip
                        text="Whether the uploaded data is the raw measurement, has been post-processed automatically by the instrument (e.g. filtered or leveled by its software), or has been post-processed manually (e.g. to remove artifacts)."/>
                </label>
                <BFormSelect id="data-history"
                             v-model="_dataHistory"
                             :options="DATA_HISTORY_CHOICES"
                             :disabled="!editing"/>
                <div v-if="_detectedDataHistory != null" class="form-text">
                    Detected from data file: {{ _detectedDataHistory }}
                    <span v-if="_dataHistoryDiffers" class="fst-italic">(differs from the selection)</span>
                    <HelpTooltip
                        text="What the data file itself records about how its data was processed. It is filled in as the data history unless you choose one; your choice is kept."/>
                </div>
            </div>
            <div v-if="_processingSteps.length > 0" class="col-lg-6">
                <div id="processing-steps-label" class="form-label small mb-1">
                    Processing steps in data file
                    <HelpTooltip
                        text="The processing the data file lists as applied to the data before it was uploaded, by the instrument or in software. TopoBank does not apply these steps itself."/>
                </div>
                <ol aria-labelledby="processing-steps-label" class="small mb-0 ps-3">
                    <li v-for="(step, index) in _processingSteps" :key="index">
                        <span class="fw-semibold">{{ step.name }}</span>
                        <span v-if="step.appliedBy != null" class="text-body-secondary"> {{ step.appliedBy }}</span>
                        <span v-if="step.parameters != null" class="text-body-secondary"> ({{ step.parameters }})</span>
                    </li>
                </ol>
            </div>
        </div>
    </section>
</template>

<style scoped>
.unit-select {
    max-width: 6rem;
}
</style>
