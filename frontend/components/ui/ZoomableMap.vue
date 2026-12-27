<script setup lang="ts">
/**
 * A two-dimensional map (heights, pressure, ...) that can be dragged and
 * zoomed, with a scale bar and, optionally, a color bar. Drawn by zoomdata
 * from the map's `pyramid.ozx` (see `utils/pyramid`).
 *
 * Where there is no such file, the slot `missing` is shown instead, for the
 * page to say what can be done about it. It gets `error`, why the file could
 * not be created, or null if that was not attempted.
 */

import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch} from "vue";
import {BAlert, BButton} from "bootstrap-vue-next";
import {DefaultController, Palettes, scaleBarLength, supportsWebGL2, ZarrSource, ZoomEngine} from "zoomdata";

import {useToast} from "@/composables/toast";
import {computeColorbarTicks} from "@/utils/colorbar";
import {triggerBlobDownload} from "@/utils/download";
import {fetchPyramid} from "@/utils/pyramid";

import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";

const props = withDefaults(defineProps<{
    // The folder the map is in; null if there is none
    folderUrl: string | null,
    // Path of the map within the folder, ending in "/"
    prefix?: string,
    // What the map shows, for screen readers
    label?: string,
    colormap?: "viridis" | "magma",
    colorbar?: boolean,
    // Offer the view as a PNG file of this name
    filename?: string | null
}>(), {
    prefix: "",
    label: "Zoomable map",
    colormap: "viridis",
    colorbar: false,
    filename: null
});

const toast = useToast();

type State = "loading" | "ready" | "missing" | "failed";

const _state = ref<State>("loading");
// Why the map is missing or could not be loaded
const _error = ref<string | null>(null);
// Parts of the map could not be loaded
const _incomplete = ref(false);
const _saving = ref(false);

const _canvas = ref<HTMLCanvasElement | null>(null);
// Counts the loads: each gets a canvas of its own, as the WebGL context of the
// one before is given up, and the results of an outdated one are dropped
const _generation = ref(0);

const _scaleBar = ref<{width: number, label: string} | null>(null);
const _colorbar = shallowRef<{title: string, ticks: ReturnType<typeof computeColorbarTicks>} | null>(null);

// Not reactive: these own WebGL resources and are driven imperatively
let engine: ZoomEngine | null = null;
let controller: DefaultController | null = null;

function dispose() {
    controller?.dispose();
    controller = null;
    // Browsers allow few WebGL contexts on a page, and results show many maps
    engine?.dispose({releaseContext: true});
    engine = null;
}

function updateScaleBar() {
    const pixelsPerMeter = engine?.config.pixelsPerMeter;
    _scaleBar.value = engine == null || pixelsPerMeter == null
        ? null
        : scaleBarLength(pixelsPerMeter.Width, engine.view.k);
}

async function load() {
    dispose();
    const generation = ++_generation.value;
    const isOutdated = () => generation !== _generation.value;
    _state.value = "loading";
    _error.value = null;
    _incomplete.value = false;
    _scaleBar.value = null;
    _colorbar.value = null;
    try {
        const pyramid = await fetchPyramid(props.folderUrl, props.prefix);
        if (isOutdated()) {
            return;
        }
        if (pyramid.state === "missing") {
            _error.value = pyramid.error;
            _state.value = "missing";
            return;
        }
        if (!supportsWebGL2()) {
            throw new Error("Your browser does not support WebGL 2, which drawing the map needs.");
        }
        await nextTick();
        if (isOutdated() || _canvas.value == null) {
            return;
        }
        const created = await ZoomEngine.create(_canvas.value, {
            source: new ZarrSource(pyramid.source),
            colorPalette: Palettes[props.colormap](256)
        });
        if (isOutdated()) {
            created.dispose({releaseContext: true});
            return;
        }
        engine = created;
    } catch (error) {
        if (!isOutdated()) {
            _error.value = error instanceof Error ? error.message : String(error);
            _state.value = "failed";
        }
        return;
    }

    // Tilting shows values as heights, which not all maps are
    controller = new DefaultController(engine, {orbit: false});
    engine.on("view", updateScaleBar);
    engine.on("error", () => {
        _incomplete.value = true;
    });
    updateScaleBar();

    const {colorbarRange, colorbarTitle} = engine.config.descriptor;
    if (props.colorbar && colorbarRange != null) {
        _colorbar.value = {
            title: colorbarTitle ?? "",
            ticks: computeColorbarTicks(colorbarRange.Minimum, colorbarRange.Maximum)
        };
    }
    engine.scheduleRender();
    _state.value = "ready";
}

onMounted(load);
watch(() => [props.folderUrl, props.prefix], load);

onBeforeUnmount(() => {
    _generation.value++;
    dispose();
});

function fit() {
    engine?.setView(engine.fitView());
}

