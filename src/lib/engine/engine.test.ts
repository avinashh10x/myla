import { describe, expect, it } from "vitest";
import { parsePathData, parseTransform, applyMatrix, flattenSubpath, polygonArea } from "./path";
import { buildModel, UNIT } from "./parts";
import { analyze, fitCircle } from "./analysis";
import { logoFromPaths, circleD, circleHoleD, rectD } from "./testkit";

describe("path parsing", () => {
  it("handles relative commands, implicit linetos and close", () => {
    const [s] = parsePathData("m10 10 20 0 0 20z");
    expect(s.closed).toBe(true);
    expect(s.segs.map((g) => [g.p3.x, g.p3.y])).toEqual([[30, 10], [30, 30], [10, 10]]);
  });

  it("parses compact arc flags", () => {
    const subs = parsePathData("M0 0a10 10 0 1020 0");
    expect(subs[0].segs.length).toBeGreaterThan(0);
    const end = subs[0].segs.at(-1)!.p3;
    expect(end.x).toBeCloseTo(20);
    expect(end.y).toBeCloseTo(0);
  });

  it("converts a full arc circle with the right area", () => {
    const [s] = parsePathData(circleD(0, 0, 100));
    const area = Math.abs(polygonArea(flattenSubpath(s, 0.05)));
    expect(area).toBeCloseTo(Math.PI * 100 * 100, -2);
  });

  it("handles S and T reflections", () => {
    const [s] = parsePathData("M0 0C0 10 10 10 10 0S20 -10 20 0");
    expect(s.segs[1].type).toBe("C");
    if (s.segs[1].type === "C") expect(s.segs[1].c1).toEqual({ x: 10, y: -10 });
    const [q] = parsePathData("M0 0Q5 10 10 0T20 0");
    expect(q.segs).toHaveLength(2);
  });

  it("composes transforms in SVG order", () => {
    const m = parseTransform("translate(10 0) scale(2)");
    expect(applyMatrix(m, { x: 1, y: 1 })).toEqual({ x: 12, y: 2 });
    const r = parseTransform("rotate(90 10 10)");
    const p = applyMatrix(r, { x: 20, y: 10 });
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(20);
  });
});

describe("parts", () => {
  it("normalises size and detects holes", () => {
    const logo = logoFromPaths([`${circleD(50, 50, 50)}${circleHoleD(50, 50, 20)}`]);
    const m = buildModel(logo);
    expect(Math.max(m.logo.bounds.w, m.logo.bounds.h)).toBeCloseTo(UNIT);
    expect(m.parts).toHaveLength(1);
    expect(m.parts[0].holes).toHaveLength(1);
  });

  it("orders separate parts left to right", () => {
    const m = buildModel(logoFromPaths([rectD(200, 0, 50, 50), rectD(0, 0, 50, 50)]));
    expect(m.parts.map((p) => p.bounds.x)).toEqual([0, 800]);
  });
});

