import { describe, it, expect } from "vitest";
import { ASPECTS, type Aspect } from "./options";
import { estimateGifBytes, gifFrameCount, outputSize, sizeForRatio } from "./export";
import type { Scene } from "./scene";
import {
  DEFAULT_EXPORT_SETTINGS,
  EXPORT_SETTINGS_KEY,
  FPS,
  PRESETS,
  applyPreset,
  exportFileName,
  frameMatchesAspect,
  loadExportSettings,
  matchPreset,
  mergeExportSettings,
  nearestSupported,
  presetSizeIndex,
  saveExportSettings,
  sizeOptions,
  type ExportKind,
} from "./presets";

const KINDS: ExportKind[] = ["video", "gif", "svg", "png"];
const SHAPES: Aspect[] = ["logo", "1:1", "16:9", "9:16", "4:5"];
const byId = (id: string) => PRESETS.find((p) => p.id === id)!;
const picked = (id: string) => applyPreset(byId(id), DEFAULT_EXPORT_SETTINGS);
const dims = (id: string) => {
  const { aspect, settings } = picked(id);
  const z = sizeOptions(settings.kind, aspect, 2.5)[settings.size[settings.kind]];
  return `${z.W}x${z.H}`;
};

describe("sizeOptions", () => {
  it("gives the standard video sizes for every fixed shape", () => {
    const list = (a: Aspect) => sizeOptions("video", a).map((z) => `${z.W}x${z.H}`);
    expect(list("16:9")).toEqual(["1280x720", "1920x1080", "3840x2160"]);
    expect(list("9:16")).toEqual(["720x1280", "1080x1920", "2160x3840"]);
    expect(list("1:1")).toEqual(["720x720", "1080x1080", "2160x2160"]);
    expect(list("4:5")).toEqual(["720x900", "1080x1350", "2160x2700"]);
  });

  it("only gives even sizes that keep the shape, whatever the logo's proportions", () => {
    for (const kind of KINDS)
      for (const aspect of SHAPES)
        for (const ratio of [0.31, 1, 1.618, 4.2]) {
          const r = aspect === "logo" ? ratio : ASPECTS[aspect];
          for (const z of sizeOptions(kind, aspect, ratio)) {
            expect(z.W % 2).toBe(0);
            expect(z.H % 2).toBe(0);
            // rounding to even pixels moves the ratio by at most a pixel on the short side
            expect(Math.abs(z.W / z.H - r)).toBeLessThan((r * 1.5) / Math.min(z.W, z.H) + r / Math.max(z.W, z.H));
          }
        }
  });

  it("offers the same number of sizes for every shape, smallest first, so a saved choice survives a change of shape", () => {
    for (const kind of KINDS) {
      const n = sizeOptions(kind, "logo").length;
      for (const aspect of SHAPES) {
        const list = sizeOptions(kind, aspect, 1.3);
        expect(list.length).toBe(n);
        for (let i = 1; i < list.length; i++) expect(list[i].W * list[i].H).toBeGreaterThan(list[i - 1].W * list[i - 1].H);
      }
    }
  });

  it("follows the frame for the logo shape, by long side", () => {
    expect(sizeOptions("video", "logo", 2)).toEqual([{ W: 1280, H: 640 }, { W: 1920, H: 960 }, { W: 3840, H: 1920 }]);
    expect(sizeOptions("gif", "logo", 0.5)[1]).toEqual({ W: 300, H: 600 });
  });
});

describe("exact sizes in the exporter", () => {
  const scene = { frame: { x: 0, y: 0, w: 400, h: 500 } } as Scene;

  it("passes an exact size through and still fits a long side to the frame", () => {
    expect(outputSize(scene, { W: 1080, H: 1350 })).toEqual({ W: 1080, H: 1350 });
    expect(outputSize(scene, 1000)).toEqual({ W: 800, H: 1000 });
  });

  it("rounds odd sizes to even numbers, which video encoders need", () => {
    expect(outputSize(scene, { W: 1081, H: 1349 })).toEqual({ W: 1082, H: 1350 });
    expect(sizeForRatio(16 / 9, 1200)).toEqual({ W: 1200, H: 676 });
    expect(sizeForRatio(NaN, 600)).toEqual({ W: 600, H: 600 });
  });
});

