<script setup lang="ts">
/**
 * A two-dimensional map (heights, pressure, ...) that can be dragged and
 * zoomed, with a scale bar and, optionally, a color bar above it. Drawn by zoomdata
 * from the map's `pyramid.ozx` (see `utils/pyramid`). Its toolbar shows the
 * position and value under the pointer and has the tools of the map. Clicking a
 * map of values shows its cross-sections through that point: the one along x
 * below the map and the one along y to its right, lined up with the map (see
 * `utils/mapPanels`), or both below the map where it is too narrow for that.
 *
 * A map of values can also be looked at as a surface, turned and tilted ("3D").
 * Dragging then turns it, and the cross-sections have position axes of their
 * own, since nothing of a tilted map is straight above or beside them.
 *
 * Where there is no such file, the slot `missing` is shown instead, for the
 * page to say what can be done about it. It gets `error`, why the file could
 * not be created, or null if that was not attempted.
 *
 * The map shows what it has at once and gets sharper as its data arrives.
 * While it waits for data for longer than a moment, a note in its corner
 * says so: what it shows is about to change.
 */

import {computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch} from "vue";
import {BAlert, BButton, BDropdown, BDropdownItemButton, BSpinner} from "bootstrap-vue-next";
import {
    CrossSections,
    DefaultController,
    type Pick,
    scaleBarLength,
    supportsWebGL2,
    type View,
    ZarrSource,
    ZoomEngine
} from "zoomdata";

import {useLasting} from "@/composables/lasting";
import {useToast} from "@/composables/toast";
import {useColormap} from "@/stores/maps";
import {fitColorbarTicks} from "@/utils/colorbar";
import {estimateLabelWidth} from "@/utils/label";
import {type ColormapName, colormapGradient, colormapPalette, colormapRange} from "@/utils/colormaps";
import {triggerBlobDownload, triggerBrowserDownload} from "@/utils/download";
import {buildFigure} from "@/utils/figure";
import {PANEL_BOTTOM, PANEL_SIDE, profilePanel} from "@/utils/mapPanels";
import {type ProfileFigure, profileFigure, sharedValueDomain} from "@/utils/mapProfile";
import {formatMapPosition, formatMapValue, mapUnit, quantityName} from "@/utils/mapReadout";
import {fetchPyramid} from "@/utils/pyramid";
import {serializeSvg, type SvgNode} from "@/utils/svg";
import {TapDetector} from "@/utils/tap";

import ColormapMenu from "@/components/ui/ColormapMenu.vue";
import HelpTooltip from "@/components/ui/HelpTooltip.vue";
import LoadingIndicator from "@/components/ui/LoadingIndicator.vue";
import {storeView, takeView} from "@/utils/keptView";
import PlotFigure from "@/components/ui/PlotFigure.vue";
import SvgTree from "@/components/ui/SvgTree";
import Toolbar from "@/components/ui/Toolbar.vue";

const props = withDefaults(defineProps<{
    // The folder the map is in; null if there is none
    folderUrl: string | null,
    // Path of the map within the folder, ending in "/"
    prefix?: string,
    // What the map shows, for screen readers
    label?: string,
    // The colormap, for a map whose colors have a fixed meaning; the user
    // chooses it if this is null
    fixedColormap?: ColormapName | null,
    // Whether the map shows values, which the color bar, the readout and the
    // cross-sections state
    colorbar?: boolean,
    // Offer the view as a PNG file of this name
    filename?: string | null,
    // Names the map among those of its kind of page, to keep its view across a
    // step to a neighbouring object, which loads another page
    // (`utils/keptView.ts`); null for a map that starts afresh on every page
    viewKey?: string | null
}>(), {
    prefix: "",
    label: "Zoomable map",
    fixedColormap: null,
    colorbar: false,
    filename: null,
    viewKey: null
});

const toast = useToast();

