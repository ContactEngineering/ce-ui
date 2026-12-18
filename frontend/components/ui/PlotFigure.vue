<script setup lang="ts">
/*
 * A single interactive plot, drawn as SVG.
 *
 * The drawing itself is done by `buildFigure` (utils/figure.ts); this component
 * sizes the figure, keeps the part of the data that is shown (pan, wheel zoom,
 * box zoom, reset), finds what is under the pointer for the tooltip and for
 * selecting points, and exports the figure as SVG or PNG. Because the exported
 * SVG is built by the same function as the one on screen, the file is a vector
 * drawing of exactly what is shown.
 */

import {computed, onBeforeUnmount, onMounted, type PropType, ref, watch} from "vue";

import {slugifyFilename, triggerBlobDownload, triggerBrowserDownload} from "@/utils/download";
import {
    barAt,
    buildFigure,
    type Domain,
    type FigureAxis,
    type FigureBar,
    type FigureLegend,
    type FigureSeries,
    nearestPoint,
    panDomain,
    type PointHit,
    type SecondaryAxis,
    subDomain,
    zoomDomain
} from "@/utils/figure";
import {formatCoordinate} from "@/utils/formatting";
import {serializeSvg} from "@/utils/svg";

import SvgTree from "@/components/ui/SvgTree";

const props = defineProps({
    xAxis: {type: Object as PropType<FigureAxis>, default: () => ({})},
    yAxis: {type: Object as PropType<FigureAxis>, default: () => ({})},
    secondaryXAxis: {type: Object as PropType<SecondaryAxis | null>, default: null},
    series: {type: Array as PropType<FigureSeries[]>, default: () => []},
    bars: {type: Array as PropType<FigureBar[]>, default: () => []},
    legend: {type: Object as PropType<FigureLegend | null>, default: null},
    grid: {type: Boolean, default: true},
    frame: {type: Boolean, default: true},
    fontSize: {type: Number, default: 16},
    // Width in pixels; the figure fills its container if this is null
    width: {type: Number as PropType<number | null>, default: null},
    // Height in pixels; follows from the width and `aspectRatio` if this is null
    height: {type: Number as PropType<number | null>, default: null},
    aspectRatio: {type: Number, default: 2},
    // Size written into an exported file, with units, e.g. {width: "85mm", height: "53mm"}
    physicalSize: {type: Object as PropType<{ width: string, height: string } | null>, default: null},
    // Whether the view can be panned and zoomed, and the toolbar is shown
    tools: {type: Boolean, default: true},
    // Whether clicking a point or bar emits `tap`
    selectable: {type: Boolean, default: false},
    // Points to mark as selected
    selected: {type: Array as PropType<{ seriesIndex: number, pointIndex: number }[]>, default: () => []},
    // Base name of the downloaded files
    filename: {type: String, default: "plot"},
});

const emit = defineEmits<{
    // A point of a series, or a bar, was clicked
    tap: [hit: { seriesIndex?: number, pointIndex?: number, barIndex?: number }]
}>();

/** Fonts of an exported file: ones every system has, which is also what journals ask for. */
const EXPORT_FONT_FAMILY = "Helvetica, Arial, sans-serif";
/** How close the pointer has to be to a point to hover or select it, in pixels. */
const HIT_DISTANCE = 12;
/** Pixels per SVG pixel of an exported PNG. */
const PNG_SCALE = 3;

let nextId = 0;
const id = `plot-figure-${nextId++}`;

const _container = ref<HTMLElement | null>(null);
const _containerWidth = ref(0);
// The part of the data shown, or null to show all of it
const _xDomain = ref<Domain | null>(null);
const _yDomain = ref<Domain | null>(null);
const _dragMode = ref<"pan" | "box">("pan");
const _wheelZoom = ref(false);
const _hover = ref<PointHit | null>(null);
const _hoverBar = ref<number | null>(null);
const _pointer = ref<{ x: number, y: number } | null>(null);
const _box = ref<{ x0: number, y0: number, x1: number, y1: number } | null>(null);

let resizeObserver: ResizeObserver | null = null;

onMounted(() => {
    _containerWidth.value = _container.value?.clientWidth ?? 0;
    resizeObserver = new ResizeObserver(entries => {
        // A figure in a hidden tab has no width; it keeps the size it had
        const width = entries[0].contentRect.width;
        if (width > 0) {
            _containerWidth.value = width;
        }
    });
    resizeObserver.observe(_container.value);
});

onBeforeUnmount(() => {
    resizeObserver?.disconnect();
});

// A view of one kind of axis means nothing on the other
watch(() => [props.xAxis?.type, props.yAxis?.type], resetView);

