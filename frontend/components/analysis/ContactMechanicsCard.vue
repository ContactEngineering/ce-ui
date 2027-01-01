<script setup lang="ts">

import axios from "axios";
import throttle from "lodash/throttle";
import { computed, inject, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef } from "vue";

import {
    BDropdown,
    BDropdownDivider,
    BDropdownGroup,
    BDropdownItem,
    BDropdownText,
    BTab,
    BTabs
} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import { useActiveTab } from "@/stores/tabs";

import { subjectsToBase64 } from "@/utils/api";
import { orderStepsByPressure } from "@/utils/contactDownload";
import { contactStepGroups, findContactStep, stepAreaLabel, stepLoadLabel } from "@/utils/contactSteps";
import {
    canShowDimensional,
    CONTACT_AREA_QUANTITY,
    contactModulusFromKwargs,
    effectiveUnitMode,
    gapQuantity,
    loadIsForce,
    loadQuantity,
    pressureDistributionAxes,
    scaleDistributionDensity,
    scaleDistributionValues
} from "@/utils/contactUnits";
import {
    buildColumnsCsvRows,
    describeRequestError,
    toCsvText,
    triggerBrowserDownload
} from "@/utils/download";

import { fetchInventory } from "@/utils/pyramid";
import { renewErrorMessage } from "@/utils/renew";

import AnalysisCard from "@/components/analysis/AnalysisCard.vue";
import ContactMechanicsParametersModal from "@/components/analysis/ContactMechanicsParametersModal.vue";
import MissingContactMap from "@/components/analysis/MissingContactMap.vue";
import DownloadModal from "@/components/ui/DownloadModal.vue";
import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";
import Plot from "@/components/ui/Plot.vue";
import ZoomableMap from "@/components/ui/ZoomableMap.vue";

const props = defineProps({
    apiUrl: {
        type: String,
        default: "/plugins/contact/card/contact-mechanics"
    },
    detailUrl: {
        type: String,
        default: '/ui/analysis-detail/'
    },
    description: {
        type: String,
        default: null
    },
    enlarged: {
        type: Boolean,
        default: true
    },
    functionName: {
        type: String,
        required: true
    },
    referenceUrl: {
        type: String,
        default: null
    },
    subjects: {
        type: Object,
        required: true
    }
});

const toast = useToast();

const _analyses = ref(null);
let _analysesById = {};
const _api = ref({});
const _dois = ref([]);
const _dataSources = ref([]);
const _functionKwargs = ref(null);
const _limitsToFunctionKwargs = ref(null);
const _selection = ref(null);
const _isLoading = ref(false);
// Units the user picked with the toggle on the card; null until they do, in
// which case the card shows physical units if E* is known
const _requestedUnitMode = ref(null);

// GUI logic
const _nbPendingAjaxRequests = ref(0);
const _parametersVisible = ref(false);

// Only signed-in users choose the parameters of an analysis: the API starts
// analyses for everyone else with the defaults only
const appProps = inject("appProps", {}) as { userIsAnonymous?: boolean };
const _isAnonymous = computed<boolean>(() => appProps?.userIsAnonymous === true);
const SIGN_IN_TO_CHANGE_PARAMETERS = "Sign in to run this analysis with other parameters";
const _plot = ref(null);
const _downloadModal = ref(null);
// Which tab of the enlarged card is open: one of the two summary plots, or a
// result of the selected step. Survives a page reload and picking another step.
const activeTab = useActiveTab("contact-mechanics-card");

// The summary plots, as tabs. Both are drawn by one `Plot`, which sits beside
// the tab bodies and shows the one whose tab is open, so that they share the
// choice of measurements and the plot options.
const PLOT_TABS = ["contact-area-vs-load", "contact-load-vs-displacement"];

// The panel of the two: the plot
const SUMMARY_PANEL = "contact-summary-panel";

