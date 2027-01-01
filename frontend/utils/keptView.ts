/* Keeping what a page shows across a step to a neighbouring object.

   The arrows in the breadcrumbs go from a measurement to the next one of its
   dataset. That loads another page, so the map on it would start afresh: fitted,
   seen from above, nothing selected. Instead the map that is left stores its
   view when the page goes, and the map that opens takes it over, once, if the
   step was made with the arrows (`keepViewsFor`). Following any other link,
   or coming back later, opens the map as usual.

   The request names the page that is stepped to, and every page takes what was
   left for it when it opens (`openPage`), whether it has a map or not. So a
   step to a page without a map leaves nothing behind for a page opened later.

   A click on an arrow is only the intent to step (`intendStep`): the page can
   stay, if leaving it is cancelled where there are unsaved changes. The
   request is written when the page goes, and only if it goes by that click:
   the first attempt to leave after it. A page that is left later, by typing an
   address or following a link, asks for nothing.

   Kept in the session storage of the tab, so two tabs do not mix their views. */

const VIEWS = "kept-views";
const REQUEST = "kept-views-for";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Views = {[key: string]: unknown};

function sessionStore(): Store | null {
    try {
        return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
        // Storage can be forbidden to the page
        return null;
    }
}

function readViews(store: Store): Views {
    const stored = store.getItem(VIEWS);
    const views = stored == null ? null : JSON.parse(stored);
    return views != null && typeof views === "object" && !Array.isArray(views) ? views : {};
}

// What the page before left for this one, until it is taken
let handedOver: Views = {};

/**
 * Whether a click on a link opens it in this tab: the plain click, not one
 * that opens another tab or window, or downloads.
 */
export function opensHere(event: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">) {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/* The step an arrow was clicked for, until the page goes or stays */
export class StepIntent {
    private path: string | null = null;
    private attempts = 0;

    /** An arrow to the page at `path` was clicked. */
    intend(path: string) {
        this.path = path;
        this.attempts = 0;
    }

    /** The page is about to be left (`beforeunload`), which can be cancelled. */
    leaving() {
        // The first attempt after the click is the step; a later one means
        // that it was cancelled and the page is left some other way
        if (this.path != null && ++this.attempts > 1) {
            this.path = null;
        }
    }

    /** The page goes (`pagehide`): ask the page stepped to, if any. */
    left(store: Store | null = sessionStore()) {
        if (this.path != null) {
            keepViewsFor(this.path, store);
        }
        this.clear();
    }

    /** Forget the step, as when the page is shown again from the cache. */
    clear() {
        this.path = null;
        this.attempts = 0;
    }
}

let intent: StepIntent | null = null;

/**
 * An arrow to the page at `path` (of the address, as `location.pathname`) was
 * clicked: if the page goes by it, that page takes over the views this one
 * stores.
 */
export function intendStep(path: string) {
    if (intent == null) {
        const created = intent = new StepIntent();
        window.addEventListener("beforeunload", () => created.leaving());
        window.addEventListener("pagehide", () => created.left());
        window.addEventListener("pageshow", () => created.clear());
    }
    intent.intend(path);
}

/**
 * Ask the page at `path` to take over the views this page stores when it
 * goes.
 */
export function keepViewsFor(path: string, store: Store | null = sessionStore()) {
    try {
        store?.setItem(REQUEST, path);
    } catch {
        // Then the next page opens as usual
    }
}

/** Store the view of the thing called `key` on this kind of page. */
export function storeView(key: string, view: unknown, store: Store | null = sessionStore()) {
    try {
        if (store == null) {
            return;
        }
        const views = readViews(store);
        if (view == null) {
            delete views[key];
        } else {
            views[key] = view;
        }
        store.setItem(VIEWS, JSON.stringify(views));
    } catch {
        // Full or forbidden: the view is not kept
    }
}

/**
 * Take what the page before left, once, when the page at `path` opens: its
 * views if it asked this page to keep them, nothing otherwise. Either way the
 * storage is cleared, so nothing is taken over by a page opened later.
 */
export function openPage(path: string, store: Store | null = sessionStore()) {
    handedOver = {};
    try {
        if (store == null) {
            return;
        }
        const requested = store.getItem(REQUEST);
        store.removeItem(REQUEST);
        if (requested === path) {
            handedOver = readViews(store);
        }
        store.removeItem(VIEWS);
    } catch {
        handedOver = {};
    }
}

/**
 * Discard what was left in storage, as when a page is shown again from the
 * back/forward cache: it does not open, so `openPage` does not run, and what
 * the page it comes back from stored is for nobody.
 */
export function discardViews(store: Store | null = sessionStore()) {
    try {
        store?.removeItem(REQUEST);
        store?.removeItem(VIEWS);
    } catch {
        // Nothing to discard then
    }
}

/**
 * The view to take over for `key`, or null, of those `openPage` found. Once:
 * a second thing of that name on the page starts afresh, and so does the first
 * if it is shown again.
 */
export function takeView<T = unknown>(key: string): T | null {
    const view = handedOver[key];
    delete handedOver[key];
    return view == null ? null : view as T;
}