const size = computed(() => {
    const width = props.width ?? _containerWidth.value;
    return {width, height: props.height ?? width / props.aspectRatio};
});

function spec(overrides = {}) {
    return {
        id,
        ...size.value,
        xAxis: {...props.xAxis, domain: _xDomain.value ?? props.xAxis?.domain},
        yAxis: {...props.yAxis, domain: _yDomain.value ?? props.yAxis?.domain},
        secondaryXAxis: props.secondaryXAxis,
        series: props.series,
        bars: props.bars,
        legend: props.legend,
        grid: props.grid,
        frame: props.frame,
        fontSize: props.fontSize,
        ...overrides
    };
}

const figure = computed(() => size.value.width > 0 ? buildFigure(spec()) : null);

/* Position of a pointer event in pixels of the SVG */
function position(event: PointerEvent | WheelEvent | MouseEvent) {
    const bounds = _container.value.getBoundingClientRect();
    return {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
}

function insidePlotArea({x, y}: { x: number, y: number }): boolean {
    const area = figure.value?.plotArea;
    return area != null && x >= area.left && x <= area.left + area.width
        && y >= area.top && y <= area.top + area.height;
}

/* Fractions of the plot area, from the lower left corner, of a position */
function fractions({x, y}: { x: number, y: number }) {
    const area = figure.value.plotArea;
    return {
        x: (x - area.left) / area.width,
        y: 1 - (y - area.top) / area.height
    };
}

function resetView() {
    _xDomain.value = null;
    _yDomain.value = null;
}

const isZoomed = computed(() => _xDomain.value != null || _yDomain.value != null);

// State of a drag in progress
let drag: {
    pointerId: number,
    start: { x: number, y: number },
    xDomain: Domain,
    yDomain: Domain,
    moved: boolean
} | null = null;

function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || figure.value == null) {
        return;
    }
    const start = position(event);
    if (!insidePlotArea(start)) {
        return;
    }
    drag = {
        pointerId: event.pointerId,
        start,
        xDomain: figure.value.xDomain,
        yDomain: figure.value.yDomain,
        moved: false
    };
    if (props.tools) {
        _container.value.setPointerCapture(event.pointerId);
    }
}

function onPointerMove(event: PointerEvent) {
    const current = position(event);
    if (drag == null) {
        updateHover(current);
        return;
    }
    const dx = current.x - drag.start.x;
    const dy = current.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) {
        return;  // still a click
    }
    drag.moved = true;
    if (!props.tools) {
        return;
    }
    clearHover();
    const area = figure.value.plotArea;
    // Holding shift draws a zoom box without switching the tool
    if (_dragMode.value === "box" || event.shiftKey) {
        const clampX = (x: number) => Math.min(area.left + area.width, Math.max(area.left, x));
        const clampY = (y: number) => Math.min(area.top + area.height, Math.max(area.top, y));
        _box.value = {x0: drag.start.x, y0: drag.start.y, x1: clampX(current.x), y1: clampY(current.y)};
    } else {
        _xDomain.value = panDomain(drag.xDomain, figure.value.xType, -dx / area.width);
        _yDomain.value = panDomain(drag.yDomain, figure.value.yType, dy / area.height);
    }
}

function onPointerUp(event: PointerEvent) {
    if (drag == null) {
        return;
    }
    const finished = drag;
    drag = null;
    if (_container.value.hasPointerCapture(finished.pointerId)) {
        _container.value.releasePointerCapture(finished.pointerId);
    }
    if (_box.value != null) {
        const box = _box.value;
        _box.value = null;
        if (Math.abs(box.x1 - box.x0) > 5 && Math.abs(box.y1 - box.y0) > 5) {
            const from = fractions({x: box.x0, y: box.y0});
            const to = fractions({x: box.x1, y: box.y1});
            _xDomain.value = subDomain(finished.xDomain, figure.value.xType, from.x, to.x);
            _yDomain.value = subDomain(finished.yDomain, figure.value.yType, from.y, to.y);
        }
        return;
    }
    if (!finished.moved && props.selectable) {
        const current = position(event);
        const hit = nearestPoint(figure.value, props.series, current.x, current.y, HIT_DISTANCE);
        if (hit != null) {
            emit("tap", {seriesIndex: hit.seriesIndex, pointIndex: hit.pointIndex});
            return;
        }
        const barIndex = barAt(figure.value, props.bars, current.x, current.y);
        if (barIndex != null) {
            emit("tap", {barIndex});
        }
    }
}

function onPointerCancel() {
    drag = null;
    _box.value = null;
}