// The maps of a step
const MAP_TABS = [
    {id: "contact-geometry", title: "Contact geometry", name: "contacting-points", fixedColormap: "magma"},
    {id: "contact-pressure", title: "Contact pressure", name: "pressure"},
    {id: "contact-displacement", title: "Displacement", name: "displacement"},
    {id: "contact-gap", title: "Gap", name: "gap"}
];

const STEP_TABS = [
    ...MAP_TABS.map(tab => tab.id),
    "contact-pressure-distribution",
    "contact-gap-distribution",
    "contact-cluster-area-distribution"
];

// Any id that is not a result of a step counts as a plot: a tab that is not
// known (yet) leaves the first tab open
const _plotTabOpen = computed(() => !STEP_TABS.includes(activeTab.value));
const _activePlot = computed(() => Math.max(0, PLOT_TABS.indexOf(activeTab.value)));

// The point marked in the summary plots, as {sourceName, index}
const _plotSelection = ref(null);
// The `result.json` of the data sources, by URL, as the plot reports them
const _results = shallowRef(new Map());

function onLoaded(url, data) {
    _results.value.set(url, data);
    triggerRef(_results);
}

onMounted(() => {
    updateCard();
});

/* While a batch of tasks drains, every single task that finishes reports
   "some tasks finished". Rebuilding the card is expensive (the server
   re-serializes every analysis and the browser re-fetches every data series),
   so partial completions are coalesced into at most one refresh per interval;
   the final refresh comes from `allTasksFinished`, which is not throttled. */
const updateCardThrottled = throttle(() => updateCard(), 10000, {leading: false, trailing: true});

onBeforeUnmount(() => {
    updateCardThrottled.cancel();
});

function updateCard() {
    /* Fetch JSON describing the card */
    let functionKwargsBase64 = btoa(JSON.stringify(_functionKwargs.value));
    _nbPendingAjaxRequests.value++;
    axios.get(`${props.apiUrl}/${props.functionName}?subjects=${subjectsToBase64(props.subjects)}&function_kwargs=${functionKwargsBase64}`)
        .then(response => {
            _analyses.value = response.data.analyses;
            _analysesById = {};
            for (const analysis of response.data.analyses) {
                _analysesById[analysis.id] = analysis;
            }
            _dois.value = response.data.dois;
            if (_functionKwargs.value === null) {
                _functionKwargs.value = response.data.unique_kwargs;
            } else {
                _functionKwargs.value = {
                    ..._functionKwargs.value,
                    ...response.data.unique_kwargs  // override since the server may report changes
                };
            }
            _limitsToFunctionKwargs.value = response.data.limitsToFunctionKwargs;
            _api.value = response.data.api;

            _dataSources.value = response.data.plotConfiguration?.dataSources;
        })
        .catch(error => {
            toast.create({
                title: "Error fetching contact mechanics analysis results",
                body: error.message,
                variant: "danger"
            })?.show();
        })
        .finally(() => {
            _nbPendingAjaxRequests.value--;
        });
}

/* A point of a summary plot was picked */
function onSelected(selection) {
    select(selection.sourceName, selection.index, selection.columns.auxiliary.dataPath[selection.index]);
}

/* A step was picked from the menu in the breadcrumb */
function selectStep(step) {
    _plotSelection.value = {sourceName: step.sourceName, index: step.index};
    select(step.sourceName, step.index, step.dataPath);
}

/* The file of a step that holds its distributions */
function distributionsFile(path) {
    return `${path}/json/distributions.json`;
}

// Counts the picks, so that a folder that is listed slowly does not replace
// the step that was picked after it
let _picks = 0;

