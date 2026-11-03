import type { Bounds, Pt, Seg } from "./types";
import type { Model, Part } from "./parts";
import { UNIT, insidePart, partsBounds } from "./parts";
import { cubicAt, dist, segAt, segLength } from "./path";

// ---------- result types ----------

export type Tier = 1 | 2 | 3;

export type GuideLine = {
  id: string;
  /** A point on the line and its direction angle (radians). */
  at: Pt;
  theta: number;
  kind: "edge" | "metric" | "axis" | "tangent" | "grid";
  label?: string;
  /** Which side of the logo the label sits on (right keeps overshoots clear of their main line). */
  labelSide?: "left" | "right";
  tier: Tier;
};

export type Circle = {
  id: string;
  cx: number;
  cy: number;
  r: number;
  /** Angular spans actually used by the logo, radians [start, sweep]. */
  spans: [number, number][];
  whole: boolean;
  tier: Tier;
  parts: number[];
  golden?: number; // power of φ relative to the reference circle
};

export type AngleMark = { id: string; at: Pt; theta: number; deg: number; length: number; tier: Tier };

export type Stem = { id: string; x0: number; x1: number; y: number; width: number; glyph: number };

export type Gap = { id: string; x0: number; x1: number; y: number; width: number };

export type Metrics = {
  baseline?: number;
  xheight?: number;
  cap?: number;
  descender?: number;
  overshootBottom?: number;
  overshootTop?: number;
  slantDeg?: number;
};

export type Glyph = { id: number; parts: number[]; core: Bounds; bounds: Bounds };

export type Analysis = {
  bounds: Bounds;
  unit: number;
  guides: GuideLine[];
  circles: Circle[];
  centers: (Pt & { tier: Tier })[];
  angles: AngleMark[];
  symmetry: { vertical: boolean; horizontal: boolean };
  metrics: Metrics;
  glyphs: Glyph[];
  symbolParts: number[];
  letterParts: number[];
  stems: Stem[];
  gaps: Gap[];
  grid: { module: number; clearSpace: number };
  golden: { ratio: number; steps: { r: number; power: number }[] } | null;
  summary: string[];
};

// ---------- helpers ----------

const median = (v: number[]) => {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const normAngle = (t: number) => ((t % Math.PI) + Math.PI) % Math.PI; // [0, π)
const DEG = 180 / Math.PI;
export const PHI = (1 + Math.sqrt(5)) / 2;

type Edge = { a: Pt; b: Pt; theta: number; len: number; part: number; contour: number };
type Arc = {
  cx: number;
  cy: number;
  r: number;
  start: number;
  sweep: number;
  len: number;
  segs: number;
  part: number;
};

function isStraight(g: Seg, tol: number) {
  if (g.type === "L") return true;
  const L = dist(g.p0, g.p3);
  if (L < 1e-9) return false;
  const d = (p: Pt) =>
    Math.abs((g.p3.x - g.p0.x) * (g.p0.y - p.y) - (g.p0.x - p.x) * (g.p3.y - g.p0.y)) / L;
  return d(g.c1) < tol && d(g.c2) < tol;
}

/** Algebraic least-squares circle fit (Kåsa). */
export function fitCircle(pts: Pt[]): { cx: number; cy: number; r: number; err: number } | null {
  if (pts.length < 3) return null;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  const n = pts.length;
  // centre the data for numerical stability
  const mx = pts.reduce((a, p) => a + p.x, 0) / n;
  const my = pts.reduce((a, p) => a + p.y, 0) / n;
  for (const p of pts) {
    const x = p.x - mx, y = p.y - my, z = x * x + y * y;
    sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z;
  }
  // Solve [sxx sxy sx; sxy syy sy; sx sy n] [D E F]ᵀ = -[sxz syz sz]ᵀ
  const A = [
    [sxx, sxy, sx, -sxz],
    [sxy, syy, sy, -syz],
    [sx, sy, n, -sz],
  ];
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-12) return null;
    [A[c], A[piv]] = [A[piv], A[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 4; k++) A[r][k] -= f * A[c][k];
    }
  }
  const D = A[0][3] / A[0][0], E = A[1][3] / A[1][1], F = A[2][3] / A[2][2];
  const cx = -D / 2, cy = -E / 2;
  const r2 = cx * cx + cy * cy - F;
  if (!(r2 > 0)) return null;
  const r = Math.sqrt(r2);
  let err = 0;
  for (const p of pts) err = Math.max(err, Math.abs(Math.hypot(p.x - mx - cx, p.y - my - cy) - r));
  return { cx: cx + mx, cy: cy + my, r, err };
}