const _chosenColormap = useColormap();
const _colormap = computed(() => props.fixedColormap ?? _chosenColormap.value);
// The values at the two ends of the colormap
const _colorRange = computed(() => _dataRange.value == null ? null : colormapRange(_colormap.value, _dataRange.value));
const _colorbar = computed(() => _colorbarTitle.value == null || _colorRange.value == null ? null : {
    title: _colorbarTitle.value,
    // As many as fit: fewer on a narrow map or with long numbers
    ticks: fitColorbarTicks(_colorRange.value[0], _colorRange.value[1], _colorbarWidth.value,
        label => estimateLabelWidth([{text: label}], 12))
});
// The width of the strip of the color bar, to tell how many labels fit
const _colorbarScale = ref<HTMLElement | null>(null);
const _colorbarWidth = ref(384);
const colorbarObserver = new ResizeObserver(entries => {
    const width = entries[0].contentRect.width;
    if (width > 0) {
        _colorbarWidth.value = width;
    }
});
watch(_colorbarScale, element => {
    colorbarObserver.disconnect();
    if (element != null) {
        colorbarObserver.observe(element);
    }
});

/* Colors and the values they stand for; both apply at once, without loading anything */
function applyColormap() {
    if (engine == null) {
        return;
    }
    engine.setColorPalette(colormapPalette(_colormap.value));
    if (_colorRange.value != null) {
        engine.setColorRange(..._colorRange.value);
    }
}

type State = "loading" | "ready" | "missing" | "failed";

const _state = ref<State>("loading");
// Why the map is missing or could not be loaded
const _error = ref<string | null>(null);
// Parts of the map could not be loaded
const _incomplete = ref(false);
const _saving = ref(false);
// Data of the map on display is on its way: for the part in view at the
// level it is drawn at, or for the cross-sections
const _tilesLoading = ref(false);
// Another map is on its way to take the place of the one on display
const _replacing = ref(false);
/** How long, in ms, the map waits for data before it says so: most arrives sooner */
const BUSY_DELAY = 300;
// What the map shows is about to change
const _busy = useLasting(() => _state.value === "ready" && (_tilesLoading.value || _replacing.value), BUSY_DELAY);

const _canvas = ref<HTMLCanvasElement | null>(null);
// On top of the canvas, for the crosshair
const _overlay = ref<HTMLCanvasElement | null>(null);
// Counts the loads: each gets a canvas of its own, as the WebGL context of the
// one before is given up, and the results of an outdated one are dropped
const _generation = ref(0);
// The canvas is another one whenever the map before gave up its context
const _canvasKey = ref(0);

const _scaleBar = ref<{width: number, label: string} | null>(null);
// The values of the map, from the lowest to the highest
const _dataRange = shallowRef<[number, number] | null>(null);
// The title of the color bar, or null if there is none
const _colorbarTitle = ref<string | null>(null);

// What the map shows under the pointer
const _readout = ref<{x: string, y: string, value: string | null} | null>(null);
// The cross-sections through the crosshair, or null if there is none
const _profiles = shallowRef<{
    position: {x: string, y: string},
    value: string | null,
    // As plots of their own, for a narrow map and for the download
    x: ProfileFigure,
    y: ProfileFigure,
    // Lined up with the map
    panels: {x: SvgNode, y: SvgNode}
} | null>(null);
// Whether there is a crosshair: the map makes room for the panels at once,
// before the profiles are there
const _hasCrosshair = ref(false);

/** Narrower than this, the map keeps its width and the profiles go below it */
const MIN_ALIGNED_WIDTH = 480;
const _root = ref<HTMLElement | null>(null);
const _wide = ref(true);
const rootObserver = new ResizeObserver(entries => {
    // A map in a hidden tab has no width; it keeps the layout it had
    const width = entries[0].contentRect.width;
    if (width > 0) {
        _wide.value = width >= MIN_ALIGNED_WIDTH;
    }
});
watch(_root, element => {
    rootObserver.disconnect();
    if (element != null) {
        rootObserver.observe(element);
    }
});
const _aligned = computed(() => _hasCrosshair.value && _wide.value);
// What the toolbar shows: the selected point if there is one, and what is
// under the pointer only otherwise
const _shown = computed(() => {
    if (!_hasCrosshair.value) {
        return _readout.value;
    }
    return _profiles.value == null ? null : {..._profiles.value.position, value: _profiles.value.value};
});
// Whether the map shows as a surface, turned and tilted
const _surface = ref(false);
// The vertical exaggeration at which the surface has a height that shows, and
// how many times that the user asked for, in powers of two
const SURFACE_HEIGHT = 0.15;
const SURFACE_VIEW = {rotation: 30, tilt: 55};
const _naturalExaggeration = ref(1);
const _exaggerationStep = ref(0);
const _exaggeration = computed(() => _naturalExaggeration.value * 2 ** _exaggerationStep.value);
// What the height of the surface stands for: the quantity of the map, as
// the cross-sections name it
const _quantity = computed(() => quantityName(_colorbarTitle.value));
const _exaggerationLabel = computed(() => {
    const value = _exaggeration.value;
    return value >= 100 ? value.toFixed(0) : value.toPrecision(2).replace(/\.0+$|(\.\d*?)0+$/, "$1");
});