/* Show the results of a step: read what its folder holds */
async function select(sourceName, index, path) {
    const analysisId = parseInt(sourceName.split("-")[1]);
    const folder = _analysesById[analysisId]?.folder;
    if (folder == null) {
        // The result was replaced since the plot was drawn
        return;
    }
    const pick = ++_picks;
    _isLoading.value = true;
    try {
        // The steps of a calculation share its folder, which is listed once for
        // stepping through them
        let inventory = await fetchInventory(folder);
        if (inventory[distributionsFile(path)] == null) {
            // The step may have been written since the folder was listed
            inventory = await fetchInventory(folder, {fresh: true});
        }
        if (pick !== _picks || _analysesById[analysisId]?.folder !== folder) {
            // Another step was picked, or the analysis was run again, while
            // the folder was read
            return;
        }
        _selection.value = {
            sourceName: sourceName,
            index: index,
            analysisId: analysisId,
            dataPath: path,
            folder: folder,
            folderInventory: inventory
        };
    } catch (error) {
        if (pick === _picks) {
            toast.create({
                title: "Error analysis results",
                body: error.message,
                variant: "danger"
            })?.show();
        }
    } finally {
        if (pick === _picks) {
            _isLoading.value = false;
        }
    }
}

/* Run the analysis of the selected point again: results calculated before
   zoomable maps were created do not have them. */
const _isRenewing = ref(false);

async function renewSelected() {
    const id = _selection.value?.analysisId;
    if (_isRenewing.value || _analysesById[id] == null) {
        return;
    }
    _isRenewing.value = true;
    try {
        // A PUT request triggers renewal of the analysis
        const response = await axios.put(_analysesById[id].url);
        // The result is gone: the task button follows the new task, and the
        // card is updated once that has finished. Until then its series is
        // not plotted, so that no point of the old result can be picked.
        // Another result may have been picked meanwhile; that one stays.
        if (_selection.value?.analysisId === id) {
            _selection.value = null;
            _plotSelection.value = null;
        }
        _analyses.value = _analyses.value.map(analysis => analysis.id === id ? response.data : analysis);
        delete _analysesById[id];
        _analysesById[response.data.id] = response.data;
        _dataSources.value = (_dataSources.value ?? []).filter(dataSource =>
            parseInt(dataSource.sourceName.split("-")[1]) !== id);
    } catch (error) {
        toast.create({
            title: "Could not run the analysis again",
            body: renewErrorMessage(error),
            variant: "danger"
        })?.show();
    } finally {
        _isRenewing.value = false;
    }
}

/* Analyses whose results are plotted, i.e. those behind the data sources */
const plottedAnalyses = computed(() => {
    if (_dataSources.value == null || _analyses.value == null) {
        return [];
    }
    return _dataSources.value
        .map(dataSource => _analysesById[parseInt(dataSource.sourceName.split("-")[1])])
        .filter(analysis => analysis != null);
});

/* Physical units can only be shown if every plotted calculation knows E* */
const dimensionalAvailable = computed(() => canShowDimensional(plottedAnalyses.value));

const unitMode = computed(() => effectiveUnitMode(dimensionalAvailable.value, _requestedUnitMode.value));

/* Quantities of the summary plots and the CSV download, in the displayed units */
const summaryQuantities = computed(() => {
    return {
        load: loadQuantity(unitMode.value, loadIsForce(unitMode.value, plottedAnalyses.value)),
        area: CONTACT_AREA_QUANTITY,
        gap: gapQuantity(unitMode.value)
    };
});

const contactMechanicsPlots = computed(() => {
    const {load, area, gap} = summaryQuantities.value;
    return [{
        title: "Contact area vs load",
        xData: load.values,
        yData: area.values,
        auxiliaryDataColumns: {
            dataPath: "data_paths"
        },
        alphaData: data => data.converged.map(value => value ? 1.0 : 0.3),
        xAxisLabel: load.axisLabel,
        yAxisLabel: area.axisLabel,
        xAxisType: "log",
        yAxisType: "log"
    }, {
        title: "Load vs displacement",
        xData: gap.values,
        yData: load.values,
        auxiliaryDataColumns: {
            dataPath: "data_paths"
        },
        alphaData: data => data.converged.map(value => value ? 1.0 : 0.3),
        xAxisLabel: gap.axisLabel,
        yAxisLabel: load.axisLabel,
        xAxisType: "linear",
        yAxisType: "log"
    }];
});

