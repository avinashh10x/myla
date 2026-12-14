import { describe, expect, it } from "vitest";
import { prepare, buildScene, type Project } from "./index";
import { DEFAULT_OPTIONS, STYLES, mergeOptions, type Options } from "./options";
import { sceneSignature } from "./controls";
import { exportAnimatedSvg } from "./export";
import { cameraAt, evalIndex, evalNum, evalPt, type Scene, type Track, type Ring } from "./scene";
import { SKIP_BLEND, applySkip, skipWarp, withIds } from "./skip";
import { logoFromPaths, circleD, circleHoleD, rectD } from "./testkit";
import type { Pt } from "./types";

const mark = (hole = 28, shift = 0) =>
  logoFromPaths([`${circleD(60, 60, 60)}${circleHoleD(60, 60, hole)}`, `M150 0H${190 + shift}L${230 + shift} 120H190Z`, rectD(250, 30, 30, 90), rectD(300, 30, 30, 90)]);
const single = prepare(mark(), null, "artboard");
const pair = prepare(mark(), mark(22, 5), "artboard");

/** Every style with every kind of input it takes. */
const CASES: [string, Project, Options["style"]][] = STYLES.flatMap((s) => [
  ...(s.inputs !== "pair" ? [[`${s.name}, one logo`, single, s.id] as [string, Project, Options["style"]]] : []),
  ...(s.inputs !== "one" ? [[`${s.name}, two versions`, pair, s.id] as [string, Project, Options["style"]]] : []),
]);

/** A small seeded generator, so a failure can be repeated. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Some skip lists for a scene: each step alone, everything, and a few random picks. */
function skipSets(scene: Scene, seed: number): string[][] {
  const ids = scene.chapters.map((c) => c.id);
  const r = rng(seed);
  const sets: string[][] = [ids, ids.slice(0, -1), ...ids.slice(0, -1).map((id) => [id])];
  for (let i = 0; i < 6; i++) sets.push(ids.filter(() => r() < 0.5));
  return sets.filter((s) => s.length);
}

/** Everything the renderer reads at time `t`, as a flat list of numbers. */
function frameAt(scene: Scene, t: number): number[] {
  const cam = cameraAt(scene, t);
  const out = [cam.x, cam.y, cam.zoom];
  for (const it of scene.items) {
    const r = it as unknown as Record<string, unknown>;
    out.push(evalNum(it.opacity, t, 1));
    for (const k of ["draw", "fillOpacity", "scale", "press"]) if (Array.isArray(r[k])) out.push(evalNum(r[k] as Track<number>, t, 0));
    for (const k of ["pos", "move"])
      if (Array.isArray(r[k])) {
        const p = evalPt(r[k] as Track<Pt>, t, { x: 0, y: 0 });
        out.push(p.x, p.y);
      }
    if (it.type === "morph") {
      const { i, u } = evalIndex(it.shapes, t);
      const a = it.shapes[i].v, b = it.shapes[Math.min(i + 1, it.shapes.length - 1)].v;
      a.forEach((ring: Ring, ri) => ring.forEach((p, pi) => out.push(p.x + (b[ri][pi].x - p.x) * u, p.y + (b[ri][pi].y - p.y) * u)));
    }
  }
  return out;
}

const worstGap = (a: number[], b: number[]) => {
  expect(a.length).toBe(b.length);
  let worst = 0;
  for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]));
  return worst;
};

const allKeyTimes = (scene: Scene) => {
  const tracks: Track<unknown>[] = [scene.camera.x, scene.camera.y, scene.camera.zoom];
  for (const it of scene.items) for (const v of Object.values(it)) if (Array.isArray(v) && v.length && typeof v[0] === "object" && v[0] && "t" in v[0] && "v" in v[0]) tracks.push(v as Track<unknown>);
  return tracks.map((tr) => tr.map((k) => k.t));
};

// ---------- the time map ----------

