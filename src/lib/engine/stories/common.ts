import type { Bounds, Pt } from "../types";
import type { Analysis, Circle, GuideLine } from "../analysis";
import type { Model, Part } from "../parts";
import { UNIT } from "../parts";
import type { Options, Palette } from "../options";
import { frameFor, maxTier, paletteOf } from "../options";
import type { Item, Key, Ring, Scene, Track } from "../scene";
import { evalNum, fade, ramp, ringLength, pointAlong } from "../scene";
import { subpathToD, unionBounds } from "../path";

/** Everything a story needs. Sizes (stroke widths, dots, text) are screen px at a 1000px-wide output. */
export type Ctx = {
  model: Model;
  a: Analysis;
  o: Options;
  pal: Palette;
  frame: Bounds;
  /** seconds multiplier from the speed setting */
  k: number;
  items: Item[];
  chapters: { t: number; label: string }[];
  camera: { x: Track<number>; y: Track<number>; zoom: Track<number> };
};

export function makeCtx(model: Model, a: Analysis, o: Options): Ctx {
  const frame = frameFor(model.logo.bounds, o);
  const c = { x: frame.x + frame.w / 2, y: frame.y + frame.h / 2 };
  return {
    model,
    a,
    o,
    pal: paletteOf(o),
    frame,
    k: 1 / Math.max(0.25, o.speed),
    items: [],
    chapters: [],
    camera: { x: [{ t: 0, v: c.x }], y: [{ t: 0, v: c.y }], zoom: [{ t: 0, v: 1 }] },
  };
}

export function finish(ctx: Ctx, end: number): Scene {
  const scene: Scene = {
    frame: ctx.frame,
    bg: ctx.pal.bg,
    duration: end,
    loop: ctx.o.loop,
    camera: ctx.camera,
    items: ctx.items.filter((it) => layerOn(ctx, it.layer)),
    chapters: ctx.chapters,
  };
  if (ctx.o.length && ctx.o.length > 0) return retime(scene, ctx.o.length / end);
  return scene;
}

function layerOn(ctx: Ctx, layer: Item["layer"]) {
  if (layer === "tool") return ctx.o.tool !== "none";
  return ctx.o.layers[layer];
}

/** Scales all times in a scene (used to hit an exact requested length). */
export function retime(scene: Scene, f: number): Scene {
  const rt = <T,>(tr?: Track<T>): Track<T> | undefined => tr?.map((k) => ({ ...k, t: k.t * f }));
  const items = scene.items.map((it) => {
    const out: Record<string, unknown> = { ...it, opacity: rt(it.opacity) };
    for (const key of ["draw", "fillOpacity", "scale", "pos", "press", "shapes", "move"]) {
      const v = (it as Record<string, unknown>)[key];
      if (Array.isArray(v)) out[key] = rt(v as Track<unknown>);
    }
    return out as Item;
  });
  return {
    ...scene,
    duration: scene.duration * f,
    items,
    camera: { x: rt(scene.camera.x)!, y: rt(scene.camera.y)!, zoom: rt(scene.camera.zoom)! },
    chapters: scene.chapters.map((c) => ({ ...c, t: c.t * f })),
  };
}

export const mark = (ctx: Ctx, t: number, label: string) => ctx.chapters.push({ t, label });

// ---------- camera ----------

/** Close-ups stay readable: never so tight that the viewer loses the whole shape. */
const MAX_ZOOM = 2.4;

