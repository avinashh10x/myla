import type { Pt } from "../types";
import type { Ctx } from "./common";
import {
  angleItems, boundsOfParts, cameraTo, circleItems, drawOutlines, extraDetail, fillColor, fillItems, gridItems, guideItems,
  joinPens, mark, measureItems, settleConstruction, strokesOf, titleItem, toolItem, toolKind, partD, dimension, superscript,
  crewItems, crewSize, drawWithCrew,
} from "./common";
import { maxTier } from "../options";
import type { Ring, Track } from "../scene";
import { fade, ramp } from "../scene";
import { UNIT } from "../parts";
import { iou, orient, pairShapes, primitiveRing, type Primitive, type ShapeRings } from "../morph";
import type { Part } from "../parts";

/** A part's rings with consistent winding: outers clockwise, holes counter-clockwise. */
export function ringsOf(p: Part): ShapeRings {
  return { outers: p.outers.map((c) => orient(c.poly, true)), holes: p.holes.map((c) => orient(c.poly, false)) };
}
import { PHI } from "../analysis";

/** Guides → circles → angles/measures → pen outline → fill → settle. */
export function construct(ctx: Ctx): number {
  let t = 0.3;
  mark(ctx, t, "Guides");
  titleItem(ctx, "Construction", t, 2.2, ctx.a.summary.slice(0, 3).join(" · "));
  t = guideItems(ctx, t, 1.6 * ctx.k);
  t = gridItems(ctx, t);
  if (ctx.a.circles.length && ctx.o.layers.circles) mark(ctx, t - 0.3, "Circles");
  t = circleItems(ctx, t - 0.3 * ctx.k, 1.8 * ctx.k);
  t = angleItems(ctx, t - 0.2 * ctx.k);
  t = measureItems(ctx, t - 0.2 * ctx.k);
  t = extraDetail(ctx, t - 0.2 * ctx.k);
  mark(ctx, t, "Outline");
  const strokes = strokesOf(ctx);
  const { end, lanes } = drawWithCrew(ctx, strokes, t + 0.1);
  crewItems(ctx, lanes, [t, end]);
  // follow the pen loosely on big logos with many parts (a crew works all over at once, so the camera stays wide)
  if (ctx.o.camera && ctx.model.parts.length > 3 && lanes.length === 1) {
    const half = strokes.length >> 1;
    const first = boundsOfParts(ctx, [...new Set(strokes.slice(0, half).map((s) => s.part))]);
    cameraTo(ctx, t, first, 0.8 * ctx.k);
    cameraTo(ctx, (t + end) / 2, boundsOfParts(ctx, [...new Set(strokes.slice(half).map((s) => s.part))]), 1.0 * ctx.k);
    cameraTo(ctx, end, null, 0.9 * ctx.k);
  }
  t = end + 0.3 * ctx.k;
  mark(ctx, t, "Fill");
  t = fillItems(ctx, t, 0.7 * ctx.k);
  settleConstruction(ctx, t - 0.2 * ctx.k, 0.14);
  return t + 2 * ctx.k;
}

