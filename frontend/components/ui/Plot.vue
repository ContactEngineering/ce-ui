<script setup>
/*
 * Plots data series fetched from URLs and adds elements for controlling the appearance of the plot.
 * - Data sources: Each data source describes one series (where to fetch it, its subject, its styling). The same data
 *   sources can be shown in several plots, each of which picks the columns it shows; several plots appear as tabs.
 * - Categories: Each data source can be assigned multiple *categories*. Each category receives a button that opens a
 *   dialog for showing/hiding all data sources belonging to a specific value of this category.
 *
 * The plots themselves are drawn by `PlotFigure`.
 */

import {computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch} from "vue";

import {
    BBadge,
    BButton,
    BTab,
    BTabs
} from "bootstrap-vue-next";

import {wavelengthAxis} from "@/utils/axes";
import {slugifyFilename} from "@/utils/download";
import {formatCoordinate} from "@/utils/formatting";
import {
    assignElementColors,
    assignElementDashes,
    applySeriesDashes,
    buildCategoryElements,
    GREYS,
    legendLabel,
    PLASMA,
    plotColumns,
    seriesDash
} from "@/utils/plot";

import PlotFigure from "@/components/ui/PlotFigure.vue";
import PlotOptions from "@/components/ui/PlotOptions.vue";
import PlotSelectionModal from "@/components/ui/PlotSelectionModal.vue";
import PlotTools from "@/components/ui/PlotTools.vue";

// Bookkeeping of pending ajax requests for displaying spinners
const nbPendingAjaxRequests = defineModel('nbPendingAjaxRequests', {required: false, default: 0});

// Emitted when a data point is selected, with
// {sourceName, index, dataSource, columns}: the name of the data source the point belongs to, the index of the point
// in it, the data source itself and the columns of the plot the point was picked in (see `plotColumns`)
//
// 'loaded' is emitted with (url, data) when the data of a data source has arrived, for parents that list what is
// plotted.
const emit = defineEmits(['selected', 'loaded']);

// The selected point, as {sourceName, index}; a parent may set it to mark a point picked elsewhere
const _selection = defineModel('selection', {required: false, default: null});

// Index of the plot on display, of several
const _activePlot = defineModel('activePlot', {required: false, default: 0});

const props = defineProps({
    categories: {
        type: Array, default() {
            return [];
        }
    },
    plots: {
        type: Array, default() {
            return [{
                title: "default",
                xData: null,
                yData: null,
                auxiliaryDataColumns: null,
                alphaData: null,
                xAxisType: "linear",
                yAxisType: "linear",
                xAxisLabel: "x",
                yAxisLabel: "y"
            }]
        }
    },
    dataSources: {
        type: Array, default() {
            return [];
        }
    },
    showSymbols: {type: Boolean, default: true},
    aspectRatio: {type: Number, default: 2},
    selectable: {type: Boolean, default: false},
    optionsWidgets: {
        type: Array, default: function () {
            return ["layout", "legend", "lineWidth", "symbolSize", "opacity"];
        }
    },
    functionTitle: {type: String, default: "plot"},
    // Whether several plots get tabs to switch between them. Without, the parent switches with `activePlot`.
    showTabs: {type: Boolean, default: true}
});

/* Sizes of the print layouts. A figure for print is laid out at its final size, so that the fonts in the file are the
   size they will have on paper: 8pt, at the width of one column of a two-column page or of a full page. */
const PX_PER_MM = 96 / 25.4;
const PRINT_FONT_SIZE = 8 * 96 / 72;
const LAYOUTS = {
    'web': {width: null, height: null, physicalSize: null, fontSize: 16, symbolSize: 10},
    'print-single': {
        width: 170 * PX_PER_MM, height: 85 * PX_PER_MM, physicalSize: {width: "170mm", height: "85mm"},
        fontSize: PRINT_FONT_SIZE, symbolSize: 5
    },
    'print-double': {
        width: 85 * PX_PER_MM, height: 53 * PX_PER_MM, physicalSize: {width: "85mm", height: "53mm"},
        fontSize: PRINT_FONT_SIZE, symbolSize: 5
    },
};

// GUI logic
const _layout = ref("web");
const _legendLocation = ref("off");
const _symbolSize = ref(10);
const _opacity = ref(0.4);
const _lineWidth = ref(1);
const showOptions = ref(false);
// The plot tools are shared by all plots of this component and sit with its other controls
const _dragMode = ref("pan");
const _wheelZoom = ref(false);
const _selectionModalCategory = ref(null);  // Index of the category whose elements are being chosen in the modal


// Component lifecycle tracking for teardown safety
let isMounted = false;

// The parent may pass null while it is still loading the card
const _plots = computed(() => props.plots ?? []);
const _dataSources = computed(() => props.dataSources ?? []);
const _categories = computed(() => props.categories ?? []);