describe("analysis", () => {
  it("fits circles exactly", () => {
    const pts = Array.from({ length: 20 }, (_, i) => ({
      x: 5 + 3 * Math.cos(i * 0.2),
      y: -2 + 3 * Math.sin(i * 0.2),
    }));
    const c = fitCircle(pts)!;
    expect(c.cx).toBeCloseTo(5);
    expect(c.cy).toBeCloseTo(-2);
    expect(c.r).toBeCloseTo(3);
  });

  it("finds construction circles and symmetry in a ring", () => {
    const a = analyze(buildModel(logoFromPaths([`${circleD(0, 0, 100)}${circleHoleD(0, 0, 60)}`])));
    expect(a.circles.length).toBeGreaterThanOrEqual(2);
    const radii = a.circles.map((c) => Math.round(c.r)).sort((x, y) => x - y);
    expect(radii[0]).toBeCloseTo(300, -1); // 60/200 * 1000
    expect(radii.at(-1)).toBeCloseTo(500, -1);
    expect(a.symmetry.vertical).toBe(true);
    expect(a.symmetry.horizontal).toBe(true);
  });

  it("detects slanted edges", () => {
    // A parallelogram leaning 30° from vertical.
    const t = Math.tan((30 * Math.PI) / 180) * 100;
    const a = analyze(buildModel(logoFromPaths([`M${t} 0H${t + 40}L40 100H0Z`])));
    expect(a.angles.some((m) => Math.abs(m.deg - 60) < 1)).toBe(true);
    expect(a.symmetry.vertical).toBe(false);
  });

  it("reads a simple wordmark: baseline, x-height, cap height and stems", () => {
    // "Hnn"-like: one tall letter (cap 100) and two short ones (x-height 60), stems 12 wide.
    const H = `${rectD(0, 0, 12, 100)}${rectD(48, 0, 12, 100)}M12 44H48V56H12Z`;
    const n1 = `${rectD(80, 40, 12, 60)}${rectD(110, 40, 12, 60)}M92 40H110V52H92Z`;
    const n2 = `${rectD(140, 40, 12, 60)}${rectD(170, 40, 12, 60)}M152 40H170V52H152Z`;
    const a = analyze(buildModel(logoFromPaths([H, n1, n2])));
    const s = UNIT / 182;
    expect(a.letterParts.length).toBeGreaterThanOrEqual(3);
    expect(a.metrics.baseline).toBeCloseTo(100 * s, 0);
    expect(a.metrics.cap).toBeCloseTo(0, 0);
    expect(a.metrics.xheight).toBeCloseTo(40 * s, 0);
    expect(a.stems.length).toBeGreaterThan(0);
    expect(a.stems[0].width).toBeCloseTo(12 * s, 0);
    expect(a.gaps.length).toBe(2);
  });

  it("recognises golden-ratio circle sizes", () => {
    const phi = (1 + Math.sqrt(5)) / 2;
    const r0 = 200;
    const paths = [0, 1, 2, 3].map((k, i) => circleD(i * 500, 0, r0 / phi ** k));
    const a = analyze(buildModel(logoFromPaths(paths)));
    expect(a.golden).not.toBeNull();
    expect(a.golden!.steps.length).toBeGreaterThanOrEqual(3);
  });
});

describe("import colours", async () => {
  const { isTransparent } = await import("./import");
  it("treats black as visible and only zero alpha as transparent", () => {
    expect(isTransparent("rgb(0, 0, 0)")).toBe(false);
    expect(isTransparent("rgb(10, 20, 0)")).toBe(false);
    expect(isTransparent("rgba(0, 0, 0, 0)")).toBe(true);
    expect(isTransparent("rgba(255, 0, 0, 0.5)")).toBe(false);
    expect(isTransparent("rgb(0 0 0 / 0)")).toBe(true);
    expect(isTransparent("rgb(0 0 0 / 0%)")).toBe(true);
    expect(isTransparent("#000000")).toBe(false);
  });
});

describe("circle accuracy", () => {
  it("does not invent circles on a squircle (superellipse corners)", () => {
    // rounded-square with long, flat-ish Bézier corners: looks round, is not circular
    const sq = "M100 0C170 0 200 30 200 100C200 170 170 200 100 200C30 200 0 170 0 100C0 30 30 0 100 0Z";
    const a = analyze(buildModel(logoFromPaths([sq])));
    expect(a.circles).toHaveLength(0);
  });

  it("does not invent circles on a free-form wave", () => {
    const wave = "M0 50C40 0 80 0 120 40C160 80 200 90 240 40L240 120L0 120Z";
    const a = analyze(buildModel(logoFromPaths([wave])));
    expect(a.circles).toHaveLength(0);
  });

  it("finds a true circle to within a fraction of a unit", () => {
    const a = analyze(buildModel(logoFromPaths([circleD(500, 500, 400), rectD(0, 0, 1000, 10)])));
    const c = a.circles[0];
    // logo spans 0..1000 wide, so units are 1:1
    expect(Math.abs(c.cx - 500)).toBeLessThan(0.2);
    expect(Math.abs(c.r - 400)).toBeLessThan(0.2);
  });
});