export function cameraTo(ctx: Ctx, t: number, target: Bounds | null, dur: number, ease: Key<number>["ease"] = "inOut") {
  if (!ctx.o.camera && target) return;
  const f = ctx.frame;
  const c = target ? { x: target.x + target.w / 2, y: target.y + target.h / 2 } : { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  const zoom = target ? Math.min(MAX_ZOOM, Math.max(1, Math.min(f.w / (target.w * 1.5), f.h / (target.h * 1.5)))) : 1;
  const push = (tr: Track<number>, v: number) => {
    const last = tr[tr.length - 1];
    if (last.t < t) tr.push({ t, v: last.v, ease: "linear" });
    tr.push({ t: t + dur, v, ease });
  };
  push(ctx.camera.x, c.x);
  push(ctx.camera.y, c.y);
  push(ctx.camera.zoom, zoom);
}

export function cameraCut(ctx: Ctx, t: number, target: Bounds | null, tightness = 1.3) {
  const f = ctx.frame;
  const c = target ? { x: target.x + target.w / 2, y: target.y + target.h / 2 } : { x: f.x + f.w / 2, y: f.y + f.h / 2 };
  const zoom = target ? Math.min(MAX_ZOOM * 1.25, Math.max(1, Math.min(f.w / (target.w * tightness), f.h / (target.h * tightness)))) : 1;
  ctx.camera.x.push({ t, v: c.x, ease: "step" });
  ctx.camera.y.push({ t, v: c.y, ease: "step" });
  ctx.camera.zoom.push({ t, v: zoom, ease: "step" });
}

// ---------- filtering by density / focus ----------

export function visibleGuides(ctx: Ctx): GuideLine[] {
  const tier = maxTier(ctx.o.density);
  const f = ctx.o.focus;
  return ctx.a.guides.filter((g) => {
    if (g.tier > tier) return false;
    if (f === "typography") return g.kind === "metric";
    if (f === "geometry") return g.kind !== "metric";
    if (f === "anatomy") return g.kind === "metric" || (g.kind === "edge" && g.tier === 1);
    if (f === "grid") return false;
    return true;
  });
}

export function visibleCircles(ctx: Ctx): Circle[] {
  if (ctx.o.focus === "typography" || ctx.o.focus === "grid" || ctx.o.focus === "anatomy") return [];
  const tier = maxTier(ctx.o.density);
  return ctx.a.circles.filter((c) => c.tier <= tier);
}

// ---------- item builders ----------

const W = (px: number) => px; // widths are already in reference screen px

export function guideItems(ctx: Ctx, t0: number, budget: number): number {
  const gs = visibleGuides(ctx);
  if (!gs.length) return t0;
  const step = Math.min(0.12 * ctx.k, budget / Math.max(1, gs.length));
  gs.forEach((g, i) => {
    const t = t0 + i * step;
    const metric = g.kind === "metric" || g.kind === "axis";
    ctx.items.push({
      id: `guide-${g.id}`,
      type: "line",
      layer: "guides",
      at: g.at,
      theta: g.theta,
      stroke: metric ? ctx.pal.accent : ctx.pal.guide,
      strokeWidth: W(g.tier === 1 ? 1.1 : 0.8),
      dash: g.kind === "axis" ? [6, 5] : g.tier === 3 ? [3, 4] : undefined,
      draw: ramp(t, t + 0.7 * ctx.k),
      opacity: fade(t, 0.2, metric ? 0.9 : 0.75),
    });
    if (g.label && ctx.o.layers.labels) {
      ctx.items.push({
        id: `guide-label-${g.id}`,
        type: "text",
        layer: "labels",
        at: { x: g.labelSide === "right" ? ctx.a.bounds.x + ctx.a.bounds.w + 0.04 * UNIT : ctx.a.bounds.x - 0.04 * UNIT, y: g.at.y },
        text: g.label,
        color: ctx.pal.accent,
        size: 11,
        align: g.labelSide === "right" ? "left" : "right",
        baseline: "middle",
        mono: true,
        opacity: fade(t + 0.4 * ctx.k, 0.3),
      });
    }
  });
  return t0 + gs.length * step + 0.7 * ctx.k;
}

export function circleItems(ctx: Ctx, t0: number, budget: number, opts: { labels?: boolean; strong?: boolean } = {}): number {
  const cs = visibleCircles(ctx);
  if (!cs.length) return t0;
  const step = Math.min(0.18 * ctx.k, budget / Math.max(1, cs.length));
  cs.forEach((c, i) => {
    const t = t0 + i * step;
    const start = c.spans.length ? c.spans[0][0] : -Math.PI / 2;
    ctx.items.push({
      id: `circle-${c.id}`,
      type: "circle",
      layer: "circles",
      cx: c.cx,
      cy: c.cy,
      r: c.r,
      start,
      stroke: ctx.pal.circle,
      strokeWidth: W(opts.strong ? 1.4 : c.tier === 1 ? 1.1 : 0.8),
      dash: c.tier === 3 ? [3, 4] : undefined,
      draw: ramp(t, t + 0.9 * ctx.k),
      opacity: fade(t, 0.2, opts.strong ? 1 : c.tier === 1 ? 0.85 : 0.6),
    });
    if (c.tier <= 2)
      ctx.items.push({
        id: `center-${c.id}`,
        type: "dot",
        layer: "circles",
        at: { x: c.cx, y: c.cy },
        shape: "circle",
        size: 3,
        fill: ctx.pal.circle,
        stroke: ctx.pal.circle,
        strokeWidth: 0,
        scale: [{ t: 0, v: 0 }, { t: t + 0.2 * ctx.k, v: 0 }, { t: t + 0.45 * ctx.k, v: 1, ease: "back" }],
      });
    if (opts.labels && ctx.o.layers.labels) {
      const txt = c.golden !== undefined ? (c.golden === 0 ? "φ⁰" : `φ${superscript(c.golden)}`) : `r ${Math.round(c.r)}`;
      ctx.items.push({
        id: `circle-label-${c.id}`,
        type: "text",
        layer: "labels",
        at: { x: c.cx + c.r * Math.cos(-Math.PI / 4), y: c.cy + c.r * Math.sin(-Math.PI / 4) },
        text: txt,
        color: ctx.pal.circle,
        size: 11,
        mono: true,
        align: "left",
        baseline: "bottom",
        bg: ctx.pal.bg,
        opacity: fade(t + 0.5 * ctx.k, 0.3),
      });
    }
  });
  return t0 + cs.length * step + 0.9 * ctx.k;
}

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
export const superscript = (n: number) => String(n).split("").map((d) => SUP[+d] ?? d).join("");

export function angleItems(ctx: Ctx, t0: number): number {
  if (ctx.o.focus === "typography" || ctx.o.focus === "grid") return t0;
  const tier = maxTier(ctx.o.density);
  const ms = ctx.a.angles.filter((m) => m.tier <= tier);
  ms.forEach((m, i) => {
    const t = t0 + i * 0.25 * ctx.k;
    const L = Math.min(m.length * 0.6, 0.18 * UNIT);
    const r = Math.min(0.06 * UNIT, L * 0.5);
    const ref = { x: m.at.x + (Math.cos(m.theta) >= 0 ? 1 : -1) * L, y: m.at.y };
    ctx.items.push({
      id: `angle-ref-${m.id}`, type: "seg", layer: "measures", a: m.at, b: ref,
      stroke: ctx.pal.measure, strokeWidth: 0.9, dash: [3, 3], draw: ramp(t, t + 0.4 * ctx.k),
    });
    const sweepTo = m.theta;
    const base = Math.cos(m.theta) >= 0 ? 0 : Math.PI;
    let d = sweepTo - base;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    ctx.items.push({
      id: `angle-arc-${m.id}`, type: "circle", layer: "measures", cx: m.at.x, cy: m.at.y, r,
      start: d < 0 ? base + d : base,
      stroke: ctx.pal.measure, strokeWidth: 1,
      draw: [{ t: 0, v: 0 }, { t: t + 0.2 * ctx.k, v: 0 }, { t: t + 0.6 * ctx.k, v: Math.abs(d) / (2 * Math.PI) }],
    });
    if (ctx.o.layers.labels) {
      const mid = base + d / 2;
      ctx.items.push({
        id: `angle-label-${m.id}`, type: "text", layer: "labels",
        at: { x: m.at.x + (r + 0.025 * UNIT) * Math.cos(mid), y: m.at.y + (r + 0.025 * UNIT) * Math.sin(mid) },
        text: `${m.deg}°`, color: ctx.pal.measure, size: 11, mono: true, align: "center", baseline: "middle", bg: ctx.pal.bg,
        opacity: fade(t + 0.5 * ctx.k, 0.25),
      });
    }
  });
  return t0 + ms.length * 0.25 * ctx.k + (ms.length ? 0.6 * ctx.k : 0);
}

export function measureItems(ctx: Ctx, t0: number): number {
  if (ctx.o.focus === "geometry" || ctx.o.focus === "grid") return t0;
  let t = t0;
  for (const s of ctx.a.stems.slice(0, maxTier(ctx.o.density) + 1)) {
    dimension(ctx, `stem-${s.id}`, { x: s.x0, y: s.y }, { x: s.x1, y: s.y }, `${Math.round(s.width)}`, t);
    t += 0.2 * ctx.k;
  }
  const gaps = ctx.a.gaps.slice(0, 2 + maxTier(ctx.o.density) * 2);
  for (const g of gaps) {
    dimension(ctx, `gap-${g.id}`, { x: g.x0, y: g.y }, { x: g.x1, y: g.y }, `${Math.round(g.width)}`, t);
    t += 0.12 * ctx.k;
  }
  return t + (gaps.length || ctx.a.stems.length ? 0.5 * ctx.k : 0);
}

export function dimension(ctx: Ctx, id: string, a: Pt, b: Pt, label: string, t: number) {
  ctx.items.push({
    id, type: "seg", layer: "measures", a, b, stroke: ctx.pal.measure, strokeWidth: 1, ticks: true,
    draw: ramp(t, t + 0.35 * ctx.k), opacity: fade(t, 0.15),
  });
  if (ctx.o.layers.labels)
    ctx.items.push({
      id: `${id}-label`, type: "text", layer: "labels", at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 0.012 * UNIT },
      text: label, color: ctx.pal.measure, size: 10, mono: true, align: "center", baseline: "top", bg: ctx.pal.bg,
      opacity: fade(t + 0.25 * ctx.k, 0.25),
    });
}