const _figures = ref([]);  // The PlotFigure components, one per plot
const _categoryElements = ref([]);  // Sorted categories with selectable elements
const _sourceVisible = ref([]);  // Which data sources are shown
const _data = shallowRef(new Map());  // Data fetched for the data sources, by URL

let _pendingUrls = new Set();
let _refreshScheduled = false;

onMounted(() => {
    isMounted = true;
    if (_dataSources.value.length > 0) {
        updateCategoryElements();
        fetchData();
    }
});

onBeforeUnmount(() => {
    isMounted = false;
});

watch(_layout, (layout) => {
    _symbolSize.value = LAYOUTS[layout].symbolSize;
});

watch(() => props.dataSources, (newVal, oldVal) => {
    newVal = newVal ?? [];
    let hasChanged = !oldVal || newVal.length !== oldVal.length;
    if (!hasChanged) {
        for (const [index, val] of newVal.entries()) {
            // A series that comes with the data sources can be replaced under
            // an unchanged URL, or have none, so its payload counts as well
            hasChanged = hasChanged || (val.url !== oldVal[index].url) || (val.data !== oldVal[index].data);
        }
    }
    if (hasChanged && isMounted) {
        updateCategoryElements();
        fetchData();
    }
});

/* Fetch the data of the data sources that we do not have yet. Every data source is fetched once, however many plots
   show it. A data source that came with its data (the series card sends the series it has a copy of in its
   database) needs no request. */