// Where the pointer is on the canvas, in CSS pixels
let pointer: {x: number, y: number} | null = null;

// Not reactive: these own WebGL resources and are driven imperatively
let engine: ZoomEngine | null = null;
let controller: DefaultController | null = null;
let crossSections: CrossSections | null = null;
const taps = new TapDetector();
let profilesFrame: number | null = null;

function dispose(releaseContext = true) {
    if (profilesFrame != null) {
        cancelAnimationFrame(profilesFrame);
        profilesFrame = null;
    }
    crossSections?.dispose();
    crossSections = null;
    controller?.dispose();
    controller = null;
    // Browsers allow few WebGL contexts on a page, and results show many maps.
    // A map that makes way for another on the same canvas leaves its context
    // to that one, and its picture on the canvas until the other is drawn.
    engine?.dispose({releaseContext});
    engine = null;
    _tilesLoading.value = false;
}

function updateScaleBar() {
    const pixelsPerMeter = engine?.config.pixelsPerMeter;
    _scaleBar.value = engine == null || pixelsPerMeter == null
        ? null
        : scaleBarLength(pixelsPerMeter.Width, engine.view.k);
}

/* Also needed when the map moves or gets sharper under a pointer at rest */
function updateReadout() {
    // Reads what is loaded, and never requests data
    const pick: Pick | null = engine == null || pointer == null ? null : engine.pick(pointer.x, pointer.y);
    if (engine == null || pick?.sample == null) {
        _readout.value = null;
        return;
    }
    const {size, pixelsPerMeter, unit} = engine.config.descriptor;
    _readout.value = {
        ...formatMapPosition(pick.x, pick.y, {size, pixelsPerMeter}),
        value: props.colorbar ? formatMapValue(pick.sample.value, unit) : null
    };
}

function updateProfiles() {
    const crosshair = crossSections?.crosshair;
    const horizontal = crossSections?.horizontalProfile();
    const vertical = crossSections?.verticalProfile();
    if (engine == null || crosshair == null || horizontal == null || vertical == null) {
        _profiles.value = null;
        return;
    }
    const {size, pixelsPerMeter, unit, colorbarTitle} = engine.config.descriptor;
    const scale = {size, pixelsPerMeter};
    const {unit: lengthUnit, pixels} = mapUnit(scale);
    // One value axis for both, so that they can be compared
    const valueDomain = sharedValueDomain([horizontal, vertical]);
    // The image positions at the edges of the canvas. Nothing of a turned or
    // tilted map is straight above or beside a panel: there each has the
    // axis of its own profile
    const rect = engine.visibleImageRect();
    const along = (profile: typeof horizontal, extent: number, from: number, to: number): [number, number] => {
        if (!engine!.isTilted) {
            return [from, to];
        }
        const n = profile.positions.length;
        return n === 0 ? [0, extent] : [profile.positions[0], Math.min(extent, profile.positions[n - 1] + profile.stride)];
    };
    // At the level in view, as in the profiles
    const sample = engine.sampleAt(crosshair.x, crosshair.y, engine.level);
    _profiles.value = {
        position: formatMapPosition(crosshair.x, crosshair.y, scale),
        value: sample == null ? null : formatMapValue(sample.value, unit),
        x: profileFigure(horizontal, "x", crosshair.x, scale, colorbarTitle, valueDomain),
        y: profileFigure(vertical, "y", crosshair.y, scale, colorbarTitle, valueDomain),
        panels: {
            x: profilePanel({
                axis: "x", length: engine.size.width, positionDomain: along(horizontal, size.Width, rect.x0, rect.x1),
                valueDomain,
                profile: horizontal, crosshair: crosshair.x, extent: size.Width,
                unit: lengthUnit, pixelsPerUnit: pixels.x, valueLabel: colorbarTitle
            }),
            y: profilePanel({
                axis: "y", length: engine.size.height, positionDomain: along(vertical, size.Height, rect.y0, rect.y1),
                valueDomain,
                profile: vertical, crosshair: crosshair.y, extent: size.Height,
                unit: lengthUnit, pixelsPerUnit: pixels.y, valueLabel: colorbarTitle
            })
        }
    };
}