export function gridItems(ctx: Ctx, t0: number): number {
  if (ctx.o.focus !== "grid") return t0;
  const b = ctx.a.bounds, m = ctx.a.grid.module;
  const lines: GuideLine[] = [];
  for (let x = b.x; x <= b.x + b.w + 1e-6; x += m) lines.push({ id: `gx${lines.length}`, at: { x, y: b.y }, theta: Math.PI / 2, kind: "grid", tier: 3 });
  for (let y = b.y; y <= b.y + b.h + 1e-6; y += m) lines.push({ id: `gy${lines.length}`, at: { x: b.x, y }, theta: 0, kind: "grid", tier: 3 });
  const cap = 80;
  const step = Math.min(0.03 * ctx.k, 1.2 / Math.max(1, Math.min(cap, lines.length)));
  lines.slice(0, cap).forEach((g, i) =>
    ctx.items.push({
      id: `grid-${g.id}`, type: "line", layer: "guides", at: g.at, theta: g.theta, stroke: ctx.pal.guide, strokeWidth: 0.6,
      span: g.theta === 0 ? [-ctx.a.grid.clearSpace, b.w + ctx.a.grid.clearSpace] : [-ctx.a.grid.clearSpace, b.h + ctx.a.grid.clearSpace],
      draw: ramp(t0 + i * step, t0 + i * step + 0.4 * ctx.k), opacity: fade(t0 + i * step, 0.2, 0.6),
    }),
  );
  const cs = ctx.a.grid.clearSpace;
  const outer = { x: b.x - cs, y: b.y - cs, w: b.w + 2 * cs, h: b.h + 2 * cs };
  const t = t0 + Math.min(cap, lines.length) * step;
  ctx.items.push({
    id: "clearspace", type: "path", layer: "measures", closed: true,
    rings: [[{ x: outer.x, y: outer.y }, { x: outer.x + outer.w, y: outer.y }, { x: outer.x + outer.w, y: outer.y + outer.h }, { x: outer.x, y: outer.y + outer.h }]],
    d: `M${outer.x} ${outer.y}h${outer.w}v${outer.h}h${-outer.w}Z`,
    stroke: ctx.pal.measure, strokeWidth: 1, dash: [6, 4], draw: ramp(t, t + 0.8 * ctx.k),
  });
  dimension(ctx, "module", { x: b.x, y: b.y - cs / 2 }, { x: b.x + m, y: b.y - cs / 2 }, `module ${Math.round(m)}`, t + 0.4 * ctx.k);
  return t + 1.2 * ctx.k;
}

