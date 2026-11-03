import type { Bounds, Logo, Pt, Shape, Subpath } from "./types";
import {
  boundsOfPoints,
  flattenSubpath,
  pointInPolygon,
  polygonArea,
  subpathBounds,
  transformSubpath,
  unionBounds,
} from "./path";

/** All analysis runs in a normalised space where the logo's longest side is this many units. */
export const UNIT = 1000;

/**
 * Scales and moves a logo so its reference box sits at the origin with its longest side = UNIT.
 * The reference defaults to the logo's own bounds; pairs share one so their positions stay comparable.
 */
export function normalizeLogo(logo: Logo, ref: Bounds = logo.bounds): Logo {
  const { x, y, w, h } = ref;
  const s = UNIT / Math.max(w, h, 1e-9);
  const m = [s, 0, 0, s, -x * s, -y * s] as [number, number, number, number, number, number];
  const shapes: Shape[] = logo.shapes.map((sh) => {
    const subpaths = sh.subpaths.map((p) => transformSubpath(p, m));
    return {
      ...sh,
      strokeWidth: sh.strokeWidth * s,
      subpaths,
      bounds: subpaths.reduce((b, p) => unionBounds(b, subpathBounds(p)), null as Bounds | null)!,
    };
  });
  const lb = logo.bounds;
  return { ...logo, shapes, bounds: { x: (lb.x - x) * s, y: (lb.y - y) * s, w: lb.w * s, h: lb.h * s } };
}

export type Contour = {
  id: number;
  shape: number;
  sub: Subpath;
  poly: Pt[];
  area: number; // signed
  bounds: Bounds;
  hole: boolean;
  parent: number | null;
};

/** A visually separate piece of the logo: one outer contour plus its holes (or one stroke). */
export type Part = {
  id: number;
  kind: "fill" | "stroke";
  shape: number;
  /** Largest outer contour. */
  outer: Contour;
  /** All outer contours (overlapping pieces of one shape merge into one part). */
  outers: Contour[];
  holes: Contour[];
  bounds: Bounds;
  area: number;
  color: string;
};

export type Model = {
  logo: Logo;
  contours: Contour[];
  parts: Part[];
};

const TOL = 0.6;

export function buildModel(raw: Logo, ref?: Bounds): Model {
  const logo = normalizeLogo(raw, ref);
  const contours: Contour[] = [];
  logo.shapes.forEach((sh, si) => {
    for (const sub of sh.subpaths) {
      const poly = flattenSubpath(sub, TOL);
      if (poly.length < 2) continue;
      contours.push({
        id: contours.length,
        shape: si,
        sub,
        poly,
        area: sub.closed ? polygonArea(poly) : 0,
        bounds: boundsOfPoints(poly),
        hole: false,
        parent: null,
      });
    }
  });

  // Holes: a closed fill contour inside another contour of the same shape, at odd nesting depth.
  for (const c of contours) {
    if (logo.shapes[c.shape].kind !== "fill" || !c.sub.closed) continue;
    const probe = interiorProbe(c.poly);
    const containers = contours.filter(
      (o) =>
        o !== c &&
        o.shape === c.shape &&
        o.sub.closed &&
        Math.abs(o.area) > Math.abs(c.area) &&
        contains(o.bounds, c.bounds) &&
        pointInPolygon(probe, o.poly),
    );
    if (containers.length % 2 === 1) {
      c.hole = true;
      // nearest container = smallest one
      c.parent = containers.sort((a, b) => Math.abs(a.area) - Math.abs(b.area))[0].id;
    }
  }

  // Overlapping outer contours of the same fill shape form one visual piece.
  const outers = contours.filter((c) => !c.hole);
  const group = outers.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < outers.length; i++)
    for (let j = i + 1; j < outers.length; j++) {
      const a = outers[i], b = outers[j];
      if (a.shape !== b.shape || logo.shapes[a.shape].kind !== "fill") continue;
      if (polygonsOverlap(a, b)) group[find(i)] = find(j);
    }
  const byRoot = new Map<number, Contour[]>();
  outers.forEach((c, i) => {
    const r = find(i);
    if (!byRoot.has(r)) byRoot.set(r, []);
    byRoot.get(r)!.push(c);
  });

  const parts: Part[] = [];
  for (const members of byRoot.values()) {
    members.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
    const c = members[0];
    const sh = logo.shapes[c.shape];
    const ids = new Set(members.map((m) => m.id));
    const holes = contours.filter((h) => h.parent !== null && ids.has(h.parent));
    const bounds = members.reduce((b, m) => unionBounds(b, m.bounds), null as Bounds | null)!;
    parts.push({
      id: 0,
      kind: sh.kind,
      shape: c.shape,
      outer: c,
      outers: members,
      holes,
      bounds,
      area: members.reduce((a, m) => a + Math.abs(m.area), 0) - holes.reduce((a, h) => a + Math.abs(h.area), 0),
      color: sh.color,
    });
  }
  // Reading order: left to right, then top to bottom for stacked pieces.
  parts.sort((a, b) => {
    const ax = a.bounds.x + a.bounds.w / 2,
      bx = b.bounds.x + b.bounds.w / 2;
    const overlapX =
      Math.min(a.bounds.x + a.bounds.w, b.bounds.x + b.bounds.w) - Math.max(a.bounds.x, b.bounds.x);
    if (overlapX > 0.5 * Math.min(a.bounds.w, b.bounds.w)) return a.bounds.y - b.bounds.y;
    return ax - bx;
  });
  parts.forEach((p, i) => (p.id = i));
  return { logo, contours, parts };
}

