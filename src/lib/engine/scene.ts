import type { Bounds, Pt } from "./types";

// ---------- easing ----------

export type Ease = "linear" | "in" | "out" | "inOut" | "step" | "back";

export const EASE: Record<Ease, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  step: (t) => (t < 1 ? 0 : 1),
  back: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

/** Matching cubic-bezier control points, for CSS / SMIL export. */
export const EASE_BEZIER: Record<Ease, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  in: [0.32, 0, 0.67, 0],
  out: [0.33, 1, 0.68, 1],
  inOut: [0.65, 0, 0.35, 1],
  step: [0, 0, 1, 1],
  back: [0.34, 1.56, 0.64, 1],
};

// ---------- tracks ----------

/** A keyframe. `ease` shapes the motion *into* this key from the previous one. */
export type Key<T> = { t: number; v: T; ease?: Ease };
export type Track<T> = Key<T>[];

export function evalNum(track: Track<number> | undefined, t: number, fallback: number): number {
  if (!track || !track.length) return fallback;
  if (t <= track[0].t) return track[0].v;
  for (let i = 1; i < track.length; i++) {
    const k = track[i];
    if (t < k.t) {
      const p = track[i - 1];
      const ease = k.ease ?? "inOut";
      if (ease === "step") return p.v;
      const u = (t - p.t) / Math.max(1e-9, k.t - p.t);
      return p.v + (k.v - p.v) * EASE[ease](u);
    }
  }
  return track[track.length - 1].v;
}

export function evalPt(track: Track<Pt> | undefined, t: number, fallback: Pt): Pt {
  if (!track || !track.length) return fallback;
  return {
    x: evalNum(track.map((k) => ({ ...k, v: k.v.x })), t, fallback.x),
    y: evalNum(track.map((k) => ({ ...k, v: k.v.y })), t, fallback.y),
  };
}

/** Index of the segment and local progress, for morph tracks. */
export function evalIndex<T>(track: Track<T>, t: number): { i: number; u: number } {
  if (t <= track[0].t) return { i: 0, u: 0 };
  for (let i = 1; i < track.length; i++) {
    if (t < track[i].t) {
      const ease = track[i].ease ?? "inOut";
      const raw = (t - track[i - 1].t) / Math.max(1e-9, track[i].t - track[i - 1].t);
      return { i: i - 1, u: ease === "step" ? 0 : EASE[ease](raw) };
    }
  }
  return { i: track.length - 1, u: 0 };
}

/** Fade in at `a`, out at `b` (or stay). */
export function fade(a: number, dur = 0.3, to = 1, out?: { at: number; dur?: number; to?: number }): Track<number> {
  const k: Track<number> = [
    { t: 0, v: 0 },
    { t: a, v: 0 },
    { t: a + dur, v: to, ease: "out" },
  ];
  if (out) {
    k.push({ t: Math.max(a + dur, out.at), v: to });
    k.push({ t: Math.max(a + dur, out.at) + (out.dur ?? 0.4), v: out.to ?? 0, ease: "inOut" });
  }
  return k;
}

export function ramp(a: number, b: number, ease: Ease = "inOut"): Track<number> {
  return [
    { t: 0, v: 0 },
    { t: a, v: 0 },
    { t: Math.max(a + 1e-3, b), v: 1, ease },
  ];
}

// ---------- scene items ----------

export type Layer =
  | "guides" | "circles" | "outline" | "anchors" | "handles" | "fill" | "measures" | "labels" | "titles" | "tool";

export type Ring = Pt[];

type Base = {
  id: string;
  layer: Layer;
  opacity?: Track<number>;
};

export type Item =
  | (Base & {
      type: "path";
      /** Polylines (closed or open) in logo units, used to draw on progressively. */
      rings: Ring[];
      closed: boolean;
      d: string; // exact path data, for SVG export
      stroke?: string;
      strokeWidth?: number; // in screen px at zoom 1
      fill?: string;
      fillRule?: "nonzero" | "evenodd";
      dash?: number[];
      draw?: Track<number>; // 0..1 portion of the outline drawn
      fillOpacity?: Track<number>;
      glow?: boolean;
    })
  | (Base & {
      type: "morph";
      /** Keyframes of shapes; each shape is a list of rings with matching point counts. */
      shapes: Track<Ring[]>;
      fill?: string;
      stroke?: string;
      strokeWidth?: number;
    })
  | (Base & {
      type: "line";
      at: Pt;
      /** Optional motion of the line's anchor point (e.g. a metric shifting). */
      move?: Track<Pt>;
      theta: number;
      stroke: string;
      strokeWidth: number;
      dash?: number[];
      draw?: Track<number>;
      /** Draw only between these distances along the line from `at` (default: to the frame edge). */
      span?: [number, number];
    })
  | (Base & {
      type: "circle";
      cx: number;
      cy: number;
      r: number;
      start: number;
      stroke: string;
      strokeWidth: number;
      dash?: number[];
      draw?: Track<number>;
    })
  | (Base & {
      type: "dot";
      at: Pt;
      shape: "circle" | "square" | "diamond";
      size: number; // screen px
      fill: string;
      stroke: string;
      strokeWidth: number;
      scale?: Track<number>;
    })
  | (Base & {
      type: "seg"; // a straight segment: handle arms, measurements
      a: Pt;
      b: Pt;
      stroke: string;
      strokeWidth: number;
      dash?: number[];
      draw?: Track<number>;
      ticks?: boolean;
    })
  | (Base & {
      type: "text";
      at: Pt;
      text: string;
      color: string;
      size: number; // screen px
      align?: "left" | "center" | "right";
      baseline?: "top" | "middle" | "bottom";
      weight?: number;
      mono?: boolean;
      bg?: string;
      /** Anchored in screen space (titles), not logo space. */
      screen?: boolean;
      /** Screen text only: extra offset down, in px at a 1000px-wide output. It grows with the text size. */
      dy?: number;
    })
  | (Base & {
      type: "tool";
      kind: "pen" | "cursor" | "tip";
      pos: Track<Pt>;
      color: string;
      accent: string;
      press?: Track<number>; // 0..1, cursor click / pen pressure
      /**
       * Set when several tools share the work. The glyph's outline takes `color`, and `name` (when given) shows
       * in a small tag beside it, in `color` with `ink` text.
       */
      crew?: { color: string; ink: string; name?: string };
    });

