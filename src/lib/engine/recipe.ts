import type { Pt } from "./types";
import type { Model, Part } from "./parts";
import { UNIT, insidePart } from "./parts";
import type { Analysis } from "./analysis";
import type { Ring } from "./scene";
import {
  clipHalfPlane, ellipseRing, iou, orient, primitiveRing, resample, rotate, roundCorners, shear, type Primitive, type ShapeRings,
} from "./morph";
import { boundsOfPoints, polygonArea } from "./path";

// ---------- recipe format ----------

export const MOVES = ["slant", "rotate", "stretch", "cut", "round", "hole", "add"] as const;
export type Move = (typeof MOVES)[number];

export type Step = { do: Move; label?: string; shape?: "ellipse" | "rect" };
export type PartRecipe = { part: number; label?: string; start: Primitive; steps: Step[] };
export type Recipe = { title: string; summary?: string; parts: PartRecipe[] };

export type Stage = { label: string; shape: ShapeRings; score: number };
export type FittedPart = { part: number; label: string; stages: Stage[]; score: number };
export type Fit = { title: string; parts: FittedPart[]; score: number; coverage: number };

// ---------- solver ----------

function targetOf(p: Part): ShapeRings {
  return { outers: p.outers.map((c) => orient(c.poly, true)), holes: p.holes.map((c) => orient(c.poly, false)) };
}

const flat = (s: ShapeRings) => [...s.outers, ...s.holes];

function fitToBox(ring: Ring, box: { x: number; y: number; w: number; h: number }): Ring {
  const b = boundsOfPoints(ring);
  const sx = b.w > 1e-9 ? box.w / b.w : 1, sy = b.h > 1e-9 ? box.h / b.h : 1;
  return ring.map((p) => ({ x: box.x + (p.x - b.x) * sx, y: box.y + (p.y - b.y) * sy }));
}

type PartEdge = { a: Pt; b: Pt; len: number; theta: number };

function partEdges(p: Part): PartEdge[] {
  const out: PartEdge[] = [];
  for (const c of [...p.outers, ...p.holes])
    for (const g of c.sub.segs) {
      const straight =
        g.type === "L" ||
        (() => {
          const L = Math.hypot(g.p3.x - g.p0.x, g.p3.y - g.p0.y);
          if (L < 1e-9) return false;
          const d = (q: Pt) => Math.abs((g.p3.x - g.p0.x) * (g.p0.y - q.y) - (g.p0.x - q.x) * (g.p3.y - g.p0.y)) / L;
          return d(g.c1) < 0.004 * UNIT && d(g.c2) < 0.004 * UNIT;
        })();
      if (!straight) continue;
      const len = Math.hypot(g.p3.x - g.p0.x, g.p3.y - g.p0.y);
      if (len > 0.03 * UNIT) out.push({ a: g.p0, b: g.p3, len, theta: Math.atan2(g.p3.y - g.p0.y, g.p3.x - g.p0.x) });
    }
  return out.sort((x, y) => y.len - x.len);
}

/** Which side of an edge is the inside of the part. */
function insideSide(p: Part, e: PartEdge): Pt | null {
  const m = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
  const n = { x: -(e.b.y - e.a.y) / e.len, y: (e.b.x - e.a.x) / e.len };
  const eps = 0.006 * UNIT;
  const p1 = { x: m.x + n.x * eps, y: m.y + n.y * eps }, p2 = { x: m.x - n.x * eps, y: m.y - n.y * eps };
  const i1 = insidePart(p1, p), i2 = insidePart(p2, p);
  if (i1 === i2) return null;
  return i1 ? p1 : p2;
}

/** What to call a part on screen when the plan gives it no name: "Letter 2", "Shape 1". Always 1-based. */
export function partLabel(a: Analysis, partId: number): string {
  const letters = a.glyphs.filter((g) => g.parts.some((p) => a.letterParts.includes(p)));
  const i = letters.findIndex((g) => g.parts.includes(partId));
  return i >= 0 ? `Letter ${i + 1}` : `Shape ${partId + 1}`;
}

const START_LABEL: Record<Primitive, string> = { rect: "start with a square", circle: "start with a circle", triangle: "start with a triangle" };
const MOVE_LABEL: Record<Move, string> = {
  slant: "slant it", rotate: "turn it", stretch: "stretch it", cut: "cut a side", round: "round the corners", hole: "punch a hole", add: "add a piece",
};