function retryFailed() {
    _incomplete.value = false;
    engine?.retryFailed();
}

/* Draw the scale bar into a picture of the map, where the page shows it */
function drawScaleBar(picture: HTMLCanvasElement, pixelRatio: number) {
    const context = picture.getContext("2d");
    if (context == null || _scaleBar.value == null) {
        return;
    }
    const {width, label} = _scaleBar.value;
    const [margin, padding, fontSize] = [10, 6, 14];
    context.scale(pixelRatio, pixelRatio);
    context.font = `${fontSize}px "IBM Plex Sans", sans-serif`;
    const boxWidth = Math.max(width, context.measureText(label).width) + 2 * padding;
    const boxHeight = fontSize + 3 * padding;
    const top = picture.height / pixelRatio - margin - boxHeight;
    context.fillStyle = "rgba(255, 255, 255, 0.7)";
    context.fillRect(margin, top, boxWidth, boxHeight);
    context.fillStyle = "black";
    context.textAlign = "center";
    context.textBaseline = "top";
    context.fillText(label, margin + boxWidth / 2, top + padding);
    context.fillRect(margin + (boxWidth - width) / 2, top + boxHeight - padding - 1, width, 2);
}

async function download() {
    if (engine == null || _saving.value) {
        return;
    }
    _saving.value = true;
    try {
        const pixelRatio = engine.devicePixelRatio;
        const picture = await engine.capture();
        drawScaleBar(picture, pixelRatio);
        const blob = await new Promise<Blob | null>(resolve => picture.toBlob(resolve));
        if (blob == null) {
            throw new Error("The browser could not create the image.");
        }
        triggerBlobDownload(`${props.filename}.png`, blob);
    } catch (error) {
        toast.create({
            title: "Could not save the map",
            body: error instanceof Error ? error.message : String(error),
            variant: "danger"
        })?.show();
    } finally {
        _saving.value = false;
    }
}

const _hasMap = computed(() => _state.value === "loading" || _state.value === "ready");

</script>

<template>
    <slot v-if="_state === 'missing'" name="missing" :error="_error">
        <p class="text-body-secondary">There is no zoomable map.</p>
    </slot>
    <BAlert v-else-if="_state === 'failed'" :model-value="true" variant="danger">
        <p class="mb-2">
            <i class="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>Could not load the map: {{ _error }}
        </p>
        <BButton variant="outline-secondary" size="sm" @click="load">
            Try again
        </BButton>
    </BAlert>
    <div v-if="_hasMap" class="zoomable-map">
        <div class="zoomable-map-view">
            <canvas :key="_generation" ref="_canvas" class="zoomable-map-canvas"
                    :aria-label="`${label}. Drag or use the arrow keys to move, scroll or press + and - to zoom.`"></canvas>
            <LoadingIndicator v-if="_state === 'loading'" class="zoomable-map-loading"/>
            <BButton v-if="_state === 'ready'"
                     class="zoomable-map-fit"
                     variant="light"
                     size="sm"
                     title="Show the whole map"
                     aria-label="Show the whole map"
                     @click="fit">
                <i class="fa-solid fa-expand" aria-hidden="true"></i>
            </BButton>
            <div v-if="_scaleBar != null" class="zoomable-map-scalebar">
                {{ _scaleBar.label }}
                <div :style="{width: `${_scaleBar.width}px`}"></div>
            </div>
        </div>
        <div v-if="_colorbar != null" class="zoomable-map-colorbar">
            <div class="zoomable-map-colorbar-title">
                {{ _colorbar.title }}
            </div>
            <div :class="`zoomable-map-colorbar-column background-${colormap}`">
                <div v-for="tick in _colorbar.ticks" class="zoomable-map-colorbar-tick"
                     :style="{top: `${tick.relpos}%`}"></div>
            </div>
            <div class="zoomable-map-colorbar-column">
                <div v-for="tick in _colorbar.ticks" class="zoomable-map-colorbar-text"
                     :style="{top: `${tick.relpos}%`}">
                    {{ tick.label }}
                </div>
            </div>
        </div>
    </div>
    <BAlert v-if="_state === 'ready' && _incomplete" :model-value="true" variant="warning" class="mt-2">
        <p class="mb-2">
            <i class="fa-solid fa-triangle-exclamation me-2" aria-hidden="true"></i>Parts of the map could not be
            loaded and are shown at a lower resolution.
        </p>
        <BButton variant="outline-secondary" size="sm" @click="retryFailed">
            Try again
        </BButton>
    </BAlert>
    <div v-if="_state === 'ready' && filename != null" class="d-flex justify-content-end mt-2">
        <BButton variant="outline-secondary" size="sm" :disabled="_saving" @click="download">
            <i class="fa-solid fa-download me-1" aria-hidden="true"></i>Download PNG
        </BButton>
    </div>
</template>