describe("PRESETS", () => {
  it("has unique ids, names and file name parts", () => {
    for (const key of ["id", "name", "slug"] as const) expect(new Set(PRESETS.map((p) => p[key])).size).toBe(PRESETS.length);
    for (const p of PRESETS) expect(p.slug).toMatch(/^[a-z]+$/);
  });

  it("names sizes the dialog offers, in the preset's own shape", () => {
    for (const p of PRESETS) {
      expect(presetSizeIndex(p), p.id).toBeGreaterThanOrEqual(0);
      if ("longSide" in p.size) expect(p.aspect, p.id).toBe("logo");
      else expect(p.size.W / p.size.H, p.id).toBeCloseTo(ASPECTS[p.aspect as Exclude<Aspect, "logo">], 6);
      for (const extra of p.alsoSizes ?? []) expect(sizeOptions(p.kind, p.aspect), p.id).toContainEqual(extra);
      if (p.fps && (p.kind === "video" || p.kind === "gif")) expect(FPS[p.kind], p.id).toContain(p.fps);
    }
  });

  it("sets the published size for each destination", () => {
    expect(picked("reel")).toMatchObject({ aspect: "9:16", settings: { kind: "video", container: "mp4", fps: { video: 30 } } });
    expect(dims("reel")).toBe("1080x1920");
    expect(picked("feed").aspect).toBe("4:5");
    expect(dims("feed")).toBe("1080x1350");
    expect(picked("square").aspect).toBe("1:1");
    expect(dims("square")).toBe("1080x1080");
    expect(picked("youtube").aspect).toBe("16:9");
    expect(dims("youtube")).toBe("1920x1080");
    expect(picked("web")).toMatchObject({ aspect: "logo", settings: { kind: "svg" } });
    expect(dims("web")).toBe("1000x400");
    expect(picked("email")).toMatchObject({ aspect: "logo", settings: { kind: "gif", fps: { gif: 15 } } });
    expect(dims("email")).toBe("600x240");
    expect(picked("deck")).toMatchObject({ aspect: "16:9", settings: { kind: "png", still: "final" } });
    expect(dims("deck")).toBe("3840x2160");
  });

  it("uses MP4 at 30 fps for every social video", () => {
    for (const p of PRESETS.filter((x) => x.kind === "video")) expect(p).toMatchObject({ container: "mp4", fps: 30 });
  });

  it("keeps the email GIF in the low megabytes for a 10 second animation, whatever the logo's shape", () => {
    const p = byId("email");
    for (const ratio of [0.4, 1, 2.5]) {
      const { settings } = picked("email");
      const z = sizeOptions("gif", p.aspect, ratio)[settings.size.gif];
      expect(estimateGifBytes(z.W, z.H, gifFrameCount(10, settings.fps.gif)) / 1e6).toBeLessThan(3);
    }
  });
});

describe("matchPreset", () => {
  it("finds each preset again right after it is applied, and no other", () => {
    for (const p of PRESETS) {
      const { aspect, settings } = applyPreset(p, DEFAULT_EXPORT_SETTINGS);
      expect(matchPreset(settings, aspect)?.id).toBe(p.id);
    }
  });

  it("goes back to custom when a setting the destination fixes is changed", () => {
    const { aspect, settings } = picked("reel");
    expect(matchPreset(settings, "logo")).toBeNull();
    // the same settings in another shape are another destination
    expect(matchPreset(settings, "16:9")?.id).toBe("youtube");
    expect(matchPreset({ ...settings, fps: { ...settings.fps, video: 60 } }, aspect)).toBeNull();
    expect(matchPreset({ ...settings, container: "webm" }, aspect)).toBeNull();
    expect(matchPreset({ ...settings, size: { ...settings.size, video: 0 } }, aspect)).toBeNull();
    expect(matchPreset({ ...settings, kind: "gif" }, aspect)).toBeNull();
  });

  it("ignores settings the destination leaves open", () => {
    const yt = picked("youtube");
    expect(matchPreset({ ...yt.settings, size: { ...yt.settings.size, video: 2 } }, "16:9")?.id).toBe("youtube"); // 4K
    expect(matchPreset({ ...yt.settings, transparent: true, still: "final" }, "16:9")?.id).toBe("youtube");
    const deck = picked("deck");
    expect(matchPreset(deck.settings, "logo")?.id).toBe("deck");
    expect(matchPreset({ ...deck.settings, transparent: true, size: { ...deck.settings.size, png: 0 } }, "16:9")?.id).toBe("deck");
    expect(matchPreset({ ...deck.settings, still: "current" }, "16:9")).toBeNull();
    const web = picked("web");
    expect(matchPreset({ ...web.settings, transparent: true }, "logo")?.id).toBe("web");
  });

  it("keeps transparency and the other file types' settings when a preset is applied", () => {
    const before = { ...DEFAULT_EXPORT_SETTINGS, transparent: true, fps: { video: 60, gif: 25 } };
    const { settings } = applyPreset(byId("email"), before);
    expect(settings.transparent).toBe(true);
    expect(settings.fps).toEqual({ video: 60, gif: 15 });
    expect(settings.size.video).toBe(before.size.video);
  });

  it("starts on a real destination", () => {
    expect(matchPreset(DEFAULT_EXPORT_SETTINGS, "16:9")?.id).toBe("youtube");
  });
});

