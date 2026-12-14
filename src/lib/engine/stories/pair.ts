import type { Bounds, Pt } from "../types";
import type { Model, Part } from "../parts";
import { UNIT } from "../parts";
import type { Analysis, Metrics } from "../analysis";
import type { Ctx } from "./common";
import { cameraCut, cameraTo, fillColor, mark, settleConstruction, titleItem, toolKind } from "./common";
import type { Ring, Track } from "../scene";
import { fade, ramp } from "../scene";
import { iou, pairShapes } from "../morph";
import { ringsOf } from "./single";
import { unionBounds } from "../path";

export type ChangeKind = "unchanged" | "moved" | "redrawn" | "added" | "removed";

export type Change = {
  id: string;
  kind: ChangeKind;
  before?: Part;
  after?: Part;
  bounds: Bounds;
  score: number; // overlap before vs after, 1 = identical
};

export type PairDiff = {
  changes: Change[];
  metrics: { key: keyof Metrics; label: string; before: number; after: number }[];
};

const METRIC_LABELS: [keyof Metrics, string][] = [
  ["baseline", "Baseline"],
  ["xheight", "x-height"],
  ["cap", "Cap height"],
  ["descender", "Descender"],
];

export function diffPair(before: Model, after: Model, ab: Analysis, aa: Analysis): PairDiff {
  const changes: Change[] = [];
  const used = new Set<number>();
  const size = (p: Part) => Math.max(p.bounds.w, p.bounds.h);
  const cen = (p: Part) => ({ x: p.bounds.x + p.bounds.w / 2, y: p.bounds.y + p.bounds.h / 2 });
  for (const p of [...after.parts].sort((x, y) => y.area - x.area)) {
    let best: Part | null = null, bc = Infinity;
    for (const q of before.parts) {
      if (used.has(q.id)) continue;
      const d = Math.hypot(cen(p).x - cen(q).x, cen(p).y - cen(q).y);
      const cost = d / UNIT + Math.abs(Math.log((size(p) + 1) / (size(q) + 1))) * 0.5;
      if (cost < bc) {
        bc = cost;
        best = q;
      }
    }
    if (best && bc < 0.35) {
      used.add(best.id);
      const rb = ringsOf(best), ra = ringsOf(p);
      const score = iou([...rb.outers, ...rb.holes], [...ra.outers, ...ra.holes], 72);
      const moved = Math.hypot(cen(p).x - cen(best).x, cen(p).y - cen(best).y) > 0.004 * UNIT;
      const kind: ChangeKind = score > 0.992 ? "unchanged" : moved && sameShape(best, p) ? "moved" : "redrawn";
      changes.push({ id: `ch${changes.length}`, kind, before: best, after: p, bounds: unionBounds(best.bounds, p.bounds)!, score });
    } else changes.push({ id: `ch${changes.length}`, kind: "added", after: p, bounds: p.bounds, score: 0 });
  }
  for (const q of before.parts) if (!used.has(q.id)) changes.push({ id: `ch${changes.length}`, kind: "removed", before: q, bounds: q.bounds, score: 0 });
  changes.sort((a, b) => a.bounds.x - b.bounds.x);

  const metrics: PairDiff["metrics"] = [];
  for (const [key, label] of METRIC_LABELS) {
    const b = ab.metrics[key], a = aa.metrics[key];
    if (typeof b === "number" && typeof a === "number" && Math.abs(a - b) > 0.004 * UNIT) metrics.push({ key, label, before: b, after: a });
  }
  return { changes, metrics };
}

/** Same outline, only translated? */
function sameShape(a: Part, b: Part) {
  const dx = b.bounds.x - a.bounds.x, dy = b.bounds.y - a.bounds.y;
  const ra = ringsOf(a);
  const shifted = [...ra.outers, ...ra.holes].map((r) => r.map((p) => ({ x: p.x + dx, y: p.y + dy })));
  const rb = ringsOf(b);
  return iou(shifted, [...rb.outers, ...rb.holes], 56) > 0.985;
}