describe("skipWarp", () => {
  it("changes nothing when no step is skipped", () => {
    const w = skipWarp([0.3, 2, 5], [false, false, false], 9);
    expect(w.duration).toBe(9);
    for (const t of [-1, 0, 0.1, 0.3, 1.7, 5, 8.99, 9, 12]) expect(w.at(t)).toBeCloseTo(t, 12);
  });

  it("squeezes a skipped step to the blend and leaves the rest at its own rate", () => {
    const w = skipWarp([1, 3, 7], [false, true, false], 10);
    expect(w.duration).toBeCloseTo(10 - 4 + SKIP_BLEND, 12);
    expect(w.at(0)).toBe(0);
    expect(w.at(1)).toBeCloseTo(1, 12);
    expect(w.at(3)).toBeCloseTo(3, 12);
    expect(w.at(5)).toBeCloseTo(3 + SKIP_BLEND / 2, 12); // halfway through the skipped step
    expect(w.at(7)).toBeCloseTo(3 + SKIP_BLEND, 12);
    expect(w.at(8.5) - w.at(7)).toBeCloseTo(1.5, 12);
    expect(w.at(10)).toBeCloseTo(w.duration, 12);
    // after the end time runs on at its normal rate
    expect(w.at(11.5)).toBeCloseTo(w.duration + 1.5, 12);
  });

  it("gives a run of skipped steps one blend between them", () => {
    const w = skipWarp([0, 2, 4, 6], [true, true, true, false], 8);
    expect(w.at(6)).toBeCloseTo(SKIP_BLEND, 12);
    expect(w.at(2)).toBeCloseTo(SKIP_BLEND / 3, 12);
    expect(w.duration).toBeCloseTo(SKIP_BLEND + 2, 12);
  });

  it("never makes a short step longer", () => {
    const w = skipWarp([1, 1.05, 4], [true, false, false], 6);
    expect(w.at(1.05) - w.at(1)).toBeCloseTo(0.05, 12);
    expect(w.duration).toBeCloseTo(6, 12);
  });

  it("never skips the last step, so there is always something to play", () => {
    const w = skipWarp([0.5, 2, 5], [true, true, true], 8);
    expect(w.at(8) - w.at(5)).toBeCloseTo(3, 12);
    expect(w.duration).toBeCloseTo(0.5 + SKIP_BLEND + 3, 12);
    expect(skipWarp([0], [true], 4).duration).toBe(4);
    expect(skipWarp([], [], 4).duration).toBe(4);
  });

  it("always runs forwards, from 0 to the new length, for any steps and any pick", () => {
    const r = rng(7);
    for (let round = 0; round < 300; round++) {
      const end = 1 + r() * 30;
      const n = 1 + Math.floor(r() * 12);
      // sorted, sometimes two at the same time, sometimes one at 0 or at the very end
      const starts = Array.from({ length: n }, () => (r() < 0.1 ? 0 : r() < 0.05 ? end : Math.round(r() * end * 20) / 20)).sort((a, b) => a - b);
      const flags = starts.map(() => r() < 0.6);
      const w = skipWarp(starts, flags, end);
      expect(w.duration).toBeGreaterThan(0);
      expect(w.duration).toBeLessThanOrEqual(end + 1e-9);
      expect(w.at(0)).toBe(0);
      expect(w.at(end)).toBeCloseTo(w.duration, 9);
      let prevT = -0.5, prev = w.at(prevT);
      for (let i = 0; i <= 400; i++) {
        const t = -0.5 + ((end + 1) * i) / 400;
        const v = w.at(t);
        expect(Number.isFinite(v)).toBe(true);
        if (t > prevT) expect(v).toBeGreaterThan(prev);
        // and never faster than real time
        expect(v - prev).toBeLessThanOrEqual(t - prevT + 1e-9);
        prevT = t;
        prev = v;
      }
      // every step start stays in order
      const mapped = starts.map(w.at);
      for (let i = 1; i < mapped.length; i++) expect(mapped[i]).toBeGreaterThanOrEqual(mapped[i - 1]);
    }
  });
});

// ---------- step ids ----------

