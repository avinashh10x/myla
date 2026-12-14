import { describe, expect, it } from "vitest";
import type { Bounds, Shape, Subpath } from "./types";
import { applyMatrix, ellipseSubpath, parsePathData, parseTransform, rectSubpath, subpathBounds, transformSubpath } from "./path";
import {
  artboardOf,
  isArtboardBackground,
  isAxisAlignedRect,
  lossWarnings,
  parseLength,
  parseViewBox,
  viewportMatrix,
} from "./import";

const fill = (sub: Subpath, color = "#ffffff"): Shape => ({
  kind: "fill",
  color,
  opacity: 1,
  strokeWidth: 0,
  fillRule: "nonzero",
  subpaths: [{ ...sub, closed: true }],
  bounds: subpathBounds(sub),
});

const VIEWBOX: Bounds = { x: 0, y: 0, w: 200, h: 200 };

describe("isAxisAlignedRect", () => {
  it("accepts a plain rectangle, from <rect> or from path data", () => {
    expect(isAxisAlignedRect(rectSubpath(0, 0, 200, 100))).toBe(true);
    expect(isAxisAlignedRect(parsePathData("M0 0h200v100H0z")[0])).toBe(true);
    // An extra point in the middle of a side is still a rectangle.
    expect(isAxisAlignedRect(parsePathData("M0 0h100h100v100H0z")[0])).toBe(true);
  });

  it("rejects circles, rounded rectangles, tilted squares and other polygons", () => {
    expect(isAxisAlignedRect(ellipseSubpath(100, 100, 80, 80))).toBe(false);
    expect(isAxisAlignedRect(rectSubpath(0, 0, 200, 200, 20))).toBe(false);
    expect(isAxisAlignedRect(transformSubpath(rectSubpath(0, 0, 100, 100), parseTransform("rotate(45)")))).toBe(false);
    expect(isAxisAlignedRect(parsePathData("M0 0h200v100z")[0])).toBe(false);
    expect(isAxisAlignedRect(parsePathData("M0 0h200v100h-100v100h-100z")[0])).toBe(false);
  });
});

describe("isArtboardBackground", () => {
  const bar = fill(parsePathData("M60 100h80v20H60z")[0]);

  it("removes a rectangle that fills the viewBox", () => {
    expect(isArtboardBackground(fill(rectSubpath(0, 0, 200, 200)), 1, VIEWBOX)).toBe(true);
    // Colour does not matter, and neither does a hairline of slack or overshoot.
    expect(isArtboardBackground(fill(rectSubpath(0.5, 0.5, 199, 199), "#102030"), 3, VIEWBOX)).toBe(true);
    expect(isArtboardBackground(fill(rectSubpath(-10, -10, 220, 220)), 1, VIEWBOX)).toBe(true);
  });

  it("keeps a circle badge", () => {
    // <circle cx=100 cy=100 r=80/> with a bar inside. Its bounds are the bounds of everything.
    const badge = fill(ellipseSubpath(100, 100, 80, 80), "#cc0000");
    expect(bar.bounds.w).toBeLessThan(badge.bounds.w);
    expect(isArtboardBackground(badge, 1, VIEWBOX)).toBe(false);
    // Even when the circle touches every edge of the viewBox.
    expect(isArtboardBackground(fill(ellipseSubpath(100, 100, 100, 100)), 1, VIEWBOX)).toBe(false);
  });

  it("keeps a rounded square badge, even one the size of the viewBox", () => {
    expect(isArtboardBackground(fill(rectSubpath(20, 20, 160, 160, 20)), 1, VIEWBOX)).toBe(false);
    expect(isArtboardBackground(fill(rectSubpath(0, 0, 200, 200, 20)), 1, VIEWBOX)).toBe(false);
  });

  it("keeps a square container that does not match the viewBox", () => {
    expect(isArtboardBackground(fill(rectSubpath(20, 20, 160, 160)), 1, VIEWBOX)).toBe(false);
    expect(isArtboardBackground(fill(rectSubpath(0, 0, 200, 150)), 1, VIEWBOX)).toBe(false);
  });

  it("keeps the rectangle when the file states no artboard, or it is the only shape", () => {
    expect(isArtboardBackground(fill(rectSubpath(0, 0, 200, 200)), 1, null)).toBe(false);
    expect(isArtboardBackground(fill(rectSubpath(0, 0, 200, 200)), 0, VIEWBOX)).toBe(false);
  });

  it("keeps strokes and compound shapes", () => {
    const frame: Shape = { ...fill(rectSubpath(0, 0, 200, 200)), kind: "stroke", strokeWidth: 2 };
    expect(isArtboardBackground(frame, 1, VIEWBOX)).toBe(false);
    const withHole = fill(rectSubpath(0, 0, 200, 200));
    withHole.subpaths.push(ellipseSubpath(100, 100, 50, 50));
    expect(isArtboardBackground(withHole, 1, VIEWBOX)).toBe(false);
  });
});