/** The finished logo first, then construction laid over it while the camera pushes in. */
export function afterlook(ctx: Ctx): number {
  fillItems(ctx, 0, 0.5 * ctx.k, undefined, 0);
  // dim the logo so the construction reads on top
  for (const it of ctx.items) if (it.layer === "fill" && it.type === "path") it.fillOpacity = [{ t: 0, v: 0 }, { t: 0.5, v: 1 }, { t: 1.6 * ctx.k, v: 1 }, { t: 2.4 * ctx.k, v: 0.18 }];
  mark(ctx, 0, "Logo");
  let t = 1.8 * ctx.k;
  titleItem(ctx, "Behind the mark", t, 2.4);
  mark(ctx, t, "Construction");
  const z = ctx.o.camera ? 1.22 : 1;
  const c = { x: ctx.a.bounds.x + ctx.a.bounds.w / 2, y: ctx.a.bounds.y + ctx.a.bounds.h / 2 };
  ctx.camera.zoom.push({ t, v: 1 }, { t: t + 7 * ctx.k, v: z, ease: "inOut" });
  ctx.camera.x.push({ t, v: ctx.frame.x + ctx.frame.w / 2 }, { t: t + 7 * ctx.k, v: c.x, ease: "inOut" });
  ctx.camera.y.push({ t, v: ctx.frame.y + ctx.frame.h / 2 }, { t: t + 7 * ctx.k, v: c.y, ease: "inOut" });
  t = guideItems(ctx, t, 1.2 * ctx.k);
  t = circleItems(ctx, t - 0.4 * ctx.k, 1.4 * ctx.k);
  t = angleItems(ctx, t - 0.3 * ctx.k);
  t = measureItems(ctx, t - 0.3 * ctx.k);
  t = extraDetail(ctx, t - 0.2 * ctx.k);
  const ov = drawWithCrew(ctx, strokesOf(ctx), t - 0.2 * ctx.k, { pace: 1800, handles: true });
  crewItems(ctx, ov.lanes, [t, ov.end]);
  const end = ov.end;
  t = end + 0.4 * ctx.k;
  // bring the logo back up and pull out
  for (const it of ctx.items)
    if (it.layer === "fill" && it.type === "path") it.fillOpacity!.push({ t, v: 0.18 }, { t: t + 0.8 * ctx.k, v: 1, ease: "out" });
  cameraTo(ctx, t, null, 1.2 * ctx.k);
  mark(ctx, t, "Logo");
  settleConstruction(ctx, t, 0.1, 0.8);
  return t + 2.2 * ctx.k;
}

/** Circles behind the curves, with a size key (in powers of φ when they follow it). */
export function golden(ctx: Ctx): number {
  let t = 0.3;
  const g = ctx.a.golden;
  titleItem(ctx, g ? "Golden circles" : "Circle geometry", t, 2.6, g ? `radii step by φ = ${PHI.toFixed(3)}` : `${ctx.a.circles.length} circles`);
  mark(ctx, t, "Circles");
  // faint logo underneath for context
  fillItems(ctx, 0, 0.6 * ctx.k, undefined, 0);
  for (const it of ctx.items) if (it.layer === "fill" && it.type === "path") it.fillOpacity = [{ t: 0, v: 0 }, { t: 0.6, v: 0.12 }];
  const circlesFrom = t;
  t = circleItems(ctx, t + 0.3, 3.2 * ctx.k, { labels: true, strong: true });
  t = extraDetail(ctx, t - 0.3 * ctx.k, { radii: "unlabelled", box: false });
  // lean in while the circles draw, as far as the margin allows, and pull back for the size key
  const b = ctx.a.bounds;
  const z = Math.min(1.18, 0.92 * Math.min(ctx.frame.w / b.w, ctx.frame.h / b.h));
  if (ctx.o.camera && z > 1.04 && t > circlesFrom + 0.5) {
    ctx.camera.zoom.push({ t: circlesFrom, v: 1 }, { t: Math.max(circlesFrom + 0.4, t - 0.2 * ctx.k), v: z, ease: "inOut" });
    cameraTo(ctx, t, null, 0.8 * ctx.k);
  }

  // size key: concentric reference circles in the corner
  const key = g ? g.steps : ctx.a.circles.slice(0, 5).map((c) => ({ r: c.r, power: -1 }));
  if (key.length && ctx.o.layers.labels) {
    const maxR = Math.max(...key.map((s) => s.r));
    const s = (0.12 * Math.min(ctx.frame.w, ctx.frame.h)) / maxR;
    const origin: Pt = { x: ctx.frame.x + ctx.frame.w - 0.06 * ctx.frame.w - maxR * s, y: ctx.frame.y + ctx.frame.h - 0.08 * ctx.frame.h - maxR * s };
    key.forEach((st, i) => {
      const tt = t + i * 0.2 * ctx.k;
      ctx.items.push({
        id: `key-${i}`, type: "circle", layer: "circles", cx: origin.x, cy: origin.y + (maxR - st.r) * s, r: st.r * s, start: Math.PI / 2,
        stroke: ctx.pal.circle, strokeWidth: 1, draw: ramp(tt, tt + 0.6 * ctx.k),
      });
      ctx.items.push({
        id: `key-label-${i}`, type: "text", layer: "labels",
        at: { x: origin.x + maxR * s + 0.02 * ctx.frame.w, y: origin.y + maxR * s - (2 * st.r * s) },
        text: st.power >= 0 ? `φ${superscript(st.power)}  ${Math.round(st.r)}` : `${Math.round(st.r)}`,
        color: ctx.pal.circle, size: 10, mono: true, align: "left", baseline: "middle", opacity: fade(tt + 0.3, 0.3),
      });
    });
    t += key.length * 0.2 * ctx.k + 0.6 * ctx.k;
  }
  mark(ctx, t, "Outline");
  const gl = drawWithCrew(ctx, strokesOf(ctx), t, { pace: 1600, anchors: false });
  crewItems(ctx, gl.lanes, [t, gl.end]);
  const end = gl.end;
  t = end + 0.2;
  mark(ctx, t, "Fill");
  for (const it of ctx.items) if (it.layer === "fill" && it.type === "path") it.fillOpacity!.push({ t, v: 0.12 }, { t: t + 0.8 * ctx.k, v: 1, ease: "out" });
  settleConstruction(ctx, t + 0.4, 0.3);
  return t + 2.4 * ctx.k;
}

