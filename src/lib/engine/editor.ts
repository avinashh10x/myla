import type { Pt } from "./types";
import type { Analysis } from "./analysis";
import type { Model } from "./parts";
import type { Palette } from "./options";
import type { Scene } from "./scene";
import { toScreen, toWorld, viewAt } from "./render";
import { partD } from "./stories/common";

export type Hit = { id: string; kind: "line" | "circle"; axis?: "x" | "y" | "free" };

/** Static construction view used while editing guides. */
export function renderEditor(
  g: CanvasRenderingContext2D,
  scene: Scene,
  model: Model,
  a: Analysis,
  pal: Palette,
  W: number,
  H: number,
  selected: string | null,
  hover: string | null,
) {
  const v = viewAt(scene, 0, W, H);
  g.save();
  g.fillStyle = pal.bg;
  g.fillRect(0, 0, W, H);
  // logo, faint
  g.save();
  g.transform(v.s, 0, 0, v.s, v.ox, v.oy);
  g.globalAlpha = 0.16;
  g.fillStyle = pal.fill || "#111";
  for (const p of model.parts) g.fill(new Path2D(partD(p)), model.logo.shapes[p.shape].fillRule);
  g.restore();

  for (const gl of a.guides) {
    const on = gl.id === selected, hv = gl.id === hover;
    const d = { x: Math.cos(gl.theta), y: Math.sin(gl.theta) };
    const L = (Math.hypot(W, H) / v.s) * 1.5;
    const p0 = toScreen(v, { x: gl.at.x - d.x * L, y: gl.at.y - d.y * L }), p1 = toScreen(v, { x: gl.at.x + d.x * L, y: gl.at.y + d.y * L });
    g.strokeStyle = on ? pal.accent : gl.kind === "metric" || gl.kind === "axis" ? pal.accent : pal.guide;
    g.globalAlpha = on || hv ? 1 : 0.8;
    g.lineWidth = on ? 2.4 : hv ? 1.8 : 1;
    g.setLineDash(gl.kind === "axis" ? [6, 5] : []);
    g.beginPath();
    g.moveTo(p0.x, p0.y);
    g.lineTo(p1.x, p1.y);
    g.stroke();
    if (gl.label) {
      const right = gl.labelSide === "right";
      const lp = toScreen(v, { x: right ? a.bounds.x + a.bounds.w : a.bounds.x, y: gl.at.y });
      g.font = "500 11px ui-monospace, monospace";
      g.fillStyle = pal.accent;
      g.textAlign = right ? "left" : "right";
      g.textBaseline = "bottom";
      g.fillText(gl.label, lp.x + (right ? 8 : -8), lp.y - 3);
    }
  }
  g.setLineDash([]);
  for (const c of a.circles) {
    const on = c.id === selected, hv = c.id === hover;
    const s = toScreen(v, { x: c.cx, y: c.cy });
    g.strokeStyle = on ? pal.accent : pal.circle;
    g.globalAlpha = on || hv ? 1 : 0.75;
    g.lineWidth = on ? 2.4 : hv ? 1.8 : 1;
    g.beginPath();
    g.arc(s.x, s.y, c.r * v.s, 0, 2 * Math.PI);
    g.stroke();
    g.beginPath();
    g.arc(s.x, s.y, on ? 4 : 2.5, 0, 2 * Math.PI);
    g.fillStyle = on ? pal.accent : pal.circle;
    g.fill();
  }
  g.restore();
}

/** Finds the guide or circle under a screen point. */
export function hitTest(scene: Scene, a: Analysis, W: number, H: number, sp: Pt, tol = 7): Hit | null {
  const v = viewAt(scene, 0, W, H);
  const p = toWorld(v, sp);
  const tw = tol / v.s;
  let best: Hit | null = null, bd = tw;
  for (const c of a.circles) {
    const d = Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r);
    if (d < bd) {
      bd = d;
      best = { id: c.id, kind: "circle" };
    }
    if (Math.hypot(p.x - c.cx, p.y - c.cy) < tw * 1.2 && tw * 1.2 < bd + tw) best = { id: c.id, kind: "circle" };
  }
  for (const gl of a.guides) {
    const n = { x: -Math.sin(gl.theta), y: Math.cos(gl.theta) };
    const d = Math.abs((p.x - gl.at.x) * n.x + (p.y - gl.at.y) * n.y);
    if (d < bd) {
      bd = d;
      const horiz = Math.abs(Math.sin(gl.theta)) < 0.01, vert = Math.abs(Math.cos(gl.theta)) < 0.01;
      best = { id: gl.id, kind: "line", axis: horiz ? "y" : vert ? "x" : "free" };
    }
  }
  return best;
}

export { toWorld, viewAt };
