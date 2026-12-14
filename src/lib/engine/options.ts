import type { Bounds } from "./types";

export type StyleId =
  | "construct" | "afterlook" | "golden" | "continuous" | "shapes"
  | "minor" | "letters" | "glide" | "hyper" | "custom";

export type ThemeId = "paper" | "ink" | "blueprint" | "brand";

export type Aspect = "logo" | "1:1" | "16:9" | "9:16" | "4:5";

export type Density = "minimal" | "balanced" | "dense";

export type Focus = "auto" | "geometry" | "typography" | "anatomy" | "grid";

export type LayerToggles = {
  guides: boolean;
  circles: boolean;
  outline: boolean;
  anchors: boolean;
  handles: boolean;
  fill: boolean;
  measures: boolean;
  labels: boolean;
};

export type Options = {
  style: StyleId;
  theme: ThemeId;
  aspect: Aspect;
  /** Seconds; null = fit to content. */
  length: number | null;
  speed: number; // 0.5 … 2
  loop: boolean;
  density: Density;
  focus: Focus;
  layers: LayerToggles;
  tool: "none" | "pen" | "cursor";
  /** How many pens or cursors share the work. Styles that cannot split their work ignore it (see `controlsInUse`). */
  cursors: Cursors;
  camera: boolean;
  titles: boolean;
  margin: number; // fraction of logo size
  /** Pair modes: compare as drawn on the same artboard, or fit each into the same box. */
  pairAlign: "artboard" | "fit";
  colors: Partial<Palette>;
  /** Multiplier for every drawn line: guides, circles, outlines, measures. */
  lineWeight: number; // 0.5 … 2.5
  /** Multiplier for labels, measures and titles. */
  textSize: number; // 0.7 … 1.8
  /** Multiplier for the pen or cursor. */
  toolSize: number; // 0.6 … 2.5
  /** Seconds the finished logo stays on screen after the animation ends. Added to the length. */
  hold: number; // 0 … 5
  /** Seconds of stillness before anything happens. Added to the length. */
  startDelay: number; // 0 … 3
  /** A pattern behind the scene. */
  backdrop: Backdrop;
  /**
   * Ids of the steps that are left out (see `Scene.chapters`). Ids of steps the current style does not have are
   * ignored, so the list survives a change of style.
   */
  skip: string[];
};

export type Cursors = 1 | 2 | 3;
export const CURSOR_COUNTS: Cursors[] = [1, 2, 3];

export type Backdrop = "none" | "dots" | "grid";
export const BACKDROPS: Backdrop[] = ["none", "dots", "grid"];

/** Allowed range and step of each number setting. The sliders and the loader both read these. */
export const RANGES = {
  speed: { min: 0.5, max: 2, step: 0.05 },
  length: { min: 3, max: 40, step: 0.5 },
  margin: { min: 0.05, max: 0.6, step: 0.01 },
  lineWeight: { min: 0.5, max: 2.5, step: 0.1 },
  textSize: { min: 0.7, max: 1.8, step: 0.05 },
  toolSize: { min: 0.6, max: 2.5, step: 0.1 },
  hold: { min: 0, max: 5, step: 0.5 },
  startDelay: { min: 0, max: 3, step: 0.25 },
} as const;

export type Palette = {
  bg: string;
  fill: string;
  guide: string;
  circle: string;
  outline: string;
  anchor: string;
  handle: string;
  measure: string;
  label: string;
  accent: string;
};