function onWheel(event: WheelEvent) {
    if (!props.tools || !_wheelZoom.value || figure.value == null) {
        return;
    }
    const current = position(event);
    if (!insidePlotArea(current)) {
        return;
    }
    event.preventDefault();
    // Lines, rather than pixels, are what some mice and Firefox report
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    const factor = Math.exp(Math.max(-200, Math.min(200, delta)) * 0.002);
    const anchor = fractions(current);
    _xDomain.value = zoomDomain(figure.value.xDomain, figure.value.xType, factor, anchor.x);
    _yDomain.value = zoomDomain(figure.value.yDomain, figure.value.yType, factor, anchor.y);
}

function onDoubleClick() {
    if (props.tools) {
        resetView();
    }
}

function updateHover(current: { x: number, y: number }) {
    if (figure.value == null || !insidePlotArea(current)) {
        clearHover();
        return;
    }
    _pointer.value = current;
    _hover.value = nearestPoint(figure.value, props.series, current.x, current.y, HIT_DISTANCE);
    _hoverBar.value = _hover.value == null ? barAt(figure.value, props.bars, current.x, current.y) : null;
}

function clearHover() {
    _pointer.value = null;
    _hover.value = null;
    _hoverBar.value = null;
}

/* What the tooltip slot gets to describe the hovered point or bar */
const hovered = computed(() => {
    if (_hover.value != null) {
        const series = props.series[_hover.value.seriesIndex];
        if (series == null) {
            return null;
        }
        return {
            seriesIndex: _hover.value.seriesIndex,
            pointIndex: _hover.value.pointIndex,
            barIndex: null,
            x: series.x[_hover.value.pointIndex],
            y: series.y[_hover.value.pointIndex]
        };
    }
    if (_hoverBar.value != null) {
        return {seriesIndex: null, pointIndex: null, barIndex: _hoverBar.value, x: null, y: null};
    }
    return null;
});

/* The tooltip sits next to the point (or the pointer, for a bar), on the side
   that has room for it */
const tooltipStyle = computed(() => {
    const anchor = _hover.value ?? _pointer.value;
    if (hovered.value == null || anchor == null) {
        return null;
    }
    const onRight = anchor.x < size.value.width / 2;
    return {
        top: `${anchor.y}px`,
        left: onRight ? `${anchor.x + 14}px` : null,
        right: onRight ? null : `${size.value.width - anchor.x + 14}px`,
    };
});

/* Rings around the selected points, in pixels of the SVG */
const selectionMarks = computed(() => {
    if (figure.value == null) {
        return [];
    }
    const marks = [];
    for (const {seriesIndex, pointIndex} of props.selected) {
        const series = props.series[seriesIndex];
        if (series == null || series.visible === false) {
            continue;
        }
        const x = figure.value.xScale(series.x[pointIndex] as number);
        const y = figure.value.yScale(series.y[pointIndex] as number);
        if (isFinite(x) && isFinite(y) && insidePlotArea({x, y})) {
            marks.push({x, y, r: (series.markerSize ?? 10) / 2 + 2, color: series.color});
        }
    }
    return marks;
});

const cursor = computed(() => {
    if (props.selectable && (_hover.value != null || _hoverBar.value != null)) {
        return "pointer";
    }
    if (!props.tools || _pointer.value == null) {
        return null;
    }
    return _dragMode.value === "box" ? "crosshair" : "grab";
});

/* The figure as the contents of an SVG file. It shows what is on screen — the
   current view, the visible series — but neither the hover nor the selection
   marks, which are part of the user interface and not of the plot. */
function toSvg(): string {
    return serializeSvg(buildFigure(spec({
        // A figure that was never laid out, e.g. in a tab not opened yet
        ...(size.value.width > 0 ? {} : {width: 600, height: props.height ?? 600 / props.aspectRatio}),
        fontFamily: EXPORT_FONT_FAMILY,
        physicalSize: props.physicalSize
    })).svg);
}

async function toPng(): Promise<Blob> {
    const url = URL.createObjectURL(new Blob([toSvg()], {type: "image/svg+xml"}));
    try {
        const image = new Image();
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error("The plot could not be rendered as an image."));
            image.src = url;
        });
        const width = size.value.width > 0 ? size.value.width : 600;
        const height = size.value.width > 0 ? size.value.height : (props.height ?? 600 / props.aspectRatio);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width * PNG_SCALE);
        canvas.height = Math.round(height * PNG_SCALE);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        return await new Promise((resolve, reject) => canvas.toBlob(
            blob => blob == null ? reject(new Error("The plot could not be encoded as PNG.")) : resolve(blob),
            "image/png"));
    } finally {
        URL.revokeObjectURL(url);
    }
}

/* Save the figure to a file. SVG is the vector format meant for publications;
   PNG is a bitmap of the same drawing for where a vector file is unwelcome. */
