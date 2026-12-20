import {type FunctionalComponent, h, type VNode} from "vue";

import type {SvgNode} from "@/utils/svg";

function render(node: SvgNode): VNode {
    return h(node.tag, node.attrs ?? {}, node.text != null ? node.text : (node.children ?? []).map(render));
}

/**
 * Renders an `SvgNode` tree (see `utils/svg.ts`) as SVG elements. The root of
 * the tree is expected to be an `<svg>` node, which is what makes Vue create
 * everything below it in the SVG namespace.
 */
const SvgTree: FunctionalComponent<{ node: SvgNode }> = props => render(props.node);
SvgTree.props = ["node"];

export default SvgTree;