export const THEMES: Record<ThemeId, { name: string; palette: Palette }> = {
  paper: {
    name: "Paper",
    palette: {
      bg: "#f6f4ef", fill: "#16151a", guide: "#b9b3a6", circle: "#d0492f", outline: "#16151a",
      anchor: "#ffffff", handle: "#2f6fe4", measure: "#2f6fe4", label: "#5f5a50", accent: "#d0492f",
    },
  },
  ink: {
    name: "Ink",
    palette: {
      bg: "#0e0f12", fill: "#f2f0ea", guide: "#3d4049", circle: "#ff7a45", outline: "#f2f0ea",
      anchor: "#0e0f12", handle: "#6aa8ff", measure: "#6aa8ff", label: "#8c909b", accent: "#ff7a45",
    },
  },
  blueprint: {
    name: "Blueprint",
    palette: {
      bg: "#123a7a", fill: "#ffffff", guide: "#5f86c4", circle: "#bfe3ff", outline: "#ffffff",
      anchor: "#123a7a", handle: "#ffd166", measure: "#ffd166", label: "#a9c4ec", accent: "#ffd166",
    },
  },
  brand: {
    name: "Brand colours",
    palette: {
      bg: "#ffffff", fill: "", guide: "#d6d6d6", circle: "#9a9a9a", outline: "#222222",
      anchor: "#ffffff", handle: "#7a7a7a", measure: "#7a7a7a", label: "#6b6b6b", accent: "#222222",
    },
  },
};

export const DEFAULT_OPTIONS: Options = {
  style: "construct",
  theme: "paper",
  aspect: "16:9",
  length: null,
  speed: 1,
  loop: true,
  density: "balanced",
  focus: "auto",
  layers: {
    guides: true, circles: true, outline: true, anchors: true, handles: true, fill: true, measures: true, labels: true,
  },
  tool: "pen",
  cursors: 1,
  camera: true,
  titles: true,
  margin: 0.22,
  pairAlign: "artboard",
  colors: {},
  lineWeight: 1,
  textSize: 1,
  toolSize: 1,
  hold: 0,
  startDelay: 0,
  backdrop: "none",
  skip: [],
};

const DENSITIES: Density[] = ["minimal", "balanced", "dense"];
const FOCUSES: Focus[] = ["auto", "geometry", "typography", "anatomy", "grid"];
const TOOLS: Options["tool"][] = ["none", "pen", "cursor"];

/**
 * Turns whatever was saved (an older version of the settings, or something broken) into valid options.
 * Missing or invalid values fall back to the defaults, and numbers are kept inside their range.
 */
export function mergeOptions(saved: unknown): Options {
  const s = (saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}) as Partial<Record<keyof Options, unknown>>;
  const d = DEFAULT_OPTIONS;
  const num = (k: keyof typeof RANGES & keyof Options): number => {
    const v = s[k], r = RANGES[k];
    return typeof v === "number" && Number.isFinite(v) ? Math.min(r.max, Math.max(r.min, v)) : (d[k] as number);
  };
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const colors: Options["colors"] = {};
  if (s.colors && typeof s.colors === "object")
    for (const [k, v] of Object.entries(s.colors)) if (Object.hasOwn(THEMES.paper.palette, k) && typeof v === "string" && v) colors[k as keyof Palette] = v;
  const savedLayers = (s.layers && typeof s.layers === "object" ? s.layers : {}) as Record<string, unknown>;
  const layers = { ...d.layers };
  for (const k of Object.keys(layers) as (keyof LayerToggles)[]) layers[k] = bool(savedLayers[k], d.layers[k]);
  return {
    style: pick(s.style, STYLES.map((x) => x.id), d.style),
    theme: pick(s.theme, Object.keys(THEMES) as ThemeId[], d.theme),
    aspect: pick(s.aspect, ["logo", ...Object.keys(ASPECTS)] as Aspect[], d.aspect),
    length: s.length === null || s.length === undefined ? null : typeof s.length === "number" && Number.isFinite(s.length) ? num("length") : d.length,
    speed: num("speed"),
    loop: bool(s.loop, d.loop),
    density: pick(s.density, DENSITIES, d.density),
    focus: pick(s.focus, FOCUSES, d.focus),
    layers,
    tool: pick(s.tool, TOOLS, d.tool),
    cursors: CURSOR_COUNTS.includes(s.cursors as Cursors) ? (s.cursors as Cursors) : d.cursors,
    camera: bool(s.camera, d.camera),
    titles: bool(s.titles, d.titles),
    margin: num("margin"),
    pairAlign: pick(s.pairAlign, ["artboard", "fit"] as const, d.pairAlign),
    colors,
    lineWeight: num("lineWeight"),
    textSize: num("textSize"),
    toolSize: num("toolSize"),
    hold: num("hold"),
    startDelay: num("startDelay"),
    backdrop: pick(s.backdrop, BACKDROPS, d.backdrop),
    skip: cleanSkip(s.skip),
  };
}