// ---------- outline drawing with a pen ----------

export type Stroke = { id: string; ring: Ring; closed: boolean; d: string; anchors: Pt[]; handles: [Pt, Pt][]; part: number };

/** Every contour of the chosen parts, in drawing order, with its anchor points and handle arms. */
export function strokesOf(ctx: Ctx, partIds?: number[]): Stroke[] {
  const parts = ctx.model.parts.filter((p) => !partIds || partIds.includes(p.id));
  const out: Stroke[] = [];
  for (const p of parts) {
    for (const c of [...p.outers, ...p.holes]) {
      const anchors: Pt[] = [];
      const handles: [Pt, Pt][] = [];
      for (const g of c.sub.segs) {
        anchors.push(g.p0);
        if (g.type === "C") {
          if (Math.hypot(g.c1.x - g.p0.x, g.c1.y - g.p0.y) > 0.004 * UNIT) handles.push([g.p0, g.c1]);
          if (Math.hypot(g.c2.x - g.p3.x, g.c2.y - g.p3.y) > 0.004 * UNIT) handles.push([g.p3, g.c2]);
        }
      }
      if (!c.sub.closed && c.sub.segs.length) anchors.push(c.sub.segs.at(-1)!.p3);
      out.push({ id: `c${c.id}`, ring: c.poly, closed: c.sub.closed, d: subpathToD(c.sub), anchors, handles, part: p.id });
    }
  }
  return out;
}