/** One line traces every outline at a steady speed, led by a glowing tip. */
export function continuous(ctx: Ctx): number {
  const strokes = strokesOf(ctx);
  const total = strokes.reduce((s, k) => s + Math.max(1, ringLen(k.ring, k.closed)), 0);
  const pace = Math.max(700, total / (5.5 * ctx.k)) * ctx.k;
  mark(ctx, 0.2, "Trace");
  titleItem(ctx, "Single line", 0.3, 2.2, `${strokes.length} outline${strokes.length === 1 ? "" : "s"}, one steady pace`);
  const { end, pen } = drawOutlines(ctx, strokes, 0.4, { pace, anchors: false, glow: true, strokeWidth: 2 });
  if (ctx.o.tool !== "none") toolItem(ctx, pen, [{ t: 0, v: 0 }, { t: 0.4, v: 1 }, { t: end, v: 1 }, { t: end + 0.1, v: 0 }], [0.4, end]);
  // glowing tip that leads the line
  ctx.items.push({ id: "tip", type: "tool", layer: "outline", kind: "tip", pos: pen, color: ctx.pal.accent, accent: ctx.pal.accent, opacity: fade(0.3, 0.2, 1, { at: end, dur: 0.3 }) });
  mark(ctx, end + 0.2, "Fill");
  const t = fillItems(ctx, end + 0.2, 0.9 * ctx.k, undefined, 0.03);
  return t + 2 * ctx.k;
}

function ringLen(r: Ring, closed: boolean) {
  let L = 0;
  for (let i = 1; i < r.length; i++) L += Math.hypot(r[i].x - r[i - 1].x, r[i].y - r[i - 1].y);
  return closed && r.length ? L + Math.hypot(r[0].x - r.at(-1)!.x, r[0].y - r.at(-1)!.y) : L;
}

