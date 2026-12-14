import type { Ctx } from "./common";
import { cameraTo, crewItems, crewSize, fillItems, mark, settleConstruction, titleItem } from "./common";
import type { Pt } from "../types";
import type { Fit } from "../recipe";
import { pairShapes } from "../morph";
import type { Ring, Track } from "../scene";
import { fade } from "../scene";
import { UNIT } from "../parts";

/** Plays a fitted recipe: each part steps through its stages, labelled, then snaps onto the outline. */
export function custom(ctx: Ctx, fit: Fit): number {
  let t = 0.3;
  titleItem(ctx, fit.title || "Your construction", t, 2.6, `fits ${Math.round(fit.score * 100)}% before the final snap`);
  const step = 0.95 * ctx.k;
  // A crew builds several parts at once, one each. Each round waits for its slowest part.
  const n = Math.min(crewSize(ctx), Math.max(1, fit.parts.length));
  const lanes = Array.from({ length: n }, () => ({ pen: [] as Track<Pt>, press: [{ t: 0, v: 0 }] as Track<number> }));
  for (let r = 0; r < fit.parts.length; r += n) {
    const round = fit.parts.slice(r, r + n);
    mark(ctx, t, round.map((fp) => fp.label).join(" + "));
    if (ctx.o.camera && fit.parts.length > 1) {
      const bs = round.map((fp) => ctx.model.parts[fp.part].bounds);
      const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
      cameraTo(ctx, t, pad({ x, y, w: Math.max(...bs.map((b) => b.x + b.w)) - x, h: Math.max(...bs.map((b) => b.y + b.h)) - y }), 0.6 * ctx.k);
    }
    let roundEnd = t;
    round.forEach((fp, lane) => {
      roundEnd = Math.max(roundEnd, buildPart(ctx, fp, t, step, lanes[lane].pen, lanes[lane].press));
    });
    t = roundEnd + 0.5 * ctx.k;
  }
  crewItems(ctx, lanes, [0.3, t]);
  // parts the recipe left out just fade in
  const rest = ctx.model.parts.map((p) => p.id).filter((id) => !fit.parts.some((f) => f.part === id));
  if (rest.length) t = fillItems(ctx, t, 0.6 * ctx.k, rest);
  cameraTo(ctx, t, null, 0.9 * ctx.k);
  mark(ctx, t, "Logo");
  settleConstruction(ctx, t, 0);
  return t + 2.2 * ctx.k;
}

/** One part of the recipe, from `t`: it steps through its stages, labelled, then fills. Adds the tool's moves to `pos` and `press`. */
function buildPart(ctx: Ctx, fp: Fit["parts"][number], t: number, step: number, pos: Track<Pt>, press: Track<number>): number {
  {
    const part = ctx.model.parts[fp.part];
    const t0 = t + 0.4 * ctx.k;
    const track: Track<Ring[]> = [];
    // morph through stages; pair consecutive stages so topology can change between them
    let prevB: Ring[] | null = null;
    fp.stages.forEach((st, i) => {
      if (i === 0) return;
      const [A, B] = pairShapes(fp.stages[i - 1].shape, st.shape, 200);
      const ta = t0 + (i - 1) * step;
      // jump (invisibly) to this pair's start shape, which matches the previous end shape
      if (prevB) track.push({ t: ta, v: A, ease: "step" });
      else track.push({ t: 0, v: A }, { t: ta, v: A });
      track.push({ t: ta + step * 0.8, v: B, ease: i === fp.stages.length - 1 ? "out" : "inOut" });
      prevB = B;
      if (ctx.o.layers.labels)
        ctx.items.push({
          id: `step-${fp.part}-${i}`, type: "text", layer: "labels",
          at: { x: part.bounds.x + part.bounds.w / 2, y: part.bounds.y - 0.035 * UNIT }, text: st.label,
          color: i === fp.stages.length - 1 ? ctx.pal.accent : ctx.pal.label, size: 11, weight: 600, align: "center", baseline: "bottom", bg: ctx.pal.bg,
          opacity: fade(ta, 0.15, 1, { at: ta + step * 0.95, dur: 0.15 }),
        });
    });
    if (!track.length) {
      const [A] = pairShapes(fp.stages[0].shape, fp.stages[0].shape, 200);
      track.push({ t: 0, v: A });
    }
    const end = t0 + (fp.stages.length - 1) * step;
    // the cursor works each move at the edge of the part: click, then hold while it changes
    for (let i = 1; i < fp.stages.length; i++) {
      const ta = t0 + (i - 1) * step;
      const b = part.bounds;
      const corner = [
        { x: b.x + b.w, y: b.y + b.h * 0.25 },
        { x: b.x + b.w * 0.75, y: b.y + b.h },
        { x: b.x, y: b.y + b.h * 0.6 },
        { x: b.x + b.w * 0.3, y: b.y },
      ][i % 4];
      if (!pos.length || ta > pos[pos.length - 1].t) pos.push({ t: ta, v: corner, ease: "inOut" });
      press.push({ t: ta + 0.05, v: 0 }, { t: ta + 0.12, v: 1 }, { t: ta + step * 0.75, v: 1 }, { t: ta + step * 0.8, v: 0 });
    }
    ctx.items.push({
      id: `build-${fp.part}`, type: "morph", layer: "outline", shapes: track, stroke: ctx.pal.outline, strokeWidth: 1.4,
      fill: ctx.pal.circle + "22",
      opacity: [{ t: 0, v: 0 }, { t: t, v: 0 }, { t: t + 0.3 * ctx.k, v: 1 }, { t: end + 0.6 * ctx.k, v: 1 }, { t: end + 1 * ctx.k, v: 0 }],
    });
    if (ctx.o.layers.labels)
      ctx.items.push({
        id: `start-${fp.part}`, type: "text", layer: "labels", at: { x: part.bounds.x + part.bounds.w / 2, y: part.bounds.y - 0.035 * UNIT },
        text: fp.stages[0].label, color: ctx.pal.label, size: 11, weight: 600, align: "center", baseline: "bottom", bg: ctx.pal.bg,
        opacity: fade(t + 0.1, 0.2, 1, { at: t0, dur: 0.15 }),
      });
    fillItems(ctx, end + 0.2 * ctx.k, 0.5 * ctx.k, [fp.part], 0);
    return end;
  }
}

function pad(b: { x: number; y: number; w: number; h: number }) {
  const m = 0.5 * Math.max(b.w, b.h);
  return { x: b.x - m / 2, y: b.y - m / 2, w: b.w + m, h: b.h + m };
}
