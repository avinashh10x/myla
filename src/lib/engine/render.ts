import type { Pt } from "./types";
import type { Item, Layer, Ring, Scene } from "./scene";
import { cameraAt, evalIndex, evalNum, evalPt, partialRing } from "./scene";
import { lerpShape } from "./morph";

export const LAYER_ORDER: Layer[] = ["fill", "guides", "circles", "outline", "measures", "handles", "anchors", "labels", "tool"];

export type RenderOpts = {
  fonts?: { sans: string; mono: string };
  /** Highlight an item (guide editor). */
  highlight?: string | null;
  /** Skip the background so the frame keeps its alpha channel. */
  transparent?: boolean;
  /** Which layers to draw: everything, just the logo, or just the construction. */
  pass?: RenderPass;
};

export type RenderPass = "full" | "logo" | "construction";
const LOGO_LAYERS: ReadonlySet<Layer> = new Set(["fill", "outline"]);

/** True when an item belongs to the given render pass. */
export function inPass(layer: Layer, pass: RenderPass = "full") {
  return pass === "full" || (pass === "logo") === LOGO_LAYERS.has(layer);
}

type View = { s: number; ox: number; oy: number; px: number; W: number; H: number };

/** Sorts once per scene; cached on the scene object. */
const sortedCache = new WeakMap<Scene, Item[]>();
function sorted(scene: Scene) {
  let s = sortedCache.get(scene);
  if (!s) {
    s = [...scene.items].sort((a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer));
    sortedCache.set(scene, s);
  }
  return s;
}

export function viewAt(scene: Scene, t: number, W: number, H: number): View {
  const cam = cameraAt(scene, t);
  const s = Math.min(W / scene.frame.w, H / scene.frame.h) * cam.zoom;
  return { s, ox: W / 2 - cam.x * s, oy: H / 2 - cam.y * s, px: Math.min(W, H * (scene.frame.w / scene.frame.h)) / 1000, W, H };
}

export const toScreen = (v: View, p: Pt): Pt => ({ x: p.x * v.s + v.ox, y: p.y * v.s + v.oy });
export const toWorld = (v: View, p: Pt): Pt => ({ x: (p.x - v.ox) / v.s, y: (p.y - v.oy) / v.s });

export function renderFrame(g: CanvasRenderingContext2D, scene: Scene, t: number, W: number, H: number, opts: RenderOpts = {}) {
  const v = viewAt(scene, t, W, H);
  const fonts = opts.fonts ?? { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" };
  g.save();
  if (opts.transparent) g.clearRect(0, 0, W, H);
  else {
    g.fillStyle = scene.bg;
    g.fillRect(0, 0, W, H);
  }
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const it of sorted(scene)) {
    if (!inPass(it.layer, opts.pass)) continue;
    const op = evalNum(it.opacity, t, 1);
    if (op <= 0.002) continue;
    g.globalAlpha = Math.min(1, op);
    drawItem(g, it, t, v, fonts, opts.highlight === it.id);
  }
  g.restore();
}

function setDash(g: CanvasRenderingContext2D, dash: number[] | undefined, v: View) {
  g.setLineDash(dash ? dash.map((d) => d * v.px) : []);
}

function ringsPath(rings: Ring[], v: View, closed: boolean): Path2D {
  const p = new Path2D();
  for (const r of rings) {
    if (r.length < 2) continue;
    const s0 = toScreen(v, r[0]);
    p.moveTo(s0.x, s0.y);
    for (let i = 1; i < r.length; i++) {
      const s = toScreen(v, r[i]);
      p.lineTo(s.x, s.y);
    }
    if (closed) p.closePath();
  }
  return p;
}