/** Each part starts as the primitive that fits it best and morphs into place. */
export function shapes(ctx: Ctx): number {
  let t = 0.3;
  titleItem(ctx, "Built from shapes", t, 2.4);
  mark(ctx, t, "Shapes");
  const parts = ctx.model.parts.filter((p) => p.kind === "fill");
  parts.forEach((p, i) => {
    const { best, A, B } = primitiveMorph(p);
    const t0 = t + i * 0.35 * ctx.k;
    const shapesTrack: Track<Ring[]> = [
      { t: 0, v: A },
      { t: t0 + 0.9 * ctx.k, v: A },
      { t: t0 + 2.2 * ctx.k, v: B, ease: "inOut" },
    ];
    ctx.items.push({
      id: `prim-${p.id}`, type: "morph", layer: "outline", shapes: shapesTrack, stroke: ctx.pal.outline, strokeWidth: 1.4,
      opacity: [{ t: 0, v: 0 }, { t: t0, v: 0 }, { t: t0 + 0.3 * ctx.k, v: 1 }],
    });
    if (ctx.o.layers.labels)
      ctx.items.push({
        id: `prim-label-${p.id}`, type: "text", layer: "labels", at: { x: p.bounds.x + p.bounds.w / 2, y: p.bounds.y - 0.025 * UNIT },
        text: best === "rect" ? "square" : best, color: ctx.pal.label, size: 10, mono: true, align: "center", baseline: "bottom",
        opacity: fade(t0 + 0.2, 0.25, 1, { at: t0 + 1.8 * ctx.k }),
      });
    // anchors arrive as the shape is pulled
    const anchorsAt = t0 + 1.0 * ctx.k;
    let j = 0;
    for (const c of [...p.outers, ...p.holes])
      for (const g of c.sub.segs) {
        const ta = anchorsAt + (j++ % 24) * 0.02 * ctx.k;
        ctx.items.push({
          id: `prim-anchor-${p.id}-${j}`, type: "dot", layer: "anchors", at: g.p0, shape: "square", size: 4.5, fill: ctx.pal.anchor, stroke: ctx.pal.outline, strokeWidth: 1,
          scale: [{ t: 0, v: 0 }, { t: ta, v: 0 }, { t: ta + 0.2 * ctx.k, v: 1, ease: "back" }],
          opacity: fade(ta, 0.1, 1, { at: t0 + 2.6 * ctx.k, to: 0 }),
        });
      }
  });
  if (ctx.o.tool !== "none") {
    // Each tool takes the next part it is free for. One tool skips parts while it is busy; a crew catches more of them.
    const n = Math.min(crewSize(ctx), Math.max(1, parts.length));
    const lanes = Array.from({ length: n }, () => ({ pen: [] as Track<Pt>, press: [{ t: 0, v: 0 }] as Track<number>, free: 0 }));
    parts.forEach((p, i) => {
      const t0 = t + i * 0.35 * ctx.k;
      const grabAt = t0 + 0.75 * ctx.k, dropAt = t0 + 2.2 * ctx.k;
      const lane = lanes.find((l) => grabAt >= l.free);
      if (!lane) return; // everyone is busy with an earlier part
      const { A, B } = primitiveMorph(p);
      // drag the point that travels furthest
      let bi = 0, bd = -1;
      A[0].forEach((q, k) => {
        const d = Math.hypot(B[0][k].x - q.x, B[0][k].y - q.y);
        if (d > bd) { bd = d; bi = k; }
      });
      lane.pen.push({ t: grabAt, v: A[0][bi], ease: "inOut" }, { t: t0 + 0.9 * ctx.k, v: A[0][bi] }, { t: dropAt, v: B[0][bi], ease: "inOut" });
      lane.press.push({ t: grabAt + 0.05, v: 0 }, { t: t0 + 0.9 * ctx.k, v: 1 }, { t: dropAt, v: 1 }, { t: dropAt + 0.1, v: 0 });
      lane.free = dropAt + 0.15 * ctx.k;
    });
    crewItems(ctx, lanes, [t, Math.max(...lanes.map((l) => l.free))]);
  }
  // non-fill (stroke) parts simply draw in
  const strokeParts = ctx.model.parts.filter((p) => p.kind !== "fill").map((p) => p.id);
  let t2 = t + parts.length * 0.35 * ctx.k + 2.3 * ctx.k;
  if (strokeParts.length) t2 = drawOutlines(ctx, strokesOf(ctx, strokeParts), t2 - 1, { anchors: false }).end;
  mark(ctx, t2, "Fill");
  t = fillItems(ctx, t2, 0.6 * ctx.k);
  return t + 2 * ctx.k;
}

