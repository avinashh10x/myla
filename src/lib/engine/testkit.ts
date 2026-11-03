import type { Logo, Shape } from "./types";
import { parsePathData, subpathBounds, unionBounds } from "./path";

/** Builds a Logo directly from path strings, without a DOM (for tests and samples). */
export function logoFromPaths(paths: (string | { d: string; color?: string })[], name = "test"): Logo {
  const shapes: Shape[] = paths.map((p) => {
    const d = typeof p === "string" ? p : p.d;
    const subpaths = parsePathData(d).map((s) => ({ ...s, closed: true }));
    const bounds = subpaths.reduce((b, s) => unionBounds(b, subpathBounds(s)), null as ReturnType<typeof unionBounds>)!;
    return {
      kind: "fill",
      color: (typeof p === "string" ? undefined : p.color) ?? "#111111",
      opacity: 1,
      strokeWidth: 0,
      fillRule: "nonzero",
      subpaths,
      bounds,
    };
  });
  const bounds = shapes.reduce((b, s) => unionBounds(b, s.bounds), null as ReturnType<typeof unionBounds>)!;
  return { name, shapes, bounds, warnings: [] };
}

/** Circle as path data, using arcs. */
export const circleD = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;

/** Reverse-wound circle (a hole under the nonzero rule). */
export const circleHoleD = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`;

export const rectD = (x: number, y: number, w: number, h: number) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