function drawItem(g: CanvasRenderingContext2D, it: Item, t: number, v: View, fonts: { sans: string; mono: string }, hi: boolean) {
  switch (it.type) {
    case "path": {
      const fo = evalNum(it.fillOpacity, t, it.fill ? 1 : 0);
      if (it.fill && fo > 0.002) {
        g.save();
        g.globalAlpha *= Math.min(1, fo);
        g.fillStyle = it.fill;
        g.fill(ringsPath(it.rings, v, true), it.fillRule === "evenodd" ? "evenodd" : "nonzero");
        g.restore();
      }
      if (it.stroke) {
        const p = evalNum(it.draw, t, 1);
        if (p <= 0) return;
        const parts = p >= 1 ? it.rings.map((r) => (it.closed ? [...r, r[0]] : r)) : it.rings.map((r) => partialRing(r, it.closed, p));
        g.strokeStyle = it.stroke;
        g.lineWidth = (it.strokeWidth ?? 1) * v.px * (hi ? 2 : 1);
        setDash(g, it.dash, v);
        if (it.glow) {
          g.save();
          g.shadowColor = it.stroke;
          g.shadowBlur = 8 * v.px;
        }
        g.stroke(ringsPath(parts, v, false));
        if (it.glow) g.restore();
      }
      return;
    }
    case "morph": {
      const { i, u } = evalIndex(it.shapes, t);
      const a = it.shapes[i].v;
      const b = it.shapes[Math.min(i + 1, it.shapes.length - 1)].v;
      const shape = u > 0 && a.length === b.length ? lerpShape(a, b, u) : a;
      const path = ringsPath(shape, v, true);
      if (it.fill) {
        g.fillStyle = it.fill;
        g.fill(path, "nonzero");
      }
      if (it.stroke) {
        g.strokeStyle = it.stroke;
        g.lineWidth = (it.strokeWidth ?? 1) * v.px;
        setDash(g, undefined, v);
        g.stroke(path);
      }
      return;
    }
    case "line": {
      const p = evalNum(it.draw, t, 1);
      if (p <= 0) return;
      const at = it.move ? evalPt(it.move, t, it.at) : it.at;
      const d = { x: Math.cos(it.theta), y: Math.sin(it.theta) };
      let a: Pt, b: Pt;
      if (it.span) {
        const [s0, s1] = it.span;
        const mid = (s0 + s1) / 2, half = ((s1 - s0) / 2) * p;
        a = { x: at.x + d.x * (mid - half), y: at.y + d.y * (mid - half) };
        b = { x: at.x + d.x * (mid + half), y: at.y + d.y * (mid + half) };
      } else {
        // reach the edges of the visible area, growing out from the anchor
        const D = (Math.hypot(v.W, v.H) / v.s) * 1.2 * p;
        a = { x: at.x - d.x * D, y: at.y - d.y * D };
        b = { x: at.x + d.x * D, y: at.y + d.y * D };
      }
      const sa = toScreen(v, a), sb = toScreen(v, b);
      g.strokeStyle = it.stroke;
      g.lineWidth = it.strokeWidth * v.px * (hi ? 2.2 : 1);
      setDash(g, it.dash, v);
      g.beginPath();
      g.moveTo(sa.x, sa.y);
      g.lineTo(sb.x, sb.y);
      g.stroke();
      return;
    }
    case "circle": {
      const p = evalNum(it.draw, t, 1);
      if (p <= 0) return;
      const c = toScreen(v, { x: it.cx, y: it.cy });
      g.strokeStyle = it.stroke;
      g.lineWidth = it.strokeWidth * v.px * (hi ? 2.2 : 1);
      setDash(g, it.dash, v);
      g.beginPath();
      g.arc(c.x, c.y, it.r * v.s, it.start, it.start + 2 * Math.PI * Math.min(1, p));
      g.stroke();
      return;
    }
    case "dot": {
      const sc = evalNum(it.scale, t, 1);
      if (sc <= 0.01) return;
      const c = toScreen(v, it.at);
      const r = (it.size / 2) * v.px * sc;
      g.beginPath();
      if (it.shape === "circle") g.arc(c.x, c.y, r, 0, 2 * Math.PI);
      else if (it.shape === "square") g.rect(c.x - r, c.y - r, 2 * r, 2 * r);
      else {
        g.moveTo(c.x, c.y - r * 1.3);
        g.lineTo(c.x + r * 1.3, c.y);
        g.lineTo(c.x, c.y + r * 1.3);
        g.lineTo(c.x - r * 1.3, c.y);
        g.closePath();
      }
      g.fillStyle = it.fill;
      g.fill();
      if (it.strokeWidth > 0) {
        g.strokeStyle = it.stroke;
        g.lineWidth = it.strokeWidth * v.px;
        setDash(g, undefined, v);
        g.stroke();
      }
      return;
    }
    case "seg": {
      const p = evalNum(it.draw, t, 1);
      if (p <= 0) return;
      const sa = toScreen(v, it.a), sbFull = toScreen(v, it.b);
      const sb = { x: sa.x + (sbFull.x - sa.x) * p, y: sa.y + (sbFull.y - sa.y) * p };
      g.strokeStyle = it.stroke;
      g.lineWidth = it.strokeWidth * v.px;
      setDash(g, it.dash, v);
      g.beginPath();
      g.moveTo(sa.x, sa.y);
      g.lineTo(sb.x, sb.y);
      if (it.ticks) {
        const L = Math.hypot(sbFull.x - sa.x, sbFull.y - sa.y) || 1;
        const n = { x: (-(sbFull.y - sa.y) / L) * 5 * v.px, y: ((sbFull.x - sa.x) / L) * 5 * v.px };
        g.moveTo(sa.x - n.x, sa.y - n.y);
        g.lineTo(sa.x + n.x, sa.y + n.y);
        if (p >= 1) {
          g.moveTo(sbFull.x - n.x, sbFull.y - n.y);
          g.lineTo(sbFull.x + n.x, sbFull.y + n.y);
        }
      }
      g.stroke();
      return;
    }
    case "text": {
      const pos = it.screen ? { x: it.at.x * v.W, y: it.at.y * v.H } : toScreen(v, it.at);
      const size = it.size * v.px * (it.screen ? 1.15 : 1);
      g.font = `${it.weight ?? 500} ${size}px ${it.mono ? fonts.mono : fonts.sans}`;
      g.textAlign = it.align ?? "left";
      g.textBaseline = it.baseline === "top" ? "top" : it.baseline === "bottom" ? "bottom" : "middle";
      if (it.bg) {
        const m = g.measureText(it.text);
        const w = m.width + size * 0.6, h = size * 1.35;
        const x = it.align === "center" ? pos.x - w / 2 : it.align === "right" ? pos.x - w + size * 0.3 : pos.x - size * 0.3;
        const y = it.baseline === "top" ? pos.y - size * 0.15 : it.baseline === "bottom" ? pos.y - h + size * 0.15 : pos.y - h / 2;
        g.save();
        g.globalAlpha *= 0.85;
        g.fillStyle = it.bg;
        g.beginPath();
        g.roundRect(x, y, w, h, size * 0.3);
        g.fill();
        g.restore();
      }
      g.fillStyle = it.color;
      g.fillText(it.text, pos.x, pos.y);
      return;
    }
    case "tool": {
      const p = toScreen(v, evalPt(it.pos, t, it.pos[0]?.v ?? { x: 0, y: 0 }));
      const press = evalNum(it.press, t, 0);
      drawTool(g, it.kind, p, v.px, it.color, it.accent, press);
      return;
    }
  }
}