/** Best starting primitive and its morph to the part — pure geometry, cached per part. */
const morphCache = new WeakMap<Part, { best: Primitive; A: Ring[]; B: Ring[] }>();
function primitiveMorph(p: Part) {
  let m = morphCache.get(p);
  if (!m) {
    const target = ringsOf(p);
    const best = bestPrimitive([...target.outers, ...target.holes], p.bounds, Math.max(p.bounds.w, p.bounds.h) > 0.1 * UNIT ? 40 : 16);
    const [A, B] = pairShapes({ outers: [primitiveRing(best, p.bounds)], holes: [] }, target);
    m = { best, A, B };
    morphCache.set(p, m);
  }
  return m;
}

export function bestPrimitive(target: Ring[], b: { x: number; y: number; w: number; h: number }, grid = 40): Primitive {
  let best: Primitive = "rect", score = -1;
  for (const k of ["rect", "circle", "triangle"] as Primitive[]) {
    const s = iou([primitiveRing(k, b, 64)], target, grid);
    if (s > score) {
      score = s;
      best = k;
    }
  }
  return best;
}

/** One letter on screen at a time, each with its metrics; then the whole word. */
export function letters(ctx: Ctx): number {
  const glyphs = ctx.a.glyphs.filter((g) => g.parts.some((p) => ctx.a.letterParts.includes(p)));
  const list = glyphs.length ? glyphs : ctx.a.glyphs;
  let t = 0.3;
  titleItem(ctx, "Letter by letter", t, 2, `${list.length} ${glyphs.length ? "letters" : "pieces"}`);
  // metric lines stay up the whole time
  const savedFocus = ctx.o.focus;
  ctx.o.focus = "typography";
  guideItems(ctx, t, 1 * ctx.k);
  ctx.o.focus = savedFocus;
  t += 1.2 * ctx.k;
  const per = Math.max(1.4, Math.min(3, 14 / Math.max(1, list.length))) * ctx.k;
  const detail = maxTier(ctx.o.density);
  // A crew draws several letters at once, one each, side by side; the close-up takes in all of them.
  const n = Math.min(crewSize(ctx), list.length);
  const passes: { pen: Track<Pt>; press: Track<number> }[][] = Array.from({ length: n }, () => []);
  for (let r = 0; r < list.length; r += n) {
    const round = list.slice(r, r + n);
    mark(ctx, t, round.length === 1 ? `Letter ${round[0].id + 1}` : `Letters ${round.map((g) => g.id + 1).join(", ")}`);
    const box = round.map((g) => g.bounds).reduce((u, b) => ({ x: Math.min(u.x, b.x), y: Math.min(u.y, b.y), w: Math.max(u.x + u.w, b.x + b.w) - Math.min(u.x, b.x), h: Math.max(u.y + u.h, b.y + b.h) - Math.min(u.y, b.y) }));
    if (ctx.o.camera) cameraTo(ctx, t, padded(box, ctx), 0.5 * ctx.k);
    let roundEnd = t;
    round.forEach((g, lane) => {
      const pass = drawOutlines(ctx, strokesOf(ctx, g.parts), t + 0.4 * ctx.k, { pace: 900 / (per / ctx.k / 2.2), idPrefix: `l${g.id}` });
      passes[lane].push(pass);
      const end = pass.end;
      // Minimal: outlines only. Balanced: the stem width. Everything: the width of the letter too.
      const st = ctx.a.stems.find((s) => s.glyph === g.id);
      if (st && detail >= 2) dimension(ctx, `l-stem-${g.id}`, { x: st.x0, y: st.y }, { x: st.x1, y: st.y }, `${Math.round(st.width)}`, end - 0.4 * ctx.k);
      if (detail >= 3) {
        const y = g.bounds.y + g.bounds.h + 0.03 * UNIT;
        dimension(ctx, `l-width-${g.id}`, { x: g.bounds.x, y }, { x: g.bounds.x + g.bounds.w, y }, `${Math.round(g.bounds.w)}`, end - 0.25 * ctx.k);
      }
      fillItems(ctx, end, 0.4 * ctx.k, g.parts, 0);
      roundEnd = Math.max(roundEnd, end);
    });
    t = Math.max(roundEnd + 0.2 * ctx.k, t + per);
  }
  crewItems(ctx, passes.map((p) => joinPens(p)), [0.4, t]);
  mark(ctx, t, "Word");
  cameraTo(ctx, t, null, 0.9 * ctx.k);
  measureItems(ctx, t + 0.3 * ctx.k);
  extraDetail(ctx, t + 0.5 * ctx.k, { radii: false });
  settleConstruction(ctx, t + 1.6 * ctx.k, 0.15);
  return t + 3 * ctx.k;
}