export type Camera = { x: number; y: number; zoom: number };

/** Size multipliers and the backdrop. Read by the canvas renderer and the SVG export, so stories never see them. */
export type Look = {
  /** Multiplies every stroke width. */
  line: number;
  /** Multiplies every text size. */
  text: number;
  /** Multiplies the pen or cursor. */
  tool: number;
  backdrop: { kind: "dots" | "grid"; color: string; /** Spacing in world units. */ step: number } | null;
};

export const PLAIN_LOOK: Look = { line: 1, text: 1, tool: 1, backdrop: null };
export const lookOf = (scene: Pick<Scene, "look">): Look => scene.look ?? PLAIN_LOOK;

export type Scene = {
  /** World rectangle shown at zoom 1 (already matches the output aspect). */
  frame: Bounds;
  bg: string;
  /** Leave out for multipliers of 1 and no backdrop. */
  look?: Look;
  duration: number;
  loop: boolean;
  camera: { x: Track<number>; y: Track<number>; zoom: Track<number> };
  items: Item[];
  /** The steps of the animation, in order. Shown on the timeline, where each one can be switched off. */
  chapters: Chapter[];
};

/**
 * One step of the animation. It runs from `t` to the next step's `t` (the last one runs to the end).
 * `id` stays the same when the scene is rebuilt with other settings, so a stored list of skipped steps keeps its meaning.
 * A skipped step is still listed, at the short moment it was collapsed to (see `skip.ts`).
 */
export type Chapter = { t: number; label: string; id: string; skipped?: boolean };

const TRACK_KEYS = ["draw", "fillOpacity", "scale", "pos", "press", "shapes", "move"];

/** Applies `fn` to the time of every key in a scene, to the step marks and to the duration. */
export function mapTimes(scene: Scene, fn: (t: number) => number): Scene {
  const rt = <T,>(tr?: Track<T>): Track<T> | undefined => tr?.map((k) => ({ ...k, t: fn(k.t) }));
  const items = scene.items.map((it) => {
    const out: Record<string, unknown> = { ...it, opacity: rt(it.opacity) };
    for (const key of TRACK_KEYS) {
      const v = (it as Record<string, unknown>)[key];
      if (Array.isArray(v)) out[key] = rt(v as Track<unknown>);
    }
    return out as Item;
  });
  return {
    ...scene,
    duration: fn(scene.duration),
    items,
    camera: { x: rt(scene.camera.x)!, y: rt(scene.camera.y)!, zoom: rt(scene.camera.zoom)! },
    chapters: scene.chapters.map((c) => ({ ...c, t: fn(c.t) })),
  };
}

export function cameraAt(scene: Scene, t: number): Camera {
  const cx = scene.frame.x + scene.frame.w / 2, cy = scene.frame.y + scene.frame.h / 2;
  return {
    x: evalNum(scene.camera.x, t, cx),
    y: evalNum(scene.camera.y, t, cy),
    zoom: evalNum(scene.camera.zoom, t, 1),
  };
}

/** Partial polyline of total length fraction p. */
export function partialRing(ring: Ring, closed: boolean, p: number): Ring {
  if (p >= 1) return closed ? [...ring, ring[0]] : ring;
  if (p <= 0 || ring.length < 2) return [];
  const pts = closed ? [...ring, ring[0]] : ring;
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  let want = total * p;
  const out: Ring = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (want <= l) {
      const u = l ? want / l : 0;
      out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u });
      return out;
    }
    want -= l;
    out.push(pts[i]);
  }
  return out;
}

export function ringLength(ring: Ring, closed: boolean) {
  let L = 0;
  for (let i = 1; i < ring.length; i++) L += Math.hypot(ring[i].x - ring[i - 1].x, ring[i].y - ring[i - 1].y);
  if (closed && ring.length > 1) L += Math.hypot(ring[0].x - ring.at(-1)!.x, ring[0].y - ring.at(-1)!.y);
  return L;
}

/** Point at length fraction p along a ring (used to move the pen). */
export function pointAlong(ring: Ring, closed: boolean, p: number): Pt {
  const part = partialRing(ring, closed, Math.max(0.0001, Math.min(1, p)));
  return part.at(-1) ?? ring[0];
}
