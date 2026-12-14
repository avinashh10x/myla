import { describe, expect, it } from "vitest";
import { prepare, buildScene } from "./index";
import { DEFAULT_OPTIONS, STYLES, type Options } from "./options";
import { appearsAt, changedKeys, replayPoint } from "./replay";
import { cameraAt, evalNum } from "./scene";
import { logoFromPaths, circleD, circleHoleD, rectD } from "./testkit";

const mark = (hole = 28, shift = 0) =>
  logoFromPaths([`${circleD(60, 60, 60)}${circleHoleD(60, 60, hole)}`, `M150 0H${190 + shift}L${230 + shift} 120H190Z`, rectD(250, 30, 30, 90), rectD(300, 30, 30, 90)]);
const single = prepare(mark(), null, "artboard");
const pair = prepare(mark(), mark(22, 5), "artboard");
const scene = (o: Partial<Options> = {}) => buildScene(single, { ...DEFAULT_OPTIONS, ...o });

describe("changedKeys", () => {
  it("names what changed, with layers and colours one by one", () => {
    const a = DEFAULT_OPTIONS;
    expect(changedKeys(a, a)).toEqual([]);
    expect(changedKeys(a, { ...a })).toEqual([]);
    expect(changedKeys(a, { ...a, layers: { ...a.layers }, colors: {} })).toEqual([]);
    expect(changedKeys(a, { ...a, theme: "ink", margin: 0.3 }).sort()).toEqual(["margin", "theme"]);
    expect(changedKeys(a, { ...a, layers: { ...a.layers, circles: false, labels: false } }).sort()).toEqual(["layers.circles", "layers.labels"]);
    expect(changedKeys(a, { ...a, colors: { guide: "#123456" } })).toEqual(["colors.guide"]);
    expect(changedKeys({ ...a, colors: { guide: "#123456", bg: "#ffffff" } }, a).sort()).toEqual(["colors.bg", "colors.guide"]);
    expect(changedKeys(a, { ...a, hold: 2, length: 8 }).sort()).toEqual(["hold", "length"]);
  });

  it("leaves Loop out, so the timeline's loop button never replays", () => {
    expect(changedKeys(DEFAULT_OPTIONS, { ...DEFAULT_OPTIONS, loop: false })).toEqual([]);
  });
});

