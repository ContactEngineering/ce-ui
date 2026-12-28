/**
 * Tells whether a user is busy with a part of a page, so that a page that
 * polls can leave it alone meanwhile: rows that reorder under the pointer or
 * while their text is selected are worse than rows a few seconds old.
 *
 * The user counts as busy while a pointer button is held down and for
 * `quietPeriod` milliseconds after the last thing they did. The caller feeds
 * it the events (`touch`, `press`, `release`); it has no access to the DOM, so
 * it is tested without one.
 */
export function interactionTracker(quietPeriod: number = 3000, now: () => number = Date.now) {
    let lastTouch: number | null = null;
    let pressed = false;

    return {
        /** The user did something: moved the pointer, typed, scrolled. */
        touch() {
            lastTouch = now();
        },
        /** A pointer button went down. */
        press() {
            pressed = true;
            lastTouch = now();
        },
        /** The pointer button came up, or the press was cancelled. */
        release() {
            pressed = false;
            lastTouch = now();
        },
        isBusy(): boolean {
            return pressed || (lastTouch != null && now() - lastTouch < quietPeriod);
        }
    };
}

/**
 * Whether text within `root` is selected (for copying, say): a selection that
 * starts or ends in it, or one that starts before it and ends after it.
 */
export function hasSelectionWithin(root: Node | null, selection: Selection | null): boolean {
    if (root == null || selection == null || selection.isCollapsed) {
        return false;
    }
    for (let i = 0; i < selection.rangeCount; i++) {
        if (selection.getRangeAt(i).intersectsNode(root)) {
            return true;
        }
    }
    return false;
}
