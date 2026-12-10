/**
 * Keep the top padding of the page equal to the height of the pinned app
 * chrome (navbar and breadcrumbs, `.fixed-top`). The chrome is out of flow, so
 * the page has to reserve room for it; a fixed value is too small whenever the
 * breadcrumbs wrap or fonts render taller, and the transparent lower edge of
 * the chrome then lies over the top of the page and swallows its clicks.
 *
 * Returns a function that stops tracking and restores the stylesheet's value.
 */
export function reserveSpaceForFixedHeader(
    header: HTMLElement,
    target: HTMLElement = document.body,
    Observer: typeof ResizeObserver | undefined = globalThis.ResizeObserver,
): () => void {
    const apply = () => {
        target.style.paddingTop = `${Math.ceil(header.getBoundingClientRect().height)}px`;
    };
    apply();
    if (Observer == null) {
        return () => { target.style.paddingTop = ""; };
    }
    const observer = new Observer(apply);
    observer.observe(header);
    return () => {
        observer.disconnect();
        target.style.paddingTop = "";
    };
}
