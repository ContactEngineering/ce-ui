export interface ColorbarTick {
    /** Position of the tick, in percent measured from the top (maximum). */
    relpos: number;
    /** Tick label. */
    label: string;
}

/**
 * Compute tick positions and labels for a colorbar spanning the value range
 * [min, max]. Tick distances are round (powers of ten, doubled until at most
 * `maxTicks` ticks remain) and ticks that would sit exactly on the ends of
 * the bar are omitted.
 */
export function computeColorbarTicks(min: number, max: number, maxTicks: number = 15): ColorbarTick[] {
    const log10TickDist = Math.round(Math.log10(max - min)) - 1;
    const fractionDigits = log10TickDist > 0 ? 0 : -log10TickDist;
    let tickDist = 10 ** log10TickDist;
    let nbTicks = Math.trunc((max - min) / tickDist) + 1;

    while (nbTicks > maxTicks) {
        tickDist *= 2;
        nbTicks = Math.trunc((max - min) / tickDist) + 1;
    }

    const ticks: ColorbarTick[] = [];
    for (let i = 0; i < nbTicks; i++) {
        const v = Math.trunc(min / tickDist) * tickDist + tickDist * i;
        const relpos = (max - v) * 100 / (max - min);
        if (relpos > 0 && relpos < 100) {
            ticks.push({
                relpos: relpos,
                label: v.toFixed(fractionDigits)
            });
        }
    }
    return ticks;
}

/**
 * Ticks for a horizontal colorbar of a given width: as many as `maxTicks`
 * where their labels fit next to each other, and fewer where they do not,
 * e.g. for a narrow bar or long numbers.
 *
 * @param width Width of the bar, in pixels.
 * @param labelWidth Width of a label, in pixels.
 * @param gap Room to leave between two labels, in pixels.
 */
export function fitColorbarTicks(min: number, max: number, width: number, labelWidth: (label: string) => number,
                                 maxTicks: number = 8, gap: number = 8): ColorbarTick[] {
    let ticks: ColorbarTick[] = [];
    for (let count = maxTicks; count >= 1; count--) {
        ticks = computeColorbarTicks(min, max, count);
        const fits = ticks.every((tick, i) => i === 0
            || Math.abs(tick.relpos - ticks[i - 1].relpos) / 100 * width
            >= (labelWidth(tick.label) + labelWidth(ticks[i - 1].label)) / 2 + gap);
        if (fits) {
            break;
        }
    }
    return ticks;
}
