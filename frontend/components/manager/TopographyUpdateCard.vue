<script setup lang="ts">

import axios from "axios";
import {cloneDeep} from "lodash";
import {computed, ref} from "vue";

import {
    BAlert,
    BButton,
    BButtonGroup,
    BFormCheckbox,
    BFormInput,
    BFormSelect,
    BFormTextarea,
    BModal,
    BNav,
    BNavItem,
    BSpinner
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import {subjectsToBase64} from "@/utils/api";
import {
    DATA_HISTORY_CHOICES,
    DATA_HISTORY_NOT_SPECIFIED,
    dataHistoryDiffersFromDetected,
    dataHistoryLabel,
    describeDetrend,
    describeProcessingSteps,
    filterTopographyForPatchRequest,
    isLineScan,
    SCAN_LINE_ALIGNMENT_CHOICES,
    SCAN_LINE_ALIGNMENT_DEGREE_CHOICES
} from "@/utils/topography";
import {formatSignificant} from "@/utils/formatting";

import TopographyBadges from "@/components/manager/TopographyBadges.vue";
import Attachments from '@/components/manager/Attachments.vue';
import Thumbnail from "@/components/manager/Thumbnail.vue";
import TipTapEditor from "@/components/manager/TipTapEditor.vue";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";
import Toolbar from "@/components/ui/Toolbar.vue";
import {paperSection} from "@/utils/references";

const toast = useToast();

const props = defineProps({
    batchEdit: {type: Boolean, default: false},
    hideBatchControls: {type: Boolean, default: false},  // hide in-card batch label + Save/Discard (they live in the modal header)
    defaultResolutionUnit: {type: String, default: 'nm'},
    defaultResolutionValue: {type: Number, value: 300},
    defaultTipRadiusUnit: {type: String, default: 'nm'},
    defaultTipRadiusValue: {type: Number, value: 30},
    disabled: {type: Boolean, default: false},
    enlarged: {type: Boolean, default: false},
    saving: {type: Boolean, default: false},
    selectable: {type: Boolean, default: false},
    selected: {type: Boolean, default: false},
    topography: {type: Object, default: null},
    topographyUrl: {type: String, default: null},
    syncTab: { type: Boolean, default: false }
});

const emit = defineEmits([
    'delete:topography',
    'update:topography',
    'update:selected',
    'save:edit',
    'discard:edit'
]);

const selectedModel = computed({
    get() {
        return props.selected;
    },
    set(value) {
        emit('update:selected', value);
    }
});


// Switches controlling visibility
const activeTab = defineModel('activeTab', {
    type: String,
    default: 'home'
});

function handlebatchTabChange(value) {
    activeTab.value = value;
}

const localTab = ref('home');

const currentTab = computed({
  get() {
    return props.batchEdit||props.syncTab ? activeTab.value : localTab.value;
  },
  set(value) {
    if (props.batchEdit||props.syncTab) {
      handlebatchTabChange(value);
    } else {
      localTab.value = value;
    }
  },
});



// GUI logic
const _editing = ref(props.batchEdit);
const _saving = ref(false);
const _showDeleteModal = ref(false);

// Old topography data (used to restore data when "Discard" is clicked)
let _savedTopography = null;

// Choices for select form components
const _units = [
    {value: "km", text: 'km'},
    {value: "m", text: 'm'},
    {value: "mm", text: 'mm'},
    {value: "µm", text: 'µm'},
    {value: "nm", text: 'nm'},
    {value: "Å", text: 'Å'},
    {value: "pm", text: 'pm'}
];
const _instrumentChoices = [
    {
        value: 'undefined',
        text: 'Instrument of unknown type - all data considered as reliable'
    },
    {
        value: 'microscope-based',
        text: 'Microscope-based instrument with known resolution'
    },
    {value: 'contact-based', text: 'Contact-based instrument with known tip radius'}
];
/* The trend the last inspection subtracted, shown only while not editing: the
   values belong to the mode that was in effect at that inspection, which is not
   necessarily the one currently selected. */
const detrendDescription = computed(() => {
    return describeDetrend(props.topography?.detrend_parameters, props.topography?.unit);
});

/* How the data was processed, as its data file says: read-only, determined
   when the file is read. */
const detectedDataHistoryLabel = computed(() => {
    return dataHistoryLabel(props.topography?.detected_data_history);
});
const dataHistoryDiffersFromFile = computed(() => {
    return dataHistoryDiffersFromDetected(props.topography?.data_history,
                                          props.topography?.detected_data_history);
});
const processingSteps = computed(() => {
    return describeProcessingSteps(props.topography?.data_processing_steps);
});

const _detrendChoices = [
    {value: 'center', text: 'No detrending, but subtract mean height'},
    {value: 'height', text: 'Remove tilt'},
    {value: 'curvature', text: 'Remove curvature and tilt'}
];
/* A line scan has a single scan line: nothing to align. */
const showScanLineAlignment = computed(() => {
    return props.batchEdit || !isLineScan(props.topography);
});

const _undefinedDataChoices = [
    {value: 'do-not-fill', text: 'Do not fill undefined data points'},
    {
        value: 'harmonic',
        text: 'Interpolate undefined data points with harmonic functions'
    }
];

function saveEdits() {
    if (props.batchEdit) {
        emit('save:edit', props.topography);
    } else {
        _editing.value = false;
        _saving.value = true;
        axios.patch(props.topographyUrl, filterTopographyForPatchRequest(props.topography)).then(response => {
            emit('update:topography', response.data);
        }).catch(error => {
            toast.create({
                title: "Failed to save changes",
                body: error,
                variant: 'danger'
            })?.show();
            emit('update:topography', _savedTopography);
        }).finally(() => {
            _saving.value = false;
        });
    }
}

function discardEdits() {
    if (props.batchEdit) {
        // Tell upstream components that discard was click
        emit('discard:edit');
    } else {
        // Turn off editing and restore prior state
        _editing.value = false;
        emit('update:topography', _savedTopography);
    }
}

function deleteTopography() {
    axios.delete(props.topographyUrl).then(response => {
        emit('delete:topography', props.topographyUrl);
    }).catch(error => {
        if (error.response && error.response.status === 404) {
            emit('delete:topography', props.topographyUrl);
        } else {
            toast.create({
                title: "Failed to delete measurement",
                body: error,
                variant: 'danger'
            })?.show();
        }
    });
}

function forceInspect() {
    axios.post(`${props.topographyUrl}force-inspect/`).then(response => {
        emit('update:topography', response.data);
    }).catch(error => {
        toast.create({
            title: "Failed to force file inspection",
            body: error,
            variant: 'danger'
        })?.show();
    });
}

const isMetadataIncomplete = computed(() => {
    if (props.topography != null && props.topography.is_metadata_complete !== undefined) {
        return !props.topography.is_metadata_complete;
    } else {
        return true;
    }
});

    const channelOptions = computed(() => {
        if (props.topography == null) {
            return [];
        }

        const options = props.topography.channel_names.map(([name, unit], channelIndex) => {
            return {
                value: channelIndex,
                text: unit == null ? name : `${name} (${unit})`
            };
        });

        return options;
    });

// Select class for highlighting input fields. Field are highlighted
// * danger/red if they are necessary for metadata to be complete
// * success/green if they have value during batch editing, i.e. if that value will be updated for all selected
//   topographies
function highlightInput(key) {
    let highlightMandatoryInput = {};
    if (['size_x', 'size_y', 'unit', 'height_scale'].includes(key)) {
        highlightMandatoryInput = {'bg-danger-subtle': !props.batchEdit && props.topography[key] == null};
    }
    return {
        ...highlightMandatoryInput,
        'bg-success-subtle': props.batchEdit
            && props.topography[key] != null
            && (props.topography[key].length === undefined || props.topography[key].length > 0)  // tags cannot be null
    };
}

// Transform instrument parameters to a model
function instrumentParameterModel(key1, key2) {
    return computed({
        get() {
            if (props.topography.instrument_parameters != null) {
                if (props.topography.instrument_parameters[key1] != null) {
                    return props.topography.instrument_parameters[key1][key2];
                }
            }
            return null;
        },
        set(v) {
            let t = cloneDeep(props.topography);
            if (t.instrument_parameters == null) {
                t.instrument_parameters = {[key1]: {[key2]: v}};
            } else if (t.instrument_parameters[key1] == null) {
                t.instrument_parameters[key1] = {[key2]: v};
            } else {
                t.instrument_parameters[key1][key2] = v;
            }
            emit('update:topography', t);
        }
    });
}

const instrumentParametersResolutionValue = instrumentParameterModel('resolution', 'value');
const instrumentParametersResolutionUnit = instrumentParameterModel('resolution', 'unit');
const instrumentParametersTipRadiusValue = instrumentParameterModel('tip_radius', 'value');
const instrumentParametersTipRadiusUnit = instrumentParameterModel('tip_radius', 'unit');

// Physical sizes are shown in the same (disabled) form controls when not
// editing, but cropped to ~4 significant figures; the full-precision value
// appears once editing starts.
function croppedSizeModel(field: string) {
    return computed({
        get() {
            const value = props.topography?.[field];
            if (value == null || _editing.value) {
                return value;
            }
            return parseFloat(formatSignificant(value));
        },
        set(value) {
            props.topography[field] = value;
        }
    });
}

// An unknown data history (null) is shown as "Not specified". In batch editing
// null means "leave unchanged" instead, which shows as no selection.
const dataHistoryModel = computed({
    get() {
        const value = props.topography?.data_history;
        if (value == null && !props.batchEdit) {
            return DATA_HISTORY_NOT_SPECIFIED;
        }
        return value;
    },
    set(value) {
        props.topography.data_history = value;
    }
});

const sizeXModel = croppedSizeModel('size_x');
const sizeYModel = croppedSizeModel('size_y');

</script>

<template>
    <div :class="enlarged
                 ? ''
                 : ['mb-1 p-2 rounded',
                    { 'border border-danger border-2': !batchEdit && isMetadataIncomplete,
                      'bg-secondary-subtle': selected }]">
        <!-- Action toolbar: a framed card when shown standalone (the topography
             Details page); a bare row inside the measurement card otherwise.
             Hidden entirely when the batch controls live in the modal header. -->
        <Toolbar v-if="!(batchEdit && hideBatchControls)"
                 justify="between">
                <div class="d-flex align-items-center gap-2">
                    <template v-if="!batchEdit && topography != null">
                        <BFormCheckbox v-if="selectable" v-model="selectedModel"
                                       :disabled="_editing"
                                       size="sm">
                        </BFormCheckbox>
                        <template
                            v-if="topography.channel_names != null && topography.channel_names.length > 0">
                            <BFormSelect
                                :options="channelOptions"
                                v-model="topography.data_source"
                                :disabled="!_editing"
                                size="sm">
                            </BFormSelect>
                            <HelpTooltip
                                icon="fa-solid fa-circle-question"
                                label="What is a data channel?"
                                text="A measurement file can contain several data channels — for example height, deflection/error, phase, or separate forward and backward scans. This selects which channel provides the surface-height data for this measurement."/>
                        </template>
                    </template>
                    <div v-if="batchEdit && !hideBatchControls" class="fs-5 fw-bold">
                        Batch edit
                    </div>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <BButtonGroup
                        v-if="!batchEdit && topography != null && !_editing && !_saving && !saving && !enlarged"
                        size="sm">
                        <BButton v-if="!selected"
                                 variant="primary"
                                 title="Open this measurement in full view"
                                 :href="`/ui/topography/${topography.id}/`">
                            <i class="fa fa-expand"></i>
                        </BButton>
                        <BButton v-if="selected"
                                 variant="primary"
                                 disabled>
                            <i class="fa fa-expand"></i>
                        </BButton>
                    </BButtonGroup>
                    <BButtonGroup
                        v-if="!batchEdit && topography != null && !_editing && !_saving && !saving"
                        size="sm">
                        <BButton v-if="!disabled"
                                 variant="primary"
                                 title="Edit metadata"
                                 :disabled="selected"
                                 @click="_savedTopography = cloneDeep(topography); _editing = true">
                            <i class="fa fa-pen"></i>
                        </BButton>
                        <BButton v-if="!enlarged && !selected"
                                 variant="primary"
                                 title="Download the original data file"
                                 :href="topography.datafile?.file">
                            <i class="fa fa-download"></i>
                        </BButton>
                        <BButton v-if="!disabled && selected"
                                 variant="primary"
                                 disabled>
                            <i class="fa fa-download"></i>
                        </BButton>
                        <BButton v-if="!disabled"
                                 variant="primary"
                                 title="Re-inspect the data file (re-read metadata and regenerate previews)"
                                 :disabled="selected">
                            <i class="fa fa-refresh"
                               @click="forceInspect"></i>
                        </BButton>
                        <BButton v-if="!disabled && !enlarged"
                                 :disabled="selected"
                                 variant="danger"
                                 title="Delete this measurement"
                                 @click="_showDeleteModal = true">
                            <i class="fa fa-trash"></i>
                        </BButton>
                    </BButtonGroup>
                    <BButtonGroup v-if="(_editing || _saving || saving) && !hideBatchControls" size="sm">
                        <BButton v-if="_editing"
                                 variant="danger"
                                 @click="discardEdits">
                            Discard
                        </BButton>
                        <BButton variant="success"
                                 @click="saveEdits">
                            <BSpinner small v-if="_saving || saving"></BSpinner>
                            Save
                        </BButton>
                    </BButtonGroup>
                    <BButtonGroup v-if="!batchEdit" size="sm">
                        <BButton variant="primary"
                                 :href="`/ui/analysis-list/?subjects=${subjectsToBase64({topography: [topography.id]})}`">
                            Analyze
                        </BButton>
                    </BButtonGroup>
                </div>
            </Toolbar>

            <!-- Sub-tabs for the metadata sections. -->
            <BNav tabs small class="mb-2">
                <BNavItem :active="currentTab === 'home'"
                          @click="currentTab = 'home'">
                    Home
                </BNavItem>
                <BNavItem :active="currentTab === 'description'"
                          @click="currentTab = 'description'">
                    Description
                </BNavItem>
                <BNavItem :active="currentTab === 'instrument'"
                          @click="currentTab = 'instrument'">
                    Instrument
                </BNavItem>
                <BNavItem :active="currentTab === 'filters'"
                          @click="currentTab = 'filters'">
                    Filters
                </BNavItem>
                <BNavItem v-if="!enlarged && !batchEdit"
                          :active="currentTab === 'attachments'"
                          @click="currentTab = 'attachments'">
                    Attachments
                </BNavItem>
            </BNav>
        <div v-if="topography == null" class="tab-content">
            <BSpinner small></BSpinner>
            Please wait...
        </div>
        <div v-if="topography != null" class="row">
            <div class="col-2">
                <Thumbnail img-class="img-thumbnail"
                           :data-source="topography">
                </Thumbnail>
            </div>
            <div v-if="currentTab === 'home'" class="col-10">
                <div class="container">
                    <div class="row">
                        <div class="col-6">
                            <label for="input-name">Name</label>
                            <BFormInput id="input-name"
                                        v-model="topography.name"
                                        :class="highlightInput('name')"
                                        :disabled="!_editing || batchEdit">
                            </BFormInput>
                        </div>
                        <div class="col-3">
                            <label for="input-measurement-date">Date</label>
                            <BFormInput id="input-measurement-date"
                                        type="date"
                                        v-model="topography.measurement_date"
                                        :class="highlightInput('measurement_date')"
                                        :disabled="!_editing">
                            </BFormInput>
                        </div>
                        <div class="col-3">
                            <label for="input-periodic">Flags</label>
                            <BFormCheckbox id="input-periodic"
                                            v-model="topography.is_periodic"
                                            :class="highlightInput('is_periodic')"
                                            :disabled="!_editing || !topography.is_periodic_editable">
                                Data is periodic
                                <HelpTooltip
                                    text="Tick this if the surface repeats seamlessly at its edges (e.g. a simulated periodic cell). It changes how spectral analyses treat the boundaries: non-periodic data is windowed to avoid artifacts."
                                    :link-url="paperSection('as4-3')"
                                    link-text="Windowing (§4.3)"/>
                            </BFormCheckbox>
                        </div>
                    </div>
                    <div class="row">
                        <div class="col-8">
                            <label for="input-physical-size">Physical size
                                <HelpTooltip
                                    text="The real-world extent of the scanned area (width × height, or length for a line scan). This sets the length scale for every analysis. It is read from the data file when available."/>
                            </label>
                            <!-- Same controls whether viewing or editing; the
                                 value is cropped (~4 significant figures) in
                                 the disabled state and full-precision while
                                 editing. -->
                            <div class="input-group mb-1">
                                <BFormInput id="input-physical-size"
                                            type="number"
                                            step="any"
                                            :class="highlightInput('size_x')"
                                            v-model="sizeXModel"
                                            :disabled="!_editing || !topography.size_editable">
                                </BFormInput>
                                <span
                                    v-if="batchEdit || topography.resolution_y != null"
                                    class="input-group-text">
                                            &times;
                                        </span>
                                <BFormInput
                                    v-if="batchEdit || topography.resolution_y != null"
                                    type="number"
                                    step="any"
                                    :class="highlightInput('size_y')"
                                    v-model="sizeYModel"
                                    :disabled="!_editing || !topography.size_editable">
                                </BFormInput>
                                <BFormSelect class="unit-select"
                                                :options="_units"
                                                v-model="topography.unit"
                                                :class="highlightInput('unit')"
                                                :disabled="!_editing || !topography.unit_editable">
                                </BFormSelect>
                            </div>
                            <small v-if="batchEdit">
                                When batch editing line scans, only the first entry of
                                the physical size
                                will be used to set the overall length of the line scan.
                            </small>
                        </div>
                        <div class="col-4">
                            <label for="input-physical-size">Height scale
                                <HelpTooltip
                                    text="Factor that converts the raw values in the data file into physical heights. Usually read from the file — override only if you know the correct scaling."/>
                            </label>
                            <BFormInput id="input-physical-size"
                                        type="number"
                                        step="any"
                                        :class="highlightInput('height_scale')"
                                        v-model="topography.height_scale"
                                        :disabled="!_editing || !topography.height_scale_editable">
                            </BFormInput>
                        </div>
                    </div>
                </div>
            </div>
            <div v-if="currentTab === 'description'" class="col-10">
                <label for="input-description">Description</label>
                <TipTapEditor :disabled="!_editing" v-model="topography.description"/>

            </div>
            <div v-if="currentTab === 'instrument'" class="col-10">
                <div class="row">
                    <div class="col-6">
                        <label for="input-instrument-name">Instrument name</label>
                        <BFormInput id="input-instrument-name"
                                    :class="highlightInput('instrument_name')"
                                    v-model="topography.instrument_name"
                                    :disabled="!_editing">
                        </BFormInput>
                    </div>
                    <div class="col-6">
                        <label for="input-instrument-type">Instrument type
                            <HelpTooltip
                                text="Determines how measurement reliability is estimated: unknown type (all scales treated as reliable), microscope (limited by lateral resolution), or contact/AFM (limited by the probe tip radius)."
                                :link-url="paperSection('as4-9')"
                                link-text="Reliability analysis (§4.9)"/>
                        </label>
                        <BFormSelect id="input-instrument-type"
                                    :options="_instrumentChoices"
                                    :class="highlightInput('instrument_type')"
                                    v-model="topography.instrument_type"
                                    :disabled="!_editing">
                        </BFormSelect>
                    </div>
                </div>
                <div v-if="topography.instrument_type == 'microscope-based'" class="row">
                    <div class="col-12 mt-1">
                        <label for="input-instrument-resolution">Lateral instrument
                            resolution
                            <HelpTooltip
                                text="The smallest lateral feature this microscope can resolve. Features finer than this are flagged as unreliable in scale-dependent analyses."
                                :link-url="paperSection('as4-9')"
                                link-text="Reliability analysis (§4.9)"/>
                        </label>
                        <div id="input-instrument-resolution" class="input-group mb-1">
                            <BFormInput type="number"
                                        step="any"
                                        :placeholder="defaultResolutionValue"
                                        :class="highlightInput('instrument_parameters')"
                                        v-model="instrumentParametersResolutionValue"
                                        :disabled="!_editing">
                            </BFormInput>
                            <BFormSelect style="width: 100px;"
                                        :options="_units"
                                        :placeholder="defaultResolutionUnit"
                                        :class="highlightInput('instrument_parameters')"
                                        v-model="instrumentParametersResolutionUnit"
                                        :disabled="!_editing">
                            </BFormSelect>
                        </div>
                    </div>
                </div>
                <div v-if="topography.instrument_type == 'contact-based'" class="row">
                    <div class="col-12 mt-1">
                        <label for="input-instrument-tip-radius">Probe tip radius
                            <HelpTooltip
                                text="Radius of the scanning probe tip. The tip cannot follow features sharper than itself, so smaller scales are flagged as unreliable."
                                :link-url="paperSection('as4-9')"
                                link-text="Reliability analysis (§4.9)"/>
                        </label>
                        <div id="input-instrument-tip-radius" class="input-group mb-1">
                            <BFormInput type="number"
                                        step="any"
                                        :placeholder="defaultTipRadiusValue"
                                        :class="highlightInput('instrument_parameters')"
                                        v-model="instrumentParametersTipRadiusValue"
                                        :disabled="!_editing">
                            </BFormInput>
                            <BFormSelect style="width: 100px;"
                                        :options="_units"
                                        :placeholder="defaultTipRadiusUnit"
                                        :class="highlightInput('instrument_parameters')"
                                        v-model="instrumentParametersTipRadiusUnit"
                                        :disabled="!_editing">
                            </BFormSelect>
                        </div>
                    </div>
                </div>
                <div class="row">
                    <div class="col-6 mt-1">
                        <label for="input-data-history">Data history
                            <HelpTooltip
                                text="Whether the uploaded data is the raw measurement, has been post-processed automatically by the instrument (e.g. filtered or leveled by its software), or has been post-processed manually (e.g. to remove artifacts)."/>
                        </label>
                        <BFormSelect id="input-data-history"
                                    :options="DATA_HISTORY_CHOICES"
                                    :class="highlightInput('data_history')"
                                    v-model="dataHistoryModel"
                                    :disabled="!_editing">
                        </BFormSelect>
                        <div v-if="detectedDataHistoryLabel != null"
                             class="form-text mt-0 mb-1">
                            Detected from data file: {{ detectedDataHistoryLabel }}
                            <span v-if="dataHistoryDiffersFromFile" class="fst-italic">
                                (differs from the selection)
                            </span>
                            <HelpTooltip
                                text="What the data file itself records about how its data was processed. It is filled in as the data history unless you choose one; your choice is kept."/>
                        </div>
                    </div>
                    <div v-if="processingSteps.length > 0" class="col-6 mt-1">
                        <label id="processing-steps-label">Processing steps in data file
                            <HelpTooltip
                                text="The processing the data file lists as applied to the data before it was uploaded, by the instrument or in software. TopoBank does not apply these steps itself."/>
                        </label>
                        <ol aria-labelledby="processing-steps-label" class="list-unstyled small mb-1">
                            <li v-for="(step, index) in processingSteps" :key="index">
                                <span class="fw-semibold">{{ step.name }}</span>
                                <span v-if="step.appliedBy != null" class="text-muted">
                                    {{ step.appliedBy }}</span>
                                <span v-if="step.parameters != null" class="text-muted">
                                    ({{ step.parameters }})</span>
                            </li>
                        </ol>
                    </div>
                </div>
            </div>
            <div v-if="currentTab === 'filters'" class="col-10">
                <div class="row">
                    <div class="col-6 mt-1">
                        <label for="input-detrending">Detrending
                            <HelpTooltip
                                text="Removes an overall trend before analysis: subtract the mean height, a tilt (best-fit plane), or curvature and tilt. Use this to separate roughness from the sample's overall shape."
                                :link-url="paperSection('as3-2')"
                                link-text="Preprocessing (§3.2)"/>
                        </label>
                        <div id="input-detrending" class="input-group mb-1">
                            <BFormSelect :options="_detrendChoices"
                                        v-model="topography.detrend_mode"
                                        :class="highlightInput('detrend_mode')"
                                        :disabled="!_editing">
                            </BFormSelect>
                        </div>
                        <div v-if="!_editing && detrendDescription != null"
                             class="form-text mt-0 mb-1">
                            Removed: {{ detrendDescription }}
                            <HelpTooltip
                                text="The trend that was fitted and subtracted when this measurement was last read. Slopes are heights per lateral distance; a radius describes the curvature that was removed."/>
                        </div>
                    </div>
                    <div class="col-6 mt-1">
                        <label for="input-undefined-data">Undefined/missing data
                            <HelpTooltip
                                text="How to treat pixels with no measured value: leave them undefined, or fill the gaps by solving a smooth (harmonic) interpolation from the surrounding data."
                                :link-url="paperSection('as3-2')"
                                link-text="Preprocessing (§3.2)"/>
                        </label>
                        <div id="input-undefined-data" class="input-group mb-1">
                            <BFormSelect :options="_undefinedDataChoices"
                                        v-model="topography.fill_undefined_data_mode"
                                        :class="highlightInput('fill_undefined_data_mode')"
                                        :disabled="!_editing">
                            </BFormSelect>
                        </div>
                    </div>
                </div>
                <div v-if="showScanLineAlignment" class="row">
                    <div class="col-6 mt-1">
                        <label for="input-scan-line-alignment">Scan line alignment
                            <HelpTooltip
                                text="Removes the offset (and tilt or bow) of each scan line of a map and aligns it with its neighbours, like Gwyddion's row alignment. Use this for the stripes that drift or feedback errors leave in AFM images. It is applied before undefined data is filled in and before detrending. Height variations across the scan lines are removed along with the artifacts."/>
                        </label>
                        <div id="input-scan-line-alignment" class="input-group mb-1">
                            <BFormSelect :options="SCAN_LINE_ALIGNMENT_CHOICES"
                                        v-model="topography.scan_line_alignment"
                                        :class="highlightInput('scan_line_alignment')"
                                        :disabled="!_editing">
                            </BFormSelect>
                        </div>
                    </div>
                    <div class="col-6 mt-1">
                        <label for="input-scan-line-alignment-degree">Removed from each scan line
                            <HelpTooltip
                                text="What is fitted and subtracted from each scan line before the lines are aligned: its offset, a straight line (offset and tilt), or a parabola (offset, tilt and bow). The median offsets of neighbouring lines are then matched."/>
                        </label>
                        <div id="input-scan-line-alignment-degree" class="input-group mb-1">
                            <BFormSelect :options="SCAN_LINE_ALIGNMENT_DEGREE_CHOICES"
                                        v-model="topography.scan_line_alignment_degree"
                                        :class="highlightInput('scan_line_alignment_degree')"
                                        :disabled="!_editing || (!batchEdit && topography.scan_line_alignment === 'off')">
                            </BFormSelect>
                        </div>
                    </div>
                </div>
            </div>
            <div v-if="!enlarged && currentTab === 'attachments'" class="container col-10" >
                <Attachments :attachments-url="topography.attachments"
                            :permission="topography.permissions.current_user.permission">
                </Attachments>
            </div>

        </div>
        <div v-if="batchEdit || !enlarged" class="mt-2 pt-2 border-top">
            <TopographyBadges v-if="!batchEdit && !enlarged"
                              :topography="topography"></TopographyBadges>
            <small v-if="batchEdit">You are about to change the metadata of multiple
                measurements. Note that batch
                editing will only
                update entries that are editable, i.e. that are not fixed by the
                contents of the data file. This
                includes physical sizes, unit or the height scale and may differ between
                the measurements you are
                updating.</small>
        </div>
    </div>
    <BModal v-if="topography != null"
            v-model="_showDeleteModal"
            @ok="deleteTopography"
            title="Delete measurement">
        You are about to delete the measurement with name <b>{{ topography.name }}</b>.
        Are you sure you want to proceed?
    </BModal>
</template>
