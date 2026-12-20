import {describe, expect, it} from "vitest";

import {
    assignElementColors,
    applySeriesDashes,
    assignElementDashes,
    buildCategoryElements,
    dashArray,
    DASHES,
    filterCategoryGroups,
    groupCategoryElements,
    GREYS,
    legendLabel,
    PLASMA,
    plotColumns,
    seriesDash
} from "@/utils/plot";

const categories = [
    {key: "subjectName", title: "Measurements"},
    {key: "seriesName", title: "Data series"}
];

function dataSource(subject: string, subjectIndex: number, series: string, seriesIndex: number, extra: any = {}) {
    return {
        subjectName: subject,
        subjectNameIndex: subjectIndex,
        seriesName: series,
        seriesNameIndex: seriesIndex,
        ...extra
    };
}

describe("buildCategoryElements", () => {
    it("creates unique elements per category", () => {
        const elements = buildCategoryElements(categories, [
            dataSource("topo-1", 0, "1D PSD", 0),
            dataSource("topo-1", 0, "2D PSD", 1),
            dataSource("topo-2", 1, "1D PSD", 0)
        ]);
        expect(elements).toHaveLength(2);
        expect(elements[0].map(e => e.title)).toEqual(["topo-1", "topo-2"]);
        expect(elements[1].map(e => e.title)).toEqual(["1D PSD", "2D PSD"]);
    });

    it("defaults to visible elements without parents", () => {
        const [elements] = buildCategoryElements([categories[0]], [
            dataSource("topo-1", 0, "1D PSD", 0)
        ]);
        expect(elements[0].visible).toBe(true);
        expect(elements[0].hasParent).toBe(false);
    });

    it("respects visibility and parent flags", () => {
        const [elements] = buildCategoryElements([categories[0]], [
            dataSource("surf-1", 0, "1D PSD", 0),
            dataSource("topo-1", 1, "1D PSD", 0, {subjectNameHasParent: true, visible: false})
        ]);
        expect(elements[0].hasParent).toBe(false);
        expect(elements[1].hasParent).toBe(true);
        expect(elements[1].visible).toBe(false);
    });

    it("throws if a data source lacks the category key", () => {
        expect(() => buildCategoryElements(categories, [{name: "broken"}]))
            .toThrow(/subjectName/);
    });
});

describe("assignElementColors", () => {
    const parentPalette = ["p0", "p1", "p2", "p3"];
    const childPalette = ["c0", "c1", "c2", "c3"];

    it("uses the child palette for all elements if there are no children", () => {
        const [elements] = buildCategoryElements([categories[0]], [
            dataSource("topo-1", 0, "s", 0),
            dataSource("topo-2", 1, "s", 0)
        ]);
        assignElementColors(elements, parentPalette, childPalette);
        expect(elements.map(e => e.color)).toEqual(["c0", "c2"]);
    });

    it("colors parents and children from separate palettes", () => {
        const [elements] = buildCategoryElements([categories[0]], [
            dataSource("surf-1", 0, "s", 0),
            dataSource("topo-1", 1, "s", 0, {subjectNameHasParent: true})
        ]);
        assignElementColors(elements, parentPalette, childPalette);
        expect(elements[0].color).toBe("p0");
        expect(elements[1].color).toBe("c0");
    });
});

describe("assignElementDashes", () => {
    it("cycles through the dash patterns", () => {
        const elements = Array.from({length: DASHES.length + 1}, (_, i) => ({
            title: `e${i}`, color: null, dash: null, hasParent: false, visible: true
        }));
        assignElementDashes(elements);
        expect(elements[0].dash).toBe("solid");
        expect(elements[1].dash).toBe("dashed");
        expect(elements[DASHES.length].dash).toBe("solid");
    });
});

describe("seriesDash", () => {
    const element = {title: "e", color: null, dash: "dotted", hasParent: false, visible: true};

    it("prefers a dash the data source pins itself", () => {
        expect(seriesDash({dash: "dashed"}, element)).toBe("dashed");
    });

    it("falls back to the dash cycled for the element, then to solid", () => {
        expect(seriesDash({}, element)).toBe("dotted");
        expect(seriesDash({}, null)).toBe("solid");
    });
});

describe("applySeriesDashes", () => {
    it("gives each element the dash its lines are drawn with", () => {
        // Reference curves pin their dash (solid median, dashed IQR bounds),
        // whatever their position among the plot's series would cycle to.
        const dataSources = [
            dataSource("topo-1", 0, "1D PSD", 0),
            dataSource("STC", 1, "median (reference)", 1, {dash: "solid"}),
            dataSource("STC", 1, "lower IQR (reference)", 2, {dash: "dashed"}),
            dataSource("STC", 1, "upper IQR (reference)", 3, {dash: "dashed"}),
            dataSource("topo-1", 0, "2D PSD", 4),
        ];
        const [, elements] = buildCategoryElements(categories, dataSources);
        assignElementDashes(elements);
        applySeriesDashes(elements, categories[1], dataSources);
        expect(elements.map(e => e.dash)).toEqual(["solid", "solid", "dashed", "dashed", "dashdot"]);
        for (const source of dataSources) {
            expect(seriesDash(source, elements[source.seriesNameIndex])).toBe(elements[source.seriesNameIndex].dash);
        }
    });
});