/* Recreate the plot when the axes change, so that a view zoomed into one set of units is not kept for another */
const contactMechanicsPlotKey = computed(() => `${unitMode.value}-${summaryQuantities.value.load.key}`);

/* The steps to choose from, by measurement, and the one on display */
const stepGroups = computed(() => contactStepGroups(
    _dataSources.value ?? [], _results.value, summaryQuantities.value.load, summaryQuantities.value.area));

const selectedStep = computed(() =>
    findContactStep(stepGroups.value, _selection.value?.sourceName, _selection.value?.index));

const selectedSubjectName = computed(() =>
    stepGroups.value.find(group => group.sourceName === _selection.value?.sourceName)?.subjectName ?? null);

const contactMechanicsCategories = computed(() => {
    return [{ key: "subjectName", title: "Measurements" }];
});

const pressureDistributionPlot = computed(() => {
    // The distribution is stored in units of E* or, if E* was given, in the
    // unit of E* (see `pressureUnit`)
    const analysis = _analysesById[_selection.value?.analysisId];
    const axes = pressureDistributionAxes(unitMode.value, contactModulusFromKwargs(analysis?.kwargs));
    return [{
        title: "Pressure",
        xData: data => scaleDistributionValues(data.pressure, axes.factor(data.pressureUnit)),
        yData: data => scaleDistributionDensity(data.pressureProbabilityDensity, axes.factor(data.pressureUnit)),
        xAxisLabel: axes.xAxisLabel,
        yAxisLabel: axes.yAxisLabel
    }];
});

const gapDistributionPlot = computed(() => {
    return [{
        title: "Gap",
        xData: data => data.gap.map(value => data.gapSIScaleFactor * value),
        yData: data => data.gapProbabilityDensity.map(value => data.gapProbabilityDensitySIScaleFactor * value),
        xAxisLabel: "$$g\\text{ (m)}$$",
        yAxisLabel: "$$P(g)\\text{ (m}^{-1}\\text{)}$$"
    }];
});

const clusterAreaDistributionPlot = computed(() => {
    return [{
        title: "Cluster area",
        xData: data => data.clusterArea.map(value => data.clusterAreaSIScaleFactor * value),
        yData: data => data.clusterAreaProbabilityDensity.map(
            value => data.clusterAreaProbabilityDensitySIScaleFactor * value),
        xAxisLabel: "$$A\\text{ (m}^2\\text{)}$$",
        yAxisLabel: "$$P(A)\\text{ (m}^{-2}\\text{)}$$"
    }];
});

/* The distributions of a step, as tabs. The pressure is plotted in the displayed units. */
const distributionTabs = computed(() => [
    {
        id: "contact-pressure-distribution",
        title: "Pressure distribution",
        key: unitMode.value,
        plots: pressureDistributionPlot.value
    },
    {id: "contact-gap-distribution", title: "Gap distribution", key: "gap", plots: gapDistributionPlot.value},
    {
        id: "contact-cluster-area-distribution",
        title: "Cluster area distribution",
        key: "cluster-area",
        plots: clusterAreaDistributionPlot.value
    }
]);

// In place of the results of a step while none is picked
const NO_STEP = "Select a point in “Contact area vs load” or “Load vs displacement”, or choose one next to " +
    "“Contact mechanics” at the top of the page.";

/* A step in words, e.g. "contact area 4.2%, p/E* = 1.3×10⁻³ (not converged)" */
function stepSummary(step) {
    const area = stepAreaLabel(step);
    return [area.charAt(0).toLowerCase() + area.slice(1), stepLoadLabel(step, summaryQuantities.value.load)]
        .filter(part => part != null)
        .join(", ") + (step.converged ? "" : " (not converged)");
}

const distributionDataSources = computed(() => {
    // A step without distributions has nothing to plot
    const url = _selection.value?.folderInventory[distributionsFile(_selection.value.dataPath)]?.file;
    return url == null ? [] : [{url}];
});