function padded(b: { x: number; y: number; w: number; h: number }, ctx: Ctx) {
  const m = ctx.a.metrics;
  const top = Math.min(b.y, m.cap ?? b.y);
  const bottom = Math.max(b.y + b.h, m.descender ?? m.baseline ?? b.y + b.h);
  const h = bottom - top;
  return { x: b.x - 0.15 * h, y: top - 0.15 * h, w: b.w + 0.3 * h, h: h * 1.3 };
}

/**
 * Fine-tuning on a single logo: we invent a slightly-off "draft" of 2–3 curves and corners,
 * then a cursor drags each one onto its true position.
 */
export function minorSingle(ctx: Ctx): number {
  const fixes = pickFixes(ctx);
  // the logo, with the parts being fixed shown in draft form first
  const fixedParts = new Set(fixes.map((f) => f.part));
  fillItems(ctx, 0, 0.4 * ctx.k, ctx.model.parts.filter((p) => !fixedParts.has(p.id)).map((p) => p.id), 0);
  let t = 0.6 * ctx.k;
  titleItem(ctx, "Fine-tuning", 0.3, 2.2, `${fixes.length} refinement${fixes.length === 1 ? "" : "s"}`);
  const pos: Track<Pt> = [];
  const press: Track<number> = [{ t: 0, v: 0 }];
  const start = { x: ctx.frame.x + ctx.frame.w * 0.85, y: ctx.frame.y + ctx.frame.h * 0.85 };
  pos.push({ t: 0, v: start });
  guideItems(ctx, 0.3, 1 * ctx.k);
  for (const p of ctx.model.parts.filter((p) => fixedParts.has(p.id))) {
    const fs = fixes.filter((f) => f.part === p.id);
    // draft → fixed morph for this part, one step per fix
    const target = ringsOf(p);
    const draft = { outers: distort(target.outers, fs), holes: distort(target.holes, fs) };
    const [A, B] = pairShapes(draft, target, 240);
    const tr: Track<Ring[]> = [{ t: 0, v: A }];
    let tt = t;
    for (const f of fs) {
      mark(ctx, tt, f.label);
      if (ctx.o.camera) cameraTo(ctx, tt, { x: f.at.x - 0.12 * UNIT, y: f.at.y - 0.12 * UNIT, w: 0.24 * UNIT, h: 0.24 * UNIT }, 0.7 * ctx.k);
      const grab = { x: f.at.x + f.dx, y: f.at.y + f.dy };
      pos.push({ t: tt + 0.7 * ctx.k, v: grab, ease: "inOut" });
      press.push({ t: tt + 0.8 * ctx.k, v: 0 }, { t: tt + 0.9 * ctx.k, v: 1 });
      pos.push({ t: tt + 0.95 * ctx.k, v: grab }, { t: tt + 1.9 * ctx.k, v: f.at, ease: "inOut" });
      press.push({ t: tt + 1.95 * ctx.k, v: 1 }, { t: tt + 2.05 * ctx.k, v: 0 });
      if (ctx.o.layers.labels)
        ctx.items.push({
          id: `fix-label-${f.id}`, type: "text", layer: "labels", at: { x: f.at.x, y: f.at.y - 0.05 * UNIT }, text: f.label,
          color: ctx.pal.accent, size: 11, align: "center", baseline: "bottom", bg: ctx.pal.bg, opacity: fade(tt + 0.6 * ctx.k, 0.2, 1, { at: tt + 2.2 * ctx.k }),
        });
      tt += 2.3 * ctx.k;
    }
    // morph in one pass during the drags
    tr.push({ t: t + 0.95 * ctx.k, v: A }, { t: tt - 0.35 * ctx.k, v: B, ease: "inOut" });
    ctx.items.push({ id: `draft-${p.id}`, type: "morph", layer: "fill", shapes: tr, fill: fillColor(ctx, p), opacity: [{ t: 0, v: 1 }, { t: tt, v: 1 }, { t: tt + 0.01, v: 0, ease: "step" }] });
    ctx.items.push({ id: `draft-outline-${p.id}`, type: "morph", layer: "outline", shapes: tr, stroke: ctx.pal.handle, strokeWidth: 1, opacity: fade(t, 0.3, 0.9, { at: tt - 0.2 }) });
    ctx.items.push({ id: `fill-${p.id}`, type: "path", layer: "fill", rings: [...target.outers, ...target.holes], closed: true, d: partD(p), fill: fillColor(ctx, p), fillOpacity: [{ t: 0, v: 0 }, { t: tt, v: 0 }, { t: tt + 0.01, v: 1, ease: "step" }] });
    t = tt;
  }
  pos.push({ t: t + 0.6 * ctx.k, v: start, ease: "inOut" });
  if (ctx.o.tool !== "none")
    ctx.items.push({ id: "cursor", type: "tool", layer: "tool", kind: toolKind(ctx), pos, press, color: ctx.pal.outline, accent: ctx.pal.accent, opacity: fade(0.4, 0.3, 1, { at: t + 0.5 * ctx.k }) });
  cameraTo(ctx, t, null, 0.9 * ctx.k);
  mark(ctx, t, "Result");
  settleConstruction(ctx, t, 0.1);
  return t + 2.2 * ctx.k;
}

