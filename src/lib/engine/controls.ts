import type { Density, Focus, LayerToggles, Options, Palette } from "./options";
import { STYLES, THEMES } from "./options";
import type { Scene } from "./scene";
import type { Fit } from "./recipe";
import type { Edits } from "./edits";
import { buildScene, type Project } from "./index";

/**
 * Which settings can change the picture, for one logo in one style.
 *
 * Nothing here is a hand-written table. Every answer comes from building the scene and looking at it,
 * so a style that gains or loses a feature is reported correctly without touching this file.
 * `scenes.test.ts` checks, for every style, that a setting reported as used really changes the output
 * and that one reported as unused really does not.
 */
export type ControlsInUse = {
  /** The style has something to show on this layer (with the current Detail and Emphasis). */
  layers: Record<keyof LayerToggles, boolean>;
  /** The style shows a pen or cursor. */
  tool: boolean;
  /**
   * Several tools can share the work: Cursors at 2 or 3 gives a different scene than at 1, with a tool on screen.
   * False when the style works in one unbroken pass or has no tool, or the logo has only one piece to work on.
   */
  cursors: boolean;
  /** The camera moves somewhere. */
  camera: boolean;
  /** The style has step titles. */
  titles: boolean;
  /** Emphasis changes the picture. */
  focus: boolean;
  /** At least two Detail levels look different. */
  detail: boolean;
  /** Detail levels that give the same picture share a number. */
  density: Record<Density, number>;
  /** Colours that something on screen uses, with the settings as they are now. */
  colors: Record<keyof Palette, boolean>;
  /** Something on screen is drawn with a line, has text, or is a pen or cursor, with the settings as they are now. */
  lines: boolean;
  text: boolean;
  toolGlyph: boolean;
};

type Extra = { fit?: Fit | null; edits?: Edits };

const LAYER_KEYS: (keyof LayerToggles)[] = ["guides", "circles", "outline", "anchors", "handles", "fill", "measures", "labels"];
const DENSITIES: Density[] = ["minimal", "balanced", "dense"];
const FOCUSES: Focus[] = ["auto", "geometry", "typography", "anatomy", "grid"];
const PALETTE_KEYS = Object.keys(THEMES.paper.palette) as (keyof Palette)[];

/** Colours that no theme uses, one per palette key, so each can be found again in the built scene. */
const MARKERS = Object.fromEntries(PALETTE_KEYS.map((k, i) => [k, `#0${(i + 1).toString(16)}fe0${(i + 1).toString(16)}`])) as Palette;

const ALL_LAYERS = Object.fromEntries(LAYER_KEYS.map((k) => [k, true])) as LayerToggles;

/** Everything the style can show, at its natural timing. */
function everythingOn(o: Options): Options {
  return { ...o, layers: ALL_LAYERS, tool: "pen", camera: true, titles: true, length: null, hold: 0, startDelay: 0, skip: [] };
}

/** A scene as plain text. Two scenes that draw the same thing give the same text. */
export function sceneSignature(scene: Scene): string {
  return JSON.stringify({ frame: scene.frame, bg: scene.bg, look: scene.look ?? null, duration: scene.duration, camera: scene.camera, items: scene.items });
}

/** Styles that need two versions fall back to Construction without them, the same way the studio does. */
function effective(p: Project, o: Options): Options {
  const info = STYLES.find((s) => s.id === o.style);
  return !info || (info.inputs === "pair" && !p.after) ? { ...o, style: "construct" } : o;
}

const moves = (scene: Scene) =>
  [scene.camera.x, scene.camera.y, scene.camera.zoom].some((track) => track.some((k) => Math.abs(k.v - track[0].v) > 1e-6));

// ---------- memo ----------

const ids = new WeakMap<object, number>();
let nextId = 1;
function idOf(x: object | null | undefined) {
  if (!x) return 0;
  let id = ids.get(x);
  if (!id) ids.set(x, (id = nextId++));
  return id;
}

const cache = new WeakMap<Project, Map<string, unknown>>();
function memo<T>(p: Project, key: string, make: () => T): T {
  let m = cache.get(p);
  if (!m) cache.set(p, (m = new Map()));
  if (m.has(key)) return m.get(key) as T;
  // a logo is tried in a handful of styles and settings; this keeps the map from growing without end
  if (m.size > 400) m.clear();
  const v = make();
  m.set(key, v);
  return v;
}

