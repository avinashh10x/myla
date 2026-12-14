"use client";

import { useEffect, useRef, useState } from "react";
import type { Scene } from "@/lib/engine/scene";
import type { Analysis } from "@/lib/engine/analysis";
import type { Model } from "@/lib/engine/parts";
import type { Palette } from "@/lib/engine/options";
import { describeSelection, type Edits } from "@/lib/engine/edits";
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
  onScale,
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
  /** Called on every move of a drag; the parent applies it without adding undo steps. */
  onEdit: (fn: (e: Edits) => Edits) => void;
  /** Called once per drag, when the pointer first really moves. This is where the parent records one undo step. A plain click never calls it. */
  onBeginDrag: () => void;
  /** Reports how many screen pixels one unit of the logo takes in the guide editor, so a key press can move a guide by one pixel. */
  onScale?: (pixelsPerUnit: number) => void;
}) {
  const [box, size] = useSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ hit: Hit; start: { x: number; y: number }; down: { x: number; y: number }; orig: { x: number; y: number; r: number }; moved: boolean } | null>(null);
  const [failed, setFailed] = useState<Scene | null>(null);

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
      // A frame that can't be drawn must not take the page down with it.
      try {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (editing) renderEditor(g, scene, model, analysis, palette, W, H, selected, hover);
        else renderFrame(g, scene, clock.t, W, H, { fonts });
      } catch {
        setFailed(scene);
      }
    };
    draw();
    return clock.subscribe(draw);
  }, [scene, clock, fonts, W, H, editing, model, analysis, palette, selected, hover]);

  useEffect(() => {
    if (W > 0 && H > 0) onScale?.(viewAt(scene, 0, W, H).s);
  }, [scene, W, H, onScale]);

  // Fixing guides starts with the keyboard on the canvas: Tab picks a guide and the arrow keys move it.
  useEffect(() => {
    if (editing) canvas.current?.focus({ preventScroll: true });
  }, [editing]);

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
    if (!g && !c) return;
    drag.current = { hit, start: toWorld(v, p), down: p, orig: g ? { x: g.at.x, y: g.at.y, r: 0 } : { x: c!.cx, y: c!.cy, r: c!.r }, moved: false };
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
    // A click often wobbles a pixel or two. It becomes a drag (and one undo step) only past that.
    if (!d.moved) {
      if (Math.hypot(p.x - d.down.x, p.y - d.down.y) < (e.pointerType === "touch" ? 6 : 3)) return;
      d.moved = true;
      onBeginDrag();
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
    });
  };

  const onUp = () => {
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
        // Only the guide editor takes the keyboard. The marker lets the key handler tell Tab on the canvas from Tab elsewhere.
        tabIndex={editing ? 0 : undefined}
        data-guide-editor={editing ? "" : undefined}
        role={editing ? "application" : "img"}
        aria-label={editing ? "Guide editor. Press Tab to select a guide or circle, the arrow keys to move it, and Delete to remove it." : "Animation preview"}
      />
      {editing && (
        <p className="sr-only" aria-live="polite">
          {describeSelection(analysis, selected)}
        </p>
      )}
      {failed === scene && (
        <p role="alert" className="absolute inset-x-6 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-xl bg-panel px-4 py-3 text-center text-sm text-ink shadow-pop ring-1 ring-line">
          This animation couldn&apos;t be drawn. Pick another style or try a different logo.
        </p>
      )}
    </div>
  );
}
