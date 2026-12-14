"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { m } from "motion/react";
import type { Options, StyleId } from "@/lib/engine/options";
import { DEFAULT_OPTIONS, STYLES } from "@/lib/engine/options";
import type { Project } from "@/lib/engine";
import { buildScene } from "@/lib/engine";
import type { Scene } from "@/lib/engine/scene";
import { renderFrame } from "@/lib/engine/render";
import type { Fonts } from "./Stage";
import { cx } from "@/components/ui";

const TW = 112, TH = 63;

/**
 * The moment that shows what a style is about — never its ending, since every style ends on the
 * same finished logo. Found from the scene's chapters so it adapts to each logo.
 */
export function heroTime(style: StyleId, scene: Scene): number {
  const ch = (label: string | RegExp, nth = 0) =>
    scene.chapters.filter((c) => (typeof label === "string" ? c.label === label : label.test(c.label)))[nth]?.t;
  const D = scene.duration;
  const at = (() => {
    switch (style) {
      case "construct": return (ch("Fill") ?? D * 0.7) - 0.15; // outline done, pen on it, construction up
      case "afterlook": return (ch("Logo", 1) ?? D * 0.75) - 0.4; // construction laid over the logo
      case "golden": return (ch("Outline") ?? D * 0.5) + 0.5; // circles and their size key
      case "continuous": return D * 0.45; // the line mid-trace
      case "shapes": return (ch("Shapes") ?? 0.3) + 1.6; // primitives mid-morph
      case "minor": return (scene.chapters[1]?.t ?? D * 0.3) + 1.4; // a curve being nudged
      case "letters": return (ch(/^Letter|Redrawn|Moved/) ?? D * 0.3) + 2.0; // first letter drawn in its close-up
      case "glide": return (scene.chapters.find((c) => !["Before", "Metrics", "After"].includes(c.label))?.t ?? D * 0.4) + 1.5;
      case "hyper": return (scene.chapters[1]?.t ?? D * 0.4) + 0.3;
      case "custom": return (scene.chapters[0]?.t ?? 0.3) + 1.6; // a construction move in progress
    }
  })();
  return Math.max(0.2, Math.min(D - 0.3, at));
}

const Thumb = memo(function Thumb({ scene, style, active, fonts }: { scene: Scene | null; style: StyleId; active: boolean; fonts: Fonts }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !scene) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = TW * dpr;
    c.height = TH * dpr;
    const g = c.getContext("2d")!;
    const hero = heroTime(style, scene);
    const draw = (t: number) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderFrame(g, scene, t, TW, TH, { fonts });
    };
    if (!active) {
      draw(hero);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      draw((((now - t0) / 1000) * 1.6) % scene.duration);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scene, style, active, fonts]);
  return <canvas ref={ref} style={{ width: TW, height: TH }} className="block rounded-md ring-1 ring-black/[0.06]" aria-hidden />;
});

export function StyleGallery({
  project,
  options,
  fonts,
  onPick,
  onAddAfter,
}: {
  project: Project;
  options: Options;
  fonts: Fonts;
  onPick: (s: StyleId) => void;
  onAddAfter: () => void;
}) {
  const [hover, setHover] = useState<StyleId | null>(null);
  const hasPair = !!project.after;

  // Thumbnails depend only on what they show. Margin, length, pace, the wait and the hold don't rebuild them.
  const { theme, density, focus, layers, colors, pairAlign, tool, cursors, lineWeight, textSize, toolSize, backdrop } = options;
  const thumbKey = JSON.stringify({ theme, density, focus, layers, colors, pairAlign, tool, cursors, lineWeight, textSize, toolSize, backdrop });
  const thumbOptions = useMemo(
    () => ({ ...(JSON.parse(thumbKey) as Partial<Options>) }),
    [thumbKey],
  );

  // Build one thumbnail per idle slice, so clicks and slider drags never wait on them.
  const [scenes, setScenes] = useState<{ for: unknown; map: Map<StyleId, Scene | null> }>({ for: null, map: new Map() });
  useEffect(() => {
    const key = {};
    const map = new Map<StyleId, Scene | null>();
    const queue = STYLES.filter((s) => !(s.inputs === "pair" && !hasPair));
    let cancelled = false;
    const idle = (fn: () => void) =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 300 }) : window.setTimeout(fn, 16);
    const step = () => {
      if (cancelled) return;
      const s = queue.shift();
      if (!s) return;
      try {
        map.set(s.id, buildScene(project, { ...DEFAULT_OPTIONS, ...thumbOptions, style: s.id, aspect: "16:9", titles: false, length: null, speed: 1 }));
      } catch {
        map.set(s.id, null);
      }
      setScenes({ for: key, map: new Map(map) });
      idle(step);
    };
    idle(step);
    return () => {
      cancelled = true;
    };
  }, [project, thumbOptions, hasPair]);

  const groups = [...new Set(STYLES.map((s) => s.group))];

  return (
    <nav aria-label="Animation styles" className="space-y-5 p-3">
      {groups.map((g) => (
        <div key={g}>
          <h3 className="mb-1.5 px-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">{g}</h3>
          <ul className="space-y-1">
            {STYLES.filter((s) => s.group === g).map((s) => {
              const needsPair = s.inputs === "pair" && !hasPair;
              const on = options.style === s.id;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => (needsPair ? onAddAfter() : onPick(s.id))}
                    onMouseEnter={() => setHover(s.id)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(s.id)}
                    onBlur={() => setHover(null)}
                    className={cx(
                      "relative flex w-full items-start gap-3 rounded-xl p-2 text-left transition-colors duration-150",
                      !on && "hover:bg-black/[0.035]",
                    )}
                  >
                    {on && <m.span layoutId="style-active" className="absolute inset-0 rounded-xl bg-panel shadow-card ring-1 ring-line-strong" aria-hidden />}
                    <span className="relative z-10 shrink-0">
                      {needsPair ? (
                        <span className="flex items-center justify-center rounded-md border border-dashed border-line-strong bg-sunken text-muted" style={{ width: TW, height: TH }}>
                          <Plus className="size-4" />
                        </span>
                      ) : (
                        <Thumb style={s.id} scene={scenes.map.get(s.id) ?? null} active={hover === s.id || on} fonts={fonts} />
                      )}
                    </span>
                    <span className="relative z-10 min-w-0 pt-0.5">
                      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                        {s.name}
                        {on && <span className="size-1.5 rounded-full bg-accent" aria-hidden />}
                      </span>
                      <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted">
                        {needsPair ? "Needs a before and an after version. Click to add the second file." : s.blurb}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
