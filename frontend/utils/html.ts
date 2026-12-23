/**
 * Escape a string for safe interpolation into HTML (text content and
 * attribute values).
 */
export function escapeHtml(value: any): string {
    return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/* The rules of `descriptionText` are those of `description_paragraphs` in
   ce_ui/publication_metadata.py, which renders the text of the public dataset
   page; change them together. */
const BLOCK_ELEMENTS = "blockquote|br|div|h[1-6]|hr|li|ol|p|pre|ul";
const KNOWN_TAG = new RegExp(
    `</?(?:${BLOCK_ELEMENTS}|script|style|a|b|code|em|i|mark|s|span|strong|sub|sup|u)(?=[\\s/>])[^>]*>`, "i");
const BLOCK_TAG = new RegExp(`</?(?:${BLOCK_ELEMENTS})(?=[\\s/>])[^>]*>`, "gi");
const ENTITIES: Record<string, string> = {amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " "};

function decodeEntities(text: string): string {
    return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (entity, decimal, hex, name) => {
        if (name != null) {
            return ENTITIES[name] ?? entity;
        }
        const code = decimal != null ? parseInt(decimal, 10) : parseInt(hex, 16);
        return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    });
}

/**
 * The text of a description on a single line, without formatting.
 *
 * The editor stores descriptions as HTML. Those without any HTML tag were
 * written as plain text, before there was an editor or through the API, and are
 * not parsed, so that notation like "<h>" survives.
 *
 * The result is text, not safe HTML: show it with `{{ }}`, never with `v-html`.
 */
export function descriptionText(description: string | null | undefined): string {
    let text = description ?? "";
    if (KNOWN_TAG.test(text)) {
        text = text
            .replace(/<!--[\s\S]*?-->/g, "")
            .replace(/<(script|style)(?=[\s/>])[\s\S]*?<\/\1\s*>/gi, "")
            .replace(BLOCK_TAG, " ")
            .replace(/<\/?[a-z][^>]*>/gi, "");
        text = decodeEntities(text);
    }
    return text.replace(/\s+/g, " ").trim();
}