describe("artboardOf", () => {
  it("prefers the viewBox", () => {
    expect(artboardOf("10 20 300 400", "30", "40")).toEqual({ x: 10, y: 20, w: 300, h: 400 });
    expect(parseViewBox("0,0,24,24")).toEqual({ x: 0, y: 0, w: 24, h: 24 });
  });

  it("falls back to width and height", () => {
    expect(artboardOf(null, "120", "80px")).toEqual({ x: 0, y: 0, w: 120, h: 80 });
    expect(artboardOf(null, "1in", "72pt")).toEqual({ x: 0, y: 0, w: 96, h: 96 });
  });

  it("gives up when the size is unknown", () => {
    expect(artboardOf(null, null, null)).toBeNull();
    expect(artboardOf(null, "100%", "100%")).toBeNull();
    expect(artboardOf("0 0 0 10", null, null)).toBeNull();
    expect(parseLength("2em")).toBeNull();
    expect(parseLength("50%", 400)).toBe(200);
  });
});

describe("viewportMatrix (nested <svg>)", () => {
  const at = (m: ReturnType<typeof viewportMatrix>, x: number, y: number) => applyMatrix(m, { x, y });

  it("only moves when there is no viewBox", () => {
    expect(at(viewportMatrix(10, 20, 100, 100, null), 5, 5)).toEqual({ x: 15, y: 25 });
  });

  it("scales the viewBox into width and height", () => {
    const m = viewportMatrix(10, 20, 100, 100, { x: 0, y: 0, w: 50, h: 50 });
    expect(at(m, 0, 0)).toEqual({ x: 10, y: 20 });
    expect(at(m, 50, 50)).toEqual({ x: 110, y: 120 });
  });

  it("honours a viewBox origin", () => {
    const m = viewportMatrix(0, 0, 100, 100, { x: 50, y: 50, w: 100, h: 100 });
    expect(at(m, 50, 50)).toEqual({ x: 0, y: 0 });
  });

  it("keeps the aspect ratio and centres by default", () => {
    const m = viewportMatrix(0, 0, 200, 100, { x: 0, y: 0, w: 50, h: 50 });
    expect(at(m, 0, 0)).toEqual({ x: 50, y: 0 });
    expect(at(m, 50, 50)).toEqual({ x: 150, y: 100 });
  });

  it("supports none, slice and alignment", () => {
    expect(at(viewportMatrix(0, 0, 200, 100, { x: 0, y: 0, w: 50, h: 50 }, "none"), 50, 50)).toEqual({ x: 200, y: 100 });
    expect(at(viewportMatrix(0, 0, 200, 100, { x: 0, y: 0, w: 50, h: 50 }, "xMinYMin meet"), 50, 50)).toEqual({ x: 100, y: 100 });
    expect(at(viewportMatrix(0, 0, 200, 100, { x: 0, y: 0, w: 50, h: 50 }, "xMidYMid slice"), 25, 25)).toEqual({ x: 100, y: 50 });
  });

  it("does not scale when the size is unknown", () => {
    expect(at(viewportMatrix(10, 10, null, null, { x: 5, y: 5, w: 50, h: 50 }), 5, 5)).toEqual({ x: 10, y: 10 });
  });
});

describe("lossWarnings", () => {
  const none = { gradients: 0, clips: 0, masks: 0, outlines: 0, unreadable: 0 };

  it("says nothing when nothing was lost", () => {
    expect(lossWarnings(none)).toEqual([]);
  });

  it("gives one line per kind, with a count", () => {
    const out = lossWarnings({ gradients: 3, clips: 1, masks: 2, outlines: 1, unreadable: 2 });
    expect(out).toHaveLength(5);
    expect(out[0]).toBe("3 shapes use a gradient or pattern. Each one is shown in a single flat colour.");
    expect(out[1]).toBe("1 clip path was ignored. The shapes it trims are shown in full.");
    expect(out[2]).toBe("2 masks were ignored. The shapes they hide or fade are shown in full.");
    expect(out[3]).toMatch(/^1 shape has both a fill and an outline\. Only the fill is kept\./);
    expect(out[4]).toBe("Skipped 2 paths with unreadable data.");
  });

  it("uses no em dashes", () => {
    const all = lossWarnings({ gradients: 1, clips: 2, masks: 1, outlines: 2, unreadable: 1 }).join(" ");
    expect(all).not.toMatch(/\u2014|\u2013/);
  });
});
