<script setup lang="ts">

import axios from "axios";
import throttle from "lodash/throttle";
import { computed, inject, onBeforeUnmount, onMounted, ref } from "vue";

import {BDropdownDivider, BDropdownItem, BDropdownText, BTab, BTabs} from "bootstrap-vue-next";
import {useToast} from "@/composables/toast";

import { useActiveTab } from "@/stores/tabs";

import { subjectsToBase64 } from "@/utils/api";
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
// Which result of the selected step is shown; survives a page reload and
// picking another point in the contact-mechanics plot
const activeTab = useActiveTab("contact-mechanics-card");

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

function onSelected(selection) {
    const path = selection.columns.auxiliary.dataPath[selection.index];
    const analysisId = parseInt(selection.sourceName.split("-")[1]);
    const folder = _analysesById[analysisId]?.folder;
    if (folder == null) {
        // The result was replaced since the plot was drawn
        return;
    }
    _isLoading.value = true;
    axios.get(folder).then(response => {
        _isLoading.value = false;
        if (_analysesById[analysisId]?.folder !== folder) {
            // The analysis was run again while the folder was read
            return;
        }
        _selection.value = {
            analysisId: analysisId,
            dataPath: path,
            folder: folder,
            folderInventory: response.data
        };
    }).catch(error => {
        _isLoading.value = false;
        toast.create({
            title: "Error analysis results",
            body: error.message,
            variant: "danger"
        })?.show();
    });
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

const distributionDataSources = computed(() => {
    const fn = `${_selection.value.dataPath}/json/distributions.json`;
    return [{
        url: _selection.value.folderInventory[fn].file
    }];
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
   calculation step. */
const PASSTHROUGH_COLUMNS = [
    { key: "converged", title: "Converged" },
    { key: "data_paths", title: "Directory of the detailed results" }
];

function summaryColumns() {
    return [...Object.values(summaryQuantities.value), ...PASSTHROUGH_COLUMNS].map(({key, title}) => ({key, title}));
}

/* The columns of one result.json, converted to the displayed units */
function summaryData(data) {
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
                  :showLoadingSpinner="_nbPendingAjaxRequests > 0"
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
        <div class="row">
            <div :class="{ 'col-6': enlarged, 'col-12': !enlarged }">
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
                    :categories="contactMechanicsCategories"
                    :data-sources="_dataSources"
                    function-title="Contact mechanics"
                    :options-widgets="['layout', 'legend', 'lineWidth', 'symbolSize']"
                    :plots="contactMechanicsPlots"
                    :selectable="enlarged"
                    @selected="onSelected">
                </Plot>
            </div>

            <!-- Right with simulation details and actions -->
            <div v-if="enlarged" class="col-6">
                <!-- What the empty panel is for -->
                <p v-if="_selection == null && !_isLoading" id="geometry" class="text-body-secondary">
                    Select a point in the graphs on the left for more details.
                </p>
                <LoadingIndicator v-if="_isLoading"/>
                <BTabs v-if="_selection != null && !_isLoading" v-model="activeTab">
                    <!-- The maps are lazy: each is read from storage, and takes a WebGL
                         context, only once its tab is opened -->
                    <BTab id="contact-geometry" title="Contact geometry" lazy>
                        <ZoomableMap fixed-colormap="magma"
                                     :folder-url="_selection.folder"
                                     :prefix="`${_selection.dataPath}/dzi/contacting-points/`"
                                     filename="contacting-points"
                                     label="Contact geometry">
                            <template #missing>
                                <MissingContactMap :anonymous="_isAnonymous"
                                                   :renewing="_isRenewing"
                                                   @renew="renewSelected"/>
                            </template>
                        </ZoomableMap>
                    </BTab>
                    <BTab id="contact-pressure" title="Contact pressure" lazy>
                        <ZoomableMap :colorbar="true"
                                     :folder-url="_selection.folder"
                                     :prefix="`${_selection.dataPath}/dzi/pressure/`"
                                     filename="pressure"
                                     label="Contact pressure">
                            <template #missing>
                                <MissingContactMap :anonymous="_isAnonymous"
                                                   :renewing="_isRenewing"
                                                   @renew="renewSelected"/>
                            </template>
                        </ZoomableMap>
                    </BTab>
                    <BTab id="contact-displacement" title="Displacement" lazy>
                        <ZoomableMap :colorbar="true"
                                     :folder-url="_selection.folder"
                                     :prefix="`${_selection.dataPath}/dzi/displacement/`"
                                     filename="displacement"
                                     label="Displacement">
                            <template #missing>
                                <MissingContactMap :anonymous="_isAnonymous"
                                                   :renewing="_isRenewing"
                                                   @renew="renewSelected"/>
                            </template>
                        </ZoomableMap>
                    </BTab>
                    <BTab id="contact-gap" title="Gap" lazy>
                        <ZoomableMap :colorbar="true"
                                     :folder-url="_selection.folder"
                                     :prefix="`${_selection.dataPath}/dzi/gap/`"
                                     filename="gap"
                                     label="Gap">
                            <template #missing>
                                <MissingContactMap :anonymous="_isAnonymous"
                                                   :renewing="_isRenewing"
                                                   @renew="renewSelected"/>
                            </template>
                        </ZoomableMap>
                    </BTab>
                    <BTab id="contact-pressure-distribution" title="Pressure distribution">
                        <Plot v-if="_selection != null"
                              :key="unitMode"
                              :data-sources="distributionDataSources"
                              :options-widgets='["layout", "lineWidth", "symbolSize"]'
                              :plots="pressureDistributionPlot">
                        </Plot>
                    </BTab>
                    <BTab id="contact-gap-distribution" title="Gap distribution">
                        <Plot v-if="_selection != null"
                              :data-sources="distributionDataSources"
                              :options-widgets='["layout", "lineWidth", "symbolSize"]'
                              :plots="gapDistributionPlot">
                        </Plot>
                    </BTab>
                    <BTab id="contact-cluster-area-distribution" title="Cluster area distribution">
                        <Plot v-if="_selection != null"
                              :data-sources="distributionDataSources"
                              :options-widgets='["layout", "lineWidth", "symbolSize"]'
                              :plots="clusterAreaDistributionPlot">
                        </Plot>
                    </BTab>
                </BTabs>
            </div>
        </div>
    </AnalysisCard>
    <DownloadModal ref="_downloadModal"></DownloadModal>
    <ContactMechanicsParametersModal v-if="_limitsToFunctionKwargs !== null && _functionKwargs !== null"
                                     v-model:kwargs="_functionKwargs"
                                     v-model:visible="_parametersVisible"
                                     :limits-to-function-kwargs="_limitsToFunctionKwargs"
                                     @updateKwargs="updateCard">
    </ContactMechanicsParametersModal>
</template>