/**
 * Draws outlines one after another at a steady pace, with anchors popping in as the pen reaches them.
 * Returns the end time and the pen's path.
 */
export function drawOutlines(
  ctx: Ctx,
  strokes: Stroke[],
  t0: number,
  opts: { pace?: number; anchors?: boolean; handles?: boolean; glow?: boolean; idPrefix?: string; strokeWidth?: number } = {},
): { end: number; pen: Track<Pt>; press: Track<number> } {
  const pace = (opts.pace ?? 1100) / ctx.k; // units per second
  const pen: Track<Pt> = [];
  const press: Track<number> = [{ t: 0, v: 0 }];
  let t = t0;
  const pre = opts.idPrefix ?? "outline";
  for (const s of strokes) {
    const L = Math.max(1, ringLength(s.ring, s.closed));
    const dur = Math.max(0.35 * ctx.k, Math.min(3.2 * ctx.k, L / pace));
    // travel to the start
    const start = s.ring[0];
    if (pen.length) pen.push({ t: t + 0.25 * ctx.k, v: start, ease: "inOut" });
    else pen.push({ t: Math.max(0, t - 0.3 * ctx.k), v: start }, { t, v: start });
    if (pen.length > 2) t += 0.25 * ctx.k;
    press.push({ t, v: 0 }, { t: t + 0.08, v: 1, ease: "out" });
    ctx.items.push({
      id: `${pre}-${s.id}`, type: "path", layer: "outline", rings: [s.ring], closed: s.closed, d: s.d,
      stroke: ctx.pal.outline, strokeWidth: opts.strokeWidth ?? 1.6, draw: ramp(t, t + dur, "linear"), glow: opts.glow,
    });
    const samples = Math.max(4, Math.ceil(dur * 30));
    for (let i = 1; i <= samples; i++) pen.push({ t: t + (dur * i) / samples, v: pointAlong(s.ring, s.closed, i / samples), ease: "linear" });

    if (opts.anchors !== false) {
      // anchor times follow their position along the ring
      const cum = cumulative(s.ring, s.closed);
      s.anchors.forEach((p, i) => {
        const frac = nearestFraction(s.ring, cum, p);
        const ta = t + frac * dur;
        ctx.items.push({
          id: `${pre}-anchor-${s.id}-${i}`, type: "dot", layer: "anchors", at: p, shape: "square", size: 5,
          fill: ctx.pal.anchor, stroke: ctx.pal.outline, strokeWidth: 1,
          scale: [{ t: 0, v: 0 }, { t: ta, v: 0 }, { t: ta + 0.22 * ctx.k, v: 1, ease: "back" }],
        });
      });
      if (opts.handles !== false)
        s.handles.forEach(([a, c], i) => {
          const frac = nearestFraction(s.ring, cum, a);
          const th = t + frac * dur;
          ctx.items.push({
            id: `${pre}-handle-${s.id}-${i}`, type: "seg", layer: "handles", a, b: c, stroke: ctx.pal.handle, strokeWidth: 0.9,
            draw: ramp(th, th + 0.2 * ctx.k), opacity: fade(th, 0.1, 1, { at: th + 0.9 * ctx.k, to: 0.35 }),
          });
          ctx.items.push({
            id: `${pre}-handle-end-${s.id}-${i}`, type: "dot", layer: "handles", at: c, shape: "circle", size: 3.5,
            fill: ctx.pal.handle, stroke: ctx.pal.handle, strokeWidth: 0,
            scale: [{ t: 0, v: 0 }, { t: th + 0.1 * ctx.k, v: 0 }, { t: th + 0.3 * ctx.k, v: 1, ease: "back" }],
            opacity: fade(th, 0.1, 1, { at: th + 0.9 * ctx.k, to: 0.35 }),
          });
        });
    }
    t += dur;
    press.push({ t, v: 1 }, { t: t + 0.08, v: 0 });
  }
  return { end: t, pen, press };
}

