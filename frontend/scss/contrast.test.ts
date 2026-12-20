/* Text on the theme's colours has to be readable: WCAG AA asks for a contrast
   ratio of at least 4.5 for normal text, and badges are small, bold text.
   Bootstrap puts white text on a colour when that reaches its minimum ratio
   (`$min-contrast-ratio`, 4.5) and black text otherwise, so this checks that
   each theme colour reaches 4.5 with the text Bootstrap gives it. */

import {globSync, readFileSync} from "node:fs";
import {resolve} from "node:path";

import {describe, expect, it} from "vitest";

const ROOT = resolve(__dirname, "../..");
const theme = readFileSync(resolve(__dirname, "theme.scss"), "utf8");

/** The value of a `$variable` set in theme.scss, following references. */
function variable(name: string): string {
    const match = theme.match(new RegExp(`^\\$${name}:\\s*([^;]+);`, "m"));
    if (match == null) {
        throw new Error(`$${name} is not set in theme.scss`);
    }
    const value = match[1].trim();
    return value.startsWith("$") ? variable(value.slice(1)) : value;
}

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map(i => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
}

describe("contrast of text on the theme colours", () => {
    // The colours Bootstrap puts white text on
    for (const name of ["primary", "secondary", "success", "info", "danger", "dark"]) {
        it(`white text on $${name}`, () => {
            expect(contrast(variable(name), "#ffffff")).toBeGreaterThanOrEqual(4.5);
        });
    }

    // Amber and the light surface carry black text
    for (const name of ["warning", "light"]) {
        it(`black text on $${name}`, () => {
            expect(contrast(variable(name), "#000000")).toBeGreaterThanOrEqual(4.5);
        });
    }

    it("body text on the canvas", () => {
        expect(contrast(variable("body-color"), variable("body-bg"))).toBeGreaterThanOrEqual(4.5);
    });
});

describe("badge text colour", () => {
    /* The text colour of a badge comes with its variant, and no component may
       override it for all badges. A scoped `:global(.badge) .x` compiles to a
       bare `.badge` rule, which once turned the text of every badge dark. */
    it("is not overridden by a component", () => {
        const offenders = globSync("frontend/**/*.vue", {cwd: ROOT}).filter(file =>
            /:global\(\s*\.badge\s*\)/.test(readFileSync(resolve(ROOT, file), "utf8")));
        expect(offenders).toEqual([]);
    });

    /* A badge is coloured with `text-bg-*` (or `<BBadge variant>`), which sets
       the text colour that goes with the background. `bg-*` alone keeps the
       badge's white text, unreadable on amber. Subtle backgrounds come with
       their own text class and are left alone. */
    it("comes with the background", () => {
        const solid = /\bbadge\b[^"]*(?<![-\w])bg-(primary|secondary|success|info|warning|danger|dark|light)(?![-\w])/;
        const offenders = globSync(["frontend/**/*.vue", "ce_ui/templates/**/*.html"], {cwd: ROOT})
            .flatMap(file => readFileSync(resolve(ROOT, file), "utf8")
                .split("\n")
                .map((line, index) => ({line, where: `${file}:${index + 1}`}))
                .filter(({line}) => solid.test(line) && !/\btext-(dark|body|reset)\b/.test(line))
                .map(({where}) => where));
        expect(offenders).toEqual([]);
    });
});

describe("warning icon colour", () => {
    /* Bootstrap's `--bs-warning-text-emphasis`: the warning colour shaded 60%
       towards black. */
    function shade(hex: string, weight: number): string {
        return "#" + [1, 3, 5]
            .map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - weight)))
            .map(c => c.toString(16).padStart(2, "0"))
            .join("");
    }

    /* A meaningful icon needs 3:1 against its background (WCAG 1.4.11); the
       amber itself has about 2:1 on white, so the (!) uses the emphasis
       colour. */
    it("stands out on white", () => {
        expect(contrast(variable("warning"), "#ffffff")).toBeLessThan(3);
        expect(contrast(shade(variable("warning"), 0.6), "#ffffff")).toBeGreaterThanOrEqual(3);
        const tooltip = readFileSync(resolve(ROOT, "frontend/components/ui/HelpTooltip.vue"), "utf8");
        expect(tooltip).toMatch(/\.help-tooltip-important\s*\{[^}]*var\(--bs-warning-text-emphasis\)/);
    });
});
