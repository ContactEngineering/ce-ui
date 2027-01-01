/**
 * Axis and tick labels as runs of styled text.
 *
 * A label is typeset from a sequence of runs, each of which is upright or
 * italic and sits on the baseline, above it or below it. In SVG every run
 * becomes a `<tspan>`, so a label stays text — selectable, searchable and
 * editable in Inkscape or Illustrator — and exponents are real superscripts
 * that do not depend on the font shipping the Unicode superscript characters
 * (most fonts lack some of ⁴–⁹ and ⁻).
 *
 * Labels arrive in two spellings:
 *
 * - plain text, as the backend produces it (`"Wavevector (µm⁻¹)"`), in which
 *   Unicode superscripts are turned into superscript runs;
 * - a small subset of LaTeX math between `$$`, as the contact mechanics card
 *   writes them (`"$$u/h_\\text{rms}$$"`): letters are italic, `\text{…}` is
 *   upright, and `^`/`_` raise and lower their argument.
 */

import {exponentialParts} from "@/utils/formatting";

export interface LabelRun {
    text: string;
    italic?: boolean;
    script?: "sub" | "sup";
}

/** Minus sign, which is what a hyphen means inside a formula or a number. */
export const MINUS = "−";

const UNICODE_SUPERSCRIPTS: Record<string, string> = {
    "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
    "⁺": "+", "⁻": MINUS,
};

const SUPERSCRIPT_DIGITS: Record<string, string> = Object.fromEntries(
    Object.entries(UNICODE_SUPERSCRIPTS).map(([superscript, plain]) => [plain, superscript]));

/** The LaTeX commands for symbols that we know how to typeset. */
const SYMBOLS: Record<string, string> = {
    alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ",
    kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ",
    phi: "φ", chi: "χ", psi: "ψ", omega: "ω",
    Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
    times: "×", cdot: "⋅", pm: "±", infty: "∞", approx: "≈", propto: "∝", langle: "⟨", rangle: "⟩",
};

/** Commands whose argument is typeset upright. */
const UPRIGHT_COMMANDS = new Set(["text", "mathrm", "textrm", "operatorname"]);

/** Append a run, merging it into the previous one if both are styled alike. */
function pushRun(runs: LabelRun[], run: LabelRun): void {
    if (run.text === "") {
        return;
    }
    const last = runs[runs.length - 1];
    if (last != null && !!last.italic === !!run.italic && last.script === run.script) {
        last.text += run.text;
        return;
    }
    const added: LabelRun = {text: run.text};
    if (run.italic) {
        added.italic = true;
    }
    if (run.script != null) {
        added.script = run.script;
    }
    runs.push(added);
}

function parsePlain(label: string): LabelRun[] {
    const runs: LabelRun[] = [];
    for (const character of label) {
        const plain = UNICODE_SUPERSCRIPTS[character];
        if (plain != null) {
            pushRun(runs, {text: plain, script: "sup"});
        } else {
            pushRun(runs, {text: character});
        }
    }
    return runs;
}

interface MathContext {
    /** Inside `\text{…}`, where everything is upright and spaces count. */
    upright: boolean;
    script?: "sub" | "sup";
}