function cumulative(ring: Ring, closed: boolean) {
  const cum = [0];
  const pts = closed ? [...ring, ring[0]] : ring;
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return cum;
}

function nearestFraction(ring: Ring, cum: number[], p: Pt) {
  let bi = 0, bd = Infinity;
  ring.forEach((q, i) => {
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  });
  return cum[bi] / (cum.at(-1) || 1);
}

/** Where the tool waits before and after it works: the lower-right of the frame. */
export function restSpot(ctx: Ctx): Pt {
  return { x: ctx.frame.x + ctx.frame.w * 0.86, y: ctx.frame.y + ctx.frame.h * 0.82 };
}

/**
 * The on-screen tool. It is visible from the start, glides from its resting spot to the first
 * point it works on, follows `pen`, then returns to rest — so it never pops in or out mid-scene.
 */
export function toolItem(
  ctx: Ctx,
  pen: Track<Pt>,
  press: Track<number>,
  show: [number, number],
  opts: { id?: string; kind?: "pen" | "cursor" } = {},
) {
  if (ctx.o.tool === "none" || !pen.length) return;
  const rest = restSpot(ctx);
  const first = pen[0];
  const last = pen[pen.length - 1];
  const travel = 0.7 * ctx.k;
  const pos: Track<Pt> = [
    { t: 0, v: rest },
    { t: Math.max(0.05, first.t - travel), v: rest },
    ...pen.map((k, i) => (i === 0 ? { ...k, ease: "inOut" as const } : k)),
    { t: last.t + travel, v: rest, ease: "inOut" },
  ];
  ctx.items.push({
    id: opts.id ?? "tool", type: "tool", layer: "tool", kind: opts.kind ?? (ctx.o.tool === "cursor" ? "cursor" : "pen"), pos, press,
    color: ctx.pal.outline, accent: ctx.pal.accent,
    opacity: fade(0.15, 0.3, 1, { at: Math.max(show[1], last.t) + travel + 0.4 * ctx.k, dur: 0.4 }),
  });
}