function sampleSeg(g: Seg, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) out.push(segAt(g, i / n));
  return out;
}

// ---------- edges & arcs ----------

function collectEdges(model: Model): Edge[] {
  const edges: Edge[] = [];
  const partOf = partIndex(model);
  for (const c of model.contours) {
    for (const g of c.sub.segs) {
      if (!isStraight(g, 0.004 * UNIT)) continue;
      const len = dist(g.p0, g.p3);
      if (len < 0.012 * UNIT) continue;
      edges.push({
        a: g.p0,
        b: g.p3,
        theta: Math.atan2(g.p3.y - g.p0.y, g.p3.x - g.p0.x),
        len,
        part: partOf.get(c.id) ?? -1,
        contour: c.id,
      });
    }
  }
  return edges;
}

function partIndex(model: Model) {
  const m = new Map<number, number>();
  for (const p of model.parts) {
    for (const o of p.outers) m.set(o.id, p.id);
    for (const h of p.holes) m.set(h.id, p.id);
  }
  return m;
}


// ---------- strict circle tests ----------

/** Allowed deviation from a true circle: 0.15% of the radius plus a hair for rounding in exported SVGs. */
const circleTol = (r: number) => 0.0015 * r + 0.15;
/** Minimum sweep for an arc to count (40°). */
const MIN_SWEEP = (40 * Math.PI) / 180;

/** Geometric least-squares refinement (Gauss–Newton on true distance) of an initial circle. */
export function refineCircle(pts: Pt[], init: { cx: number; cy: number; r: number } | null) {
  if (!init) return null;
  let { cx, cy, r } = init;
  for (let it = 0; it < 8; it++) {
    // normal equations for J = [∂d/∂cx, ∂d/∂cy, ∂d/∂r], d = |p - c| - r
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const b = [0, 0, 0];
    for (const p of pts) {
      const dx = cx - p.x, dy = cy - p.y;
      const L = Math.hypot(dx, dy) || 1e-9;
      const J = [dx / L, dy / L, -1];
      const res = L - r;
      for (let a = 0; a < 3; a++) {
        b[a] -= J[a] * res;
        for (let c = 0; c < 3; c++) A[a][c] += J[a] * J[c];
      }
    }
    const d = solve3(A, b);
    if (!d) break;
    cx += d[0];
    cy += d[1];
    r += d[2];
    if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 1e-7 * Math.max(1, r)) break;
  }
  if (!(r > 0)) return null;
  return { cx, cy, r, err: maxRadialDev(pts, { cx, cy, r }) };
}

function solve3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

export function maxRadialDev(pts: Pt[], c: { cx: number; cy: number; r: number }) {
  let m = 0;
  for (const p of pts) m = Math.max(m, Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r));
  return m;
}

/**
 * Is this cubic a genuine circular arc of `c`? Besides hugging the circle, its handles must be
 * tangent to it and have the length a circular arc of that sweep needs (4/3·tan(θ/4)·r).
 * Superellipses, squircles and free-form curves fail this even when they look round.
 */