describe("replayPoint", () => {
  it("starts at 0 for anything that changes the whole picture", () => {
    const sc = scene();
    for (const key of ["style", "theme", "aspect", "density", "focus", "margin", "length", "speed", "backdrop", "lineWeight", "startDelay", "pairAlign", "colors.bg", "colors.fill", "something-new"])
      expect(replayPoint(sc, [key]), key).toBe(0);
    expect(replayPoint(sc, [])).toBe(0);
  });

  it("starts just before a layer first shows", () => {
    const sc = scene();
    for (const layer of ["circles", "outline", "anchors", "handles", "fill", "measures"]) {
      const at = replayPoint(sc, [`layers.${layer}`]);
      const items = sc.items.filter((it) => it.layer === layer);
      expect(items.length, layer).toBeGreaterThan(0);
      expect(at, layer).toBeGreaterThan(0);
      expect(at).toBeLessThan(sc.duration - 0.5);
      // nothing of that layer is on screen yet at that point, and something is two seconds later
      const visible = (t: number) =>
        items.some((it) => evalNum(it.opacity, t, 1) > 0.002 && (it.type === "path" ? evalNum(it.stroke ? it.draw : it.fillOpacity, t, 1) > 0.002 : it.type === "dot" ? evalNum(it.scale, t, 1) > 0.002 : !("draw" in it) || evalNum(it.draw, t, 1) > 0.002));
      expect(visible(at), layer).toBe(false);
      expect(visible(at + 2), layer).toBe(true);
    }
    // the fill comes last in Construction, the circles early
    expect(replayPoint(sc, ["layers.fill"])).toBeGreaterThan(replayPoint(sc, ["layers.circles"]));
  });

  it("starts at 0 when the layer shows from the very start, was switched off, or is not in the style", () => {
    expect(replayPoint(scene(), ["layers.guides"])).toBe(0); // guides open Construction
    expect(replayPoint(scene({ layers: { ...DEFAULT_OPTIONS.layers, circles: false } }), ["layers.circles"])).toBe(0);
    expect(replayPoint(scene({ style: "continuous" }), ["layers.measures"])).toBe(0);
  });

  it("uses the earliest moment when several settings changed, and 0 if any of them has none", () => {
    const sc = scene();
    const circles = replayPoint(sc, ["layers.circles"]), fill = replayPoint(sc, ["layers.fill"]);
    expect(replayPoint(sc, ["layers.fill", "layers.circles"])).toBe(Math.min(circles, fill));
    expect(replayPoint(sc, ["layers.fill", "theme"])).toBe(0);
  });

  it("starts shortly before the end for the hold", () => {
    for (const hold of [1, 3, 5]) {
      const sc = scene({ hold });
      const at = replayPoint(sc, ["hold"]);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(sc.duration - hold - 1);
      expect(at).toBeGreaterThan(sc.duration - hold - 5);
    }
    // a very short animation just starts over
    expect(replayPoint({ ...scene({ hold: 1 }), duration: 1.2 }, ["hold"])).toBe(0);
  });

  it("starts before the first close-up for the camera, and before the tool or titles show", () => {
    const sc = buildScene(pair, { ...DEFAULT_OPTIONS, style: "glide" });
    const cam = replayPoint(sc, ["camera"]);
    expect(cam).toBeGreaterThan(0);
    // still on the whole logo at that point, and somewhere else soon after
    expect(cameraAt(sc, cam)).toEqual(cameraAt(sc, 0));
    expect(cameraAt(sc, cam + 2.5)).not.toEqual(cameraAt(sc, 0));
    expect(replayPoint(buildScene(pair, { ...DEFAULT_OPTIONS, style: "glide", camera: false }), ["camera"])).toBe(0);
    // the tool and the first title are there from the start
    expect(replayPoint(scene(), ["tool"])).toBe(0);
    expect(replayPoint(scene(), ["toolSize"])).toBe(0);
    expect(replayPoint(scene(), ["titles"])).toBe(0);
    expect(replayPoint(scene({ tool: "none" }), ["tool"])).toBe(0);
  });

  it("always gives a time inside the scene, for every style and setting", () => {
    const keys = ["tool", "toolSize", "titles", "textSize", "camera", "hold", "theme", ...Object.keys(DEFAULT_OPTIONS.layers).map((k) => `layers.${k}`)];
    for (const p of [single, pair])
      for (const s of STYLES.filter((x) => x.inputs !== "pair" || p.after))
        for (const extra of [{}, { hold: 4, startDelay: 2 }, { length: 3 }]) {
          const sc = buildScene(p, { ...DEFAULT_OPTIONS, style: s.id, ...extra });
          for (const key of keys) {
            const at = replayPoint(sc, [key]);
            expect(Number.isFinite(at)).toBe(true);
            expect(at).toBeGreaterThanOrEqual(0);
            expect(at).toBeLessThanOrEqual(sc.duration - 0.5);
          }
        }
  });

  it("follows the start delay", () => {
    const plain = replayPoint(scene(), ["layers.fill"]);
    expect(replayPoint(scene({ startDelay: 2 }), ["layers.fill"])).toBeCloseTo(plain + 2, 6);
  });
});

