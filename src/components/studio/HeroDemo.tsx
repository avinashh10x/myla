"use client";

import { useEffect, useRef, useState } from "react";
import { m, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { importSvg } from "@/lib/engine/import";
import { prepare, buildScene, type Scene, type StyleId } from "@/lib/engine";
import { DEFAULT_OPTIONS } from "@/lib/engine/options";
import { renderFrame } from "@/lib/engine/render";
import { SAMPLES, type Sample } from "@/lib/samples";
import { cx } from "@/components/ui";
import type { Fonts } from "./Stage";

/** Three styles that read instantly at a glance; the rest live in the studio. */
const DEMO: { id: StyleId; label: string }[] = [
  { id: "construct", label: "Construction" },
  { id: "golden", label: "Circle geometry" },
  { id: "shapes", label: "Built from shapes" },
];

const SAMPLE = SAMPLES.find((s) => s.id === "myla")!;

/**
 * A live, looping preview drawn by the real engine — the page shows what the tool does instead of
 * describing it. Scenes build on idle after first paint, drawing stops when the preview is off
 * screen or the tab is hidden, and reduced motion gets a single still frame.
 */
export function HeroDemo({ fonts, onOpen }: { fonts: Fonts; onOpen: (s: Sample) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [style, setStyle] = useState<StyleId>("construct");
  const [scenes, setScenes] = useState<Partial<Record<StyleId, Scene>>>({});
  const reduce = useReducedMotion();
  const scene = scenes[style];

  // Build scenes one per idle slice so the drop zone is interactive first.
  useEffect(() => {
    let cancelled = false;
    const idle = (fn: () => void) =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 600 }) : window.setTimeout(fn, 30);
    let project: ReturnType<typeof prepare> | null = null;
    const queue = [...DEMO];
    const step = () => {
      if (cancelled) return;
      try {
        project ??= prepare(importSvg(SAMPLE.svg, SAMPLE.name), null, DEFAULT_OPTIONS.pairAlign);
        const s = queue.shift();
        if (!s) return;
        const built = buildScene(project, { ...DEFAULT_OPTIONS, style: s.id, aspect: "16:9", titles: false, length: null, speed: 1, margin: 0.2 });
        setScenes((prev) => ({ ...prev, [s.id]: built }));
        idle(step);
      } catch {
        /* the static sample stays visible */
      }
    };
    idle(step);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !scene) return;
    const g = c.getContext("2d");
    if (!g) return;
    let W = 0, H = 0, dpr = 1;
    const fit = () => {
      const r = c.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    };
    const draw = (t: number) => {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderFrame(g, scene, t, W, H, { fonts });
    };
    fit();
    // A still that explains the style: the outline drawn, construction still up.
    const still = scene.duration * 0.62;
    if (reduce) {
      draw(still);
      const ro = new ResizeObserver(() => (fit(), draw(still)));
      ro.observe(c);
      return () => ro.disconnect();
    }

    let raf = 0, visible = true, last = performance.now(), t = 0;
    const loop = (now: number) => {
      // Advance by real elapsed time, capped, so returning to the tab never jumps.
      t = (t + Math.min(0.05, (now - last) / 1000)) % scene.duration;
      last = now;
      draw(t);
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (raf || !visible || document.hidden) return;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(c);
    const ro = new ResizeObserver(() => (fit(), draw(t)));
    ro.observe(c);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", vis);
    draw(0);
    start();
    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [scene, fonts, reduce]);

  return (
    <figure className="w-full">
      <div className="paper relative aspect-[4/3] w-full overflow-hidden rounded-[20px] sm:aspect-video bg-[#f7f5f0] shadow-[0_1px_2px_rgb(28_27_24/0.05),0_24px_48px_-24px_rgb(28_27_24/0.25)] ring-1 ring-black/[0.06]">
        {/* Static sample until the first scene is ready, so the frame is never empty. */}
        <AnimatePresence>
          {!scene && (
            <m.div
              key="placeholder"
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 flex items-center justify-center"
              aria-hidden
            >
              <span className="block w-[22%] opacity-90 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: SAMPLE.svg }} />
            </m.div>
          )}
        </AnimatePresence>
        <canvas ref={canvas} className="absolute inset-0 size-full" role="img" aria-label={`Example: the ${SAMPLE.name} logo animated in the ${DEMO.find((d) => d.id === style)!.label} style`} />

        <button
          type="button"
          onClick={() => onOpen(SAMPLE)}
          className="absolute top-3 right-3 inline-flex h-8 items-center gap-1 rounded-full bg-white/85 px-3 text-xs font-medium text-ink shadow-card ring-1 ring-black/[0.06] backdrop-blur transition-[background-color,transform] duration-150 ease-out hover:bg-white active:scale-[0.97]"
        >
          Open in studio <ArrowUpRight className="size-3.5" />
        </button>
      </div>

      <figcaption className="mt-3 flex justify-center">
        <div role="radiogroup" aria-label="Preview style" className="flex gap-0.5 rounded-full bg-ink/[0.06] p-0.5">
          {DEMO.map((d) => {
            const on = d.id === style;
            return (
              <button
                key={d.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setStyle(d.id)}
                className={cx(
                  "relative h-7 rounded-full px-3 text-xs font-medium transition-colors duration-150",
                  on ? "text-ink" : "text-muted hover:text-ink",
                )}
              >
                {on && <m.span layoutId="hero-style" className="absolute inset-0 rounded-full bg-panel shadow-card ring-1 ring-line" aria-hidden />}
                <span className="relative">{d.label}</span>
              </button>
            );
          })}
        </div>
      </figcaption>
    </figure>
  );
}