const LABEL: Record<ChangeKind, string> = {
  unchanged: "Unchanged",
  moved: "Moved",
  redrawn: "Redrawn",
  added: "Added",
  removed: "Removed",
};

type PairCtx = Ctx & { after: Model; afterA: Analysis; diff: PairDiff };

/** A morph item for one change, with the shape at `before` until t0 and `after` from t1. */
function changeMorph(ctx: PairCtx, c: Change, keys: { t: number; side: "before" | "after"; ease?: "inOut" | "step" }[]) {
  const empty = (p: Part): Pt => ({ x: p.bounds.x + p.bounds.w / 2, y: p.bounds.y + p.bounds.h / 2 });
  const from = c.before ? ringsOf(c.before) : { outers: [Array.from({ length: 8 }, () => empty(c.after!))], holes: [] };
  const to = c.after ? ringsOf(c.after) : { outers: [Array.from({ length: 8 }, () => empty(c.before!))], holes: [] };
  const [A, B] = pairShapes(from, to, 200);
  const track: Track<Ring[]> = keys.map((k) => ({ t: k.t, v: k.side === "before" ? A : B, ease: k.ease }));
  const part = c.after ?? c.before!;
  ctx.items.push({ id: `morph-${c.id}`, type: "morph", layer: "fill", shapes: track, fill: fillColor(ctx, part) });
  return { A, B };
}

function changeLabel(ctx: PairCtx, c: Change, t: number, dur: number) {
  if (!ctx.o.layers.labels) return;
  ctx.items.push({
    id: `change-label-${c.id}-${t.toFixed(2)}`, type: "text", layer: "labels",
    at: { x: c.bounds.x + c.bounds.w / 2, y: c.bounds.y - 0.03 * UNIT }, text: LABEL[c.kind], color: ctx.pal.accent, size: 11,
    weight: 600, align: "center", baseline: "bottom", bg: ctx.pal.bg, opacity: fade(t, 0.2, 1, { at: t + dur, dur: 0.25 }),
  });
}

function metricShift(ctx: PairCtx, t: number): number {
  const ms = ctx.diff.metrics;
  if (!ms.length) return t;
  mark(ctx, t, "Metrics");
  titleItem(ctx, "Metrics that moved", t, 1.8 * ctx.k, ms.map((m) => m.label).join(" · "));
  const x0 = Math.min(ctx.a.bounds.x, ctx.afterA.bounds.x);
  ms.forEach((m, i) => {
    const tt = t + i * 0.15 * ctx.k;
    ctx.items.push({
      id: `metric-${m.key}`, type: "line", layer: "guides", at: { x: x0, y: m.before }, theta: 0,
      move: [{ t: 0, v: { x: x0, y: m.before } }, { t: tt + 0.6 * ctx.k, v: { x: x0, y: m.before } }, { t: tt + 1.6 * ctx.k, v: { x: x0, y: m.after }, ease: "inOut" }],
      stroke: ctx.pal.accent, strokeWidth: 1.1, draw: ramp(tt, tt + 0.5 * ctx.k), opacity: fade(tt, 0.2, 0.9),
    });
    if (ctx.o.layers.labels)
      ctx.items.push({
        id: `metric-label-${m.key}`, type: "text", layer: "labels", at: { x: x0 - 0.04 * UNIT, y: m.after }, text: `${m.label} ${m.after > m.before ? "↓" : "↑"}${Math.abs(Math.round(m.after - m.before))}`,
        color: ctx.pal.accent, size: 11, mono: true, align: "right", baseline: "middle", opacity: fade(tt + 1.4 * ctx.k, 0.3),
      });
  });
  return t + ms.length * 0.15 * ctx.k + 2 * ctx.k;
}

