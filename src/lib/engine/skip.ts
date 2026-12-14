import type { Chapter, Scene } from "./scene";
import { mapTimes } from "./scene";

/**
 * Leaving steps out of an animation.
 *
 * A story is built whole, at its natural timing. Skipping is then a change of time only: the span of a skipped step
 * is squeezed to a fraction of a second, and every key in the scene moves with it. Nothing is removed, so whatever
 * the skipped step drew is simply there afterwards and the later steps that build on it still look right. The final
 * frame is the same as without skipping.
 *
 * This works for every style without the stories knowing about it. `finish` in `stories/common.ts` says where it
 * sits among the other timing settings.
 */

/**
 * Seconds a run of skipped steps takes. Long enough that what they drew settles in instead of popping,
 * short enough to read as a cut. Several skipped steps in a row share one blend.
 */
export const SKIP_BLEND = 0.2;

function slug(label: string) {
  return label.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "") || "step";
}

/**
 * Gives each step an id made of the style, its label and, from the second step with the same label on, a count:
 * `construct:outline`, `letters:letter-2`, `afterlook:logo.2`. Time is not part of it, so Pace, Length and the
 * other settings leave the ids alone. The style is part of it, so each style keeps its own cut.
 *
 * Steps stay in the order the story named them. A mark that lies before the one ahead of it (a story may back up
 * a little to overlap two steps) is moved up to it, so the spans never overlap.
 */
export function withIds(style: string, marks: { t: number; label: string }[], end: number): Chapter[] {
  const seen = new Map<string, number>();
  let prev = 0;
  return marks.map((m) => {
    const base = slug(m.label);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    prev = Math.min(Math.max(0, end), Math.max(prev, Number.isFinite(m.t) ? m.t : prev));
    return { t: prev, label: m.label, id: `${style}:${base}${n > 1 ? `.${n}` : ""}` };
  });
}

export type Warp = {
  /** Old time to new time. Never goes backwards, and two different times never land on the same one. */
  at: (t: number) => number;
  /** The new length: `at(end)`. */
  duration: number;
};

/**
 * The time map that cuts steps out. `starts` are the step times in order, `skipped` says which to cut,
 * `end` is the length of the scene.
 *
 * - Time before the first step and inside a kept step runs at its normal rate.
 * - A run of skipped steps takes `blend` seconds in all (or its own length, if that is shorter).
 * - The last step is never cut, whatever `skipped` says, so the scene always ends on the finished logo.
 * - Time after `end` keeps its normal rate, so anything that was still moving at the end moves the same way.
 */
export function skipWarp(starts: number[], skipped: boolean[], end: number, blend = SKIP_BLEND): Warp {
  const n = starts.length;
  const pieces: { from: number; to: number; out: number; rate: number }[] = [];
  let out = 0;
  const add = (from: number, to: number, cut: boolean) => {
    const len = to - from;
    if (!(len > 0)) return;
    const rate = cut ? Math.min(len, Math.max(1e-3, blend)) / len : 1;
    pieces.push({ from, to, out, rate });
    out += len * rate;
  };
  const clamp = (t: number) => Math.min(Math.max(0, end), Math.max(0, t));
  if (n) add(0, clamp(starts[0]), false);
  else add(0, end, false);
  for (let i = 0; i < n; ) {
    const cut = !!skipped[i] && i < n - 1;
    // steps of the same kind in a row make one piece, so a run of skipped steps shares one blend
    let j = i;
    while (j + 1 < n && (!!skipped[j + 1] && j + 1 < n - 1) === cut) j++;
    add(clamp(starts[i]), j + 1 < n ? clamp(starts[j + 1]) : Math.max(0, end), cut);
    i = j + 1;
  }
  const duration = out;
  const at = (t: number) => {
    if (!(t > 0)) return t;
    if (t >= end) return duration + (t - end);
    for (const p of pieces) if (t < p.to) return p.out + (Math.max(p.from, t) - p.from) * p.rate;
    return duration;
  };
  return { at, duration };
}

/**
 * Cuts the steps whose ids are in `skip` out of a scene. Ids the scene does not have are ignored, and so is the
 * id of the last step. The cut steps stay in `scene.chapters`, marked `skipped`, at the moment they now flash by.
 */
export function applySkip(scene: Scene, skip: readonly string[] | undefined): Scene {
  if (!skip?.length || scene.chapters.length < 2) return scene;
  const ids = new Set(skip);
  const last = scene.chapters.length - 1;
  const cut = scene.chapters.map((c, i) => i < last && ids.has(c.id));
  if (!cut.some(Boolean)) return scene;
  const warp = skipWarp(scene.chapters.map((c) => c.t), cut, scene.duration);
  const out = mapTimes(scene, warp.at);
  return { ...out, duration: warp.duration, chapters: out.chapters.map((c, i) => (cut[i] ? { ...c, skipped: true } : c)) };
}