describe("steps switched on and off", () => {
  const a = DEFAULT_OPTIONS;

  it("names each step that was toggled, and nothing when the list only changed order", () => {
    expect(changedKeys(a, { ...a, skip: [] })).toEqual([]);
    expect(changedKeys(a, { ...a, skip: ["construct:guides"] })).toEqual(["skip.construct:guides"]);
    expect(changedKeys({ ...a, skip: ["x", "y"] }, { ...a, skip: ["y", "x"] })).toEqual([]);
    expect(changedKeys({ ...a, skip: ["x", "y"] }, { ...a, skip: ["y", "z"] }).sort()).toEqual(["skip.x", "skip.z"]);
    // settings saved before steps could be skipped have no list at all
    expect(changedKeys({ ...a, skip: undefined as unknown as string[] }, { ...a, skip: ["x"] })).toEqual(["skip.x"]);
  });

  it("plays from just before a step that was switched back on", () => {
    const sc = scene();
    const outline = sc.chapters.find((c) => c.label === "Outline")!;
    expect(replayPoint(sc, [`skip.${outline.id}`])).toBeCloseTo(outline.t - 0.5, 6);
  });

  it("plays from the kept step before one that was switched off, at most a couple of seconds ahead of the cut", () => {
    const full = scene();
    const [guides, circles, outline] = ["Guides", "Circles", "Outline"].map((l) => full.chapters.find((c) => c.label === l)!);
    const sc = scene({ skip: [outline.id] });
    const cut = sc.chapters.find((c) => c.id === outline.id)!;
    expect(cut.skipped).toBe(true);
    const at = replayPoint(sc, [`skip.${outline.id}`]);
    expect(at).toBeLessThan(cut.t);
    expect(at).toBeGreaterThanOrEqual(Math.max(sc.chapters.find((c) => c.id === circles.id)!.t, cut.t - 2) - 0.5 - 1e-9);
    // with the step before it skipped too, it reaches back to the one that still plays
    const two = scene({ skip: [circles.id, outline.id] });
    const at2 = replayPoint(two, [`skip.${outline.id}`]);
    expect(at2).toBeGreaterThanOrEqual(0);
    expect(at2).toBeLessThan(two.chapters.find((c) => c.id === outline.id)!.t);
    // the first step switched off: there is nothing before it, so start at the beginning
    expect(replayPoint(scene({ skip: [guides.id] }), [`skip.${guides.id}`])).toBe(0);
  });

  it("starts at 0 for a step the scene does not have, and always lands inside the scene", () => {
    expect(replayPoint(scene(), ["skip.letters:letter-9"])).toBe(0);
    for (const p of [single, pair])
      for (const s of STYLES.filter((x) => x.inputs !== "pair" || p.after)) {
        const ids = buildScene(p, { ...DEFAULT_OPTIONS, style: s.id }).chapters.map((c) => c.id);
        for (const skip of [[], ids.slice(0, 1), ids])
          for (const extra of [{}, { hold: 4, startDelay: 2 }, { length: 3 }]) {
            const sc = buildScene(p, { ...DEFAULT_OPTIONS, style: s.id, skip, ...extra });
            for (const id of ids) {
              const at = replayPoint(sc, [`skip.${id}`]);
              expect(Number.isFinite(at)).toBe(true);
              expect(at).toBeGreaterThanOrEqual(0);
              expect(at).toBeLessThanOrEqual(sc.duration - 0.5);
            }
          }
      }
  });
});

describe("appearsAt", () => {
  it("is null for something that never shows and 0 for something always there", () => {
    const base = { id: "x", layer: "guides" as const, type: "seg" as const, a: { x: 0, y: 0 }, b: { x: 1, y: 1 }, stroke: "#000", strokeWidth: 1 };
    expect(appearsAt(base)).toBe(0);
    expect(appearsAt({ ...base, opacity: [{ t: 0, v: 0 }, { t: 5, v: 0 }] })).toBeNull();
    expect(appearsAt({ ...base, opacity: [{ t: 0, v: 0 }, { t: 2, v: 0 }, { t: 3, v: 1 }], draw: [{ t: 0, v: 0 }, { t: 4, v: 0 }, { t: 5, v: 1 }] })).toBe(4);
  });
});