/** Smooth: metrics shift, gliding close-ups as each change morphs, then the whole logo. */
export function glide(ctx: PairCtx, perGlyph = false): number {
  let t = 0.4;
  titleItem(ctx, "Before", t, 1.4);
  mark(ctx, 0, "Before");
  const moving = ctx.diff.changes.filter((c) => c.kind !== "unchanged");
  const stillKeys = [{ t: 0, side: "before" as const }];
  // unchanged parts are just static after-shapes
  for (const c of ctx.diff.changes.filter((c) => c.kind === "unchanged")) changeMorph(ctx, c, [{ t: 0, side: "after" }]);
  t = metricShift(ctx, 1.6 * ctx.k);
  const shots = perGlyph ? ctx.diff.changes : moving;
  for (const c of shots) {
    mark(ctx, t, LABEL[c.kind]);
    if (ctx.o.camera) cameraTo(ctx, t, pad(c.bounds, 0.6), 0.8 * ctx.k);
    if (c.kind !== "unchanged") {
      changeMorph(ctx, c, [...stillKeys, { t: t + 0.8 * ctx.k, side: "before" }, { t: t + 2.2 * ctx.k, side: "after", ease: "inOut" }]);
      // ghost of the old shape
      if (c.before) {
        const r = ringsOf(c.before);
        ctx.items.push({
          id: `ghost-${c.id}`, type: "path", layer: "outline", rings: [...r.outers, ...r.holes], closed: true, d: "",
          stroke: ctx.pal.handle, strokeWidth: 1, dash: [4, 3], opacity: fade(t + 0.8 * ctx.k, 0.3, 0.8, { at: t + 2.6 * ctx.k }),
        });
      }
    }
    changeLabel(ctx, c, t + 0.7 * ctx.k, 1.8 * ctx.k);
    t += 2.6 * ctx.k;
  }
  if (!shots.length) {
    titleItem(ctx, "No visible changes", t, 2);
    t += 2;
  }
  mark(ctx, t, "After");
  cameraTo(ctx, t, null, 1 * ctx.k);
  // at a fast pace the title is shortened so it has faded out by the end; nothing may still move when the scene is over
  titleItem(ctx, "After", t + 0.6 * ctx.k, Math.min(1.6, 2 * ctx.k - 0.3));
  settleConstruction(ctx, t, 0.0);
  return t + 2.6 * ctx.k;
}

/** Hard cuts and tight framing; each detail flips before ⇄ after with no in-between. */
export function hyper(ctx: PairCtx): number {
  let t = 0;
  mark(ctx, 0, "Whole");
  for (const c of ctx.diff.changes.filter((c) => c.kind === "unchanged")) changeMorph(ctx, c, [{ t: 0, side: "after" }]);
  const moving = ctx.diff.changes.filter((c) => c.kind !== "unchanged");
  const beat = 0.42 * ctx.k;
  t = 1.2 * ctx.k;
  const flips: { c: (typeof moving)[number]; keys: { t: number; side: "before" | "after"; ease?: "step" }[] }[] = moving.map((c) => ({ c, keys: [{ t: 0, side: "before" }] }));
  moving.forEach((c, i) => {
    mark(ctx, t, LABEL[c.kind]);
    // with camera moves off, the flips play in place on the whole logo
    if (ctx.o.camera) cameraCut(ctx, t, pad(c.bounds, 0.25), 1.1);
    const f = flips[i];
    for (let k = 0; k < 4; k++) {
      const side = k % 2 === 0 ? "after" : "before";
      f.keys.push({ t: t + (k + 1) * beat, side, ease: "step" });
      tag(ctx, side === "after" ? "AFTER" : "BEFORE", t + (k + 1) * beat, beat);
    }
    tag(ctx, "BEFORE", t, beat);
    f.keys.push({ t: t + 5 * beat, side: "after", ease: "step" });
    changeLabel(ctx, c, t, 5 * beat);
    t += 5.5 * beat;
  });
  for (const f of flips) changeMorph(ctx, f.c, f.keys);
  if (ctx.o.camera) cameraCut(ctx, t, null);
  mark(ctx, t, "After");
  tag(ctx, "AFTER", t, 1.8 * ctx.k);
  return t + 2.2 * ctx.k;
}