function contains(o: Bounds, i: Bounds) {
  const e = 1e-6;
  return i.x >= o.x - e && i.y >= o.y - e && i.x + i.w <= o.x + o.w + e && i.y + i.h <= o.y + o.h + e;
}

/** A point strictly inside a polygon (used to test nesting robustly). */
export function interiorProbe(poly: Pt[]): Pt {
  const b = boundsOfPoints(poly);
  // Scan a horizontal line through the middle and take the midpoint of the widest inside span.
  for (const fy of [0.5, 0.37, 0.63, 0.25, 0.75]) {
    const y = b.y + b.h * fy;
    const xs: number[] = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        c = poly[j];
      if (a.y > y !== c.y > y) xs.push(((c.x - a.x) * (y - a.y)) / (c.y - a.y) + a.x);
    }
    xs.sort((p, q) => p - q);
    let best = -1,
      bx = 0;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (xs[k + 1] - xs[k] > best) {
        best = xs[k + 1] - xs[k];
        bx = (xs[k] + xs[k + 1]) / 2;
      }
    }
    if (best > 0) return { x: bx, y };
  }
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Even-odd/nonzero aware inside test for a whole part. */
export function insidePart(p: Pt, part: Part): boolean {
  if (part.kind !== "fill") return false;
  if (!part.outers.some((o) => pointInPolygon(p, o.poly))) return false;
  return !part.holes.some((h) => pointInPolygon(p, h.poly));
}

export function partsBounds(parts: Part[]): Bounds {
  return parts.reduce((b, p) => unionBounds(b, p.bounds), null as Bounds | null) ?? { x: 0, y: 0, w: 0, h: 0 };
}

function boundsTouch(a: Bounds, b: Bounds, e = 0) {
  return a.x <= b.x + b.w + e && b.x <= a.x + a.w + e && a.y <= b.y + b.h + e && b.y <= a.y + a.h + e;
}

function pointSegDist(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Any vertex of `a` lying on (within eps of) an edge of `b`. */
function touches(a: Contour, b: Contour, eps: number) {
  for (const p of a.poly) {
    if (p.x < b.bounds.x - eps || p.x > b.bounds.x + b.bounds.w + eps || p.y < b.bounds.y - eps || p.y > b.bounds.y + b.bounds.h + eps) continue;
    for (let j = 0; j < b.poly.length; j++) if (pointSegDist(p, b.poly[j], b.poly[(j + 1) % b.poly.length]) < eps) return true;
  }
  return false;
}

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt) {
  const d = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** True when two closed contours share any area (one inside the other, or edges crossing). */
function polygonsOverlap(a: Contour, b: Contour): boolean {
  const eps = 0.0015 * UNIT;
  if (!a.sub.closed || !b.sub.closed || !boundsTouch(a.bounds, b.bounds, eps)) return false;
  if (pointInPolygon(interiorProbe(b.poly), a.poly) || pointInPolygon(interiorProbe(a.poly), b.poly)) return true;
  if (touches(a, b, eps) || touches(b, a, eps)) return true;
  for (let i = 0; i < a.poly.length; i++) {
    const p1 = a.poly[i], p2 = a.poly[(i + 1) % a.poly.length];
    for (let j = 0; j < b.poly.length; j++) {
      if (segmentsCross(p1, p2, b.poly[j], b.poly[(j + 1) % b.poly.length])) return true;
    }
  }
  return false;
}

/**
 * Builds before/after models in one shared space.
 * "artboard": both were drawn on the same canvas, keep their relative placement.
 * "fit": scale and centre the after logo onto the before logo's box.
 */
export function buildPair(before: Logo, after: Logo, align: "artboard" | "fit"): [Model, Model] {
  if (align === "artboard") {
    const ref = unionBounds(before.bounds, after.bounds)!;
    return [buildModel(before, ref), buildModel(after, ref)];
  }
  const b = before.bounds, a = after.bounds;
  const s = Math.min(b.w / Math.max(a.w, 1e-9), b.h / Math.max(a.h, 1e-9));
  const ref = { x: a.x + a.w / 2 - (b.w / s) / 2, y: a.y + a.h / 2 - (b.h / s) / 2, w: b.w / s, h: b.h / s };
  return [buildModel(before, b), buildModel(after, ref)];
}
