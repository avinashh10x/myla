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
  camera: boolean;
  titles: boolean;
  margin: number; // fraction of logo size
  /** Pair modes: compare as drawn on the same artboard, or fit each into the same box. */
  pairAlign: "artboard" | "fit";
  colors: Partial<Palette>;
};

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
  camera: true,
  titles: true,
  margin: 0.22,
  pairAlign: "artboard",
  colors: {},
};

export function paletteOf(o: Options): Palette {
  return { ...THEMES[o.theme].palette, ...o.colors };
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
  group: "Construction" | "Refinement" | "Before & after" | "Your idea";
};

/** Plain-language names: what you will see, not internal jargon. */
export const STYLES: StyleInfo[] = [
  { id: "construct", name: "Construction", blurb: "Guides and circles appear, a pen draws every point, then the logo fills in.", inputs: "one", group: "Construction" },
  { id: "afterlook", name: "Reveal & overlay", blurb: "Starts on the finished logo, then lays the construction over it as the camera pushes in.", inputs: "one", group: "Construction" },
  { id: "golden", name: "Circle geometry", blurb: "The circles behind every curve with a size key, plus the golden ratio when your logo uses it.", inputs: "one", group: "Construction" },
  { id: "continuous", name: "Single line", blurb: "One glowing line traces every outline at a steady pace.", inputs: "one", group: "Construction" },
  { id: "shapes", name: "Built from shapes", blurb: "Each piece starts as a square, circle or triangle and is pulled into its final form.", inputs: "one", group: "Construction" },
  { id: "minor", name: "Fine-tuning", blurb: "A cursor nudges curves and corners onto their guides, like the last round of fixes on a real logo.", inputs: "either", group: "Refinement" },
  { id: "letters", name: "Letter by letter", blurb: "Each letter gets its own close-up with type metrics, then the whole word.", inputs: "either", group: "Refinement" },
  { id: "glide", name: "Before → After", blurb: "Metrics shift, then smooth close-ups as each change morphs into place.", inputs: "pair", group: "Before & after" },
  { id: "hyper", name: "Quick cuts", blurb: "Tight framing and hard cuts flipping between before and after.", inputs: "pair", group: "Before & after" },
  { id: "custom", name: "Describe it", blurb: "Tell it how the logo was built. Your AI plans the steps and Myla does the exact geometry.", inputs: "one", group: "Your idea" },
];
