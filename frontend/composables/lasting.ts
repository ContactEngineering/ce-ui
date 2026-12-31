import {onScopeDispose, ref, type Ref, watch} from "vue";

/**
 * Whether something has been going on for longer than `delay` milliseconds.
 * For an indicator of work that is mostly over before anybody could read
 * it, such as loading the parts of a picture: it then shows only where
 * there is something to wait for, and does not flicker.
 *
 * It is true once `ongoing` has returned true for that long without a break,
 * and false as soon as `ongoing` returns false.
 */
export function useLasting(ongoing: () => boolean, delay: number): Readonly<Ref<boolean>> {
    const lasting = ref(false);
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
        if (timer != null) {
            clearTimeout(timer);
            timer = null;
        }
    };
    // Synchronous: a break shorter than a tick still starts the wait again
    watch(ongoing, now => {
        stop();
        if (now) {
            timer = setTimeout(() => {
                timer = null;
                lasting.value = true;
            }, delay);
        } else {
            lasting.value = false;
        }
    }, {immediate: true, flush: "sync"});
    onScopeDispose(stop, true);
    return lasting;
}