export function solvePart(model: Model, a: Analysis, r: PartRecipe): FittedPart {
  const part = model.parts[r.part];
  const target = targetOf(part);
  const T = flat(target);
  const box = part.bounds;
  const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  const edges = partEdges(part);
  // Coarser sampling for small parts: same decisions, a fraction of the cost.
  const grid = Math.max(box.w, box.h) > 0.15 * UNIT ? 56 : 32;
  const score = (s: ShapeRings) => iou(flat(s), T, grid);

  let cur: ShapeRings = { outers: [primitiveRing(r.start, box, 200)], holes: [] };
  if (r.start === "circle") {
    const d = Math.min(box.w, box.h) * 0.5 + Math.max(box.w, box.h) * 0.5;
    cur.outers = [primitiveRing("circle", { x: center.x - d / 2, y: center.y - d / 2, w: d, h: d }, 200)];
  }
  const stages: Stage[] = [{ label: START_LABEL[r.start], shape: cur, score: score(cur) }];
  const usedEdges = new Set<PartEdge>();
  let holeIdx = 0;

  for (const st of r.steps.slice(0, 8)) {
    let next: ShapeRings = cur;
    switch (st.do) {
      case "slant": {
        // lean of the long near-vertical edges
        const leans = edges
          .map((e) => ({ e, dx: (e.b.x - e.a.x) / (e.b.y - e.a.y || 1e-9) }))
          .filter(({ e }) => Math.abs(Math.sin(e.theta)) > Math.sin((40 * Math.PI) / 180))
          .map(({ dx }) => dx)
          .filter((dx) => Math.abs(dx) > 0.03);
        const k = leans.length ? leans.sort((x, y) => x - y)[leans.length >> 1] : 0.25;
        next = { ...cur, outers: cur.outers.map((o) => fitToBox(shear(o, center, k), box)) };
        break;
      }
      case "rotate": {
        const e = edges[0];
        if (e) {
          const cb = boundsOfPoints(cur.outers[0]);
          const ang = Math.atan2(Math.sin(e.theta), Math.cos(e.theta));
          const snap = ang - Math.round(ang / (Math.PI / 2)) * (Math.PI / 2);
          next = { ...cur, outers: cur.outers.map((o) => rotate(o, { x: cb.x + cb.w / 2, y: cb.y + cb.h / 2 }, snap)) };
        }
        break;
      }
      case "stretch":
        next = { ...cur, outers: cur.outers.map((o) => fitToBox(o, box)) };
        break;
      case "cut": {
        let best: { s: ShapeRings; gain: number; e: PartEdge } | null = null;
        const base = score(cur);
        for (const e of edges.slice(0, 14)) {
          if (usedEdges.has(e)) continue;
          const keep = insideSide(part, e);
          if (!keep) continue;
          const clipped = cur.outers.map((o) => clipHalfPlane(o, e.a, e.b, keep)).filter((o) => o.length > 2 && Math.abs(polygonArea(o)) > 1);
          if (!clipped.length) continue;
          const s = { ...cur, outers: clipped.map((o) => resample(o, 200)) };
          const gain = score(s) - base;
          if (!best || gain > best.gain) best = { s, gain, e };
        }
        if (best && best.gain > -0.01) {
          usedEdges.add(best.e);
          next = best.s;
        }
        break;
      }
      case "round": {
        const rs = a.circles.filter((c) => c.parts.includes(part.id) && c.r < 0.45 * Math.min(box.w, box.h)).map((c) => c.r);
        const rad = rs.length ? rs.sort((x, y) => x - y)[rs.length >> 1] : 0.08 * Math.min(box.w, box.h);
        next = { ...cur, outers: cur.outers.map((o) => resample(roundCorners(o, rad), 200)) };
        break;
      }
      case "hole": {
        const h = target.holes[holeIdx++];
        if (h) {
          const hb = boundsOfPoints(h);
          const ring = st.shape === "rect" ? orient(primitiveRing("rect", hb, 80), false) : ellipseRing(hb, 80, false);
          next = { ...cur, holes: [...cur.holes, ring] };
        }
        break;
      }
      case "add": {
        // cover the biggest region of the target the shape is still missing
        const miss: Pt[] = [];
        const g = 40;
        for (let i = 0; i < g; i++)
          for (let j = 0; j < g; j++) {
            const q = { x: box.x + ((j + 0.5) / g) * box.w, y: box.y + ((i + 0.5) / g) * box.h };
            if (insidePart(q, part) && !insideCur(q, cur)) miss.push(q);
          }
        if (miss.length > 4) {
          const mb = boundsOfPoints(miss);
          const ring = st.shape === "ellipse" ? ellipseRing(mb, 80, true) : orient(primitiveRing("rect", mb, 80), true);
          next = { ...cur, outers: [...cur.outers, ring] };
        }
        break;
      }
    }
    cur = next;
    stages.push({ label: st.label || MOVE_LABEL[st.do], shape: cur, score: score(cur) });
  }
  const pre = stages.at(-1)!.score;
  stages.push({ label: "snap to the outline", shape: target, score: 1 });
  return { part: part.id, label: r.label || partLabel(a, part.id), stages, score: pre };
}

