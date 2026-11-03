import type { Logo } from "./types";
import type { Model } from "./parts";
import { buildModel, buildPair } from "./parts";
import type { Analysis } from "./analysis";
import { analyze } from "./analysis";
import type { Options } from "./options";
import { STYLES, frameFor } from "./options";
import type { Scene } from "./scene";
import { finish, makeCtx } from "./stories/common";
import { afterlook, construct, continuous, golden, letters, minorSingle, shapes } from "./stories/single";
import { diffPair, glide, hyper, minorPair, type PairCtx, type PairDiff } from "./stories/pair";
import { custom } from "./stories/custom";
import type { Fit } from "./recipe";
import { autoRecipe, buildPrompt, parseRecipe, solveRecipe, RecipeError } from "./recipe";
import { applyEdits, type Edits } from "./edits";

export type Project = {
  model: Model;
  analysis: Analysis;
  /** Present when a second ("after") logo is loaded. */
  after?: { model: Model; analysis: Analysis; diff: PairDiff };
};

export function prepare(before: Logo, after: Logo | null, align: Options["pairAlign"]): Project {
  if (!after) {
    const model = buildModel(before);
    return { model, analysis: analyze(model) };
  }
  const [mb, ma] = buildPair(before, after, align);
  const ab = analyze(mb), aa = analyze(ma);
  return { model: mb, analysis: ab, after: { model: ma, analysis: aa, diff: diffPair(mb, ma, ab, aa) } };
}

export class StyleNeedsPair extends Error {}

/** The automatic construction plan is expensive to solve, so it is computed once per project. */
const autoFits = new WeakMap<Project, Fit>();
export function autoFit(p: Project): Fit {
  let f = autoFits.get(p);
  if (!f) {
    f = solveRecipe(p.model, p.analysis, autoRecipe(p.model));
    autoFits.set(p, f);
  }
  return f;
}

export function buildScene(p: Project, o: Options, extra: { fit?: Fit | null; edits?: Edits } = {}): Scene {
  const analysis = extra.edits ? applyEdits(p.analysis, extra.edits) : p.analysis;
  const info = STYLES.find((s) => s.id === o.style)!;
  if (info.inputs === "pair" && !p.after) throw new StyleNeedsPair(`${info.name} needs a before and an after version.`);

  if (p.after && (info.inputs === "pair" || info.inputs === "either")) {
    // frame both versions together
    const both = {
      x: Math.min(p.model.logo.bounds.x, p.after.model.logo.bounds.x),
      y: Math.min(p.model.logo.bounds.y, p.after.model.logo.bounds.y),
      w: 0,
      h: 0,
    };
    both.w = Math.max(p.model.logo.bounds.x + p.model.logo.bounds.w, p.after.model.logo.bounds.x + p.after.model.logo.bounds.w) - both.x;
    both.h = Math.max(p.model.logo.bounds.y + p.model.logo.bounds.h, p.after.model.logo.bounds.y + p.after.model.logo.bounds.h) - both.y;
    const ctx = makeCtx(p.model, analysis, o) as PairCtx;
    ctx.frame = frameFor(both, o);
    const c = { x: ctx.frame.x + ctx.frame.w / 2, y: ctx.frame.y + ctx.frame.h / 2 };
    ctx.camera = { x: [{ t: 0, v: c.x }], y: [{ t: 0, v: c.y }], zoom: [{ t: 0, v: 1 }] };
    ctx.after = p.after.model;
    ctx.afterA = p.after.analysis;
    ctx.diff = p.after.diff;
    const end =
      o.style === "glide" ? glide(ctx) : o.style === "hyper" ? hyper(ctx) : o.style === "letters" ? glide(ctx, true) : minorPair(ctx);
    return finish(ctx, end);
  }

  const ctx = makeCtx(p.model, analysis, o);
  let end: number;
  switch (o.style) {
    case "construct": end = construct(ctx); break;
    case "afterlook": end = afterlook(ctx); break;
    case "golden": end = golden(ctx); break;
    case "continuous": end = continuous(ctx); break;
    case "shapes": end = shapes(ctx); break;
    case "letters": end = letters(ctx); break;
    case "minor": end = minorSingle(ctx); break;
    case "custom": end = custom(ctx, extra.fit ?? autoFit(p)); break;
    default: end = construct(ctx);
  }
  return finish(ctx, end);
}

/**
 * Asks the connected AI for a construction plan and fits it. If the first plan fits poorly,
 * the AI is shown its score per part and asked for a closer plan once.
 */
export async function planWithAi(
  p: Project,
  idea: string,
  ask: (prompt: string) => Promise<{ text: string; model: string }>,
  onStatus: (s: string) => void = () => {},
): Promise<Fit & { model: string }> {
  let feedback: string | undefined;
  let best: (Fit & { model: string }) | null = null;
  for (let round = 0; round < 2; round++) {
    onStatus(round ? "Asking for a closer fit…" : "Asking your AI for a plan…");
    const { text, model } = await ask(buildPrompt(p.model, p.analysis, idea, feedback));
    let recipe;
    try {
      recipe = parseRecipe(text, p.model.parts.length);
    } catch (e) {
      if (round) throw e;
      feedback = `${(e as Error).message} Reply with the JSON object only.`;
      continue;
    }
    onStatus("Fitting the shapes to your logo…");
    await new Promise((r) => setTimeout(r, 20));
    const fit = { ...solveRecipe(p.model, p.analysis, recipe), model };
    if (!best || fit.score > best.score) best = fit;
    if (fit.score >= 0.8) break;
    const weak = fit.parts.filter((x) => x.score < 0.8).map((x) => `part ${x.part} matched ${Math.round(x.score * 100)}%`).join(", ");
    feedback = `Your plan ${JSON.stringify(recipe)} matched ${Math.round(fit.score * 100)}% overall (${weak}). Keep to the idea, but pick start shapes and moves that can reach the real outline: cuts for straight slices, holes for counters, adds for bumps.`;
  }
  if (!best) throw new RecipeError("The AI didn't give a usable plan. Try again or reword the idea.");
  return best;
}

export { STYLES } from "./options";
export type { Options, StyleId } from "./options";
export type { Scene } from "./scene";
export type { Fit } from "./recipe";
