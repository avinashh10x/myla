import { describe, expect, it } from "vitest";
import type { Analysis } from "./analysis";
import { MIN_RADIUS, NO_EDITS, applyEdits, describeSelection, nudgeEdits, selectableIds, stepSelection, type Edits } from "./edits";

const base = {
  guides: [
    { id: "h", at: { x: 0, y: 100 }, theta: 0, kind: "metric", label: "Baseline", tier: 1 },
    { id: "v", at: { x: 50, y: 0 }, theta: Math.PI / 2, kind: "edge", tier: 1 },
    { id: "d", at: { x: 10, y: 10 }, theta: Math.PI / 4, kind: "edge", tier: 1 },
  ],
  circles: [{ id: "c", cx: 20, cy: 30, r: 10, spans: [], whole: true, tier: 1, parts: [] }],
  centers: [],
  metrics: {},
} as unknown as Analysis;

describe("nudging guides with the keyboard", () => {
  it("moves a horizontal guide up and down only", () => {
    expect(nudgeEdits(base, NO_EDITS, "h", { dx: 5 })).toBe(NO_EDITS);
    expect(nudgeEdits(base, NO_EDITS, "h", { dx: 5, dy: -2 }).moved).toEqual({ h: { y: 98 } });
  });

  it("moves a vertical guide sideways only", () => {
    expect(nudgeEdits(base, NO_EDITS, "v", { dy: 5 })).toBe(NO_EDITS);
    expect(nudgeEdits(base, NO_EDITS, "v", { dx: 3 }).moved).toEqual({ v: { x: 53 } });
  });

  it("moves a slanted guide and a circle both ways", () => {
    expect(nudgeEdits(base, NO_EDITS, "d", { dx: 1, dy: 2 }).moved).toEqual({ d: { x: 11, y: 12 } });
    expect(nudgeEdits(base, NO_EDITS, "c", { dx: 1 }).moved).toEqual({ c: { x: 21, y: 30 } });
  });

  it("adds each step to the last one", () => {
    let e: Edits = NO_EDITS;
    for (let i = 0; i < 3; i++) e = nudgeEdits(base, e, "h", { dy: 10 });
    expect(e.moved.h).toEqual({ y: 130 });
    expect(applyEdits(base, e).guides[0].at).toEqual({ x: 0, y: 130 });
  });

  it("changes a circle's radius, keeps its place, and stops at the smallest size", () => {
    let e = nudgeEdits(base, NO_EDITS, "c", { dr: 4 });
    expect(e.moved).toEqual({ c: { r: 14 } });
    e = nudgeEdits(base, e, "c", { dr: -100 });
    expect(e.moved.c.r).toBe(MIN_RADIUS);
    expect(nudgeEdits(base, e, "c", { dr: -1 })).toBe(e);
    // a guide has no radius
    expect(nudgeEdits(base, NO_EDITS, "h", { dr: 4 })).toBe(NO_EDITS);
  });

  it("moves guides and circles the user added", () => {
    const e: Edits = {
      ...NO_EDITS,
      addedGuides: [{ id: "u1", at: { x: 1, y: 2 }, theta: 0, kind: "edge", tier: 1 }],
      addedCircles: [{ id: "u2", cx: 5, cy: 6, r: 7, spans: [], whole: true, tier: 1, parts: [] }],
    };
    expect(nudgeEdits(base, e, "u1", { dy: 1 }).moved).toEqual({ u1: { y: 3 } });
    expect(nudgeEdits(base, e, "u2", { dy: 1, dr: 1 }).moved).toEqual({ u2: { x: 5, y: 7, r: 8 } });
  });

  it("leaves unknown and hidden items alone", () => {
    expect(nudgeEdits(base, NO_EDITS, "nope", { dx: 1, dy: 1 })).toBe(NO_EDITS);
    const hidden = { ...NO_EDITS, hidden: ["h"] };
    expect(nudgeEdits(base, hidden, "h", { dy: 1 })).toBe(hidden);
  });
});

describe("choosing a guide with the keyboard", () => {
  it("goes through guides, then circles, and stops at either end", () => {
    expect(selectableIds(base)).toEqual(["h", "v", "d", "c"]);
    expect(stepSelection(base, null, 1)).toBe("h");
    expect(stepSelection(base, null, -1)).toBe("c");
    expect(stepSelection(base, "d", 1)).toBe("c");
    expect(stepSelection(base, "c", 1)).toBeNull();
    expect(stepSelection(base, "h", -1)).toBeNull();
    expect(stepSelection(base, "gone", 1)).toBe("h");
    expect(stepSelection({ ...base, guides: [], circles: [] }, null, 1)).toBeNull();
  });

  it("skips what the edits have hidden", () => {
    expect(selectableIds(applyEdits(base, { ...NO_EDITS, hidden: ["v"] }))).toEqual(["h", "d", "c"]);
  });

  it("names the selection", () => {
    expect(describeSelection(base, "h")).toBe("Horizontal guide, Baseline, 1 of 3");
    expect(describeSelection(base, "v")).toBe("Vertical guide, 2 of 3");
    expect(describeSelection(base, "c")).toBe("Circle 1 of 1");
    expect(describeSelection(base, null)).toBe("");
  });
});