export function segOnCircle(g: Seg, c: { cx: number; cy: number; r: number }): boolean {
  if (g.type !== "C") return false;
  const samples = sampleSeg(g, 16);
  if (maxRadialDev(samples, c) > circleTol(c.r)) return false;
  let theta = Math.abs(Math.atan2(g.p3.y - c.cy, g.p3.x - c.cx) - Math.atan2(g.p0.y - c.cy, g.p0.x - c.cx));
  if (theta > Math.PI) theta = 2 * Math.PI - theta;
  if (theta < 0.05) return false;
  const expect = (4 / 3) * Math.tan(theta / 4) * c.r;
  const h1 = dist(g.p0, g.c1), h2 = dist(g.p3, g.c2);
  if (Math.abs(h1 / expect - 1) > 0.1 || Math.abs(h2 / expect - 1) > 0.1) return false;
  // handles tangent to the circle (perpendicular to the radius)
  const tang = (p: Pt, q: Pt) => {
    const rx = p.x - c.cx, ry = p.y - c.cy, hx = q.x - p.x, hy = q.y - p.y;
    return Math.abs(rx * hx + ry * hy) / (Math.hypot(rx, ry) * Math.hypot(hx, hy) || 1);
  };
  return tang(g.p0, g.c1) < 0.06 && tang(g.p3, g.c2) < 0.06;
}

function collectArcs(model: Model): Arc[] {
  const arcs: Arc[] = [];
  const partOf = partIndex(model);
  for (const c of model.contours) {
    const segs = c.sub.segs;
    let i = 0;
    while (i < segs.length) {
      const g = segs[i];
      if (g.type !== "C" || isStraight(g, 0.004 * UNIT)) {
        i++;
        continue;
      }
      // Grow a run of consecutive cubics that lie on one circle. Every cubic must pass the strict test.
      let j = i;
      let pts = sampleSeg(g, 16);
      let fit = refineCircle(pts, fitCircle(pts));
      if (!fit || !segOnCircle(g, fit)) {
        i++;
        continue;
      }
      while (j + 1 < segs.length && segs[j + 1].type === "C" && !isStraight(segs[j + 1], 0.004 * UNIT)) {
        const next = [...pts, ...sampleSeg(segs[j + 1], 16).slice(1)];
        const f2 = refineCircle(next, fitCircle(next));
        if (!f2 || !segOnCircle(segs[j + 1], f2) || !segOnCircle(segs[i], f2)) break;
        fit = f2;
        pts = next;
        j++;
      }
      // the whole run must hug the fitted circle
      if (!fit || maxRadialDev(pts, fit) > circleTol(fit.r) || fit.r < 0.006 * UNIT || fit.r > 3 * UNIT) {
        i = j + 1;
        continue;
      }
      // Angular extent, following the run's direction.
      const angs = pts.map((p) => Math.atan2(p.y - fit!.cy, p.x - fit!.cx));
      let sweep = 0;
      for (let k = 1; k < angs.length; k++) {
        let d = angs[k] - angs[k - 1];
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        sweep += d;
      }
      let start = angs[0];
      if (sweep < 0) {
        start = angs[0] + sweep;
        sweep = -sweep;
      }
      // Short arcs of any smooth curve look circular; only real sweeps count as construction circles.
      if (sweep < MIN_SWEEP) {
        i = j + 1;
        continue;
      }
      let len = 0;
      for (let k = i; k <= j; k++) len += segLength(segs[k]);
      arcs.push({ cx: fit.cx, cy: fit.cy, r: fit.r, start, sweep: Math.min(sweep, 2 * Math.PI), len, segs: j - i + 1, part: partOf.get(c.id) ?? -1 });
      i = j + 1;
    }
  }
  return arcs;
}