/* Once per frame at most: the map moves, and its tiles arrive, in many steps */
function scheduleProfiles() {
    if (profilesFrame == null && (crossSections?.crosshair != null || _profiles.value != null)) {
        profilesFrame = requestAnimationFrame(() => {
            profilesFrame = null;
            updateProfiles();
        });
    }
}

/* Show the cross-sections through a point of the canvas, if the map is there */
function placeCrosshair(x: number, y: number) {
    const pick = engine?.pick(x, y);
    if (pick?.sample != null) {
        crossSections?.place(pick.x, pick.y);
    }
}

function clearCrosshair() {
    crossSections?.clear();
}

/* Save a cross-section as a plot of its own, a vector drawing */
function downloadProfile(axis: "x" | "y") {
    const figure = _profiles.value?.[axis];
    if (figure == null) {
        return;
    }
    const drawing = buildFigure({
        id: `profile-${axis}`, width: 600, height: 300, fontFamily: "Helvetica, Arial, sans-serif", ...figure
    });
    triggerBrowserDownload(`${props.filename ?? "map"}-profile-${axis}.svg`, serializeSvg(drawing.svg),
        "image/svg+xml;charset=utf-8");
}

function onPointerUp(event: PointerEvent) {
    if (taps.up(event)) {
        const {left, top} = (event.currentTarget as HTMLElement).getBoundingClientRect();
        placeCrosshair(event.clientX - left, event.clientY - top);
    }
}

function onKeyDown(event: KeyboardEvent) {
    if (engine == null || crossSections == null) {
        return;
    }
    if (event.key === "Enter") {
        placeCrosshair(engine.size.width / 2, engine.size.height / 2);
    } else if (event.key === "Escape") {
        clearCrosshair();
    }
}

function onPointerMove(event: PointerEvent) {
    taps.move(event);
    const {left, top} = (event.currentTarget as HTMLElement).getBoundingClientRect();
    pointer = {x: event.clientX - left, y: event.clientY - top};
    updateReadout();
}

function onPointerLeave() {
    pointer = null;
    updateReadout();
}

/* What a map shows, to show the same of the map that replaces it */
interface KeptView {
    size: {Width: number, Height: number},
    view: Required<View>,
    // Whether the whole map was in view
    fitted: boolean,
    crosshair: {x: number, y: number} | null
}

/* The same for a map on the page before, which also had its own 3D state */
interface StoredView extends KeptView {
    surface: boolean,
    exaggerationStep: number
}

function currentView(): KeptView | null {
    return engine == null ? null : {
        size: engine.config.imageSize,
        view: engine.view,
        fitted: sameView(engine.view, engine.fitView(engine.view)),
        crosshair: crossSections?.crosshair ?? null
    };
}

/* Leave the view for the map of the page that is stepped to */
function storeViewForNextPage() {
    if (props.viewKey == null) {
        return;
    }
    const view = _state.value === "ready" ? currentView() : null;
    storeView(props.viewKey, view == null ? null : {
        ...view,
        surface: _surface.value,
        exaggerationStep: _exaggerationStep.value
    } satisfies StoredView);
}

function isStoredView(value: any): value is StoredView {
    const isNumber = (x: unknown) => typeof x === "number" && Number.isFinite(x);
    return value != null && typeof value === "object"
        && isNumber(value.size?.Width) && isNumber(value.size?.Height)
        && ["k", "x", "y", "rotation", "tilt"].every(name => isNumber(value.view?.[name]))
        && typeof value.fitted === "boolean" && typeof value.surface === "boolean"
        && isNumber(value.exaggerationStep)
        && (value.crosshair == null || (isNumber(value.crosshair.x) && isNumber(value.crosshair.y)));
}