describe("step ids", () => {
  it("come from the style, the label and a count, never from time", () => {
    const ids = (k: number) => withIds("letters", [{ t: 0.3 * k, label: "Letter 1" }, { t: 2 * k, label: "Letter 2" }, { t: 3 * k, label: "Logo" }, { t: 4 * k, label: "Logo" }, { t: 5 * k, label: "φ → ?" }, { t: 6 * k, label: "***" }], 10 * k).map((c) => c.id);
    expect(ids(1)).toEqual(["letters:letter-1", "letters:letter-2", "letters:logo", "letters:logo.2", "letters:φ", "letters:step"]);
    expect(ids(2.5)).toEqual(ids(1));
  });

  it("keeps steps in story order and inside the scene", () => {
    const cs = withIds("construct", [{ t: 0.3, label: "Guides" }, { t: 0, label: "Circles" }, { t: 4, label: "Outline" }, { t: 99, label: "Fill" }], 9);
    expect(cs.map((c) => c.label)).toEqual(["Guides", "Circles", "Outline", "Fill"]);
    expect(cs.map((c) => c.t)).toEqual([0.3, 0.3, 4, 9]);
  });

  for (const [name, project, style] of CASES)
    it(`${name}: unique, and the same whatever the timing and look settings`, () => {
      const o: Options = { ...DEFAULT_OPTIONS, style };
      const base = buildScene(project, o).chapters.map((c) => c.id);
      expect(base.length).toBeGreaterThan(1);
      expect(new Set(base).size).toBe(base.length);
      for (const id of base) expect(id.startsWith(`${style}:`)).toBe(true);
      const variants: Partial<Options>[] = [
        { speed: 0.5 }, { speed: 2 }, { length: 5 }, { length: 30, hold: 3, startDelay: 2 }, { theme: "ink" }, { aspect: "9:16", margin: 0.5 },
        { tool: "none", camera: false, titles: false }, { lineWeight: 2, textSize: 1.5, backdrop: "grid" }, { loop: false },
        { skip: base.slice(0, 1) }, { skip: base },
      ];
      for (const v of variants) expect(buildScene(project, { ...o, ...v }).chapters.map((c) => c.id), JSON.stringify(v)).toEqual(base);
      // Detail and the layer switches may add or drop a step, but a step that stays keeps its id
      for (const v of [{ density: "minimal" }, { density: "dense" }, { layers: { ...o.layers, circles: false, guides: false, labels: false } }] as Partial<Options>[]) {
        const now = buildScene(project, { ...o, ...v }).chapters;
        const before = buildScene(project, o).chapters;
        for (const c of now) {
          const was = before.find((b) => b.id === c.id);
          if (was) expect(was.label).toBe(c.label);
        }
      }
    });
});

// ---------- whole scenes ----------