describe("dashArray", () => {
    it("has a pattern for every dash that is assigned", () => {
        for (const dash of DASHES.filter(d => d !== "solid")) {
            expect(dashArray(dash)).not.toBe("none");
        }
    });

    it("draws solid, unknown and missing dashes as a solid line", () => {
        expect(dashArray("solid")).toBe("none");
        expect(dashArray("wiggly")).toBe("none");
        expect(dashArray(null)).toBe("none");
    });
});

describe("legendLabel", () => {
    it("prefers an explicit legend label", () => {
        expect(legendLabel({legendLabel: "custom", source_name: "src"}, categories)).toBe("custom");
    });

    it("falls back to the source name without categories", () => {
        expect(legendLabel({source_name: "src"}, [])).toBe("src");
    });

    it("uses the first category value and marks children", () => {
        expect(legendLabel(dataSource("topo-1", 0, "s", 0), categories)).toBe("topo-1");
        expect(legendLabel(dataSource("topo-1", 0, "s", 0, {hasParent: true}), categories))
            .toBe("└─ topo-1");
    });
});

describe("palettes", () => {
    it("are 256 hex colors", () => {
        for (const palette of [GREYS, PLASMA]) {
            expect(palette).toHaveLength(256);
            expect(palette.every(color => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
        }
    });

    it("run from black to white and from dark blue to yellow", () => {
        expect(GREYS[0]).toBe("#000000");
        expect(GREYS[255]).toBe("#ffffff");
        expect(PLASMA[0]).toBe("#0d0887");
        expect(PLASMA[255]).toBe("#f0f921");
    });
});

describe("plotColumns", () => {
    it("defaults to the x and y columns of the data", () => {
        expect(plotColumns({}, {}, {x: [1, 2], y: [3, 4]}))
            .toEqual({x: [1, 2], y: [3, 4], alpha: null, auxiliary: {}});
    });

    it("lets the plot pick its columns", () => {
        const plot = {
            xData: (data: any) => data.load,
            yData: (data: any) => data.area,
            alphaData: (data: any) => data.converged.map((value: boolean) => value ? 1 : 0.3),
            auxiliaryDataColumns: {dataPath: "data_paths"}
        };
        const data = {load: [1, 2], area: [0.1, 0.2], converged: [true, false], data_paths: ["a", "b"]};
        expect(plotColumns(plot, {}, data)).toEqual({
            x: [1, 2], y: [0.1, 0.2], alpha: [1, 0.3], auxiliary: {dataPath: ["a", "b"]}
        });
    });

    it("applies the scale factors of the data source, keeping missing values missing", () => {
        expect(plotColumns({}, {xScaleFactor: 10, yScaleFactor: 0.5}, {x: [1, null], y: [4, 6]}))
            .toMatchObject({x: [10, null], y: [2, 3]});
    });

    it("copes with missing columns", () => {
        expect(plotColumns({auxiliaryDataColumns: {a: "missing"}}, {}, {}))
            .toEqual({x: [], y: [], alpha: null, auxiliary: {a: []}});
    });
});

describe("groupCategoryElements", () => {
    const element = (title: string, hasParent: boolean) => ({title, hasParent});

    it("puts everything into one group if there is no hierarchy", () => {
        const elements = [element("a", false), element("b", false)];
        expect(groupCategoryElements(elements)).toEqual([{parent: null, children: elements}]);
    });

    it("assigns children to the parent before them", () => {
        const [s1, a, b, s2, c] = [
            element("S1", false), element("a", true), element("b", true), element("S2", false), element("c", true)
        ];
        expect(groupCategoryElements([s1, a, b, s2, c])).toEqual([
            {parent: s1, children: [a, b]},
            {parent: s2, children: [c]}
        ]);
    });

    it("collects children that come before any parent", () => {
        const [a, s, b] = [element("a", true), element("S", false), element("b", true)];
        expect(groupCategoryElements([a, s, b])).toEqual([
            {parent: null, children: [a]},
            {parent: s, children: [b]}
        ]);
    });
});

describe("filterCategoryGroups", () => {
    const element = (title: string, hasParent: boolean) => ({title, hasParent});
    const groups = [
        {parent: element("Average of UNCD", false), children: [element("afm_1", true), element("stylus_1", true)]},
        {parent: element("Average of MCD", false), children: [element("AFM_2", true)]},
        {parent: null, children: [element("tem_3", true)]}
    ];

    it("keeps everything for an empty search", () => {
        expect(filterCategoryGroups(groups, "  ")).toBe(groups);
    });

    it("keeps the matching children, ignoring case, and drops empty groups", () => {
        const filtered = filterCategoryGroups(groups, "afm");
        expect(filtered.map(group => group.children.map(child => child.title))).toEqual([["afm_1"], ["AFM_2"]]);
        expect(filtered[0].parent).toBe(groups[0].parent);
    });

    it("keeps all children of a parent that matches", () => {
        expect(filterCategoryGroups(groups, "uncd")).toEqual([groups[0]]);
    });

    it("finds nothing if nothing matches", () => {
        expect(filterCategoryGroups(groups, "xyz")).toEqual([]);
    });
});