// ---------- the answers ----------

export function controlsInUse(p: Project, options: Options, extra: Extra = {}): ControlsInUse {
  const o = effective(p, options);
  const info = STYLES.find((s) => s.id === o.style)!;
  const who = `${o.style}|${idOf(extra.fit)}|${idOf(extra.edits)}|${o.cursors}`;
  const on = everythingOn(o);

  // What exists when nothing is switched off. Margin and format are part of the key because close-ups depend on them.
  const shape = memo(p, `shape|${who}|${o.density}|${o.focus}|${o.aspect}|${o.margin}`, () => {
    const scene = buildScene(p, on, extra);
    const layers = Object.fromEntries(LAYER_KEYS.map((k) => [k, scene.items.some((it) => it.layer === k)])) as Record<keyof LayerToggles, boolean>;
    // a crew's name tags are labels too
    if (scene.items.some((it) => it.type === "tool" && it.crew?.name)) layers.labels = true;
    return {
      layers,
      tool: scene.items.some((it) => it.layer === "tool"),
      titles: scene.items.some((it) => it.layer === "titles"),
      camera: moves(scene),
    };
  });

  const density = memo(p, `density|${who}|${o.focus}`, () => {
    const seen: string[] = [];
    const groups = {} as Record<Density, number>;
    for (const d of DENSITIES) {
      const sig = sceneSignature(buildScene(p, { ...on, density: d }, extra));
      let i = seen.indexOf(sig);
      if (i < 0) i = seen.push(sig) - 1;
      groups[d] = i;
    }
    return groups;
  });

  // Asked with a tool on screen: with None the setting is greyed out for that reason, not for the style.
  const cursors = memo(p, `cursors|${who}|${o.density}|${o.focus}|${o.aspect}|${o.margin}`, () => {
    const one = sceneSignature(buildScene(p, { ...on, cursors: 1 }, extra));
    return [2, 3].some((n) => sceneSignature(buildScene(p, { ...on, cursors: n as 2 | 3 }, extra)) !== one);
  });

  const focus = !info.focus
    ? false
    : memo(p, `focus|${who}|${o.density}`, () => new Set(FOCUSES.map((f) => sceneSignature(buildScene(p, { ...on, focus: f }, extra)))).size > 1);

  // What the picture uses right now: the same settings, with each colour swapped for a marker.
  const now = buildScene(p, { ...o, colors: MARKERS }, extra);
  const used = new Set<string>([now.bg]);
  if (now.look?.backdrop) used.add(now.look.backdrop.color);
  let lines = false, text = false, toolGlyph = false;
  const paint = (c: string | undefined) => c && used.add(c.slice(0, 7)); // slice: some fills carry an alpha suffix
  for (const it of now.items) {
    switch (it.type) {
      case "text":
        text = true;
        paint(it.color);
        paint(it.bg);
        break;
      case "tool":
        // The glyph itself is black and white. The accent shows in the glowing tip, and when the pen or cursor presses.
        if (it.kind !== "tip") toolGlyph = true;
        if (it.kind === "tip" || it.press?.some((k) => k.v > 0)) paint(it.accent);
        // one of a crew: its outline is in its colour, and its name tag is text on that colour
        if (it.crew && it.kind !== "tip") {
          paint(it.crew.color);
          if (it.crew.name) {
            text = true;
            paint(it.crew.ink);
          }
        }
        break;
      case "dot":
        paint(it.fill);
        if (it.strokeWidth > 0) {
          paint(it.stroke);
          lines = true;
        }
        break;
      case "path":
      case "morph":
        paint(it.fill);
        paint(it.stroke);
        if (it.stroke) lines = true;
        break;
      default:
        paint(it.stroke);
        lines = true;
    }
  }
  const colors = Object.fromEntries(PALETTE_KEYS.map((k) => [k, used.has(MARKERS[k])])) as Record<keyof Palette, boolean>;

  return { ...shape, cursors: o.tool !== "none" && cursors, focus, detail: new Set(Object.values(density)).size > 1, density, colors, lines, text, toolGlyph };
}