/** A saved skip list as plain, distinct step ids. Anything else in it is dropped. */
export function cleanSkip(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const ids = v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 120);
  return [...new Set(ids)].slice(0, 300);
}

/** The theme's colours with the user's own picks on top. Picking a theme clears those picks (see `withTheme`). */
export function paletteOf(o: Pick<Options, "theme" | "colors">): Palette {
  return { ...(THEMES[o.theme] ?? THEMES[DEFAULT_OPTIONS.theme]).palette, ...o.colors };
}

/** Switching theme drops custom colours, otherwise they would hide the theme that was just picked. */
export function withTheme(theme: ThemeId): Pick<Options, "theme" | "colors"> {
  return { theme, colors: {} };
}

export const hasCustomColors = (o: Pick<Options, "colors">) => Object.values(o.colors).some(Boolean);

/** `#rrggbb` for a colour input, or null when the value is not a plain hex colour. */
export function hex6(color: string | undefined): string | null {
  const c = (color ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  if (/^#[0-9a-f]{8}$/.test(c)) return c.slice(0, 7);
  return null;
}

export const ASPECTS: Record<Exclude<Aspect, "logo">, number> = {
  "1:1": 1,
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "4:5": 4 / 5,
};

/** World-space frame around the logo, matching the requested aspect ratio. */
export function frameFor(b: Bounds, o: Pick<Options, "aspect" | "margin">): Bounds {
  const m = o.margin * Math.max(b.w, b.h);
  let w = b.w + 2 * m, h = b.h + 2 * m;
  if (o.aspect !== "logo") {
    const r = ASPECTS[o.aspect];
    if (w / h > r) h = w / r;
    else w = h * r;
  }
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}

export function maxTier(d: Density): 1 | 2 | 3 {
  return d === "minimal" ? 1 : d === "balanced" ? 2 : 3;
}

export type StyleInfo = {
  id: StyleId;
  name: string;
  blurb: string;
  inputs: "one" | "pair" | "either";
  /** The style reads the Emphasis setting. Every other style is built as if it were on Auto. */
  focus?: boolean;
  group: "Construction" | "Refinement" | "Before & after" | "Your idea";
};

/** Plain-language names: what you will see, not internal jargon. */
export const STYLES: StyleInfo[] = [
  { id: "construct", name: "Construction", blurb: "Guides and circles appear, a pen draws every point, then the logo fills in.", inputs: "one", focus: true, group: "Construction" },
  { id: "afterlook", name: "Reveal & overlay", blurb: "Starts on the finished logo, then lays the construction over it as the camera pushes in.", inputs: "one", focus: true, group: "Construction" },
  { id: "golden", name: "Circle geometry", blurb: "The circles behind every curve, with a size key, and the golden ratio when it's there.", inputs: "one", group: "Construction" },
  { id: "continuous", name: "Single line", blurb: "One glowing line traces every outline at a steady pace.", inputs: "one", group: "Construction" },
  { id: "shapes", name: "Built from shapes", blurb: "Each piece starts as a square, circle or triangle and is pulled into its final form.", inputs: "one", group: "Construction" },
  { id: "minor", name: "Fine-tuning", blurb: "Curves and corners get nudged onto their guides: the small fixes that make a logo.", inputs: "either", group: "Refinement" },
  { id: "letters", name: "Letter by letter", blurb: "Each letter gets its own close-up with type metrics, then the whole word.", inputs: "either", group: "Refinement" },
  { id: "glide", name: "Before → After", blurb: "Metrics shift, then smooth close-ups as each change morphs into place.", inputs: "pair", group: "Before & after" },
  { id: "hyper", name: "Quick cuts", blurb: "Tight framing and hard cuts flipping between before and after.", inputs: "pair", group: "Before & after" },
  { id: "custom", name: "Describe it", blurb: "Tell it how the logo was built; your AI plans it and the maths makes it land exactly.", inputs: "one", group: "Your idea" },
];