function clusterCircles(arcs: Arc[]): Circle[] {
  type Cl = { cx: number; cy: number; r: number; arcs: Arc[] };
  const cls: Cl[] = [];
  // Same circle only if centre and radius agree closely; never average different circles together.
  const tol = (r: number) => 0.003 * UNIT + 0.004 * r;
  for (const a of [...arcs].sort((p, q) => q.len - p.len)) {
    const c = cls.find((k) => Math.hypot(k.cx - a.cx, k.cy - a.cy) < tol(k.r) && Math.abs(k.r - a.r) < tol(k.r));
    if (c) c.arcs.push(a);
    else cls.push({ cx: a.cx, cy: a.cy, r: a.r, arcs: [a] });
  }
  const scored = cls.map((c) => {
    const len = c.arcs.reduce((s, a) => s + a.len, 0);
    const sweep = c.arcs.reduce((s, a) => s + a.sweep, 0);
    const w = c.arcs.reduce((s, a) => s + a.len, 0) || 1;
    const cx = c.arcs.reduce((s, a) => s + a.cx * a.len, 0) / w;
    const cy = c.arcs.reduce((s, a) => s + a.cy * a.len, 0) / w;
    const r = c.arcs.reduce((s, a) => s + a.r * a.len, 0) / w;
    let score = len * (1 + 0.45 * (c.arcs.length - 1)) * (sweep > 1.5 * Math.PI ? 1.6 : 1);
    if (r < 0.02 * UNIT && c.arcs.length < 3) score *= 0.25;
    return { cx, cy, r, sweep, score, arcs: c.arcs };
  });
  scored.sort((a, b) => b.score - a.score);
  const kept = scored.filter((c) => c.r >= (c.sweep > 5 ? 0.012 : 0.03) * UNIT && c.sweep >= MIN_SWEEP).slice(0, 18);
  return kept.map((c, i) => ({
    id: `c${i}`,
    cx: c.cx,
    cy: c.cy,
    r: c.r,
    spans: c.arcs.map((a) => [a.start, a.sweep] as [number, number]),
    whole: c.sweep > 5.2,
    tier: (i < 4 ? 1 : i < 9 ? 2 : 3) as Tier,
    parts: [...new Set(c.arcs.map((a) => a.part))],
  }));
}

// ---------- guide lines from straight edges ----------

function edgeGuides(edges: Edge[], bounds: Bounds): GuideLine[] {
  type L = { theta: number; rho: number; len: number; at: Pt };
  const lines: L[] = [];
  for (const e of edges) {
    const t = normAngle(e.theta);
    const n = { x: -Math.sin(t), y: Math.cos(t) };
    const rho = e.a.x * n.x + e.a.y * n.y;
    const at = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    const hit = lines.find((l) => {
      let dt = Math.abs(l.theta - t);
      dt = Math.min(dt, Math.PI - dt);
      return dt < 1.2 / DEG && Math.abs(l.rho - rho) < 0.004 * UNIT;
    });
    if (hit) {
      hit.len += e.len;
    } else lines.push({ theta: t, rho, len: e.len, at });
  }
  const minLen = 0.05 * Math.max(bounds.w, bounds.h);
  return lines
    .filter((l) => l.len >= minLen)
    .sort((a, b) => b.len - a.len)
    .slice(0, 24)
    .map((l, i) => ({
      id: `e${i}`,
      at: l.at,
      theta: l.theta,
      kind: "edge" as const,
      tier: (i < 6 ? 1 : i < 14 ? 2 : 3) as Tier,
    }));
}

// ---------- symmetry ----------

function samplePoints(model: Model, n = 1600): Pt[] {
  const pts: Pt[] = [];
  for (const c of model.contours) pts.push(...c.poly);
  const step = Math.max(1, Math.floor(pts.length / n));
  return pts.filter((_, i) => i % step === 0);
}

function mirrorMatches(pts: Pt[], reflect: (p: Pt) => Pt) {
  const cell = 0.01 * UNIT;
  const grid = new Map<string, Pt[]>();
  const key = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  for (const p of pts) {
    const k = key(p.x, p.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k)!.push(p);
  }
  const ds: number[] = [];
  for (const p of pts) {
    const q = reflect(p);
    const gx = Math.floor(q.x / cell), gy = Math.floor(q.y / cell);
    let best = Infinity;
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++)
        for (const r of grid.get(`${gx + dx},${gy + dy}`) || []) best = Math.min(best, Math.hypot(r.x - q.x, r.y - q.y));
    ds.push(best);
  }
  ds.sort((a, b) => a - b);
  const p90 = ds[Math.floor(ds.length * 0.9)];
  return median(ds) < 0.004 * UNIT && p90 < 0.012 * UNIT;
}

// ---------- typography ----------

