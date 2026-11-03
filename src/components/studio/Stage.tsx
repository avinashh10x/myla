"use client";

import { useEffect, useRef, useState } from "react";
import type { Scene } from "@/lib/engine/scene";
import type { Analysis } from "@/lib/engine/analysis";
import type { Model } from "@/lib/engine/parts";
import type { Palette } from "@/lib/engine/options";
import type { Edits } from "@/lib/engine/edits";
import { renderFrame } from "@/lib/engine/render";
import { hitTest, renderEditor, toWorld, viewAt, type Hit } from "@/lib/engine/editor";
import type { Clock } from "@/lib/clock";
import { useSize } from "@/lib/hooks";
import { cx } from "@/components/ui";

export type Fonts = { sans: string; mono: string };

export function Stage({
  scene,
  clock,
  fonts,
  editing,
  model,
  analysis,
  palette,
  selected,
  onSelect,
  onEdit,
  onBeginDrag,
}: {
  scene: Scene;
  clock: Clock;
  fonts: Fonts;
  editing: boolean;
  model: Model;
  analysis: Analysis;
  palette: Palette;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** Called during a drag with the edited value; the parent stores it without a history entry until drag end. */
  onEdit: (fn: (e: Edits) => Edits, commit: boolean) => void;
  onBeginDrag: () => void;
}) {
  const [box, size] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ hit: Hit; start: { x: number; y: number }; orig: { x: number; y: number; r: number } } | null>(null);

  // Fit the frame inside the available box, keeping the scene's aspect.
  const aspect = scene.frame.w / scene.frame.h;
  const pad = 24;
  const availW = Math.max(0, size.w - pad * 2), availH = Math.max(0, size.h - pad * 2);
  const W = Math.floor(Math.min(availW, availH * aspect));
  const H = Math.floor(W / aspect);

  // draw loop
  useEffect(() => {
    const c = canvas.current;
    if (!c || W <= 0 || H <= 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    const g = c.getContext("2d")!;
    const draw = () => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (editing) renderEditor(g, scene, model, analysis, palette, W, H, selected, hover);
      else renderFrame(g, scene, clock.t, W, H, { fonts });
    };
    draw();
    return clock.subscribe(draw);
  }, [scene, clock, fonts, W, H, editing, model, analysis, palette, selected, hover]);

  const local = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: React.PointerEvent) => {
    if (!editing) return;
    const p = local(e);
    const hit = hitTest(scene, analysis, W, H, p, e.pointerType === "touch" ? 16 : 8);
    onSelect(hit?.id ?? null);
    if (!hit) return;
    const g = analysis.guides.find((x) => x.id === hit.id);
    const c = analysis.circles.find((x) => x.id === hit.id);
    const v = viewAt(scene, 0, W, H);
    drag.current = { hit, start: toWorld(v, p), orig: g ? { x: g.at.x, y: g.at.y, r: 0 } : { x: c!.cx, y: c!.cy, r: c!.r } };
    onBeginDrag();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!editing) return;
    const p = local(e);
    const d = drag.current;
    if (!d) {
      setHover(hitTest(scene, analysis, W, H, p, 8)?.id ?? null);
      return;
    }
    const v = viewAt(scene, 0, W, H);
    const w = toWorld(v, p);
    const dx = w.x - d.start.x, dy = w.y - d.start.y;
    const id = d.hit.id;
    onEdit((ed) => {
      const moved = { ...ed.moved };
      if (d.hit.kind === "circle") {
        if (e.shiftKey) {
          const r = Math.max(2, Math.hypot(w.x - d.orig.x, w.y - d.orig.y));
          moved[id] = { ...moved[id], r };
        } else moved[id] = { ...moved[id], x: d.orig.x + dx, y: d.orig.y + dy };
      } else if (d.hit.axis === "y") moved[id] = { ...moved[id], y: d.orig.y + dy };
      else if (d.hit.axis === "x") moved[id] = { ...moved[id], x: d.orig.x + dx };
      else moved[id] = { x: d.orig.x + dx, y: d.orig.y + dy };
      return { ...ed, moved };
    }, false);
  };

  const onUp = () => {
    if (drag.current) onEdit((e) => e, true);
    drag.current = null;
  };

  return (
    <div ref={box} className="stage-backdrop relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden">
      <canvas
        ref={canvas}
        style={{ width: W, height: H }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => setHover(null)}
        className={cx(
          "rounded-[10px] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_12px_40px_-12px_rgb(0_0_0/0.25)] ring-1 ring-black/5",
          editing && (hover ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"),
          editing && "touch-none",
        )}
        role="img"
        aria-label={editing ? "Guide editor. Click a guide or circle to select it; drag to move it." : "Animation preview"}
      />
    </div>
  );
}
