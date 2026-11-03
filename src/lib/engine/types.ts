export type Pt = { x: number; y: number };

export type Bounds = { x: number; y: number; w: number; h: number };

/** A path segment, always absolute. Quadratics and arcs are converted to cubics. */
export type Seg =
  | { type: "L"; p0: Pt; p3: Pt }
  | { type: "C"; p0: Pt; c1: Pt; c2: Pt; p3: Pt };

export type Subpath = { segs: Seg[]; closed: boolean };

/** 2D affine matrix [a, b, c, d, e, f] as in SVG/DOMMatrix. */
export type Matrix = [number, number, number, number, number, number];

export type Shape = {
  kind: "fill" | "stroke";
  color: string;
  opacity: number;
  strokeWidth: number;
  fillRule: "nonzero" | "evenodd";
  subpaths: Subpath[];
  bounds: Bounds;
};

export type Logo = {
  name: string;
  shapes: Shape[];
  bounds: Bounds;
  warnings: string[];
};
