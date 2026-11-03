import type { Bounds, Matrix, Pt, Seg, Subpath } from "./types";

// ---------- small vector helpers ----------

export const pt = (x: number, y: number): Pt => ({ x, y });
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const lerpPt = (a: Pt, b: Pt, t: number): Pt => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});

export function unionBounds(a: Bounds | null, b: Bounds | null): Bounds | null {
  if (!a) return b;
  if (!b) return a;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

export function boundsOfPoints(pts: Pt[]): Bounds {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
  }
  if (!isFinite(x0)) return { x: 0, y: 0, w: 0, h: 0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

// ---------- matrices ----------

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const [a2, b2, c2, d2, e2, f2] = n;
  return [
    a * a2 + c * b2,
    b * a2 + d * b2,
    a * c2 + c * d2,
    b * c2 + d * d2,
    a * e2 + c * f2 + e,
    b * e2 + d * f2 + f,
  ];
}

export function applyMatrix(m: Matrix, p: Pt): Pt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** Uniform scale factor of a matrix (geometric mean of axis scales). */
export function matrixScale(m: Matrix) {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
}

/** Parses an SVG `transform` attribute. */
export function parseTransform(src: string | null | undefined): Matrix {
  let m: Matrix = IDENTITY;
  if (!src) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(src))) {
    const v = (match[2].match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || []).map(Number);
    let t: Matrix = IDENTITY;
    switch (match[1]) {
      case "matrix":
        if (v.length === 6) t = v as Matrix;
        break;
      case "translate":
        t = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
        break;
      case "scale":
        t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const r = ((v[0] || 0) * Math.PI) / 180;
        const cos = Math.cos(r),
          sin = Math.sin(r);
        const rot: Matrix = [cos, sin, -sin, cos, 0, 0];
        if (v.length >= 3) {
          t = multiply(multiply([1, 0, 0, 1, v[1], v[2]], rot), [1, 0, 0, 1, -v[1], -v[2]]);
        } else t = rot;
        break;
      }
      case "skewX":
        t = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
        break;
      case "skewY":
        t = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    m = multiply(m, t);
  }
  return m;
}

// ---------- path data parsing ----------

const ARG_COUNT: Record<string, number> = {
  M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0,
};

function tokenize(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) out.push(m[1] ? m[1] : Number(m[2]));
  return out;
}

/** Arc flags may be written without separators ("a1 1 0 011 1"), so read them one char at a time. */
function tokenizeArcAware(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  let i = 0;
  let cmd = "";
  let argIndex = 0;
  const num = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/;
  while (i < d.length) {
    const ch = d[i];
    if (/[\s,]/.test(ch)) {
      i++;
      continue;
    }
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      cmd = ch;
      argIndex = 0;
      out.push(ch);
      i++;
      continue;
    }
    const isArcFlag = (cmd === "a" || cmd === "A") && (argIndex % 7 === 3 || argIndex % 7 === 4);
    if (isArcFlag && (ch === "0" || ch === "1")) {
      out.push(Number(ch));
      argIndex++;
      i++;
      continue;
    }
    const m = num.exec(d.slice(i));
    if (!m) {
      i++;
      continue;
    }
    out.push(Number(m[0]));
    argIndex++;
    i += m[0].length;
  }
  return out;
}

