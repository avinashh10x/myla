import type { Bounds, Pt } from "./types";
import type { Ring } from "./scene";
import { boundsOfPoints, pointInPolygon, polygonArea, unionBounds } from "./path";

/** Resamples a closed ring to exactly n points evenly spaced by arc length. */
export function resample(ring: Ring, n: number): Ring {
  if (ring.length === 0) return Array.from({ length: n }, () => ({ x: 0, y: 0 }));
  const pts = [...ring, ring[0]];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = cum.at(-1)!;
  if (total < 1e-9) return Array.from({ length: n }, () => ({ ...ring[0] }));
  const out: Ring = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * total;
    while (j < cum.length - 1 && cum[j] < want) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    const u = (want - cum[j - 1]) / seg;
    out.push({ x: pts[j - 1].x + (pts[j].x - pts[j - 1].x) * u, y: pts[j - 1].y + (pts[j].y - pts[j - 1].y) * u });
  }
  return out;
}

/** Makes a ring wind clockwise in screen space (y down) when `cw`, else counter-clockwise. */
export function orient(ring: Ring, cw = true): Ring {
  const a = polygonArea(ring);
  return (a > 0) === cw ? ring : [...ring].reverse();
}

/** Rotates `b`'s starting point to best match `a` point-for-point (same length rings). */
export function alignStart(a: Ring, b: Ring): Ring {
  const n = b.length;
  let best = 0, bestCost = Infinity;
  const step = Math.max(1, Math.floor(n / 64));
  const probe = (off: number) => {
    let c = 0;
    for (let i = 0; i < n; i += step) {
      const p = a[i], q = b[(i + off) % n];
      c += (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
    }
    return c;
  };
  for (let off = 0; off < n; off += step) {
    const c = probe(off);
    if (c < bestCost) {
      bestCost = c;
      best = off;
    }
  }
  // refine around the coarse best
  for (let off = best - step; off <= best + step; off++) {
    const o = ((off % n) + n) % n;
    const c = probe(o);
    if (c < bestCost) {
      bestCost = c;
      best = o;
    }
  }
  return b.map((_, i) => b[(i + best) % n]);
}

export function centroid(ring: Ring): Pt {
  const b = boundsOfPoints(ring);
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** A ring collapsed to a single point (used when a hole appears from nothing). */
export const collapsed = (p: Pt, n: number): Ring => Array.from({ length: n }, () => ({ ...p }));

/** A filled shape split by role: outer rings (clockwise) and holes (counter-clockwise). */
export type ShapeRings = { outers: Ring[]; holes: Ring[] };

/** Pairs rings of one role by nearest centre; unmatched rings grow from / shrink to a point. */
function pairRole(from: Ring[], to: Ring[], n: number, cw: boolean): [Ring[], Ring[]] {
  const F = from.map((r) => orient(resample(r, n), cw));
  const T = to.map((r) => orient(resample(r, n), cw));
  const A: Ring[] = [], B: Ring[] = [];
  const used = new Set<number>();
  // big rings first so the main bodies pair with each other
  const order = T.map((r, i) => ({ r, i, a: Math.abs(polygonArea(r)) })).sort((x, y) => y.a - x.a);
  for (const { r } of order) {
    const c = centroid(r);
    let bi = -1, bd = Infinity;
    F.forEach((g, i) => {
      if (used.has(i)) return;
      const gc = centroid(g);
      const d = Math.hypot(gc.x - c.x, gc.y - c.y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    if (bi >= 0) {
      used.add(bi);
      A.push(F[bi]);
      B.push(alignStart(F[bi], r));
    } else {
      A.push(collapsed(c, n));
      B.push(r);
    }
  }
  F.forEach((g, i) => {
    if (used.has(i)) return;
    A.push(g);
    B.push(collapsed(centroid(g), n));
  });
  return [A, B];
}

/**
 * Prepares two shapes so every ring has a partner with the same point count, ready to interpolate.
 * The result is a flat ring list (outers then holes) rendered with the nonzero rule.
 */
export function pairShapes(from: ShapeRings, to: ShapeRings, n = 160): [Ring[], Ring[]] {
  const [oa, ob] = pairRole(from.outers, to.outers, n, true);
  const [ha, hb] = pairRole(from.holes, to.holes, Math.max(24, n >> 1), false);
  return [[...oa, ...ha], [...ob, ...hb]];
}

export function lerpShape(a: Ring[], b: Ring[], u: number): Ring[] {
  return a.map((r, i) => r.map((p, j) => ({ x: p.x + (b[i][j].x - p.x) * u, y: p.y + (b[i][j].y - p.y) * u })));
}

// ---------- primitives ----------

export type Primitive = "rect" | "circle" | "triangle";

/** A primitive filling box `b`, wound like an outer ring (positive area). */
export function primitiveRing(kind: Primitive, b: Bounds, n = 160): Ring {
  return orient(rawPrimitive(kind, b, n), true);
}

function rawPrimitive(kind: Primitive, b: Bounds, n: number): Ring {
  const { x, y, w, h } = b;
  if (kind === "circle") {
    const r = Math.max(w, h) / 2, cx = x + w / 2, cy = y + h / 2;
    return Array.from({ length: n }, (_, i) => {
      const a = -Math.PI / 2 + (i / n) * 2 * Math.PI;
      return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
    });
  }
  const corners =
    kind === "rect"
      ? [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]
      : [{ x: x + w / 2, y }, { x: x + w, y: y + h }, { x, y: y + h }];
  return resample(corners, n);
}

// ---------- overlap scoring ----------

/** Nonzero-rule inside test for a shape made of rings (holes wound the other way). */
export function insideShape(p: Pt, rings: Ring[]): boolean {
  let w = 0;
  for (const r of rings) if (pointInPolygon(p, r)) w += polygonArea(r) > 0 ? 1 : -1;
  return w > 0;
}

/** Intersection-over-union of two shapes, by grid sampling. */
export function iou(a: Ring[], b: Ring[], grid = 64): number {
  let bb: Bounds | null = null;
  for (const r of [...a, ...b]) bb = unionBounds(bb, boundsOfPoints(r));
  if (!bb || bb.w <= 0 || bb.h <= 0) return 0;
  let inter = 0, uni = 0;
  for (let i = 0; i < grid; i++)
    for (let j = 0; j < grid; j++) {
      const p = { x: bb.x + ((j + 0.5) / grid) * bb.w, y: bb.y + ((i + 0.5) / grid) * bb.h };
      const ia = insideShape(p, a), ib = insideShape(p, b);
      if (ia && ib) inter++;
      if (ia || ib) uni++;
    }
  return uni ? inter / uni : 0;
}

// ---------- polygon operations used by construction recipes ----------

/** Sutherland–Hodgman clip of a ring against the half-plane on the side of `keep`. */
export function clipHalfPlane(ring: Ring, a: Pt, b: Pt, keep: Pt): Ring {
  const side = (p: Pt) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  const s = Math.sign(side(keep)) || 1;
  const inside = (p: Pt) => side(p) * s >= -1e-9;
  const out: Ring = [];
  for (let i = 0; i < ring.length; i++) {
    const cur = ring[i], prev = ring[(i + ring.length - 1) % ring.length];
    const ci = inside(cur), pi = inside(prev);
    if (ci !== pi) {
      const sp = side(prev), sc = side(cur);
      const u = sp / (sp - sc);
      out.push({ x: prev.x + (cur.x - prev.x) * u, y: prev.y + (cur.y - prev.y) * u });
    }
    if (ci) out.push(cur);
  }
  return out;
}

/** Shears a ring about a centre. kx shears x by y (italic slant). */
export function shear(ring: Ring, c: Pt, kx: number, ky = 0): Ring {
  return ring.map((p) => ({ x: p.x + kx * (p.y - c.y), y: p.y + ky * (p.x - c.x) }));
}

export function rotate(ring: Ring, c: Pt, a: number): Ring {
  const cos = Math.cos(a), sin = Math.sin(a);
  return ring.map((p) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos }));
}

/** Rounds every sharp corner with a circular fillet of radius r. */
export function roundCorners(ring: Ring, r: number, sharpDeg = 150): Ring {
  const simp = simplify(ring, r * 0.02);
  const n = simp.length;
  if (n < 3) return ring;
  const out: Ring = [];
  for (let i = 0; i < n; i++) {
    const p = simp[(i + n - 1) % n], c = simp[i], q = simp[(i + 1) % n];
    const v1 = { x: p.x - c.x, y: p.y - c.y }, v2 = { x: q.x - c.x, y: q.y - c.y };
    const l1 = Math.hypot(v1.x, v1.y), l2 = Math.hypot(v2.x, v2.y);
    if (l1 < 1e-9 || l2 < 1e-9) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2))));
    if ((ang * 180) / Math.PI > sharpDeg) {
      out.push(c);
      continue;
    }
    const tanLen = Math.min(r / Math.tan(ang / 2), l1 / 2, l2 / 2);
    const rr = tanLen * Math.tan(ang / 2);
    const a = { x: c.x + (v1.x / l1) * tanLen, y: c.y + (v1.y / l1) * tanLen };
    const b = { x: c.x + (v2.x / l2) * tanLen, y: c.y + (v2.y / l2) * tanLen };
    // centre of the fillet along the bisector
    const bis = { x: v1.x / l1 + v2.x / l2, y: v1.y / l1 + v2.y / l2 };
    const bl = Math.hypot(bis.x, bis.y) || 1;
    const dC = rr / Math.sin(ang / 2);
    const o = { x: c.x + (bis.x / bl) * dC, y: c.y + (bis.y / bl) * dC };
    const a0 = Math.atan2(a.y - o.y, a.x - o.x), a1 = Math.atan2(b.y - o.y, b.x - o.x);
    let d = a1 - a0;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    const steps = 8;
    for (let k = 0; k <= steps; k++) {
      const t = a0 + (d * k) / steps;
      out.push({ x: o.x + rr * Math.cos(t), y: o.y + rr * Math.sin(t) });
    }
  }
  return out;
}

/** Drops nearly collinear points. */
export function simplify(ring: Ring, tol: number): Ring {
  if (ring.length < 4) return ring;
  const out: Ring = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p = out.length ? out[out.length - 1] : ring[n - 1], c = ring[i], q = ring[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    const d = L ? Math.abs((q.x - p.x) * (p.y - c.y) - (p.x - c.x) * (q.y - p.y)) / L : Math.hypot(c.x - p.x, c.y - p.y);
    if (d > tol) out.push(c);
  }
  return out.length >= 3 ? out : ring;
}

export function ellipseRing(b: Bounds, n = 80, cw = true): Ring {
  const r = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return { x: b.x + b.w / 2 + (b.w / 2) * Math.cos(a), y: b.y + b.h / 2 + (b.h / 2) * Math.sin(a) };
  });
  return orient(r, cw);
}