function buildGlyphs(parts: Part[]): Glyph[] {
  const groups: Part[][] = [];
  const sorted = [...parts].sort((a, b) => b.area - a.area);
  for (const p of sorted) {
    // Attach small pieces (i dots, accents) to the glyph they sit above or below.
    const host = groups.find((g) => {
      const c = g[0].bounds;
      const ov = Math.min(c.x + c.w, p.bounds.x + p.bounds.w) - Math.max(c.x, p.bounds.x);
      return p.area < 0.35 * g[0].area && ov > 0.5 * Math.min(c.w, p.bounds.w);
    });
    if (host) host.push(p);
    else groups.push([p]);
  }
  return groups
    .map((g) => ({ parts: g.map((p) => p.id), core: g[0].bounds, bounds: partsBounds(g) }))
    .sort((a, b) => a.core.x - b.core.x)
    .map((g, i) => ({ id: i, ...g }));
}

/** Picks the longest left-to-right run of glyphs that reads as lettering. */
function findLettering(glyphs: Glyph[]): Glyph[] {
  if (glyphs.length < 3) return [];
  let best: Glyph[] = [];
  for (let s = 0; s < glyphs.length; s++) {
    for (let e = glyphs.length; e - s >= 3 && e - s > best.length; e--) {
      const run = glyphs.slice(s, e);
      if (looksLikeText(run)) {
        best = run;
        break;
      }
    }
  }
  return best;
}

function looksLikeText(run: Glyph[]): boolean {
  const hs = run.map((g) => g.core.h);
  const hMed = median(hs);
  if (hMed < 0.03 * UNIT) return false;
  // Heights within a typographic range (x-height letters vs caps/ascenders vs descenders).
  if (run.some((g) => g.core.h > 2.2 * hMed || g.core.h < 0.35 * hMed)) return false;
  // Not just identical repeated shapes (a pattern, not a word) — unless there are many.
  const same = run.every((g) => Math.abs(g.core.w - run[0].core.w) < 0.03 * run[0].core.w && Math.abs(g.core.h - hs[0]) < 0.03 * hs[0]);
  if (same && run.length < 4) return false;
  // Bottoms mostly share a line.
  const bottoms = run.map((g) => g.core.y + g.core.h);
  const base = median(bottoms);
  const onBase = bottoms.filter((b) => Math.abs(b - base) < 0.08 * hMed).length;
  if (onBase < Math.max(2, Math.ceil(0.6 * run.length))) return false;
  // Glyphs read left to right without big overlaps or huge gaps.
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1].core, b = run[i].core;
    const gap = b.x - (a.x + a.w);
    if (gap > 1.6 * hMed) return false;
    if (gap < -0.3 * Math.min(a.w, b.w)) return false;
  }
  // Two same-height pieces are far more often a symbol than a two-letter word.
  return run.length >= 3;
}

function hasFlatEdgeAt(edges: Edge[], partIds: number[], y: number, tol: number, minLen: number) {
  return edges.some(
    (e) =>
      partIds.includes(e.part) &&
      Math.abs(Math.sin(e.theta)) < Math.sin(2 / DEG) &&
      Math.abs(e.a.y - y) < tol &&
      Math.abs(e.b.y - y) < tol &&
      e.len > minLen,
  );
}