function insideCur(p: Pt, s: ShapeRings) {
  let w = 0;
  for (const r of flat(s)) if (pip(p, r)) w += polygonArea(r) > 0 ? 1 : -1;
  return w > 0;
}

function pip(p: Pt, poly: Ring) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function solveRecipe(model: Model, a: Analysis, recipe: Recipe): Fit {
  const parts = recipe.parts.filter((p) => p.part >= 0 && p.part < model.parts.length).map((p) => solvePart(model, a, p));
  const area = (id: number) => model.parts[id].area;
  const total = model.parts.reduce((s, p) => s + p.area, 0) || 1;
  const covered = parts.reduce((s, p) => s + area(p.part), 0);
  const score = covered ? parts.reduce((s, p) => s + p.score * area(p.part), 0) / covered : 0;
  return { title: recipe.title, parts, score, coverage: covered / total };
}

// ---------- prompt & parsing ----------

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Plain-text description of the logo for the AI (it never sees coordinates it must produce). */
export function describeLogo(model: Model, a: Analysis): string {
  const B = model.logo.bounds;
  const S = Math.max(B.w, B.h) || 1;
  const X = (v: number) => r1(((v - B.x) / S) * 100), Y = (v: number) => r1(((v - B.y) / S) * 100), L = (v: number) => r1((v / S) * 100);
  const lines = [`The logo has ${model.parts.length} separate part${model.parts.length === 1 ? "" : "s"} in a ${L(B.w)} x ${L(B.h)} box (0-100 scale, y down).`];
  for (const p of model.parts) {
    const b = p.bounds;
    const fillRatio = p.area / Math.max(1e-9, b.w * b.h);
    const edges = partEdges(p);
    const curved = p.outer.sub.segs.filter((g) => g.type === "C").length / Math.max(1, p.outer.sub.segs.length);
    const fits = (["rect", "circle", "triangle"] as Primitive[]).map((k) => `${k === "rect" ? "square" : k} ${Math.round(iou([primitiveRing(k, b, 64)], [...targetOf(p).outers, ...targetOf(p).holes], 36) * 100)}%`);
    const holes = p.holes.map((h) => `hole at (${X(h.bounds.x + h.bounds.w / 2)}, ${Y(h.bounds.y + h.bounds.h / 2)}) size ${L(h.bounds.w)}x${L(h.bounds.h)}`);
    const angs = [...new Set(edges.slice(0, 6).map((e) => Math.round(((((e.theta * 180) / Math.PI) % 180) + 180) % 180)))].filter((d) => d % 90 > 3 && d % 90 < 87);
    lines.push(
      `Part ${p.id}: from (${X(b.x)}, ${Y(b.y)}) to (${X(b.x + b.w)}, ${Y(b.y + b.h)}); fills ${Math.round(fillRatio * 100)}% of its box; ${Math.round(curved * 100)}% of its outline is curved; ${edges.length} straight edges${angs.length ? ` (slanted at ${angs.join("°, ")}°)` : ""}; ${p.holes.length ? holes.join("; ") : "no holes"}; overlap with simple shapes: ${fits.join(", ")}.`,
    );
  }
  if (a.symmetry.vertical) lines.push("The whole logo is mirror-symmetric left to right.");
  if (a.letterParts.length) lines.push(`Parts ${a.letterParts.join(", ")} look like lettering.`);
  return lines.join("\n");
}

export function buildPrompt(model: Model, a: Analysis, idea: string, feedback?: string): string {
  return `You plan how a logo is constructed from simple shapes, for an animation. You choose only the starting shape and the moves; a geometry solver computes every number and fits the result to the real logo.

THE LOGO
${describeLogo(model, a)}

THE DESIGNER'S IDEA
${idea.trim() || "Find the simplest believable construction from basic shapes."}

MOVES YOU CAN USE (in any order, at most 6 per part)
- "slant": lean the shape like italic type
- "rotate": turn it to line up with the logo's main edge
- "stretch": scale it to the part's proportions
- "cut": slice off a straight piece (the solver picks the real edge)
- "round": round the corners
- "hole": punch out a counter; add "shape": "ellipse" or "rect"
- "add": bolt on a missing piece; add "shape": "ellipse" or "rect"

RULES
- Follow the idea when one is given.
- Use part numbers from THE LOGO. Give every non-tiny part a recipe.
- Each move gets a short on-screen "label" of 2-4 words, e.g. "slant 40°", "cut the foot".
${feedback ? `\nFEEDBACK ON YOUR LAST PLAN\n${feedback}\n` : ""}
Reply with JSON only:
{"title": "<3-5 words>", "summary": "<one sentence>", "parts": [{"part": 0, "label": "<what it is>", "start": "rect" | "circle" | "triangle", "steps": [{"do": "cut", "label": "cut the corner"}]}]}`;
}

