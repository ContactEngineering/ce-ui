/** How far a pointer may move, in pixels, for a press still to be a click */
const TAP_DISTANCE = 4;

type PointerLike = Pick<PointerEvent, "pointerId" | "button" | "clientX" | "clientY">;

/**
 * Tells clicks and taps from drags and pinches, on an element where dragging
 * has a meaning of its own.
 */
export class TapDetector {
    private readonly pressed = new Set<number>();
    private start: {pointerId: number, x: number, y: number} | null = null;

    down({pointerId, button, clientX, clientY}: PointerLike) {
        this.pressed.add(pointerId);
        // A second finger makes it a pinch
        this.start = this.pressed.size === 1 && button === 0 ? {pointerId, x: clientX, y: clientY} : null;
    }

    move({pointerId, clientX, clientY}: PointerLike) {
        if (this.start?.pointerId === pointerId
            && Math.hypot(clientX - this.start.x, clientY - this.start.y) >= TAP_DISTANCE) {
            // Also if it returns to where it started
            this.start = null;
        }
    }

    /** Whether the pointer that was released made a click */
    up(event: PointerLike): boolean {
        this.move(event);
        this.pressed.delete(event.pointerId);
        const isTap = this.start?.pointerId === event.pointerId;
        this.start = null;
        return isTap;
    }

    cancel({pointerId}: Pick<PointerEvent, "pointerId">) {
        this.pressed.delete(pointerId);
        this.start = null;
    }
}
