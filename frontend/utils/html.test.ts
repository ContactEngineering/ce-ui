// @vitest-environment jsdom
import {describe, expect, it} from "vitest";

import {descriptionText, escapeHtml} from "@/utils/html";

describe("escapeHtml", () => {
    it("escapes HTML special characters", () => {
        expect(escapeHtml(`<a href="x">it's &fun</a>`))
            .toBe("&lt;a href=&quot;x&quot;&gt;it&#39;s &amp;fun&lt;/a&gt;");
    });

    it("stringifies non-string input", () => {
        expect(escapeHtml(42)).toBe("42");
        expect(escapeHtml(null)).toBe("");
        expect(escapeHtml(undefined)).toBe("");
    });
});

describe("descriptionText", () => {
    it("puts the paragraphs of the editor on one line", () => {
        expect(descriptionText("<p>IPK</p><p>2026/2027</p><p>S6</p>")).toBe("IPK 2026/2027 S6");
        expect(descriptionText("<h1>Title</h1><ul><li><p>one</p></li><li><p>two</p></li></ul>a<br>b"))
            .toBe("Title one two a b");
    });

    it("removes formatting without splitting words", () => {
        expect(descriptionText('<p>H<sub>2</sub>O is <strong>very</strong> <a href="x">wet</a></p>'))
            .toBe("H2O is very wet");
    });

    it("decodes entities once", () => {
        expect(descriptionText("<p>a &lt;b&gt; &amp;amp; c&nbsp;d &#181;m &#xb5;m &unknown;</p>"))
            .toBe("a <b> &amp; c d µm µm &unknown;");
    });

    it("decodes every named entity", () => {
        expect(descriptionText("<p>10 &micro;m at 20 &deg;C, &alpha; &le; 1</p>")).toBe("10 µm at 20 °C, α ≤ 1");
    });

    it("finds the end of a tag with an angle bracket in an attribute", () => {
        expect(descriptionText('<p><a title="a > b" href="x">dataset</a></p><p title=\'>\'>end</p>'))
            .toBe("dataset end");
    });

    it("keeps an angle bracket in the text of a paragraph", () => {
        expect(descriptionText("<p>1 < 2 > 0</p>")).toBe("1 < 2 > 0");
    });

    it("leaves out scripts, styles and comments", () => {
        expect(descriptionText("<p>a</p><script>alert(1)</script><style>p {}</style><!-- c -->b")).toBe("a b");
        expect(descriptionText("<style>p {}</style><p>first</p>")).toBe("first");
    });

    it("does not parse plain text", () => {
        expect(descriptionText("height <h> < 5 &amp; <a-b>\n\nsecond  line")).toBe("height <h> < 5 &amp; <a-b> second line");
    });

    it("is empty for an empty description", () => {
        for (const description of ["<p></p>", "", null, undefined]) {
            expect(descriptionText(description)).toBe("");
        }
    });
});
