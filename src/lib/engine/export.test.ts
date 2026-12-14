import { describe, it, expect } from "vitest";
import { prepare, buildScene } from "./index";
import { DEFAULT_OPTIONS, STYLES } from "./options";
import { cssKeyframes, estimateGifBytes, exportAnimatedSvg, gifDelays, gifFrameCount, svgFontStack } from "./export";
import { evalNum, type Scene, type Track } from "./scene";
import { logoFromPaths, circleD, circleHoleD } from "./testkit";

const project = () => prepare(logoFromPaths([circleD(60, 60, 60) + circleHoleD(60, 60, 28), "M150 0H190L150 120H110Z"]), null, "artboard");
const scenes = () => {
  const p = project();
  return STYLES.filter((x) => x.inputs !== "pair").map((s) => buildScene(p, { ...DEFAULT_OPTIONS, style: s.id }));
};

/** Percentages of each @keyframes block in an exported SVG. */
function blocks(svg: string) {
  const css = svg.slice(svg.indexOf("<style>") + 7, svg.indexOf("</style>"));
  return css.split("@keyframes ").slice(1).map((b) => ({
    name: b.slice(0, b.indexOf("{")),
    stops: [...b.matchAll(/(?:^[^{]*\{|\})([\d.]+)%\{/g)].map((m) => +m[1]),
  }));
}

const kf = (track: Track<number>, D: number) => cssKeyframes(track, D, (v) => `opacity:${v}`, (t) => evalNum(track, t, 0));
const stops = (s: string) => [...s.matchAll(/([\d.]+)%\{opacity:([\d.-]+)/g)].map((m) => [+m[1], +m[2]]);

describe("gifDelays", () => {
  it("keeps the total length right at frame rates GIF can't store exactly", () => {
    for (const fps of [10, 15, 20, 25, 30, 50]) {
      for (const duration of [1, 4.3, 13]) {
        const frames = gifFrameCount(duration, fps);
        const total = gifDelays(frames, fps).reduce((a, b) => a + b, 0);
        // within one hundredth of a second of frames / fps, instead of drifting by up to 10%
        expect(Math.abs(total - (frames * 100) / fps)).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("is exact at 20 and 25 fps and alternates at 15 fps", () => {
    expect(new Set(gifDelays(40, 20))).toEqual(new Set([5]));
    expect(new Set(gifDelays(40, 25))).toEqual(new Set([4]));
    expect(gifDelays(6, 15)).toEqual([7, 6, 7, 7, 6, 7]);
  });

  it("never goes under 2, which browsers would slow down to 100 ms", () => {
    expect(Math.min(...gifDelays(100, 60))).toBe(2);
  });
});

it("estimates the GIF that was measured (13 s, 800 px, 20 fps, 2.5 MB) within a factor of two", () => {
  const frames = gifFrameCount(13, 20);
  expect(frames).toBe(260);
  for (const h of [450, 600, 800]) {
    const mb = estimateGifBytes(800, h, frames) / 1e6;
    expect(mb).toBeGreaterThan(1.25);
    expect(mb).toBeLessThan(5);
  }
});

describe("svgFontStack", () => {
  it("always ends in a generic family, with installed fonts before it", () => {
    for (const f of ["Geist", "'Geist', 'Geist Fallback'", "", "system-ui, sans-serif", "var(--font-x)"]) {
      expect(svgFontStack(f)).toMatch(/, Arial, sans-serif$/);
      expect(svgFontStack(f, true)).toMatch(/, Consolas, 'Liberation Mono', monospace$/);
    }
  });

  it("keeps the real font name first and drops names that only exist inside the app", () => {
    expect(svgFontStack('"Geist", "Geist Fallback", system-ui, sans-serif')).toBe("Geist, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif");
    expect(svgFontStack("'__Geist_5cfdac', '__Geist_Fallback_5cfdac'")).toBe(svgFontStack(""));
    expect(svgFontStack("'Geist Mono', ui-monospace, monospace", true)).toMatch(/^'Geist Mono', ui-monospace, SFMono-Regular/);
  });

  it("cannot break out of the attribute", () => {
    expect(svgFontStack(`Ev'il" onload="x`)).not.toMatch(/"/);
  });
});

describe("cssKeyframes", () => {
  it("starts at 0%, ends at 100% and holds the first and last values outside the keyed range", () => {
    expect(stops(kf([{ t: 1, v: 0.2 }, { t: 2, v: 0.8 }], 4))).toEqual([[0, 0.2], [25, 0.2], [50, 0.8], [100, 0.8]]);
  });

  it("merges keys that share a time and a value", () => {
    // fade(0) produces two identical keys at t = 0
    expect(stops(kf([{ t: 0, v: 0 }, { t: 0, v: 0 }, { t: 1, v: 1 }], 2))).toEqual([[0, 0], [50, 1], [100, 1]]);
  });

  it("keeps a jump as two stops instead of letting CSS merge them", () => {
    expect(stops(kf([{ t: 0, v: 0 }, { t: 1, v: 0 }, { t: 1, v: 1 }, { t: 2, v: 1 }], 2))).toEqual([[0, 0], [49.999, 0], [50, 1], [100, 1]]);
  });

  it("sorts keys given out of order", () => {
    expect(stops(kf([{ t: 2, v: 1 }, { t: 0, v: 0 }, { t: 1, v: 0.5 }], 2))).toEqual([[0, 0], [50, 0.5], [100, 1]]);
  });

  it("cuts keys past the end and uses the value the track has at the end", () => {
    const out = stops(kf([{ t: 0, v: 0 }, { t: 4, v: 1, ease: "linear" }, { t: 6, v: 0 }], 2));
    expect(out).toEqual([[0, 0], [100, 0.5]]);
  });

  it("puts each key's easing on the stop before it, where CSS expects it", () => {
    const s = kf([{ t: 0, v: 0 }, { t: 1, v: 1, ease: "linear" }, { t: 2, v: 0, ease: "step" }], 2);
    expect(s).toBe("0%{opacity:0;animation-timing-function:cubic-bezier(0,0,1,1)}50%{opacity:1;animation-timing-function:steps(1,end)}100%{opacity:0}");
  });
});

describe("exportAnimatedSvg", () => {
  it("writes keyframes that start at 0%, end at 100% and strictly increase, for every style", () => {
    for (const scene of scenes()) {
      const all = blocks(exportAnimatedSvg(scene));
      expect(all.length).toBeGreaterThan(0);
      for (const b of all) {
        expect(b.stops[0], b.name).toBe(0);
        expect(b.stops.at(-1), b.name).toBe(100);
        for (let i = 1; i < b.stops.length; i++) expect(b.stops[i], b.name).toBeGreaterThan(b.stops[i - 1]);
      }
    }
  });

  it("namespaces keyframe names so two exports can share a page", () => {
    const [a, b] = scenes();
    const svgA = exportAnimatedSvg(a), svgB = exportAnimatedSvg(b);
    const namesA = blocks(svgA).map((x) => x.name), namesB = blocks(svgB).map((x) => x.name);
    expect(new Set(namesA).size).toBe(namesA.length);
    expect(namesA.filter((n) => namesB.includes(n))).toEqual([]);
    const prefix = namesA[0].slice(0, namesA[0].indexOf("-") + 1);
    expect(prefix).toMatch(/^c[0-9a-z]{7}-$/);
    expect(namesA.every((n) => n.startsWith(prefix))).toBe(true);
    // every animation refers to a keyframes block that exists
    const used = [...svgA.matchAll(/(?:animation:|,)(c[0-9a-z]{7}-\w+) /g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const u of used) expect(namesA).toContain(u);
    expect(svgA).not.toContain("\0");
    // a different size is a different file, so it gets different names too
    expect(blocks(exportAnimatedSvg(a, 500))[0].name.startsWith(prefix)).toBe(false);
  });

  it("gives the same file for the same scene, and honours a chosen prefix", () => {
    const [a] = scenes();
    expect(exportAnimatedSvg(a)).toBe(exportAnimatedSvg(a));
    expect(blocks(exportAnimatedSvg(a, 1000, undefined, { prefix: "hero-" })).every((b) => b.name.startsWith("hero-"))).toBe(true);
    expect(blocks(exportAnimatedSvg(a, 1000, undefined, { prefix: "1 bad}" })).every((b) => /^c1bad\w/.test(b.name))).toBe(true);
  });

  it("writes the exact size it is given", () => {
    const [a] = scenes();
    const svg = exportAnimatedSvg(a, { W: 640, H: 360 });
    expect(svg).toContain('viewBox="0 0 640 360" width="640" height="360"');
  });

  it("leaves out the background only when asked", () => {
    const [a] = scenes();
    const bg = `<rect width="1000" height="${/height="(\d+)"/.exec(exportAnimatedSvg(a))![1]}" fill="${a.bg}"/>`;
    expect(exportAnimatedSvg(a)).toContain(bg);
    expect(exportAnimatedSvg(a, 1000, undefined, { transparent: true })).not.toContain(bg);
  });

  const withItems = (items: Scene["items"]): Scene => ({
    frame: { x: 0, y: 0, w: 100, h: 100 },
    bg: "#fff",
    duration: 2,
    loop: true,
    camera: { x: [], y: [], zoom: [] },
    items,
    chapters: [],
  });

  it("gives exported text a font that exists outside the app", () => {
    const text = { type: "text" as const, layer: "labels" as const, at: { x: 10, y: 10 }, text: "a<b", color: "#111", size: 12 };
    const svg = exportAnimatedSvg(withItems([{ ...text, id: "a" }, { ...text, id: "b", mono: true }]), 1000, { sans: "'__Geist_1a2b3c', '__Geist_Fallback_1a2b3c'", mono: "'Geist Mono'" });
    expect(svg).toContain(`font-family="system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"`);
    expect(svg).toContain(`font-family="'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace"`);
    expect(svg).toContain(">a&lt;b</text>");
  });

  it("holds a moving line at its first and last position outside the keyed range", () => {
    const svg = exportAnimatedSvg(
      withItems([{ id: "l", type: "line", layer: "guides", at: { x: 10, y: 10 }, theta: 0, stroke: "#000", strokeWidth: 1, move: [{ t: 0.5, v: { x: 10, y: 20 } }, { t: 1, v: { x: 10, y: 40 } }] }]),
    );
    const b = blocks(svg).find((x) => x.name.endsWith("m"))!;
    expect(b.stops).toEqual([0, 25, 50, 100]);
    expect(svg).toMatch(/0%\{transform:translate\(0px,10px\)[^}]*\}25%\{transform:translate\(0px,10px\)/);
    expect(svg).toMatch(/100%\{transform:translate\(0px,30px\)\}/);
  });

  it("keeps morph key times inside 0..1 when a shape key lies past the end", () => {
    const sq = (s: number) => [[{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }]];
    const svg = exportAnimatedSvg(withItems([{ id: "m", type: "morph", layer: "fill", fill: "#000", shapes: [{ t: 0, v: sq(10) }, { t: 1, v: sq(20) }, { t: 5, v: sq(30) }] }]));
    const times = /keyTimes="([^"]+)"/.exec(svg)![1].split(";").map(Number);
    expect(times).toEqual([0, 0.5, 1]);
    expect(/keySplines="([^"]+)"/.exec(svg)![1].split(";").length).toBe(times.length - 1);
    expect(/ values="([^"]+)"/.exec(svg)![1].split(";").length).toBe(times.length);
  });

  it("escapes colours taken from the imported file", () => {
    const svg = exportAnimatedSvg(withItems([{ id: "s", type: "seg", layer: "measures", a: { x: 0, y: 0 }, b: { x: 5, y: 5 }, stroke: `red" onload="alert(1)`, strokeWidth: 1 }]));
    expect(svg).not.toContain(`onload="alert`);
    expect(svg).toContain("red&quot; onload=&quot;alert(1)");
  });
});