/** The BEFORE / AFTER caption of Quick cuts. It is this style's step title, so the Step titles setting controls it. */
function tag(ctx: Ctx, text: string, t: number, dur: number) {
  if (!ctx.o.titles) return;
  ctx.items.push({
    id: `tag-${text}-${t.toFixed(3)}`, type: "text", layer: "titles", screen: true, at: { x: 0.05, y: 0.08 }, text,
    color: text === "AFTER" ? ctx.pal.accent : ctx.pal.label, size: 14, weight: 700, mono: true, align: "left", baseline: "top",
    opacity: [{ t: 0, v: 0 }, { t, v: 1, ease: "step" }, { t: t + dur, v: 0, ease: "step" }],
  });
}

/** Fine-tuning from two files: a cursor drags each changed piece from its old form to the new one. */
export function minorPair(ctx: PairCtx): number {
  for (const c of ctx.diff.changes.filter((c) => c.kind === "unchanged")) changeMorph(ctx, c, [{ t: 0, side: "after" }]);
  const moving = ctx.diff.changes.filter((c) => c.kind !== "unchanged").slice(0, 4);
  let t = 0.8 * ctx.k;
  titleItem(ctx, "Fine-tuning", 0.3, 2, `${moving.length} change${moving.length === 1 ? "" : "s"}`);
  const start = { x: ctx.frame.x + ctx.frame.w * 0.85, y: ctx.frame.y + ctx.frame.h * 0.85 };
  const pos: Track<Pt> = [{ t: 0, v: start }];
  const press: Track<number> = [{ t: 0, v: 0 }];
  for (const c of moving) {
    mark(ctx, t, LABEL[c.kind]);
    if (ctx.o.camera) cameraTo(ctx, t, pad(c.bounds, 0.8), 0.7 * ctx.k);
    const { A, B } = changeMorph(ctx, c, [{ t: 0, side: "before" }, { t: t + 1 * ctx.k, side: "before" }, { t: t + 2 * ctx.k, side: "after" }]);
    // grab the point that moves the most
    let bi = 0, bd = -1;
    A[0].forEach((p, i) => {
      const d = Math.hypot(B[0][i].x - p.x, B[0][i].y - p.y);
      if (d > bd) {
        bd = d;
        bi = i;
      }
    });
    pos.push({ t: t + 0.8 * ctx.k, v: A[0][bi], ease: "inOut" });
    press.push({ t: t + 0.9 * ctx.k, v: 0 }, { t: t + 1 * ctx.k, v: 1 });
    pos.push({ t: t + 2 * ctx.k, v: B[0][bi], ease: "inOut" });
    press.push({ t: t + 2.05 * ctx.k, v: 1 }, { t: t + 2.15 * ctx.k, v: 0 });
    changeLabel(ctx, c, t + 0.8 * ctx.k, 1.6 * ctx.k);
    t += 2.5 * ctx.k;
  }
  pos.push({ t: t + 0.5 * ctx.k, v: start, ease: "inOut" });
  if (ctx.o.tool !== "none")
    ctx.items.push({ id: "cursor", type: "tool", layer: "tool", kind: toolKind(ctx), pos, press, color: ctx.pal.outline, accent: ctx.pal.accent, opacity: fade(0.4, 0.3, 1, { at: t + 0.4 * ctx.k }) });
  cameraTo(ctx, t, null, 0.9 * ctx.k);
  mark(ctx, t, "After");
  return t + 2.2 * ctx.k;
}

function pad(b: Bounds, f: number): Bounds {
  const m = f * Math.max(b.w, b.h, 0.08 * UNIT);
  return { x: b.x - m / 2, y: b.y - m / 2, w: b.w + m, h: b.h + m };
}

export type { PairCtx };
