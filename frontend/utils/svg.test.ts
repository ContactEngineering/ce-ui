import {describe, expect, it} from "vitest";

import {serializeSvg, svg} from "@/utils/svg";

describe("svg", () => {
    it("creates nodes with children or with text", () => {
        expect(svg("g")).toEqual({tag: "g", attrs: {}, children: []});
        expect(svg("text", {x: 1}, "abc")).toEqual({tag: "text", attrs: {x: 1}, text: "abc"});
    });
});

describe("serializeSvg", () => {
    it("writes a standalone document", () => {
        const text = serializeSvg(svg("svg", {width: 10, height: 5}, [svg("rect", {x: 0, fill: "#fff"})]));
        expect(text).toBe('<?xml version="1.0" encoding="UTF-8"?>\n'
            + '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5"><rect x="0" fill="#fff"/></svg>\n');
    });

    it("skips missing attributes", () => {
        expect(serializeSvg(svg("svg", {opacity: null, "font-family": undefined})))
            .toContain('<svg xmlns="http://www.w3.org/2000/svg"/>');
    });

    it("escapes text and attribute values", () => {
        const text = serializeSvg(svg("svg", {}, [svg("text", {"data-x": 'a"<&'}, "1 < 2 & 3 > 2")]));
        expect(text).toContain('<text data-x="a&quot;&lt;&amp;">1 &lt; 2 &amp; 3 &gt; 2</text>');
    });
});