/** Converts an SVG elliptical arc to cubic segments (W3C implementation notes, F.6). */
function arcToCubics(
  p0: Pt, rx: number, ry: number, phiDeg: number, large: number, sweep: number, p: Pt,
): Seg[] {
  if (rx === 0 || ry === 0) return [{ type: "L", p0, p3: p }];
  if (p0.x === p.x && p0.y === p.y) return [];
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const phi = (phiDeg * Math.PI) / 180;
  const cos = Math.cos(phi),
    sin = Math.sin(phi);
  const dx = (p0.x - p.x) / 2,
    dy = (p0.y - p.y) / 2;
  const x1 = cos * dx + sin * dy;
  const y1 = -sin * dx + cos * dy;
  const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
  const den = rx * rx * y1 * y1 + ry * ry * x1 * x1;
  let coef = Math.sqrt(Math.max(0, num / den));
  if (large === sweep) coef = -coef;
  const cx1 = (coef * rx * y1) / ry;
  const cy1 = (-coef * ry * x1) / rx;
  const cx = cos * cx1 - sin * cy1 + (p0.x + p.x) / 2;
  const cy = sin * cx1 + cos * cy1 + (p0.y + p.y) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const th1 = ang(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
  let dth = ang((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
  if (!sweep && dth > 0) dth -= 2 * Math.PI;
  if (sweep && dth < 0) dth += 2 * Math.PI;
  const n = Math.ceil(Math.abs(dth) / (Math.PI / 2));
  const segs: Seg[] = [];
  const delta = dth / n;
  const k = (4 / 3) * Math.tan(delta / 4);
  let start = p0;
  for (let i = 0; i < n; i++) {
    const a1 = th1 + i * delta,
      a2 = a1 + delta;
    const e1 = { x: Math.cos(a1), y: Math.sin(a1) };
    const e2 = { x: Math.cos(a2), y: Math.sin(a2) };
    const map = (x: number, y: number): Pt => ({
      x: cx + rx * x * cos - ry * y * sin,
      y: cy + rx * x * sin + ry * y * cos,
    });
    const c1 = map(e1.x - k * e1.y, e1.y + k * e1.x);
    const c2 = map(e2.x + k * e2.y, e2.y - k * e2.x);
    const end = i === n - 1 ? p : map(e2.x, e2.y);
    segs.push({ type: "C", p0: start, c1, c2, p3: end });
    start = end;
  }
  return segs;
}

/** Parses SVG path data into absolute subpaths made only of L and C segments. */
export function parsePathData(d: string): Subpath[] {
  const toks = /[aA]/.test(d) ? tokenizeArcAware(d) : tokenize(d);
  const subs: Subpath[] = [];
  let cur: Subpath | null = null;
  let p: Pt = { x: 0, y: 0 };
  let start: Pt = { x: 0, y: 0 };
  let lastC: Pt | null = null; // last cubic control (for S)
  let lastQ: Pt | null = null; // last quadratic control (for T)
  let i = 0;
  let cmd = "";

  const ensure = () => {
    if (!cur) {
      cur = { segs: [], closed: false };
      subs.push(cur);
      start = p;
    }
    return cur;
  };

  while (i < toks.length) {
    const t = toks[i];
    if (typeof t === "string") {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        if (cur) {
          if (dist(p, start) > 1e-9) cur.segs.push({ type: "L", p0: p, p3: start });
          cur.closed = true;
        }
        p = start;
        cur = null;
        lastC = lastQ = null;
        continue;
      }
    } else if (!cmd) {
      i++;
      continue;
    }
    const upper = cmd.toUpperCase();
    const n = ARG_COUNT[upper];
    const args: number[] = [];
    for (let k = 0; k < n; k++) {
      const v = toks[i + k];
      if (typeof v !== "number") break;
      args.push(v);
    }
    if (args.length < n) {
      i++;
      continue;
    }
    i += n;
    const rel = cmd !== upper;
    const ox = rel ? p.x : 0,
      oy = rel ? p.y : 0;

    switch (upper) {
      case "M": {
        p = { x: args[0] + ox, y: args[1] + oy };
        cur = { segs: [], closed: false };
        subs.push(cur);
        start = p;
        // subsequent pairs are implicit linetos
        cmd = rel ? "l" : "L";
        lastC = lastQ = null;
        break;
      }
      case "L":
      case "H":
      case "V": {
        const s = ensure();
        const np =
          upper === "L"
            ? { x: args[0] + ox, y: args[1] + oy }
            : upper === "H"
              ? { x: args[0] + ox, y: p.y }
              : { x: p.x, y: args[0] + oy };
        if (dist(np, p) > 1e-12) s.segs.push({ type: "L", p0: p, p3: np });
        p = np;
        lastC = lastQ = null;
        break;
      }
      case "C":
      case "S": {
        const s = ensure();
        let c1: Pt, c2: Pt, end: Pt;
        if (upper === "C") {
          c1 = { x: args[0] + ox, y: args[1] + oy };
          c2 = { x: args[2] + ox, y: args[3] + oy };
          end = { x: args[4] + ox, y: args[5] + oy };
        } else {
          c1 = lastC ? { x: 2 * p.x - lastC.x, y: 2 * p.y - lastC.y } : p;
          c2 = { x: args[0] + ox, y: args[1] + oy };
          end = { x: args[2] + ox, y: args[3] + oy };
        }
        s.segs.push({ type: "C", p0: p, c1, c2, p3: end });
        lastC = c2;
        lastQ = null;
        p = end;
        break;
      }
      case "Q":
      case "T": {
        const s = ensure();
        let q: Pt, end: Pt;
        if (upper === "Q") {
          q = { x: args[0] + ox, y: args[1] + oy };
          end = { x: args[2] + ox, y: args[3] + oy };
        } else {
          q = lastQ ? { x: 2 * p.x - lastQ.x, y: 2 * p.y - lastQ.y } : p;
          end = { x: args[0] + ox, y: args[1] + oy };
        }
        s.segs.push({
          type: "C",
          p0: p,
          c1: { x: p.x + (2 / 3) * (q.x - p.x), y: p.y + (2 / 3) * (q.y - p.y) },
          c2: { x: end.x + (2 / 3) * (q.x - end.x), y: end.y + (2 / 3) * (q.y - end.y) },
          p3: end,
        });
        lastQ = q;
        lastC = null;
        p = end;
        break;
      }
      case "A": {
        const s = ensure();
        const end = { x: args[5] + ox, y: args[6] + oy };
        s.segs.push(...arcToCubics(p, args[0], args[1], args[2], args[3], args[4], end));
        p = end;
        lastC = lastQ = null;
        break;
      }
    }
  }
  return subs.filter((s) => s.segs.length > 0);
}

// ---------- shape primitives to subpaths ----------

const K = 0.5522847498307936; // cubic circle constant

export function ellipseSubpath(cx: number, cy: number, rx: number, ry: number): Subpath {
  const p = (x: number, y: number): Pt => ({ x: cx + x * rx, y: cy + y * ry });
  const q: [Pt, Pt, Pt, Pt][] = [
    [p(1, 0), p(1, K), p(K, 1), p(0, 1)],
    [p(0, 1), p(-K, 1), p(-1, K), p(-1, 0)],
    [p(-1, 0), p(-1, -K), p(-K, -1), p(0, -1)],
    [p(0, -1), p(K, -1), p(1, -K), p(1, 0)],
  ];
  return {
    closed: true,
    segs: q.map(([p0, c1, c2, p3]) => ({ type: "C" as const, p0, c1, c2, p3 })),
  };
}

export function rectSubpath(x: number, y: number, w: number, h: number, rx = 0, ry = 0): Subpath {
  rx = Math.min(Math.max(0, rx), w / 2);
  ry = Math.min(Math.max(0, ry || rx), h / 2);
  rx = rx || ry;
  if (!rx) {
    return polySubpath(
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
      true,
    );
  }
  const d = `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;
  return parsePathData(d)[0];
}

export function polySubpath(pts: Pt[], closed: boolean): Subpath {
  const segs: Seg[] = [];
  for (let i = 1; i < pts.length; i++) segs.push({ type: "L", p0: pts[i - 1], p3: pts[i] });
  if (closed && pts.length > 2 && dist(pts[pts.length - 1], pts[0]) > 1e-9)
    segs.push({ type: "L", p0: pts[pts.length - 1], p3: pts[0] });
  return { segs, closed };
}

// ---------- transforms, flattening, measuring ----------

export function transformSubpath(s: Subpath, m: Matrix): Subpath {
  return {
    closed: s.closed,
    segs: s.segs.map((g) =>
      g.type === "L"
        ? { type: "L", p0: applyMatrix(m, g.p0), p3: applyMatrix(m, g.p3) }
        : {
            type: "C",
            p0: applyMatrix(m, g.p0),
            c1: applyMatrix(m, g.c1),
            c2: applyMatrix(m, g.c2),
            p3: applyMatrix(m, g.p3),
          },
    ),
  };
}

export function cubicAt(g: Extract<Seg, { type: "C" }>, t: number): Pt {
  const mt = 1 - t;
  const a = mt * mt * mt,
    b = 3 * mt * mt * t,
    c = 3 * mt * t * t,
    d = t * t * t;
  return {
    x: a * g.p0.x + b * g.c1.x + c * g.c2.x + d * g.p3.x,
    y: a * g.p0.y + b * g.c1.y + c * g.c2.y + d * g.p3.y,
  };
}

export function segAt(g: Seg, t: number): Pt {
  return g.type === "L" ? lerpPt(g.p0, g.p3, t) : cubicAt(g, t);
}

/** Tangent direction (unnormalised) of a segment at t. */
export function segTangent(g: Seg, t: number): Pt {
  if (g.type === "L") return { x: g.p3.x - g.p0.x, y: g.p3.y - g.p0.y };
  const mt = 1 - t;
  const x =
    3 * mt * mt * (g.c1.x - g.p0.x) + 6 * mt * t * (g.c2.x - g.c1.x) + 3 * t * t * (g.p3.x - g.c2.x);
  const y =
    3 * mt * mt * (g.c1.y - g.p0.y) + 6 * mt * t * (g.c2.y - g.c1.y) + 3 * t * t * (g.p3.y - g.c2.y);
  if (Math.hypot(x, y) < 1e-9) return { x: g.p3.x - g.p0.x, y: g.p3.y - g.p0.y };
  return { x, y };
}

/** Number of samples needed for a cubic to stay within `tol` of the curve. */
function cubicSteps(g: Extract<Seg, { type: "C" }>, tol: number) {
  const dd = Math.max(
    Math.hypot(g.p0.x - 2 * g.c1.x + g.c2.x, g.p0.y - 2 * g.c1.y + g.c2.y),
    Math.hypot(g.c1.x - 2 * g.c2.x + g.p3.x, g.c1.y - 2 * g.c2.y + g.p3.y),
  );
  return Math.min(200, Math.max(2, Math.ceil(Math.sqrt((0.75 * dd) / Math.max(tol, 1e-9)))));
}

/** Flattens a subpath to points. The last point equals the first for closed paths only if the data says so. */
export function flattenSubpath(s: Subpath, tol: number): Pt[] {
  if (!s.segs.length) return [];
  const pts: Pt[] = [s.segs[0].p0];
  for (const g of s.segs) {
    if (g.type === "L") pts.push(g.p3);
    else {
      const n = cubicSteps(g, tol);
      for (let i = 1; i <= n; i++) pts.push(cubicAt(g, i / n));
    }
  }
  if (s.closed && pts.length > 1 && dist(pts[0], pts[pts.length - 1]) < 1e-9) pts.pop();
  return pts;
}

export function segLength(g: Seg): number {
  if (g.type === "L") return dist(g.p0, g.p3);
  let len = 0;
  let prev = g.p0;
  for (let i = 1; i <= 16; i++) {
    const q = cubicAt(g, i / 16);
    len += dist(prev, q);
    prev = q;
  }
  return len;
}

export function subpathLength(s: Subpath) {
  return s.segs.reduce((a, g) => a + segLength(g), 0);
}

export function subpathBounds(s: Subpath): Bounds {
  return boundsOfPoints(flattenSubpath(s, 0.25));
}

export function polygonArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return a / 2;
}

export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Winding number of point p for a polygon (for nonzero fill rule). */
export function winding(p: Pt, poly: Pt[]): number {
  let w = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j],
      b = poly[i];
    if (a.y <= p.y) {
      if (b.y > p.y && (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y) > 0) w++;
    } else if (b.y <= p.y && (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y) < 0) w--;
  }
  return w;
}

// ---------- serialisation ----------

const f = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? "0" : String(r);
};

export function subpathToD(s: Subpath): string {
  if (!s.segs.length) return "";
  let d = `M${f(s.segs[0].p0.x)} ${f(s.segs[0].p0.y)}`;
  const last = s.segs.length - 1;
  s.segs.forEach((g, i) => {
    // a closing straight line is implied by Z
    if (s.closed && i === last && g.type === "L") return;
    d +=
      g.type === "L"
        ? `L${f(g.p3.x)} ${f(g.p3.y)}`
        : `C${f(g.c1.x)} ${f(g.c1.y)} ${f(g.c2.x)} ${f(g.c2.y)} ${f(g.p3.x)} ${f(g.p3.y)}`;
  });
  if (s.closed) d += "Z";
  return d;
}

export function pointsToD(pts: Pt[], closed: boolean): string {
  if (!pts.length) return "";
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length; i++) d += `L${f(pts[i].x)} ${f(pts[i].y)}`;
  return closed ? d + "Z" : d;
}