function sameView(a: Required<View>, b: Required<View>) {
    return a.k === b.k && a.x === b.x && a.y === b.y && a.rotation === b.rotation && a.tilt === b.tilt;
}

// The view of a map that made way for one that is still loading
let handover: KeptView | null = null;

/* Forget the map on display */
function reset(state: State) {
    dispose();
    handover = null;
    // A canvas that gave up its context cannot be used again
    _canvasKey.value++;
    _state.value = state;
    _incomplete.value = false;
    _scaleBar.value = null;
    _dataRange.value = null;
    _colorbarTitle.value = null;
    _surface.value = false;
    _exaggerationStep.value = 0;
    _readout.value = null;
    _profiles.value = null;
    _hasCrosshair.value = false;
}

/* Load the map. With `keep`, a map on display stays until the other one is
   there and hands it its view: the part in view, the direction it is looked
   at from and how high it is drawn in 3D, and the selected point. So stepping
   through maps of the same area, such as the steps of a contact calculation,
   keeps a feature in sight. */
async function load(keep = false) {
    const generation = _generation.value + 1;
    try {
        await loadMap(keep);
    } finally {
        // Unless a later load is under way, which says so itself
        if (generation === _generation.value) {
            _replacing.value = false;
        }
    }
}

async function loadMap(keep: boolean) {
    const generation = ++_generation.value;
    const isOutdated = () => generation !== _generation.value;
    // Also a map that is itself replaced before it is there
    const replaced = keep === true && (engine != null || handover != null) && _state.value === "ready";
    _error.value = null;
    _replacing.value = replaced;
    if (!replaced) {
        reset("loading");
    }
    try {
        const pyramid = await fetchPyramid(props.folderUrl, props.prefix);
        if (isOutdated()) {
            return;
        }
        if (pyramid.state === "missing") {
            reset("missing");
            takeover = null;
            _error.value = pyramid.error;
            return;
        }
        if (!supportsWebGL2()) {
            throw new Error("Your browser does not support WebGL 2, which drawing the map needs.");
        }
        await nextTick();
        if (isOutdated() || _canvas.value == null) {
            return;
        }
        if (replaced && engine != null) {
            handover = currentView();
            // The other map is drawn on the same canvas
            dispose(false);
        }
        const canvas = _canvas.value;
        const created = await ZoomEngine.create(canvas, {
            source: new ZarrSource(pyramid.source),
            // The map stays where it is when it makes room for the cross-sections
            resizeAnchor: "top-left",
            colorPalette: colormapPalette(_colormap.value)
        });
        if (isOutdated()) {
            // The map that replaces this one may be using the canvas already.
            // Not if the component is gone meanwhile, or has another canvas:
            // then nothing else gives up the context of this one.
            created.dispose({releaseContext: !replaced || _canvas.value !== canvas});
            return;
        }
        engine = created;
        // The engine starts with the colormap spanning the values
        _dataRange.value = engine.colorRange;
        // Another colormap may have been chosen while the map was loading
        applyColormap();
    } catch (error) {
        if (!isOutdated()) {
            reset("failed");
            takeover = null;
            _error.value = error instanceof Error ? error.message : String(error);
        }
        return;
    }

    let kept = replaced ? handover : null;
    handover = null;
    const fromPageBefore = !replaced && takeover != null;
    if (!replaced && takeover != null) {
        // The view of the map on the page before
        const stored = takeover;
        takeover = null;
        _surface.value = stored.surface;
        _exaggerationStep.value = Math.min(3, Math.max(-3, stored.exaggerationStep));
        kept = stored;
    }
    // A map of another size shows another area: it starts afresh
    if (kept != null && (kept.size.Width !== engine.config.imageSize.Width
        || kept.size.Height !== engine.config.imageSize.Height)) {
        kept = {...kept, fitted: true, crosshair: null, view: {...kept.view, ...(_surface.value ? SURFACE_VIEW : {})}};
    }
    if (kept != null) {
        if (_surface.value) {
            // As high on screen as the map before, whatever the range of its values
            _naturalExaggeration.value = engine.verticalExaggerationFor(SURFACE_HEIGHT);
        }
        applyExaggeration();
        engine.setView(kept.fitted ? engine.fitView(_surface.value ? kept.view : {}) : kept.view);
        _readout.value = null;
        _profiles.value = null;
    }
    createController();
    engine.on("view", () => {
        updateScaleBar();
        updateReadout();
    });
    engine.on("tiles", updateReadout);
    if (props.colorbar && _overlay.value != null) {
        crossSections = new CrossSections(engine, {
            overlayCanvas: _overlay.value,
            onChange: position => {
                _hasCrosshair.value = position != null;
            },
            // The view or the size of the map changed, or values arrived
            onProfilesChange: scheduleProfiles
        });
    }
    engine.on("error", () => {
        _incomplete.value = true;
    });
    engine.on("loading", loading => {
        _tilesLoading.value = loading;
    });
    _tilesLoading.value = engine.isLoading();
    if (kept?.crosshair != null && crossSections != null) {
        crossSections.place(kept.crosshair.x, kept.crosshair.y);
        if (fromPageBefore && kept.fitted && _canvas.value != null) {
            // The map was fitted to a canvas that now makes room for the
            // cross-sections, which a map replaced in place had done before
            refitOnceResized(_canvas.value, generation);
        }
    } else {
        _hasCrosshair.value = false;
    }
    _incomplete.value = false;
    updateScaleBar();

    const {colorbarRange, colorbarTitle} = engine.config.descriptor;
    if (props.colorbar && colorbarRange != null) {
        _colorbarTitle.value = colorbarTitle ?? "";
    }
    engine.scheduleRender();
    _state.value = "ready";
}