/** Joins pen tracks from several drawing passes into one continuous path. */
export function joinPens(parts: { pen: Track<Pt>; press: Track<number> }[]) {
  const pen: Track<Pt> = [], press: Track<number> = [{ t: 0, v: 0 }];
  for (const p of parts) {
    for (const k of p.pen) if (!pen.length || k.t > pen[pen.length - 1].t) pen.push(k);
    for (const k of p.press) if (k.t > press[press.length - 1].t) press.push(k);
  }
  return { pen, press };
}

// ---------- fills ----------

export function partD(part: Part): string {
  return [...part.outers, ...part.holes].map((c) => subpathToD(c.sub)).join("");
}

export function fillColor(ctx: Ctx, part: Part) {
  if (ctx.o.theme === "brand" && !ctx.o.colors.fill) return part.color;
  return ctx.pal.fill;
}

export function fillItems(ctx: Ctx, t0: number, dur: number, partIds?: number[], stagger = 0.06): number {
  const parts = ctx.model.parts.filter((p) => !partIds || partIds.includes(p.id));
  parts.forEach((p, i) => {
    const t = t0 + i * stagger * ctx.k;
    ctx.items.push({
      id: `fill-${p.id}`, type: "path", layer: "fill", rings: [...p.outers, ...p.holes].map((c) => c.poly), closed: true,
      d: partD(p), fill: fillColor(ctx, p), fillRule: ctx.model.logo.shapes[p.shape].fillRule,
      fillOpacity: ramp(t, t + dur, "out"),
    });
  });
  return t0 + parts.length * stagger * ctx.k + dur;
}

/**
 * Fades every construction item (guides, circles, measures, handles…) down to `to` from time `at`.
 * Labels fade out completely, and items that only appear after `at` are left alone.
 */
export function settleConstruction(ctx: Ctx, at: number, to = 0.12, dur = 0.6) {
  for (const it of ctx.items) {
    if (it.layer === "fill" || it.layer === "tool" || it.layer === "outline") continue;
    if (it.type === "text" && it.screen) continue; // titles manage their own timing
    const base = it.opacity ?? [{ t: 0, v: 1 }];
    const cur = evalNum(base, at, 1);
    if (cur < 0.01) continue;
    const target = it.layer === "labels" ? 0 : cur * to;
    it.opacity = [...base.filter((k) => k.t < at), { t: at, v: cur }, { t: at + dur * ctx.k, v: target, ease: "inOut" }];
  }
}

export function titleItem(ctx: Ctx, text: string, t: number, dur: number, sub?: string) {
  if (!ctx.o.titles) return;
  ctx.items.push({
    id: `title-${t.toFixed(2)}-${text}`, type: "text", layer: "labels", screen: true,
    at: { x: 0.05, y: 0.08 }, text, color: ctx.pal.label, size: 15, weight: 600, align: "left", baseline: "top",
    opacity: fade(t, 0.3, 1, { at: t + dur, dur: 0.3 }),
  });
  if (sub)
    ctx.items.push({
      id: `subtitle-${t.toFixed(2)}-${sub}`, type: "text", layer: "labels", screen: true,
      at: { x: 0.05, y: 0.08 + 0.045 }, text: sub, color: ctx.pal.label, size: 11, mono: true, align: "left", baseline: "top",
      opacity: fade(t + 0.1, 0.3, 0.8, { at: t + dur, dur: 0.3 }),
    });
}

export function boundsOfParts(ctx: Ctx, ids: number[]): Bounds {
  return ctx.model.parts.filter((p) => ids.includes(p.id)).reduce((b, p) => unionBounds(b, p.bounds), null as Bounds | null) ?? ctx.a.bounds;
}
