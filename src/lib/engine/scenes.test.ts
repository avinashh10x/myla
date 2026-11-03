import { describe, expect, it } from "vitest";
import { prepare, buildScene } from "./index";
import { DEFAULT_OPTIONS, STYLES, type Options } from "./options";
import { logoFromPaths, circleD, circleHoleD, rectD } from "./testkit";
import { autoRecipe, parseRecipe, solveRecipe } from "./recipe";
import { evalNum } from "./scene";

const mark = () =>
  logoFromPaths([
    `${circleD(60, 60, 60)}${circleHoleD(60, 60, 28)}`,
    "M150 0H190L230 120H190Z", // slanted bar
    rectD(250, 30, 30, 90),
    rectD(300, 30, 30, 90),
  ]);

const markAfter = () =>
  logoFromPaths([
    `${circleD(60, 60, 60)}${circleHoleD(60, 60, 22)}`, // thicker ring
    "M150 0H195L235 120H195Z", // nudged
    rectD(250, 30, 30, 90),
    rectD(300, 30, 30, 90),
  ]);

const opts = (style: Options["style"]): Options => ({ ...DEFAULT_OPTIONS, style });

describe("scenes", () => {
  const single = prepare(mark(), null, "artboard");
  const pair = prepare(mark(), markAfter(), "artboard");

  for (const s of STYLES) {
    it(`builds "${s.name}"`, () => {
      const project = s.inputs === "pair" ? pair : single;
      const scene = buildScene(project, opts(s.id));
      expect(scene.duration).toBeGreaterThan(1);
      expect(scene.duration).toBeLessThan(90);
      expect(scene.items.length).toBeGreaterThan(3);
      expect(scene.chapters.length).toBeGreaterThan(0);
      for (const it of scene.items) {
        const o = evalNum(it.opacity, scene.duration / 2, 1);
        expect(Number.isFinite(o)).toBe(true);
      }
    });
  }

  it("refuses pair styles without a second logo", () => {
    expect(() => buildScene(single, opts("glide"))).toThrow(/before and an after/);
  });

  it("finds the changes between versions", () => {
    const d = pair.after!.diff;
    const changed = d.changes.filter((c) => c.kind !== "unchanged");
    expect(changed.length).toBe(2);
    expect(d.changes.filter((c) => c.kind === "unchanged").length).toBe(2);
  });

  it("honours an exact requested length", () => {
    const scene = buildScene(single, { ...opts("construct"), length: 7 });
    expect(scene.duration).toBeCloseTo(7);
  });

  it("fits the automatic recipe closely", () => {
    const fit = solveRecipe(single.model, single.analysis, autoRecipe(single.model));
    expect(fit.parts.length).toBe(4);
    expect(fit.score).toBeGreaterThan(0.75);
  });

  it("parses messy AI replies and rejects bad ones", () => {
    const r = parseRecipe('Sure!\n```json\n{"title":"Rings","parts":[{"part":0,"start":"circle","steps":[{"do":"hole","shape":"ellipse","label":"punch"},{"do":"fly"}]},{"part":99,"start":"rect","steps":[]}]}\n```', 4);
    expect(r.parts).toHaveLength(1);
    expect(r.parts[0].steps).toHaveLength(1);
    expect(() => parseRecipe("no json here", 4)).toThrow();
  });

  it("a cut lands on a real edge of the slanted bar", () => {
    const recipe = { title: "bar", parts: [{ part: 1, start: "rect" as const, steps: [{ do: "cut" as const }, { do: "cut" as const }] }] };
    const fit = solveRecipe(single.model, single.analysis, recipe);
    const s = fit.parts[0].stages.map((x) => x.score);
    expect(s[2]).toBeGreaterThan(s[0]);
    expect(s[2]).toBeGreaterThan(0.9);
  });
});
