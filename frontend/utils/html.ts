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
const HIDDEN_ELEMENTS = "script|style";
const KNOWN_TAG = new RegExp(
    `</?(?:${BLOCK_ELEMENTS}|${HIDDEN_ELEMENTS}|a|b|code|em|i|mark|s|span|strong|sub|sup|u)(?=[\\s/>])[^>]*>`, "i");
const BLOCK_NAME = new RegExp(`^(?:${BLOCK_ELEMENTS})$`, "i");
const HIDDEN_NAME = new RegExp(`^(?:${HIDDEN_ELEMENTS})$`, "i");

/** The text below a node, with a space on either side of each block element. */
function textBelow(node: Node): string {
    let text = "";
    node.childNodes.forEach(child => {
        if (child.nodeType === 3 /* text */) {
            text += child.nodeValue;
        } else if (child.nodeType === 1 /* element */ && !HIDDEN_NAME.test(child.nodeName)) {
            const inner = textBelow(child);
            text += BLOCK_NAME.test(child.nodeName) ? ` ${inner} ` : inner;
        }
    });
    return text;
}

/**
 * The text of a description on a single line, without formatting.
 *
 * The editor stores descriptions as HTML. Those without any HTML tag were
 * written as plain text, before there was an editor or through the API, and are
 * not parsed, so that notation like "<h>" survives.
 *
 * `DOMParser` neither runs the scripts of the document it returns nor loads its
 * images, so parsing what a user wrote is safe. The result is text, not safe
 * HTML: show it with `{{ }}`, never with `v-html`.
 */
export function descriptionText(description: string | null | undefined): string {
    let text = description ?? "";
    if (KNOWN_TAG.test(text)) {
        text = textBelow(new DOMParser().parseFromString(text, "text/html"));
    }
    return text.replace(/\s+/g, " ").trim();
}