const analysisIds = computed(() => {
    if (_analyses.value == null) {
        return [];
    }
    return Object.entries(_analyses.value).map(([key, a]) => a.id).join();
});

const hasData = computed(() => {
    return _dataSources.value != null && _dataSources.value.length > 0;
});

/* Columns of the summary data, i.e. of what the two plots of this card show, in the displayed units; one entry per
   calculation step, in order of increasing pressure (see `orderStepsByPressure`). */
const PASSTHROUGH_COLUMNS = [
    { key: "converged", title: "Converged" },
    { key: "data_paths", title: "Directory of the detailed results in the ZIP download" },
    { key: "computation_steps", title: "Step in order of computation" }
];

function summaryColumns() {
    return [...Object.values(summaryQuantities.value), ...PASSTHROUGH_COLUMNS].map(({key, title}) => ({key, title}));
}

/* The columns of one result.json, converted to the displayed units, with the steps numbered as in the ZIP download */
function summaryData(result) {
    const data = orderStepsByPressure(result);
    return {
        ...Object.fromEntries(Object.values(summaryQuantities.value).map(q => [q.key, q.values(data)])),
        ...Object.fromEntries(PASSTHROUGH_COLUMNS.map(({key}) => [key, data[key]]))
    };
}

/* Download the summary data of the plots as a CSV file. This is the data the card has already fetched from the object
   store, so no server-side conversion is involved. The maps of the individual calculation steps are much larger and are
   bundled server-side instead, see `downloadZip`. */
async function downloadCsv() {
    const dataSources = _dataSources.value;
    if (dataSources == null || dataSources.length === 0) {
        return;
    }

    _nbPendingAjaxRequests.value++;
    try {
        const responses = await Promise.all(dataSources.map(dataSource => axios.get(dataSource.url)));
        const groups = dataSources.map((dataSource, index) => ({
            label: dataSource.subjectName,
            data: summaryData(responses[index].data)
        }));
        triggerBrowserDownload(
            "contact-mechanics.csv",
            toCsvText(buildColumnsCsvRows(groups, summaryColumns(), "Measurement")),
            "text/csv;charset=utf-8");
    } catch (error) {
        toast.create({
            title: "Error preparing download",
            body: describeRequestError(error),
            variant: "danger"
        })?.show();
    } finally {
        _nbPendingAjaxRequests.value--;
    }
}

/* Download all result files as a ZIP archive.

   A contact mechanics result holds one NetCDF file per calculation step, each with maps of pressure, gap and
   displacement over the full grid, so an archive can be very large. Bundling therefore happens in a Celery worker; the
   modal reports its progress and starts the download once the archive is ready. */
function downloadZip() {
    if (analysisIds.value.length === 0) {
        return;
    }
    _downloadModal.value.download(
        `/analysis/v2/download-results/${analysisIds.value}/`,
        {title: "Download contact mechanics results"});
}

</script>