function typeMetrics(letters: Glyph[], edges: Edge[]): Metrics {
  const m: Metrics = {};
  if (!letters.length) return m;
  const hMed = median(letters.map((g) => g.core.h));
  const bottom = (g: Glyph) => g.core.y + g.core.h;
  const top = (g: Glyph) => g.core.y;
  const tol = 0.02 * hMed;
  const flatBottom = letters.filter((g) => hasFlatEdgeAt(edges, g.parts, bottom(g), tol, 0.1 * g.core.w));
  const baseCands = letters.filter((g) => Math.abs(bottom(g) - median(letters.map(bottom))) < 0.12 * hMed);
  m.baseline = flatBottom.length ? median(flatBottom.map(bottom)) : median(baseCands.map(bottom));

  const over = letters.filter((g) => {
    const d = bottom(g) - m.baseline!;
    return d > 0.004 * hMed && d < 0.07 * hMed && !flatBottom.includes(g);
  });
  if (over.length) m.overshootBottom = median(over.map(bottom));

  const desc = letters.filter((g) => bottom(g) > m.baseline! + 0.15 * hMed);
  if (desc.length) m.descender = median(desc.map(bottom));

  const tops = letters.map(top).sort((a, b) => a - b);
  const tallest = tops[0];
  const fullH = m.baseline - tallest;
  const tall = letters.filter((g) => top(g) < tallest + 0.07 * fullH);
  const short = letters.filter((g) => top(g) > tallest + 0.15 * fullH && top(g) < m.baseline! - 0.3 * fullH);
  const flatTop = (gs: Glyph[]) => gs.filter((g) => hasFlatEdgeAt(edges, g.parts, top(g), tol, 0.1 * g.core.w));
  const tallFlat = flatTop(tall);
  m.cap = tallFlat.length ? median(tallFlat.map(top)) : median(tall.map(top));
  if (short.length) {
    const sf = flatTop(short);
    m.xheight = sf.length ? median(sf.map(top)) : median(short.map(top));
  }
  const overTop = tall.filter((g) => top(g) < m.cap! - 0.004 * hMed && !tallFlat.includes(g));
  if (overTop.length && tallFlat.length) m.overshootTop = median(overTop.map(top));

  // Slant: near-vertical straight edges that consistently lean.
  const ids = new Set(letters.flatMap((g) => g.parts));
  const leans = edges
    .filter((e) => ids.has(e.part) && e.len > 0.25 * hMed)
    .map((e) => normAngle(e.theta) * DEG)
    .filter((a) => a > 60 && a < 120 && Math.abs(a - 90) > 2.5)
    .map((a) => 90 - a);
  const verticals = edges.filter((e) => ids.has(e.part) && e.len > 0.25 * hMed && Math.abs(normAngle(e.theta) * DEG - 90) <= 2.5).length;
  if (leans.length >= 3 && leans.length > verticals) {
    const s = median(leans);
    if (Math.abs(s) > 3) m.slantDeg = Math.round(s * 2) / 2;
  }
  return m;
}

function findStems(letters: Glyph[], edges: Edge[], model: Model): Stem[] {
  const stems: Stem[] = [];
  const partById = new Map(model.parts.map((p) => [p.id, p]));
  for (const g of letters) {
    const vs = edges.filter(
      (e) => g.parts.includes(e.part) && Math.abs(Math.cos(e.theta)) < Math.sin(8 / DEG) && e.len > 0.3 * g.core.h,
    );
    let best: Stem | null = null;
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) {
        const a = vs[i], b = vs[j];
        const ax = (a.a.x + a.b.x) / 2, bx = (b.a.x + b.b.x) / 2;
        const w = Math.abs(ax - bx);
        if (w < 0.02 * g.core.h || w > 0.4 * g.core.h) continue;
        const ay0 = Math.min(a.a.y, a.b.y), ay1 = Math.max(a.a.y, a.b.y);
        const by0 = Math.min(b.a.y, b.b.y), by1 = Math.max(b.a.y, b.b.y);
        const ov = Math.min(ay1, by1) - Math.max(ay0, by0);
        if (ov < 0.5 * Math.min(ay1 - ay0, by1 - by0)) continue;
        const y = (Math.max(ay0, by0) + Math.min(ay1, by1)) / 2;
        const mid = { x: (ax + bx) / 2, y };
        const part = partById.get(a.part);
        if (!part || !insidePart(mid, part)) continue;
        if (!best || w < best.width)
          best = { id: `s${stems.length}`, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y, width: w, glyph: g.id };
      }
    if (best) stems.push(best);
  }
  return stems;
}

function findGaps(letters: Glyph[], baseline: number | undefined): Gap[] {
  const gaps: Gap[] = [];
  for (let i = 1; i < letters.length; i++) {
    const a = letters[i - 1].bounds, b = letters[i].bounds;
    const w = b.x - (a.x + a.w);
    if (w <= 0.002 * UNIT) continue;
    const y = (baseline ?? Math.max(a.y + a.h, b.y + b.h)) + 0.03 * UNIT;
    gaps.push({ id: `g${i}`, x0: a.x + a.w, x1: b.x, y, width: w });
  }
  return gaps;
}