function parseMath(source: string): LabelRun[] {
    const runs: LabelRun[] = [];
    let position = 0;

    /* Parse a sequence up to the closing brace of the group it is in. */
    function parseSequence(context: MathContext): void {
        while (position < source.length && source[position] !== "}") {
            parseAtom(context);
        }
    }

    /* Parse one atom: a character, a braced group, or a command with its argument. */
    function parseAtom(context: MathContext): void {
        const character = source[position++];
        if (character === "{") {
            parseSequence(context);
            position++;  // the closing brace
        } else if (character === "\\") {
            const match = /^[a-zA-Z]+/.exec(source.slice(position));
            if (match == null) {
                // A control symbol: spacing commands give a space, anything
                // else (`\%`, `\{`) stands for the character itself.
                const symbol = source[position++] ?? "";
                if (symbol !== "!") {
                    pushRun(runs, {text: ",;: ".includes(symbol) ? " " : symbol, script: context.script});
                }
                return;
            }
            const command = match[0];
            position += command.length;
            if (UPRIGHT_COMMANDS.has(command)) {
                parseAtom({...context, upright: true});
            } else if (command in SYMBOLS) {
                // Lower-case Greek is italic like any other variable
                const italic = !context.upright && /^[a-z]/.test(command) && /[α-ω]/.test(SYMBOLS[command]);
                pushRun(runs, {text: SYMBOLS[command], italic, script: context.script});
            } else {
                // Unknown command: show its name rather than drop it silently
                pushRun(runs, {text: command, script: context.script});
            }
        } else if (character === "^" || character === "_") {
            // A script inside a script is typeset at the level of the outer one
            const script = context.script ?? (character === "^" ? "sup" : "sub");
            if (position < source.length) {
                parseAtom({...context, script});
            }
        } else if (context.upright) {
            pushRun(runs, {text: character, script: context.script});
        } else if (/\s/.test(character)) {
            // Math mode ignores white space
        } else if (/[a-zA-Z]/.test(character)) {
            pushRun(runs, {text: character, italic: true, script: context.script});
        } else {
            pushRun(runs, {text: character === "-" ? MINUS : character, script: context.script});
        }
    }

    while (position < source.length) {
        if (source[position] === "}") {
            position++;  // unbalanced closing brace
        } else {
            parseAtom({upright: false});
        }
    }
    return runs;
}

/**
 * Turn a label into the runs it is typeset from.
 *
 * @param label Plain text, or LaTeX math enclosed in `$$`.
 * @returns The runs; empty for a missing label.
 */
export function parseLabel(label: string | null | undefined): LabelRun[] {
    if (label == null) {
        return [];
    }
    const math = /^\s*\$\$(.*)\$\$\s*$/s.exec(label);
    return math == null ? parsePlain(label) : parseMath(math[1]);
}

/**
 * The runs of a number written as a power of ten, e.g. 2×10⁻⁶ with a real
 * superscript. Numbers without an exponent, zero and non-finite numbers are a
 * single run.
 */
export function exponentialLabel(value: number, maxNumberOfDecimalPlaces: number = 3): LabelRun[] {
    if (value === 0 || !isFinite(value)) {
        return [{text: String(value)}];
    }
    const {coefficient, exponent} = exponentialParts(value, maxNumberOfDecimalPlaces);
    const signed = (text: string) => text.replace("-", MINUS);
    if (exponent == null) {
        return [{text: signed(coefficient)}];
    }
    const base = coefficient == null || coefficient === "-"
        ? `${signed(coefficient ?? "")}10`
        : `${signed(coefficient)}×10`;
    return [{text: base}, {text: signed(String(exponent)), script: "sup"}];
}

/**
 * A label as a plain string, for places that cannot style text (tooltips,
 * accessible names). Superscript digits fall back to their Unicode characters;
 * subscripts are written inline.
 */
export function labelText(runs: LabelRun[]): string {
    return runs.map(run => {
        if (run.script !== "sup") {
            return run.text;
        }
        const characters = [...run.text];
        return characters.every(character => character in SUPERSCRIPT_DIGITS)
            ? characters.map(character => SUPERSCRIPT_DIGITS[character]).join("")
            : `^${run.text}`;
    }).join("");
}

/**
 * Estimate the width of a label. There is no font to measure against where
 * figures are laid out, so this assumes an average glyph of a sans-serif font;
 * it is only used to reserve margins.
 */
export function estimateLabelWidth(runs: LabelRun[], fontSize: number): number {
    let width = 0;
    for (const run of runs) {
        width += [...run.text].length * 0.56 * fontSize * (run.script == null ? 1 : SCRIPT_SCALE);
    }
    return width;
}

/** Font size of a sub- or superscript relative to the text around it. */
export const SCRIPT_SCALE = 0.7;