function fetchData() {
    // Forget what is no longer shown, or no longer needs fetching
    const urls = new Set(_dataSources.value
        .filter(dataSource => dataSource.data == null)
        .map(dataSource => dataSource.url));
    for (const url of _data.value.keys()) {
        if (!urls.has(url)) {
            _data.value.delete(url);
        }
    }

    for (const url of urls) {
        if (url == null || _data.value.has(url) || _pendingUrls.has(url)) {
            continue;
        }
        _pendingUrls.add(url);
        nbPendingAjaxRequests.value++;
        // A bare `fetch`, not axios: our axios adds the CSRF header to every request, which on a cross-origin URL —
        // the series live in the object store — costs a preflight request per series and hands the token to a
        // third party.
        fetch(url)
            .then(response => {
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}`);
                }
                return response.json();
            })
            .then(data => {
                if (isMounted) {
                    _data.value.set(url, data);
                    emit("loaded", url, data);
                    scheduleRefresh();
                }
            })
            .catch(error => {
                console.error(`Could not fetch plot data from ${url}:`, error);
            })
            .finally(() => {
                _pendingUrls.delete(url);
                if (isMounted && nbPendingAjaxRequests.value > 0) {
                    nbPendingAjaxRequests.value--;
                }
            });
    }
    scheduleRefresh();
}

/* Responses arrive in bursts when a card has hundreds of series; redraw once per frame rather than once per
   response. */
function scheduleRefresh() {
    if (_refreshScheduled) {
        return;
    }
    _refreshScheduled = true;
    requestAnimationFrame(() => {
        _refreshScheduled = false;
        if (isMounted) {
            triggerRef(_data);
        }
    });
}

function updateCategoryElements() {
    const elementsPerCategory = buildCategoryElements(_categories.value, _dataSources.value);

    if (elementsPerCategory.length > 0) {
        // Surfaces are shown in black/grey, Plasma is used for topographies
        assignElementColors(elementsPerCategory[0], GREYS, PLASMA);
        if (elementsPerCategory[1] != null) {
            assignElementDashes(elementsPerCategory[1]);
            applySeriesDashes(elementsPerCategory[1], _categories.value[1], _dataSources.value);
        }
    }

    _sourceVisible.value = _dataSources.value.map(dataSource => dataSource.visible == null || dataSource.visible);
    _categoryElements.value = _categories.value.map((category, categoryIndex) => ({
        key: category.key,
        title: category.title,
        elements: elementsPerCategory[categoryIndex].map(element => ({...element, selected: element.visible}))
    }));
}

/* Show or hide the data sources of an element of a category. A data source is shown if its elements of all categories
   are selected. */
function setElementSelected(categoryIndex, element, selected) {
    element.selected = selected;
    const elementIndex = _categoryElements.value[categoryIndex].elements.indexOf(element);
    const categoryKey = _categories.value[categoryIndex].key + 'Index';
    for (const [dataSourceIndex, dataSource] of _dataSources.value.entries()) {
        if (dataSource[categoryKey] === elementIndex) {
            let visible = selected;
            for (const [i, category] of _categories.value.entries()) {
                if (i !== categoryIndex) {
                    visible &&= _categoryElements.value[i].elements[dataSource[category.key + 'Index']].selected;
                }
            }
            _sourceVisible.value[dataSourceIndex] = visible;
        }
    }
}

/* Show or hide several elements of a category at once */
function setElementsSelected(categoryIndex, elements, selected) {
    for (const element of elements) {
        setElementSelected(categoryIndex, element, selected);
    }
}

function nbSelected(category) {
    return category.elements.filter(element => element.selected).length;
}

/* The columns each plot shows of each data source; null for a data source whose data has not arrived yet */
const _columns = computed(() => {
    const data = _data.value;
    return _plots.value.map(plot => _dataSources.value.map(dataSource => {
        const fetched = dataSource.data ?? data.get(dataSource.url);
        return fetched == null ? null : plotColumns(plot, dataSource, fetched);
    }));
});

/* What `PlotFigure` needs to draw each plot */
const _figureProps = computed(() => {
    const layout = LAYOUTS[_layout.value];
    const firstCategory = _categories.value[0];
    const secondCategory = _categories.value[1];
    const firstElements = _categoryElements.value[0]?.elements;
    const secondElements = _categoryElements.value[1]?.elements;

    return _plots.value.map((plot, plotIndex) => {
        const xAxisType = plot.xAxisType == null ? "linear" : plot.xAxisType;
        const yAxisType = plot.yAxisType == null ? "linear" : plot.yAxisType;

        const series = _dataSources.value.map((dataSource, dataSourceIndex) => {
            const columns = _columns.value[plotIndex][dataSourceIndex];
            const firstElement = firstCategory == null ? null : firstElements?.[dataSource[firstCategory.key + 'Index']];
            const secondElement = secondCategory == null
                ? null : secondElements?.[dataSource[secondCategory.key + 'Index']];
            // A data source can opt out of point markers even while the plot as a
            // whole shows them, e.g. a reference curve plotted as a line only.
            const hasSymbols = props.showSymbols && dataSource.showSymbols !== false;
            return {
                x: columns?.x ?? [],
                y: columns?.y ?? [],
                // A data source can pin its own color, bypassing the palette
                // otherwise assigned from its position among the plot's subjects.
                color: dataSource.color ?? firstElement?.color ?? 'black',
                lineWidth: Number(_lineWidth.value) * (dataSource.width ?? 1),
                dash: seriesDash(dataSource, secondElement ?? null),
                alpha: dataSource.isTopographyAnalysis ? Number(_opacity.value) : (dataSource.alpha ?? 1),
                pointAlpha: columns?.alpha,
                marker: hasSymbols ? (dataSource.hasParent ? "cross" : "circle") : null,
                markerSize: Number(_symbolSize.value),
                visible: _sourceVisible.value[dataSourceIndex] !== false,
                legendLabel: legendLabel(dataSource, _categories.value)
            };
        });

        /* A wavevector axis gets a second axis above it showing the size scale
           2π/q, which is what a reader without a background in spectral analysis
           can interpret. */
        const wavelength = wavelengthAxis(plot.xAxisLabel, xAxisType);

        const selected = [];
        if (_selection.value != null) {
            const seriesIndex = _dataSources.value.findIndex(
                dataSource => dataSource.sourceName === _selection.value.sourceName);
            if (seriesIndex >= 0) {
                selected.push({seriesIndex, pointIndex: _selection.value.index});
            }
        }

        /* File name derives from function name. If there is more than one plot, the plot title is appended so that
           the files of the individual plots can be told apart. */
        const filename = _plots.value.length > 1 && plot.title != null
            ? `${slugifyFilename(props.functionTitle)}-${slugifyFilename(plot.title)}`
            : slugifyFilename(props.functionTitle);

        return {
            xAxis: {label: plot.xAxisLabel == null ? "x" : plot.xAxisLabel, type: xAxisType},
            yAxis: {label: plot.yAxisLabel == null ? "y" : plot.yAxisLabel, type: yAxisType},
            secondaryXAxis: wavelength == null ? null : {
                label: wavelength.label,
                fromPrimary: q => 2 * Math.PI / q,
                toPrimary: wavelength => 2 * Math.PI / wavelength
            },
            series,
            legend: _legendLocation.value === "off" ? null : {location: _legendLocation.value},
            width: layout.width,
            height: layout.height,
            physicalSize: layout.physicalSize,
            fontSize: layout.fontSize,
            aspectRatio: props.aspectRatio,
            selectable: props.selectable,
            selected,
            filename
        };
    });
});

/* Save the plot(s) to a file each, as SVG (the default) or PNG. Exposed so parent components can offer a download
   entry in their own menus. */
/* The plot on display, which is what the plot tools act on */
const _tabbed = computed(() => _plots.value.length > 1 && props.showTabs);

const _activeFigure = computed(() => _figures.value[_plots.value.length > 1 ? _activePlot.value : 0]);

async function download(format = "svg") {
    for (const figure of _figures.value) {
        await figure?.download(format);
    }
}

defineExpose({
    download
});

/* A point was clicked. The selection is by data source and index, so it is marked in all plots that show the data
   source. */
function onTap(plotIndex, hit) {
    if (hit.seriesIndex == null) {
        return;
    }
    const dataSource = _dataSources.value[hit.seriesIndex];
    _selection.value = {sourceName: dataSource.sourceName, index: hit.pointIndex};
    emit("selected", {
        sourceName: dataSource.sourceName,
        index: hit.pointIndex,
        dataSource,
        columns: _columns.value[plotIndex][hit.seriesIndex]
    });
}

</script>

<template>
    <div class="plot-wrapper">
        <component :is="_tabbed ? BTabs : 'div'" :class="{'mb-2': _tabbed}"
                   v-bind="_tabbed ? {index: _activePlot, 'onUpdate:index': value => _activePlot = value} : {}">
            <!-- Without tabs of its own, the plot on display is the one the parent names -->
            <component :is="_tabbed ? BTab : 'div'"
                       v-for="(figure, index) in _figureProps"
                       v-show="_tabbed || _plots.length === 1 || index === _activePlot"
                       :key="index"
                       v-bind="_tabbed ? {title: _plots[index].title, active: index === 0} : {}">
                <PlotFigure :ref="el => _figures[index] = el"
                            v-bind="figure"
                            v-model:drag-mode="_dragMode"
                            v-model:wheel-zoom="_wheelZoom"
                            :toolbar="false"
                            @tap="hit => onTap(index, hit)">
                    <template #tooltip="hovered">
                        <template v-if="hovered.seriesIndex != null">
                            <div v-if="_dataSources[hovered.seriesIndex]?.subjectName != null" class="fw-semibold">
                                {{ _dataSources[hovered.seriesIndex].subjectName }}
                            </div>
                            <div v-if="_dataSources[hovered.seriesIndex]?.seriesName != null">
                                {{ _dataSources[hovered.seriesIndex].seriesName }}
                            </div>
                            <div class="text-secondary">
                                ({{ formatCoordinate(hovered.x) }}, {{ formatCoordinate(hovered.y) }})
                                · point {{ hovered.pointIndex }}
                            </div>
                        </template>
                    </template>
                </PlotFigure>
            </component>
        </component>

        <!-- One toolbar for everything that controls the plot: what is shown on the left, how on the right -->
        <div class="plot-controls mt-2 pt-2 border-top">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                <!-- One button per category; it tells how much of the category is shown and opens the dialog for
                     choosing -->
                <BButton v-for="(category, categoryIndex) in _categoryElements" :key="category.key"
                         size="sm" variant="outline-secondary"
                         :title="`Choose which ${category.title.toLowerCase()} to show`"
                         @click="_selectionModalCategory = categoryIndex">
                    <i class="fa-solid fa-list-check me-1"></i>
                    {{ category.title }}
                    <BBadge class="ms-1" :variant="nbSelected(category) === 0 ? 'warning' : 'secondary'">
                        {{ nbSelected(category) }} / {{ category.elements.length }}
                    </BBadge>
                </BButton>

                <div class="d-flex align-items-center gap-2 ms-auto">
                    <PlotTools v-model:drag-mode="_dragMode"
                               v-model:wheel-zoom="_wheelZoom"
                               :zoomed="_activeFigure?.isZoomed ?? false"
                               @reset="_activeFigure?.resetView()"
                               @download="format => _activeFigure?.download(format)"/>
                    <!-- Plot options toggle button -->
                    <BButton variant="outline-secondary" size="sm" :pressed="showOptions"
                             @click="showOptions = !showOptions">
                        <i class="fa-solid fa-sliders me-1"></i>
                        Plot options
                    </BButton>
                </div>
            </div>

            <!-- Expandable Plot Options Panel -->
            <div v-if="showOptions" class="bg-light p-3 rounded border mb-2 shadow-sm transition-all">
                <PlotOptions v-model:layout="_layout"
                             v-model:legend-location="_legendLocation"
                             v-model:line-width="_lineWidth"
                             v-model:symbol-size="_symbolSize"
                             v-model:opacity="_opacity"
                             :options-widgets="optionsWidgets">
                </PlotOptions>
            </div>
        </div>

        <PlotSelectionModal v-if="_selectionModalCategory != null"
                            :visible="true"
                            :title="_categoryElements[_selectionModalCategory]?.title"
                            :elements="_categoryElements[_selectionModalCategory]?.elements ?? []"
                            @update:visible="value => { if (!value) _selectionModalCategory = null; }"
                            @select="(elements, selected) => setElementsSelected(_selectionModalCategory, elements, selected)">
        </PlotSelectionModal>
    </div>
</template>
