/**
 * A minimal description of an SVG document as plain objects.
 *
 * Plots are built as such a tree by pure functions (see `figure.ts`) and then
 * consumed twice: Vue renders the tree on screen, and `serializeSvg` turns the
 * very same tree into the file a user downloads. What is exported is therefore
 * what is shown, and neither step needs a DOM to be tested.
 */

export type SvgAttributes = Record<string, string | number | null | undefined>;

export interface SvgNode {
    tag: string;
    attrs?: SvgAttributes;
    children?: SvgNode[];
    /** Text content; a node has either text or children. */
    text?: string;
}

/** Shorthand for creating a node. */
export function svg(tag: string, attrs: SvgAttributes = {}, content?: SvgNode[] | string): SvgNode {
    if (typeof content === "string") {
        return {tag, attrs, text: content};
    }
    return {tag, attrs, children: content ?? []};
}

function escapeText(text: string): string {
    return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttribute(value: string): string {
    return escapeText(value).replace(/"/g, "&quot;");
}

function serializeNode(node: SvgNode): string {
    const attrs = Object.entries(node.attrs ?? {})
        .filter(([, value]) => value != null)
        .map(([key, value]) => ` ${key}="${escapeAttribute(String(value))}"`)
        .join("");
    if (node.text != null) {
        return `<${node.tag}${attrs}>${escapeText(node.text)}</${node.tag}>`;
    }
    if (node.children == null || node.children.length === 0) {
        return `<${node.tag}${attrs}/>`;
    }
    return `<${node.tag}${attrs}>${node.children.map(serializeNode).join("")}</${node.tag}>`;
}

/**
 * Serialize a tree into a standalone SVG file.
 *
 * All styling is carried by presentation attributes on the nodes, so the file
 * does not depend on the stylesheet of the page it was exported from.
 *
 * @param root The `<svg>` node.
 * @returns The contents of the file.
 */
export function serializeSvg(root: SvgNode): string {
    const withNamespace = {
        ...root,
        attrs: {xmlns: "http://www.w3.org/2000/svg", ...root.attrs}
    };
    return `<?xml version="1.0" encoding="UTF-8"?>\n${serializeNode(withNamespace)}\n`;
}