type Fix = { id: string; part: number; at: Pt; dx: number; dy: number; label: string };

function pickFixes(ctx: Ctx): Fix[] {
  const out: Fix[] = [];
  const S = 0.035 * UNIT;
  const parts = [...ctx.model.parts].filter((p) => p.kind === "fill").sort((a, b) => b.area - a.area);
  for (const p of parts) {
    for (const g of p.outer.sub.segs) {
      if (out.length >= 3) break;
      if (out.some((f) => Math.hypot(f.at.x - g.p3.x, f.at.y - g.p3.y) < 0.15 * UNIT)) continue;
      if (g.type === "C") {
        const m = { x: (g.c1.x + g.c2.x) / 2, y: (g.c1.y + g.c2.y) / 2 };
        if (!out.some((f) => f.label === "balance the curve")) {
          out.push({ id: `f${out.length}`, part: p.id, at: m, dx: S * 0.8, dy: -S * 0.6, label: "balance the curve" });
          continue;
        }
      } else if (!out.some((f) => f.label === "snap corner to guide")) {
        out.push({ id: `f${out.length}`, part: p.id, at: g.p3, dx: -S * 0.7, dy: S * 0.5, label: "snap corner to guide" });
      }
    }
    if (out.length >= 3) break;
  }
  return out.length ? out : parts.slice(0, 1).map((p) => ({ id: "f0", part: p.id, at: p.outer.poly[0], dx: S, dy: S, label: "tighten" }));
}

/** Pushes points near each fix by the fix offset, with smooth falloff. */
function distort(rings: Ring[], fixes: Fix[]): Ring[] {
  const R = 0.12 * UNIT;
  return rings.map((r) =>
    r.map((p) => {
      let x = p.x, y = p.y;
      for (const f of fixes) {
        const d = Math.hypot(p.x - f.at.x, p.y - f.at.y);
        const w = Math.max(0, 1 - d / R);
        const s = w * w * (3 - 2 * w);
        x += f.dx * s;
        y += f.dy * s;
      }
      return { x, y };
    }),
  );
}