// ---------- angles ----------

function angleMarks(edges: Edge[], partIds: Set<number>): AngleMark[] {
  const marks: AngleMark[] = [];
  const cands = edges
    .filter((e) => partIds.has(e.part))
    .map((e) => ({ e, deg: normAngle(e.theta) * DEG }))
    .filter(({ deg }) => deg % 90 > 4 && deg % 90 < 86)
    .sort((a, b) => b.e.len - a.e.len);
  const seen: number[] = [];
  for (const { e, deg } of cands) {
    const shown = deg > 90 ? 180 - deg : deg;
    if (seen.some((s) => Math.abs(s - shown) < 1)) continue;
    seen.push(shown);
    const start = e.a.y > e.b.y ? e.a : e.b; // anchor the arc at the lower end
    marks.push({
      id: `a${marks.length}`,
      at: start,
      theta: Math.atan2((e.a.y > e.b.y ? e.b : e.a).y - start.y, (e.a.y > e.b.y ? e.b : e.a).x - start.x),
      deg: Math.round(shown * 2) / 2,
      length: e.len,
      tier: (marks.length < 2 ? 1 : marks.length < 5 ? 2 : 3) as Tier,
    });
    if (marks.length >= 6) break;
  }
  return marks;
}

// ---------- golden ratio ----------

function goldenKey(circles: Circle[]): Analysis["golden"] {
  const radii = [...new Set(circles.filter((c) => c.tier <= 2).map((c) => Math.round(c.r)))].sort((a, b) => b - a);
  if (radii.length < 3) return null;
  const ref = radii[0];
  const steps: { r: number; power: number }[] = [{ r: ref, power: 0 }];
  for (const r of radii.slice(1)) {
    const p = Math.log(ref / r) / Math.log(PHI);
    const k = Math.round(p);
    if (k >= 1 && k <= 6 && Math.abs(p - k) < 0.08) steps.push({ r, power: k });
  }
  if (steps.length < 3) return null;
  for (const c of circles) {
    const s = steps.find((st) => Math.abs(st.r - Math.round(c.r)) < 1);
    if (s) c.golden = s.power;
  }
  return { ratio: PHI, steps };
}

// ---------- main ----------