describe("frameMatchesAspect", () => {
  it("tells a scene with the requested shape from one that is still the old shape", () => {
    expect(frameMatchesAspect({ w: 1600, h: 900 }, "16:9")).toBe(true);
    expect(frameMatchesAspect({ w: 1600, h: 900.5 }, "16:9")).toBe(true);
    expect(frameMatchesAspect({ w: 1600, h: 900 }, "9:16")).toBe(false);
    expect(frameMatchesAspect({ w: 400, h: 500 }, "4:5")).toBe(true);
    expect(frameMatchesAspect({ w: 400, h: 500 }, "1:1")).toBe(false);
    // no two fixed shapes can be mistaken for each other
    for (const a of SHAPES) for (const b of SHAPES) if (a !== "logo" && b !== "logo") expect(frameMatchesAspect({ w: ASPECTS[a], h: 1 }, b)).toBe(a === b);
  });

  it("accepts any frame for the logo shape", () => {
    expect(frameMatchesAspect({ w: 3, h: 1 }, "logo")).toBe(true);
  });
});

describe("nearestSupported", () => {
  it("keeps the wanted size when the browser can encode it", () => {
    expect(nearestSupported([true, true, true], 2)).toBe(2);
  });
  it("steps down first, then up, then gives up", () => {
    expect(nearestSupported([true, true, false], 2)).toBe(1);
    expect(nearestSupported([true, false, false], 2)).toBe(0);
    expect(nearestSupported([false, false, true], 0)).toBe(2);
    expect(nearestSupported([false, false, false], 1)).toBe(-1);
    expect(nearestSupported([], 1)).toBe(-1);
  });
});

describe("exportFileName", () => {
  it("says what the file is", () => {
    expect(exportFileName("Nova", { slug: "reel", W: 1080, H: 1920, ext: "mp4" })).toBe("nova-reel-1080x1920.mp4");
    expect(exportFileName("Nova Studio (v2)", { slug: null, W: 1280, H: 720, ext: "webm" })).toBe("nova-studio-v2-1280x720.webm");
    expect(exportFileName("nova", { W: 1000, H: 400, ext: "svg" })).toBe("nova-animated-1000x400.svg");
    expect(exportFileName("nova", { slug: "web", W: 1000, H: 400, ext: "svg" })).toBe("nova-web-1000x400.svg");
  });
  it("always has a base name", () => {
    expect(exportFileName("", { W: 2, H: 2, ext: "png" })).toBe("logo-2x2.png");
    expect(exportFileName("???", { W: 2, H: 2, ext: "png" })).toBe("logo-2x2.png");
  });
});

describe("saved export settings", () => {
  const memory = (initial?: string) => {
    const data = new Map<string, string>(initial === undefined ? [] : [[EXPORT_SETTINGS_KEY, initial]]);
    return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  it("uses the lom: prefix", () => {
    expect(EXPORT_SETTINGS_KEY).toMatch(/^lom:/);
  });

  it("round-trips through storage", () => {
    const store = memory();
    const { settings } = picked("email");
    saveExportSettings({ ...settings, transparent: true }, store);
    expect(loadExportSettings(store)).toEqual({ ...settings, transparent: true });
  });

  it("falls back to the defaults for missing or corrupt values", () => {
    expect(loadExportSettings(memory())).toEqual(DEFAULT_EXPORT_SETTINGS);
    expect(loadExportSettings(null)).toEqual(DEFAULT_EXPORT_SETTINGS);
    for (const raw of ["{not json", "null", "42", "[]", '"video"', "{}"]) expect(loadExportSettings(memory(raw)), raw).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("keeps the valid parts of a damaged value and repairs the rest", () => {
    const merged = mergeExportSettings({ kind: "gif", container: "avi", size: { video: 99, gif: 3, svg: -1, png: 1.5 }, fps: { video: 24, gif: 25 }, still: "final", transparent: "yes" });
    expect(merged).toEqual({ ...DEFAULT_EXPORT_SETTINGS, kind: "gif", size: { ...DEFAULT_EXPORT_SETTINGS.size, gif: 3 }, fps: { video: 30, gif: 25 }, still: "final" });
    expect(mergeExportSettings({ size: "big", fps: null })).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("never throws when storage does", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadExportSettings(broken)).toEqual(DEFAULT_EXPORT_SETTINGS);
    expect(() => saveExportSettings(DEFAULT_EXPORT_SETTINGS, broken)).not.toThrow();
  });
});