<template>
    <AnalysisCard v-model:analyses="_analyses"
                  :description="description"
                  :detailUrl="detailUrl"
                  :dois="_dois"
                  :enlarged="enlarged"
                  :functionName="functionName"
                  :referenceUrl="referenceUrl"
                  :showLoadingSpinner="_nbPendingAjaxRequests > 0 || _isLoading"
                  :subjects="subjects"
                  title="Contact mechanics"
                  @allTasksFinished="updateCard"
                  @refreshButtonClicked="updateCard"
                  @someTasksFinished="updateCardThrottled">
        <template #dropdowns>
            <BDropdownDivider></BDropdownDivider>
            <BDropdownItem :disabled="_isAnonymous"
                           :title="_isAnonymous ? SIGN_IN_TO_CHANGE_PARAMETERS : undefined"
                           @click="_parametersVisible = true">
                Parameters...
            </BDropdownItem>
            <!-- A disabled item cannot be focused, so its title alone would
                 hide the reason from keyboard and touch users -->
            <BDropdownText v-if="_isAnonymous" class="small text-body-secondary">
                {{ SIGN_IN_TO_CHANGE_PARAMETERS }}
            </BDropdownText>
            <template v-if="hasData">
                <BDropdownDivider></BDropdownDivider>
                <BDropdownItem @click="downloadCsv()">
                    Download CSV
                </BDropdownItem>
                <BDropdownItem @click="downloadZip()">
                    Download ZIP
                </BDropdownItem>
                <BDropdownItem @click="_plot.download('svg')">
                    Download SVG
                </BDropdownItem>
                <BDropdownItem @click="_plot.download('png')">
                    Download PNG
                </BDropdownItem>
            </template>
        </template>
        <!-- The enlarged card has side tabs: the two summary plots, then the
             results of the step picked in them. The small card shows the
             plots only, with tabs of their own. -->
        <component :is="enlarged ? BTabs : 'div'"
                   v-bind="enlarged ? {
                       modelValue: activeTab,
                       'onUpdate:modelValue': value => activeTab = value,
                       class: 'side-tabs',
                       contentClass: 'w-100',
                       fill: true,
                       pills: true,
                       vertical: true
                   } : {}">
            <template v-if="enlarged">
                <!-- Their bodies are empty: the plot below shows for both, and is
                     the panel each of the two tabs controls -->
                <BTab v-for="(id, index) in PLOT_TABS"
                      :id="id"
                      :key="id"
                      :button-id="`${id}-tab`"
                      :title="contactMechanicsPlots[index].title"
                      :title-link-attrs="{'aria-controls': SUMMARY_PANEL}"
                      aria-hidden="true"
                      class="d-none"/>
            </template>
            <div v-show="!enlarged || _plotTabOpen"
                 v-bind="enlarged ? {
                     id: SUMMARY_PANEL,
                     role: 'tabpanel',
                     'aria-labelledby': `${PLOT_TABS[_activePlot]}-tab`
                 } : {}">
                <!-- Physical units need E*, so the choice is only offered if it is known -->
                <div v-if="hasData && dimensionalAvailable"
                     class="btn-group btn-group-sm mb-2"
                     role="group"
                     aria-label="Units of the plots">
                    <button :class="{active: unitMode === 'dimensional'}"
                            :aria-pressed="unitMode === 'dimensional'"
                            class="btn btn-outline-secondary"
                            title="Pressures, forces and lengths in SI units"
                            type="button"
                            @click="_requestedUnitMode = 'dimensional'">
                        Dimensional (SI)
                    </button>
                    <button :class="{active: unitMode === 'nondimensional'}"
                            :aria-pressed="unitMode === 'nondimensional'"
                            class="btn btn-outline-secondary"
                            title="Pressures in units of E*, gaps in units of the rms height"
                            type="button"
                            @click="_requestedUnitMode = 'nondimensional'">
                        Nondimensional
                    </button>
                </div>
                <Plot
                    :key="contactMechanicsPlotKey"
                    ref="_plot"
                    v-model:selection="_plotSelection"
                    :active-plot="_activePlot"
                    :categories="contactMechanicsCategories"
                    :data-sources="_dataSources"
                    function-title="Contact mechanics"
                    :options-widgets="['layout', 'legend', 'lineWidth', 'symbolSize']"
                    :plots="contactMechanicsPlots"
                    :selectable="enlarged"
                    :show-tabs="!enlarged"
                    @loaded="onLoaded"
                    @selected="onSelected">
                </Plot>
            </div>
            <template v-if="enlarged">
                <!-- The maps are lazy: each is read from storage, and takes a WebGL
                     context, only once its tab is opened -->
                <BTab v-for="(tab, index) in MAP_TABS"
                      :id="tab.id"
                      :key="tab.id"
                      :title="tab.title"
                      :title-item-class="index === 0 ? 'side-tabs-group' : null"
                      lazy>
                    <!-- Results on display stay while those of another step are fetched,
                         and are replaced in place -->
                    <LoadingIndicator v-if="_isLoading && _selection == null"/>
                    <p v-else-if="_selection == null" class="text-body-secondary">{{ NO_STEP }}</p>
                    <ZoomableMap v-else
                                 :colorbar="tab.fixedColormap == null"
                                 :fixed-colormap="tab.fixedColormap"
                                 :folder-url="_selection.folder"
                                 :prefix="`${_selection.dataPath}/dzi/${tab.name}/`"
                                 :filename="tab.name"
                                 :label="tab.title">
                        <template #missing>
                            <MissingContactMap :anonymous="_isAnonymous"
                                               :renewing="_isRenewing"
                                               @renew="renewSelected"/>
                        </template>
                    </ZoomableMap>
                </BTab>
                <BTab v-for="tab in distributionTabs"
                      :id="tab.id"
                      :key="tab.id"
                      :title="tab.title">
                    <!-- Results on display stay while those of another step are fetched,
                         and are replaced in place -->
                    <LoadingIndicator v-if="_isLoading && _selection == null"/>
                    <p v-else-if="_selection == null" class="text-body-secondary">{{ NO_STEP }}</p>
                    <Plot v-else
                          :key="tab.key"
                          :data-sources="distributionDataSources"
                          :options-widgets='["layout", "lineWidth", "symbolSize"]'
                          :plots="tab.plots">
                    </Plot>
                </BTab>
            </template>
            <!-- Which step the lower tabs show -->
            <template v-if="enlarged" #tabs-end>
                <li class="side-tabs-aside small text-body-secondary" role="presentation">
                    <div v-if="selectedStep != null" id="contact-step-shown">
                        Showing
                        <span class="fw-semibold text-body">{{ selectedSubjectName }}</span>
                        at {{ stepSummary(selectedStep) }}.
                    </div>
                    <div v-else>No point selected.</div>
                </li>
            </template>
        </component>
        <!-- The step on display next to "Contact mechanics" in the breadcrumb,
             where it can be switched as well -->
        <Teleport v-if="enlarged && stepGroups.length > 0" defer to="#breadcrumb-switch">
            <BDropdown size="sm"
                       :variant="selectedStep == null ? 'outline-secondary' : 'info'"
                       class="contact-step-switch ms-2"
                       toggle-class="py-0"
                       menu-class="contact-step-menu">
                <template #button-content>
                    {{ selectedStep == null ? "Select a point" : stepAreaLabel(selectedStep) }}
                    <span class="visually-hidden">, choose another point of the calculation</span>
                </template>
                <BDropdownGroup v-for="group in stepGroups"
                                :key="group.sourceName"
                                :header="group.subjectName">
                    <BDropdownItem v-for="step in group.steps"
                                   :key="step.index"
                                   :active="step === selectedStep"
                                   @click="selectStep(step)">
                        {{ stepAreaLabel(step) }}
                        <span class="contact-step-meta small ms-1">{{ stepLoadLabel(step, summaryQuantities.load) }}</span>
                        <span v-if="!step.converged" class="contact-step-meta small ms-1">· not converged</span>
                    </BDropdownItem>
                </BDropdownGroup>
                <BDropdownDivider/>
                <BDropdownText class="small text-body-secondary contact-step-note">
                    Each point of the plots is one calculation, with maps and distributions of its own.
                </BDropdownText>
            </BDropdown>
        </Teleport>
    </AnalysisCard>
    <DownloadModal ref="_downloadModal"></DownloadModal>
    <ContactMechanicsParametersModal v-if="_limitsToFunctionKwargs !== null && _functionKwargs !== null"
                                     v-model:kwargs="_functionKwargs"
                                     v-model:visible="_parametersVisible"
                                     :limits-to-function-kwargs="_limitsToFunctionKwargs"
                                     @updateKwargs="updateCard">
    </ContactMechanicsParametersModal>
</template>

<style scoped>
/* Secondary text, readable on the highlighted entry as well */
.contact-step-meta {
    color: inherit;
    opacity: 0.7;
}

.contact-step-note {
    max-width: 20rem;
    white-space: normal;
}
</style>