async function download(format: "svg" | "png" = "svg") {
    const basename = slugifyFilename(props.filename);
    if (format === "png") {
        triggerBlobDownload(`${basename}.png`, await toPng());
    } else {
        triggerBrowserDownload(`${basename}.svg`, toSvg(), "image/svg+xml;charset=utf-8");
    }
}

defineExpose({download, resetView, toSvg});
</script>

<template>
    <div class="plot-figure">
        <div v-if="tools" class="d-flex justify-content-end mb-1">
            <div class="btn-group btn-group-sm" role="toolbar" aria-label="Plot tools">
                <button type="button" class="btn"
                        :class="_dragMode === 'pan' ? 'btn-secondary' : 'btn-outline-secondary'"
                        :aria-pressed="_dragMode === 'pan'"
                        title="Drag to pan (hold shift to draw a zoom box)"
                        @click="_dragMode = 'pan'">
                    <i class="fa-solid fa-up-down-left-right"></i>
                </button>
                <button type="button" class="btn"
                        :class="_dragMode === 'box' ? 'btn-secondary' : 'btn-outline-secondary'"
                        :aria-pressed="_dragMode === 'box'"
                        title="Drag to zoom into a box"
                        @click="_dragMode = 'box'">
                    <i class="fa-solid fa-expand"></i>
                </button>
                <button type="button" class="btn"
                        :class="_wheelZoom ? 'btn-secondary' : 'btn-outline-secondary'"
                        :aria-pressed="_wheelZoom"
                        title="Zoom with the mouse wheel"
                        @click="_wheelZoom = !_wheelZoom">
                    <i class="fa-solid fa-magnifying-glass-plus"></i>
                </button>
                <button type="button" class="btn btn-outline-secondary"
                        :disabled="!isZoomed"
                        title="Reset the view (double click)"
                        @click="resetView">
                    <i class="fa-solid fa-rotate-left"></i>
                </button>
                <button type="button" class="btn btn-outline-secondary"
                        title="Download as SVG"
                        @click="download('svg')">
                    <i class="fa-solid fa-download"></i>
                </button>
            </div>
        </div>
        <div ref="_container"
             class="plot-figure-canvas"
             :style="{width: width == null ? null : `${width}px`, height: `${size.height}px`, cursor}"
             @pointerdown="onPointerDown"
             @pointermove="onPointerMove"
             @pointerup="onPointerUp"
             @pointercancel="onPointerCancel"
             @pointerleave="clearHover"
             @wheel="onWheel"
             @dblclick="onDoubleClick">
            <SvgTree v-if="figure != null" :node="figure.svg"/>
            <!-- What belongs to the user interface rather than to the plot, and is therefore not exported -->
            <svg v-if="figure != null" class="plot-figure-overlay" :width="size.width" :height="size.height">
                <circle v-for="(mark, index) in selectionMarks" :key="`selected-${index}`"
                        :cx="mark.x" :cy="mark.y" :r="mark.r"
                        fill="none" stroke="#000000" stroke-width="2.5"/>
                <circle v-if="_hover != null"
                        :cx="_hover.x" :cy="_hover.y"
                        :r="(series[_hover.seriesIndex]?.markerSize ?? 10) / 2 + 3"
                        fill="none" stroke="#212529" stroke-width="1.5"/>
                <rect v-if="_box != null"
                      :x="Math.min(_box.x0, _box.x1)" :y="Math.min(_box.y0, _box.y1)"
                      :width="Math.abs(_box.x1 - _box.x0)" :height="Math.abs(_box.y1 - _box.y0)"
                      fill="#212529" fill-opacity="0.08" stroke="#212529" stroke-dasharray="4 3"/>
            </svg>
            <div v-if="tooltipStyle != null" class="plot-figure-tooltip" :style="tooltipStyle">
                <slot name="tooltip" v-bind="hovered">
                    <template v-if="hovered.pointIndex != null">
                        ({{ formatCoordinate(hovered.x) }}, {{ formatCoordinate(hovered.y) }})
                    </template>
                </slot>
            </div>
        </div>
    </div>
</template>

<style scoped>
.plot-figure-canvas {
    position: relative;
    max-width: 100%;
    user-select: none;
}

.plot-figure-canvas :deep(svg) {
    display: block;
}

.plot-figure-overlay {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
}

.plot-figure-tooltip {
    position: absolute;
    z-index: 10;
    transform: translateY(-50%);
    max-width: 20rem;
    padding: 0.25rem 0.5rem;
    border: 1px solid var(--bs-border-color);
    border-radius: var(--bs-border-radius-sm);
    background: var(--bs-body-bg);
    box-shadow: var(--bs-box-shadow-sm);
    font-size: 0.8rem;
    line-height: 1.35;
    pointer-events: none;
}
</style>