export class RecipeError extends Error {}

/** Extracts and validates a recipe from an AI reply. */
export function parseRecipe(text: string, partCount: number): Recipe {
  // A name is only worth showing if it says more than the part number does.
  const name = (v: unknown) => (typeof v === "string" && v.trim() && !/^(part|shape|piece)?\s*#?\d+$/i.test(v.trim()) ? v.trim().slice(0, 40) : undefined);
  let s = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
  const i = s.indexOf("{"), j = s.lastIndexOf("}");
  if (i < 0 || j <= i) throw new RecipeError("The AI didn't reply with a plan.");
  s = s.slice(i, j + 1);
  let raw: unknown;
  try {
    raw = JSON.parse(s);
  } catch {
    throw new RecipeError("The AI's plan wasn't valid JSON.");
  }
  const obj = raw as { title?: unknown; summary?: unknown; parts?: unknown };
  if (!Array.isArray(obj.parts) || !obj.parts.length) throw new RecipeError("The plan didn't describe any part of the logo.");
  const parts: PartRecipe[] = [];
  for (const pr of obj.parts as Record<string, unknown>[]) {
    const part = Number(pr.part);
    if (!Number.isInteger(part) || part < 0 || part >= partCount) continue;
    const start = (["rect", "circle", "triangle"] as const).includes(pr.start as Primitive) ? (pr.start as Primitive) : "rect";
    const steps: Step[] = (Array.isArray(pr.steps) ? pr.steps : [])
      .map((x: Record<string, unknown>) => ({
        do: x.do as Move,
        label: name(x.label),
        shape: x.shape === "rect" ? ("rect" as const) : x.shape === "ellipse" ? ("ellipse" as const) : undefined,
      }))
      .filter((x) => MOVES.includes(x.do))
      .slice(0, 6);
    if (!parts.some((q) => q.part === part)) parts.push({ part, label: name(pr.label), start, steps });
  }
  if (!parts.length) throw new RecipeError("The plan's part numbers don't match this logo.");
  return { title: typeof obj.title === "string" ? obj.title.slice(0, 60) : "Construction", summary: typeof obj.summary === "string" ? obj.summary : undefined, parts };
}

/** A sensible plan with no AI at all: each part starts from its best primitive, cuts, rounds and punches holes. */
export function autoRecipe(model: Model): Recipe {
  return {
    title: "From simple shapes",
    // The biggest pieces carry the story; tiny fragments just fade in (and keep huge logos fast).
    parts: [...model.parts]
      .filter((p) => p.kind === "fill")
      .sort((a, b) => b.area - a.area)
      .slice(0, 40)
      .sort((a, b) => a.id - b.id)
      .map((p) => {
        const t = targetOf(p);
        let best: Primitive = "rect", bs = -1;
        for (const k of ["rect", "circle", "triangle"] as Primitive[]) {
          const s = iou([primitiveRing(k, p.bounds, 64)], flat(t), 36);
          if (s > bs) {
            bs = s;
            best = k;
          }
        }
        const edges = partEdges(p);
        const steps: Step[] = [];
        const slanted = edges.filter((e) => {
          const d = Math.abs(((e.theta * 180) / Math.PI) % 90);
          return d > 8 && d < 82;
        });
        if (best === "rect" && slanted.length >= 2) steps.push({ do: "slant", label: "slant it" });
        const cuts = Math.min(3, Math.max(0, edges.length - 4));
        for (let i = 0; i < cuts; i++) steps.push({ do: "cut", label: i ? "and again" : "cut a side" });
        if (p.outer.sub.segs.some((g) => g.type === "C") && best !== "circle") steps.push({ do: "round", label: "round corners" });
        p.holes.slice(0, 2).forEach((_, i) => steps.push({ do: "hole", shape: "ellipse", label: i ? "second counter" : "punch the counter" }));
        return { part: p.id, start: best, steps };
      }),
  };
}