export function analyze(model: Model): Analysis {
  const bounds = model.logo.bounds;
  const edges = collectEdges(model);
  const arcs = collectArcs(model);
  const circles = clusterCircles(arcs);

  const glyphs = buildGlyphs(model.parts);
  const letters = findLettering(glyphs);
  const letterParts = letters.flatMap((g) => g.parts);
  const symbolParts = model.parts.map((p) => p.id).filter((id) => !letterParts.includes(id));

  const pts = samplePoints(model);
  const cx = bounds.x + bounds.w / 2, cy = bounds.y + bounds.h / 2;
  const symmetry = {
    vertical: mirrorMatches(pts, (p) => ({ x: 2 * cx - p.x, y: p.y })),
    horizontal: mirrorMatches(pts, (p) => ({ x: p.x, y: 2 * cy - p.y })),
  };

  const guides = edgeGuides(edges, bounds);
  const metrics = typeMetrics(letters, edges);
  const metricLine = (y: number | undefined, label: string, tier: Tier, id = label, labelSide: "left" | "right" = "left") => {
    if (y === undefined || !Number.isFinite(y)) return;
    guides.push({ id: `m-${id}`, at: { x: bounds.x, y }, theta: 0, kind: "metric", label, tier, labelSide });
  };
  metricLine(metrics.baseline, "Baseline", 1);
  metricLine(metrics.xheight, "x-height", 1);
  // Without a separate x-height we can't tell caps from lowercase, so name the line honestly.
  metricLine(metrics.cap, metrics.xheight === undefined ? "Top line" : "Cap height", 1, "Cap height");
  metricLine(metrics.descender, "Descender", 2);
  metricLine(metrics.overshootBottom, "Overshoot", 2, "Overshoot-bottom", "right");
  metricLine(metrics.overshootTop, "Overshoot", 2, "Overshoot-top", "right");
  if (symmetry.vertical) guides.push({ id: "ax-v", at: { x: cx, y: cy }, theta: Math.PI / 2, kind: "axis", label: "Symmetry", tier: 1 });
  if (symmetry.horizontal) guides.push({ id: "ax-h", at: { x: cx, y: cy }, theta: 0, kind: "axis", label: "Symmetry", tier: 1 });

  // Tangent guides on the strongest circles, lined up with their tops and bottoms.
  // ...but only where the circle's top/bottom is really part of the outline.
  for (const c of circles.filter((k) => k.tier === 1)) {
    for (const [y, ang] of [[c.cy - c.r, -Math.PI / 2], [c.cy + c.r, Math.PI / 2]] as const) {
      if (!c.whole && !spanCovers(c.spans, ang)) continue;
      if (!guides.some((g) => Math.abs(g.theta) < 1e-3 && Math.abs(g.at.y - y) < 0.006 * UNIT))
        guides.push({ id: `t-${c.id}-${Math.round(y)}`, at: { x: c.cx, y }, theta: 0, kind: "tangent", tier: 2 });
    }
  }

  const centers: Analysis["centers"] = [];
  for (const c of circles) {
    if (c.tier > 2) continue;
    if (c.cx < bounds.x - 0.3 * UNIT || c.cx > bounds.x + bounds.w + 0.3 * UNIT) continue;
    if (c.cy < bounds.y - 0.3 * UNIT || c.cy > bounds.y + bounds.h + 0.3 * UNIT) continue;
    if (!centers.some((k) => Math.hypot(k.x - c.cx, k.y - c.cy) < 0.01 * UNIT)) centers.push({ x: c.cx, y: c.cy, tier: c.tier });
  }

  const stems = findStems(letters, edges, model);
  const gaps = findGaps(letters, metrics.baseline);
  const angles = angleMarks(edges, new Set(symbolParts.length ? symbolParts : model.parts.map((p) => p.id)));
  const golden = goldenKey(circles);

  const moduleSize =
    median(stems.map((s) => s.width)) ||
    median(model.parts.map((p) => Math.min(p.bounds.w, p.bounds.h))) / 4 ||
    0.05 * UNIT;
  const grid = { module: Math.max(moduleSize, 0.01 * UNIT), clearSpace: Math.max(moduleSize, 0.01 * UNIT) * 2 };

  const summary: string[] = [];
  summary.push(`${model.parts.length} part${model.parts.length === 1 ? "" : "s"}`);
  if (letters.length) summary.push(`${letters.length} letters`);
  if (circles.length) summary.push(`${circles.length} construction circle${circles.length === 1 ? "" : "s"}`);
  if (symmetry.vertical || symmetry.horizontal)
    summary.push(symmetry.vertical && symmetry.horizontal ? "symmetric both ways" : symmetry.vertical ? "mirror-symmetric" : "symmetric top to bottom");
  if (angles.length) summary.push(`angles ${angles.slice(0, 3).map((a) => `${a.deg}°`).join(", ")}`);
  if (golden) summary.push("circles follow the golden ratio");
  if (metrics.slantDeg) summary.push(`${Math.abs(metrics.slantDeg)}° slant`);

  return {
    bounds,
    unit: UNIT,
    guides,
    circles,
    centers,
    angles,
    symmetry,
    metrics,
    glyphs,
    symbolParts,
    letterParts,
    stems,
    gaps,
    grid,
    golden,
    summary,
  };
}

function spanCovers(spans: [number, number][], ang: number) {
  const TAU = 2 * Math.PI;
  return spans.some(([start, sweep]) => {
    const d = (((ang - start) % TAU) + TAU) % TAU;
    return d <= sweep + 0.02;
  });
}

/** Unit-test hook. */
export const __test = { collectArcs, collectEdges, findLettering, buildGlyphs, cubicAt };
