/**
 * Export destinations ("an Instagram Reel", "a website") as data, plus the size model and the saved
 * export settings they act on. Nothing here touches the DOM, so all of it is unit tested.
 */
import { ASPECTS, type Aspect } from "./options";
import { sizeForRatio, type OutSize, type VideoFormat } from "./export";

export type ExportKind = "video" | "gif" | "svg" | "png";

// ---------- sizes ----------

/** Long sides offered when the frame hugs the logo, whose shape can be anything. */
const LONG_SIDES: Record<ExportKind, number[]> = { video: [1280, 1920, 3840], gif: [480, 600, 800, 1200], svg: [1000], png: [1200, 2400, 4800] };
/** Fixed shapes use the sizes platforms name by their short side (720p, 1080p, 4K), so 4:5 gives 1080×1350 and 9:16 gives 1080×1920. */
const SHORT_SIDES: Partial<Record<ExportKind, number[]>> = { video: [720, 1080, 2160], png: [1080, 2160, 2880] };

/**
 * The exact pixel sizes offered for a file type and shape, smallest first.
 * `frameRatio` (width / height of the scene's frame) only matters for the "logo" shape.
 * The number of sizes per file type is the same for every shape, so a saved choice (an index) survives a change of shape.
 */
export function sizeOptions(kind: ExportKind, aspect: Aspect, frameRatio = 1): OutSize[] {
  if (aspect === "logo") return LONG_SIDES[kind].map((l) => sizeForRatio(frameRatio, l));
  const r = ASPECTS[aspect];
  const short = SHORT_SIDES[kind];
  if (!short) return LONG_SIDES[kind].map((l) => sizeForRatio(r, l));
  return short.map((s) => sizeForRatio(r, r >= 1 ? { W: s * r, H: s } : { W: s, H: s / r }));
}

/**
 * Whether a scene's frame already has the requested shape. A scene is rebuilt a moment after the shape
 * changes, so for a short while it still has the old one. The "logo" shape can be any ratio, so it can't be
 * checked this way: the caller has to wait for a new scene instead.
 */
export function frameMatchesAspect(frame: { w: number; h: number }, aspect: Aspect): boolean {
  if (aspect === "logo") return true;
  const r = ASPECTS[aspect];
  return Math.abs(frame.w / frame.h - r) <= r * 0.002;
}

/**
 * The size to use when the wanted one can't be encoded: the largest supported size below it,
 * or the smallest supported one above it. Returns -1 when nothing is supported.
 */
export function nearestSupported(ok: readonly boolean[], want: number): number {
  if (ok[want]) return want;
  for (let i = Math.min(want, ok.length) - 1; i >= 0; i--) if (ok[i]) return i;
  for (let i = Math.max(0, want + 1); i < ok.length; i++) if (ok[i]) return i;
  return -1;
}

// ---------- settings ----------

/** GIF stores frame times in hundredths of a second. 20 and 25 fps fit exactly; 15 fps alternates 60 and 70 ms frames. */
export const FPS: { video: readonly number[]; gif: readonly number[] } = { video: [24, 25, 30, 50, 60], gif: [15, 20, 25] };

export type ExportSettings = {
  kind: ExportKind;
  /** Preferred video file type. */
  container: VideoFormat;
  /** Per file type, an index into `sizeOptions`. */
  size: Record<ExportKind, number>;
  fps: { video: number; gif: number };
  /** Which frame a still image shows. */
  still: "current" | "final";
  transparent: boolean;
};

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  kind: "video",
  container: "mp4",
  size: { video: 1, gif: 2, svg: 0, png: 1 },
  fps: { video: 30, gif: 20 },
  still: "current",
  transparent: false,
};

const KINDS: ExportKind[] = ["video", "gif", "svg", "png"];

/** Turns whatever was saved into valid settings. Anything missing or invalid falls back to the default. */
export function mergeExportSettings(saved: unknown): ExportSettings {
  const s = (saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {}) as Record<string, unknown>;
  const d = DEFAULT_EXPORT_SETTINGS;
  const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const pick = <T>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  const sizes = obj(s.size);
  const fps = obj(s.fps);
  const index = (k: ExportKind) => {
    const v = sizes[k];
    return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < LONG_SIDES[k].length ? v : d.size[k];
  };
  return {
    kind: pick(s.kind, KINDS, d.kind),
    container: pick(s.container, ["mp4", "webm"] as const, d.container),
    size: { video: index("video"), gif: index("gif"), svg: index("svg"), png: index("png") },
    fps: { video: pick(fps.video, FPS.video, d.fps.video), gif: pick(fps.gif, FPS.gif, d.fps.gif) },
    still: pick(s.still, ["current", "final"] as const, d.still),
    transparent: typeof s.transparent === "boolean" ? s.transparent : d.transparent,
  };
}

export const EXPORT_SETTINGS_KEY = "lom:export:v1";

type Store = Pick<Storage, "getItem" | "setItem">;
const browserStore = (): Store | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // storage blocked
  }
};

/** The export settings last used in this browser. Never throws; corrupt or missing values give the defaults. */
export function loadExportSettings(store: Store | null = browserStore()): ExportSettings {
  try {
    const raw = store?.getItem(EXPORT_SETTINGS_KEY);
    return raw ? mergeExportSettings(JSON.parse(raw)) : DEFAULT_EXPORT_SETTINGS;
  } catch {
    return DEFAULT_EXPORT_SETTINGS;
  }
}