// The view of the map on the page before, for the first map shown here
let takeover: StoredView | null = null;

onMounted(() => {
    if (props.viewKey != null) {
        const stored = takeView(props.viewKey);
        takeover = isStoredView(stored) ? stored : null;
        // When the page goes, also into the back/forward cache
        window.addEventListener("pagehide", storeViewForNextPage);
    }
    load();
});
watch(() => [props.folderUrl, props.prefix], () => load(true));
watch(_colormap, applyColormap);

onBeforeUnmount(() => {
    window.removeEventListener("pagehide", storeViewForNextPage);
    _generation.value++;
    rootObserver.disconnect();
    colorbarObserver.disconnect();
    dispose();
});

function fit() {
    // The surface keeps the direction it is looked at from
    engine?.setView(engine.fitView(_surface.value ? engine.view : {}));
}

/* Fit the map again when its canvas has changed size, once, unless the view
   was changed meanwhile or the size stays as it is */
function refitOnceResized(canvas: HTMLCanvasElement, generation: number) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const zoom = engine?.view.k;
    let timeout = 0;
    const observer = new ResizeObserver(() => {
        if (canvas.clientWidth === width && canvas.clientHeight === height) {
            // The first report, of the size the map was fitted to
            return;
        }
        observer.disconnect();
        window.clearTimeout(timeout);
        // After the engine has taken the size of the canvas
        requestAnimationFrame(() => {
            if (generation === _generation.value && engine != null && engine.view.k === zoom) {
                fit();
            }
        });
    });
    observer.observe(canvas);
    timeout = window.setTimeout(() => observer.disconnect(), 2000);
}

/* Dragging moves the map, or turns and tilts it where it is looked at as a surface */
function createController() {
    controller?.dispose();
    controller = engine == null ? null : new DefaultController(engine, _surface.value
        ? {orbit: true, drag: "orbit"}
        // Tilting shows values as heights, which not all maps are
        : {orbit: false});
}

/* Light the surface as high as it is drawn, so that shading and shape agree */
function applyExaggeration() {
    if (engine == null) {
        return;
    }
    engine.setVerticalExaggeration(_exaggeration.value);
    // with enough light from all sides that the far slopes of a steep surface still show their colors
    engine.setRelief(_surface.value ? {exaggeration: _exaggeration.value, ambient: 0.5} : false);
}