describe("skipping steps", () => {
  // Skipping keeps the final frame only if the full scene is at rest when it ends. This holds the stories to that.
  it("no style leaves anything moving after its end, at any pace", () => {
    for (const [name, project, style] of CASES)
      for (const speed of [0.5, 1, 1.6, 2]) {
        const sc = buildScene(project, { ...DEFAULT_OPTIONS, style, speed });
        expect(Math.max(...allKeyTimes(sc).flat()), `${name} at pace ${speed}`).toBeLessThanOrEqual(sc.duration + 1e-9);
      }
  });

  it("is off by default, and old or broken saved settings load without it", () => {
    expect(DEFAULT_OPTIONS.skip).toEqual([]);
    expect(mergeOptions({ style: "golden" }).skip).toEqual([]);
    expect(mergeOptions({ skip: "construct:guides" }).skip).toEqual([]);
    expect(mergeOptions({ skip: ["construct:guides", 4, null, "", "construct:guides", { id: 1 }, "letters:letter-2"] }).skip).toEqual(["construct:guides", "letters:letter-2"]);
    expect(mergeOptions({ skip: ["x".repeat(500)] }).skip).toEqual([]);
  });

  for (const [name, project, style] of CASES)
    describe(name, () => {
      const o: Options = { ...DEFAULT_OPTIONS, style };
      const full = buildScene(project, o);
      const ids = full.chapters.map((c) => c.id);
      const last = ids[ids.length - 1];

      it("ignores ids it does not have, and the id of the last step", () => {
        for (const skip of [["nope"], ["other-style:guides", "construct:nothing"], [last], [last, "nope"]]) {
          const sc = buildScene(project, { ...o, skip });
          expect(sceneSignature(sc)).toBe(sceneSignature(full));
          expect(sc.chapters).toEqual(full.chapters);
        }
      });

      it("ends on the same frame as the full animation, whatever is skipped", () => {
        const sets = skipSets(full, 11);
        const timings: Partial<Options>[] = [{}, { length: 6 }, { hold: 2, startDelay: 1.25 }, { length: 12, hold: 1, startDelay: 0.5, speed: 1.6 }];
        for (const timing of timings) {
          const whole = buildScene(project, { ...o, ...timing });
          const want = frameAt(whole, whole.duration);
          for (const skip of sets) {
            const sc = buildScene(project, { ...o, ...timing, skip });
            expect(sc.duration).toBeGreaterThan(0);
            expect(sc.items.map((it) => it.id)).toEqual(whole.items.map((it) => it.id));
            expect(worstGap(frameAt(sc, sc.duration), want), `${JSON.stringify(timing)} ${skip.join(",")}`).toBeLessThan(1e-6);
            // and it starts on the same frame too
            expect(worstGap(frameAt(sc, 0), frameAt(whole, 0))).toBeLessThan(1e-6);
          }
        }
      });

      it("gets shorter, keeps every step listed, and marks the skipped ones", () => {
        for (const skip of skipSets(full, 3)) {
          const sc = buildScene(project, { ...o, skip });
          expect(sc.chapters.map((c) => c.id)).toEqual(ids);
          expect(sc.chapters.map((c) => !!c.skipped)).toEqual(ids.map((id, i) => i < ids.length - 1 && skip.includes(id)));
          expect(sc.duration).toBeLessThanOrEqual(full.duration + 1e-9);
          expect(sc.loop).toBe(full.loop);
          // steps stay in order and inside the scene
          sc.chapters.forEach((c, i) => {
            expect(c.t).toBeGreaterThanOrEqual(i ? sc.chapters[i - 1].t : 0);
            expect(c.t).toBeLessThanOrEqual(sc.duration);
          });
          // a kept step is as long as it was
          sc.chapters.forEach((c, i) => {
            if (c.skipped) return;
            const len = (list: Scene) => (i + 1 < ids.length ? list.chapters[i + 1].t : list.duration) - list.chapters[i].t;
            expect(len(sc)).toBeCloseTo(len(full), 6);
          });
          // key times keep their order in every track
          const was = allKeyTimes(full), now = allKeyTimes(sc);
          expect(now.length).toBe(was.length);
          now.forEach((ts, n) => {
            for (let i = 1; i < ts.length; i++) {
              expect(Number.isFinite(ts[i])).toBe(true);
              expect(Math.sign(ts[i] - ts[i - 1])).toBe(Math.sign(was[n][i] - was[n][i - 1]));
            }
          });
        }
      });

      it("with everything skipped, plays a short reveal of the finished logo", () => {
        const sc = buildScene(project, { ...o, skip: ids });
        const lastLen = full.duration - full.chapters[full.chapters.length - 1].t;
        expect(sc.chapters.filter((c) => !c.skipped).map((c) => c.id)).toEqual([last]);
        expect(sc.duration).toBeGreaterThan(1);
        expect(sc.duration).toBeLessThanOrEqual(full.chapters[0].t + SKIP_BLEND + lastLen + 1e-6);
      });

      it("skips first, then fits the length, then adds the wait and the hold", () => {
        const skip = ids.slice(0, 1);
        const cut = buildScene(project, { ...o, skip });
        // a fixed length stays that length
        for (const length of [4, 10, 25]) {
          const sc = buildScene(project, { ...o, skip, length });
          expect(sc.duration).toBeCloseTo(length, 6);
          expect(sc.chapters.map((c) => c.t / length)).toEqual(cut.chapters.map((c) => expect.closeTo(c.t / cut.duration, 6)));
          for (const ts of allKeyTimes(sc)) for (const t of ts) expect(t).toBeLessThanOrEqual(Math.max(length, ...allKeyTimes(buildScene(project, { ...o, length })).flat()) + 1e-6);
        }
        // the wait and the hold go around the shortened animation
        for (const length of [null, 8]) {
          const plain = buildScene(project, { ...o, skip, length });
          const sc = buildScene(project, { ...o, skip, length, startDelay: 1.5, hold: 2 });
          expect(sc.duration).toBeCloseTo(plain.duration + 3.5, 6);
          expect(sc.chapters.map((c) => c.t)).toEqual(plain.chapters.map((c) => expect.closeTo(c.t + 1.5, 6)));
          expect(worstGap(frameAt(sc, 0.9), frameAt(plain, 0))).toBeLessThan(1e-6);
          expect(worstGap(frameAt(sc, plain.duration / 2 + 1.5), frameAt(plain, plain.duration / 2))).toBeLessThan(1e-6);
        }
        // Pace applies before the cut: a slower pace makes the kept steps longer, not the blend
        const slow = buildScene(project, { ...o, skip, speed: 0.5 });
        expect(slow.duration).toBeGreaterThan(cut.duration * 1.2);
      });

      it("exports an animated SVG with clean, ordered keyframes", () => {
        for (const skip of [ids, ...skipSets(full, 5).slice(-4)]) {
          for (const timing of [{}, { length: 5, hold: 1, startDelay: 0.5 }] as Partial<Options>[]) {
            const svg = exportAnimatedSvg(buildScene(project, { ...o, ...timing, skip }), 1000, undefined, { prefix: "t" });
            expect(svg.startsWith("<svg")).toBe(true);
            expect(svg).not.toMatch(/NaN|undefined|Infinity/);
            const css = svg.slice(svg.indexOf("<style>") + 7, svg.indexOf("</style>"));
            const blocks = css.split("@keyframes ").slice(1);
            expect(blocks.length).toBeGreaterThan(0);
            for (const b of blocks) {
              const stops = [...b.matchAll(/(?:^[^{]*\{|\})([\d.]+)%\{/g)].map((m) => +m[1]);
              expect(stops[0]).toBe(0);
              expect(stops[stops.length - 1]).toBe(100);
              for (let i = 1; i < stops.length; i++) expect(stops[i], b.slice(0, 40)).toBeGreaterThan(stops[i - 1]);
            }
            for (const m of svg.matchAll(/keyTimes="([^"]+)"/g)) {
              const ts = m[1].split(";").map(Number);
              expect(ts[0]).toBe(0);
              expect(ts[ts.length - 1]).toBe(1);
              for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThanOrEqual(ts[i - 1]);
            }
          }
        }
      });
    });

  it("leaves a scene alone when the list is empty or missing", () => {
    const full = buildScene(single, DEFAULT_OPTIONS);
    expect(applySkip(full, [])).toBe(full);
    expect(applySkip(full, undefined)).toBe(full);
    expect(sceneSignature(buildScene(single, { ...DEFAULT_OPTIONS, skip: undefined as unknown as string[] }))).toBe(sceneSignature(full));
  });

  it("keeps a cut per style: one style's skipped step does not touch another style", () => {
    const skip = ["construct:outline"];
    const golden = buildScene(single, { ...DEFAULT_OPTIONS, style: "golden", skip });
    expect(golden.chapters.some((c) => c.label === "Outline")).toBe(true);
    expect(golden.chapters.some((c) => c.skipped)).toBe(false);
    expect(buildScene(single, { ...DEFAULT_OPTIONS, skip }).chapters.find((c) => c.label === "Outline")?.skipped).toBe(true);
  });
});