/** Never throws; when storage is full or blocked the settings just aren't remembered. */
export function saveExportSettings(settings: ExportSettings, store: Store | null = browserStore()): void {
  try {
    store?.setItem(EXPORT_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage full or unavailable */
  }
}

// ---------- destinations ----------

export type Preset = {
  id: string;
  /** Short name on the button. */
  name: string;
  /** One line shown when the destination is picked. */
  note: string;
  /** Goes into the file name, e.g. `nova-reel-1080x1920.mp4`. */
  slug: string;
  /** The shape a click sets. */
  aspect: Aspect;
  /** Other shapes that still count as this destination. */
  alsoAspects?: Aspect[];
  kind: ExportKind;
  container?: VideoFormat;
  /** The size a click sets: exact pixels, or a long side for the "logo" shape. */
  size: OutSize | { longSide: number };
  /** Other sizes that still count as this destination. */
  alsoSizes?: OutSize[];
  /** Every size counts as this destination. */
  anySize?: boolean;
  fps?: number;
  still?: ExportSettings["still"];
};

/**
 * Only sizes and shapes the platforms publish and that have been stable for years.
 * No duration or file-size limits here: they change often and differ per account.
 */
export const PRESETS: Preset[] = [
  {
    id: "reel", name: "Reel, Story, TikTok", slug: "reel",
    note: "Full-screen vertical video for Instagram, Facebook, TikTok and YouTube Shorts.",
    aspect: "9:16", kind: "video", container: "mp4", size: { W: 1080, H: 1920 }, fps: 30,
  },
  {
    id: "feed", name: "Instagram post", slug: "post",
    note: "Portrait video for the Instagram and Facebook feed.",
    aspect: "4:5", kind: "video", container: "mp4", size: { W: 1080, H: 1350 }, fps: 30,
  },
  {
    id: "square", name: "Square post", slug: "square",
    note: "The safe pick for LinkedIn and X. Both show square video in full.",
    aspect: "1:1", kind: "video", container: "mp4", size: { W: 1080, H: 1080 }, fps: 30,
  },
  {
    id: "youtube", name: "YouTube, slides", slug: "youtube",
    note: "Widescreen video for YouTube and presentations. Pick the largest size for 4K.",
    aspect: "16:9", kind: "video", container: "mp4", size: { W: 1920, H: 1080 }, alsoSizes: [{ W: 3840, H: 2160 }], fps: 30,
  },
  {
    id: "web", name: "Website", slug: "web",
    note: "Animated SVG, tight around the logo. Sharp at any size and a small file.",
    aspect: "logo", kind: "svg", size: { longSide: 1000 },
  },
  {
    id: "email", name: "Email, chat", slug: "email",
    note: "A small GIF, tight around the logo, light enough to send.",
    aspect: "logo", kind: "gif", size: { longSide: 600 }, fps: 15,
  },
  {
    id: "deck", name: "Still for a deck", slug: "deck",
    note: "A PNG of the last frame for slides and brand decks. Set Shape to Fit for a tight crop.",
    aspect: "16:9", alsoAspects: ["logo"], kind: "png", size: { W: 3840, H: 2160 }, anySize: true, still: "final",
  },
];

const sameSize = (a: OutSize, b: OutSize) => a.W === b.W && a.H === b.H;

/** Where a preset's size sits in `sizeOptions` for its own shape. -1 means the preset names a size the dialog doesn't offer. */
export function presetSizeIndex(p: Preset): number {
  if ("longSide" in p.size) return LONG_SIDES[p.kind].indexOf(p.size.longSide);
  const size = p.size;
  return sizeOptions(p.kind, p.aspect).findIndex((s) => sameSize(s, size));
}

/** The shape and settings a click on a destination gives. Transparency is left as it was. */
export function applyPreset(p: Preset, s: ExportSettings): { aspect: Aspect; settings: ExportSettings } {
  const i = presetSizeIndex(p);
  return {
    aspect: p.aspect,
    settings: {
      ...s,
      kind: p.kind,
      container: p.container ?? s.container,
      size: { ...s.size, [p.kind]: i < 0 ? s.size[p.kind] : i },
      fps: p.fps && p.kind !== "svg" && p.kind !== "png" ? { ...s.fps, [p.kind]: p.fps } : s.fps,
      still: p.still ?? s.still,
    },
  };
}

/** The destination the current shape and settings add up to, or null when they are a custom mix. */
export function matchPreset(s: ExportSettings, aspect: Aspect): Preset | null {
  return (
    PRESETS.find((p) => {
      if (p.kind !== s.kind) return false;
      if (aspect !== p.aspect && !p.alsoAspects?.includes(aspect)) return false;
      if (p.kind === "video" && p.container && p.container !== s.container) return false;
      if (p.fps && (p.kind === "video" || p.kind === "gif") && s.fps[p.kind] !== p.fps) return false;
      if (p.still && p.kind === "png" && s.still !== p.still) return false;
      if (p.anySize) return true;
      const i = s.size[p.kind];
      if (i === presetSizeIndex(p)) return true;
      const chosen = sizeOptions(p.kind, p.aspect)[i];
      return !!chosen && !!p.alsoSizes?.some((a) => sameSize(a, chosen));
    }) ?? null
  );
}

/** A file name that says what the file is: `nova-reel-1080x1920.mp4`, or `nova-1280x720.webm` for a custom mix. */
export function exportFileName(name: string, o: { slug?: string | null; W: number; H: number; ext: string }): string {
  const base = (name || "logo").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase() || "logo";
  // an SVG without a destination says it is the animated one, so it can't be taken for the source logo
  const what = o.slug || (o.ext === "svg" ? "animated" : "");
  return `${[base, what, `${o.W}x${o.H}`].filter(Boolean).join("-")}.${o.ext}`;
}