function drawTool(g: CanvasRenderingContext2D, kind: "pen" | "cursor" | "tip", p: Pt, px: number, color: string, accent: string, press: number) {
  g.save();
  g.translate(p.x, p.y);
  g.setLineDash([]);
  if (kind === "tip") {
    const r = 10 * px;
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grd.addColorStop(0, accent);
    grd.addColorStop(0.35, accent + "aa");
    grd.addColorStop(1, accent + "00");
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, r, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(0, 0, 1.8 * px, 0, 2 * Math.PI);
    g.fill();
    g.restore();
    return;
  }
  const s = px * 1.15;
  g.scale(s, s);
  g.lineWidth = 1.3;
  if (kind === "pen") {
    // a classic pen-tool nib, tip at the origin
    g.rotate(-Math.PI / 4);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(-6, -11);
    g.lineTo(-4.5, -20);
    g.lineTo(4.5, -20);
    g.lineTo(6, -11);
    g.closePath();
    g.fillStyle = "#fff";
    g.strokeStyle = "#111";
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -9);
    g.stroke();
    g.beginPath();
    g.arc(0, -10.5, 1.6, 0, 2 * Math.PI);
    g.fillStyle = "#111";
    g.fill();
    g.fillStyle = press > 0.5 ? accent : "#111";
    g.fillRect(-4.5, -24, 9, 3.5);
  } else {
    if (press > 0.01) {
      g.beginPath();
      g.arc(0, 0, 9 * press + 4, 0, 2 * Math.PI);
      g.fillStyle = accent + "44";
      g.fill();
    }
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, 17);
    g.lineTo(4.2, 13);
    g.lineTo(7.4, 20);
    g.lineTo(10, 18.8);
    g.lineTo(6.9, 12);
    g.lineTo(12.4, 12);
    g.closePath();
    g.fillStyle = "#fff";
    g.strokeStyle = "#111";
    g.lineWidth = 1.4;
    g.fill();
    g.stroke();
  }
  g.restore();
  void color;
}
