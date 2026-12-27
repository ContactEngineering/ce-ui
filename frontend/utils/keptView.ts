/* Keeping what a page shows across a step to a neighbouring object.

   The arrows in the breadcrumbs go from a measurement to the next one of its
   dataset. That loads another page, so the map on it would start afresh: fitted,
   seen from above, nothing selected. Instead the map that is left stores its
   view when the page goes, and the map that opens takes it over, once, if the
   step was made with the arrows (`keepViewsOnce`). Following any other link,
   or coming back later, opens the map as usual.

   Kept in the session storage of the tab, so two tabs do not mix their views. */

const PREFIX = "kept-view:";
const REQUEST = "kept-view-requested";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function sessionStore(): Store | null {
    try {
        return typeof sessionStorage === "undefined" ? null : sessionStorage;
    } catch {
        // Storage can be forbidden to the page
        return null;
    }
}

/** Ask the next page to take over the views this one stores when it goes. */
export function keepViewsOnce(store: Store | null = sessionStore()) {
    try {
        store?.setItem(REQUEST, "1");
    } catch {
        // Then the next page opens as usual
    }
}

/** Store the view of the thing called `key` on this kind of page. */
export function storeView(key: string, view: unknown, store: Store | null = sessionStore()) {
    try {
        if (view == null) {
            store?.removeItem(PREFIX + key);
        } else {
            store?.setItem(PREFIX + key, JSON.stringify(view));
        }
    } catch {
        // Full or forbidden: the view is not kept
    }
}

/**
 * The view to take over for `key`, or null: only if the page before asked for
 * it with `keepViewsOnce`. The stored view is used up either way, so that it
 * is not taken over again by a page opened later.
 *
 * `claim` is whether this is the last thing on the page that may take a view
 * over, which ends the request; a page with one such thing leaves it true.
 */
export function takeView<T = unknown>(key: string, store: Store | null = sessionStore(), claim = true): T | null {
    try {
        if (store == null) {
            return null;
        }
        const requested = store.getItem(REQUEST) != null;
        const stored = store.getItem(PREFIX + key);
        store.removeItem(PREFIX + key);
        if (claim) {
            store.removeItem(REQUEST);
        }
        return requested && stored != null ? JSON.parse(stored) as T : null;
    } catch {
        return null;
    }
}