function setSurface(surface: boolean) {
    if (engine == null || _surface.value === surface) {
        return;
    }
    if (surface) {
        // Asked for here, not when the map opens: only this mode needs it, and
        // by now the map knows the unit of its heights also where only its
        // tiles state it
        _naturalExaggeration.value = engine.verticalExaggerationFor(SURFACE_HEIGHT);
    }
    _surface.value = surface;
    createController();
    applyExaggeration();
    engine.setView(engine.fitView(surface ? SURFACE_VIEW : {}));
}
watch(_exaggeration, applyExaggeration);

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
        // The crosshair is on a canvas of its own, in CSS pixels
        if (_hasCrosshair.value && _overlay.value != null) {
            picture.getContext("2d")?.drawImage(_overlay.value, 0, 0, picture.width, picture.height);
        }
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

const _canvasLabel = computed(() => `${props.label}. `
    + (_surface.value
        ? "Shown as a surface. Drag to turn and tilt it; drag with Shift or the right mouse button, or use the "
            + "arrow keys, to move it; scroll or press + and - to "
        : "Drag or use the arrow keys to move, scroll or press + and - to ")
    + (props.colorbar
        ? "zoom. Click, or press Enter for the center, to show cross-sections; press Escape to remove them."
        : "zoom."));

const _help = computed(() => (_surface.value
    ? "Drag the surface to turn and tilt it, drag with Shift or the right button to move it, and scroll to zoom. "
        + `Its height is the ${_quantity.value.toLowerCase()}, drawn larger than to scale by the factor shown. `
    : "Drag the map to move it and scroll to zoom. ")
    + (props.colorbar ? "Click a point to show the cross-sections through it. " : "")
    + (props.colorbar && props.fixedColormap == null
        ? "With the colors blue–white–red, white is zero where the values lie on both sides of it. " : "")
    + "The position is measured from the top left corner. Zoomed out, a point of the map is the average of the "
    + "values it covers.");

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
        <BButton variant="outline-secondary" size="sm" @click="load()">
            Try again
        </BButton>
    </BAlert>
    <Toolbar v-if="_hasMap">
        <template #start>
            <HelpTooltip :text="_help" label="About this map"/>
            <span class="zoomable-map-readout small text-body-secondary">
                <template v-if="_shown != null">
                    <i v-if="_hasCrosshair" class="fa-solid fa-crosshairs align-self-center"
                       title="The selected point" aria-label="The selected point"></i>
                    <span>x {{ _shown.x }}</span>
                    <span>y {{ _shown.y }}</span>
                    <span v-if="_shown.value != null" class="text-body fw-semibold">{{ _shown.value }}</span>
                </template>
                <template v-else-if="!_hasCrosshair">
                    {{ colorbar ? "Point at the map to read values" : "Point at the map to read positions" }}
                </template>
            </span>
            <!-- Beside the point it removes -->
            <BButton v-if="_hasCrosshair"
                     variant="outline-secondary"
                     size="sm"
                     title="Remove the cross-sections"
                     aria-label="Remove the cross-sections"
                     @click="clearCrosshair">
                <i class="fa-solid fa-xmark" aria-hidden="true"></i>
            </BButton>
        </template>
        <label v-if="_surface" class="zoomable-map-exaggeration small text-body-secondary"
               :title="`How many times higher than to scale the surface is drawn; its height is the ${_quantity.toLowerCase()}`">
            <span>{{ _quantity }} ×{{ _exaggerationLabel }}</span>
            <input v-model.number="_exaggerationStep" type="range" class="form-range" min="-3" max="3" step="0.25"
                   aria-label="Vertical exaggeration" :aria-valuetext="`${_exaggerationLabel} times`">
        </label>
        <BButton v-if="colorbar"
                 variant="outline-secondary"
                 size="sm"
                 :pressed="_surface"
                 :title="_surface ? 'Back to the map seen from above' : 'Look at the map as a surface, in 3D'"
                 :disabled="_state !== 'ready'"
                 @click="setSurface(!_surface)">
            <i class="fa-solid fa-cube" aria-hidden="true"></i> 3D
        </BButton>
        <ColormapMenu v-if="fixedColormap == null" v-model="_chosenColormap" :disabled="_state !== 'ready'"/>
        <BButton variant="outline-secondary"
                 size="sm"
                 title="Show the whole map"
                 aria-label="Show the whole map"
                 :disabled="_state !== 'ready'"
                 @click="fit">
            <i class="fa-solid fa-arrows-to-circle" aria-hidden="true"></i>
        </BButton>
        <!-- A map of values can have cross-sections, which are saved here too -->
        <BDropdown v-if="filename != null && colorbar"
                   size="sm" variant="outline-secondary" end
                   title="Download" aria-label="Download"
                   :disabled="_state !== 'ready' || _saving">
            <template #button-content>
                <i class="fa-solid fa-download" aria-hidden="true"></i>
                <span class="visually-hidden">Download</span>
            </template>
            <BDropdownItemButton @click="download">Map as shown (PNG)</BDropdownItemButton>
            <BDropdownItemButton :disabled="_profiles == null" @click="downloadProfile('x')">
                Profile along x (SVG)
            </BDropdownItemButton>
            <BDropdownItemButton :disabled="_profiles == null" @click="downloadProfile('y')">
                Profile along y (SVG)
            </BDropdownItemButton>
        </BDropdown>
        <BButton v-else-if="filename != null"
                 variant="outline-secondary"
                 size="sm"
                 title="Download the view as PNG"
                 aria-label="Download the view as PNG"
                 :disabled="_state !== 'ready' || _saving"
                 @click="download">
            <i class="fa-solid fa-download" aria-hidden="true"></i>
        </BButton>
    </Toolbar>
    <div v-if="_hasMap" ref="_root" class="zoomable-map" :class="{'zoomable-map-aligned': _aligned}"
         :style="_aligned ? {gridTemplateColumns: `minmax(0, 1fr) ${PANEL_SIDE}px`} : null">
        <div v-if="_colorbar != null" class="zoomable-map-colorbar">
            <span class="zoomable-map-colorbar-title">{{ _colorbar.title }}</span>
            <div ref="_colorbarScale" class="zoomable-map-colorbar-scale">
                <div class="zoomable-map-colorbar-strip"
                     :style="{background: colormapGradient(_colormap, 'to right')}"></div>
                <span v-for="tick in _colorbar.ticks" class="zoomable-map-colorbar-tick"
                      :style="{left: `${100 - tick.relpos}%`}">{{ tick.label }}</span>
            </div>
        </div>
        <div class="zoomable-map-view">
            <canvas :key="_canvasKey" ref="_canvas" class="zoomable-map-canvas"
                    :aria-label="_canvasLabel"
                    :aria-busy="_busy"
                    @keydown="onKeyDown"
                    @pointercancel="event => taps.cancel(event)"
                    @pointerdown="event => taps.down(event)"
                    @pointerup="onPointerUp"
                    @pointermove="onPointerMove"
                    @pointerleave="onPointerLeave"></canvas>
            <canvas v-if="colorbar" :key="`overlay-${_canvasKey}`" ref="_overlay" class="zoomable-map-overlay"
                    aria-hidden="true"></canvas>
            <LoadingIndicator v-if="_state === 'loading'" class="zoomable-map-loading"/>
            <!-- Not announced: it comes and goes as the map is moved. The canvas is marked busy instead -->
            <div v-if="_busy" class="zoomable-map-busy" aria-hidden="true">
                <BSpinner small/>
                Loading…
            </div>
            <div v-if="_scaleBar != null" class="zoomable-map-scalebar">
                {{ _scaleBar.label }}
                <div :style="{width: `${_scaleBar.width}px`}"></div>
            </div>
        </div>
        <template v-if="_aligned && _profiles != null">
            <div class="zoomable-map-panel-y">
                <SvgTree :node="_profiles.panels.y"/>
            </div>
            <div class="zoomable-map-panel-x" :style="{height: `${PANEL_BOTTOM}px`}">
                <SvgTree :node="_profiles.panels.x"/>
            </div>
        </template>
    </div>
    <div v-if="_profiles != null && !_aligned" class="mt-3">
        <div class="zoomable-map-profiles">
            <div v-for="axis in (['x', 'y'] as const)" :key="axis">
                <PlotFigure v-bind="_profiles[axis]"
                            :filename="`${filename ?? 'map'}-profile-${axis}`"
                            :font-size="13"
                            :tools="false"/>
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
</template>
