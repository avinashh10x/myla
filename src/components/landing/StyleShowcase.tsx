"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { importSvg } from "@/lib/engine/import";
import { prepare, buildScene, type Scene, type StyleId } from "@/lib/engine";
import { DEFAULT_OPTIONS, STYLES } from "@/lib/engine/options";
import { renderFrame } from "@/lib/engine/render";
import { SAMPLES, type Sample } from "@/lib/samples";
import { heroTime } from "@/components/studio/StyleGallery";
import type { Fonts } from "@/components/studio/Stage";

const MARK = SAMPLES.find((s) => s.id === "myla")!;
const PAIR = SAMPLES.find((s) => s.id === "myla-pair")!;
/** Everything except "Describe it", which needs the user's own AI and has its own tile below. */
const SHOWN = STYLES.filter((s) => s.id !== "custom");
const sampleFor = (id: StyleId): Sample => (STYLES.find((s) => s.id === id)!.inputs === "pair" ? PAIR : MARK);

/**
 * Every style, drawn by the real engine from real geometry. Scenes build one per idle slice, only
 * once the section is near the viewport; cards show a still and play only while hovered or focused.
 */
export function StyleShowcase({ fonts, onOpen }: { fonts: Fonts; onOpen: (s: Sample, style: StyleId) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [scenes, setScenes] = useState<Partial<Record<StyleId, Scene | null>>>({});
  const [active, setActive] = useState<StyleId | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let cancelled = false;
    let started = false;
    const idle = (fn: () => void) =>
      typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 800 }) : window.setTimeout(fn, 30);
    const projects = new Map<string, ReturnType<typeof prepare>>();
    const projectFor = (s: Sample) => {
      let p = projects.get(s.id);
      if (!p) {
        p = prepare(importSvg(s.svg, s.name), s.after ? importSvg(s.after, `${s.name} (after)`) : null, DEFAULT_OPTIONS.pairAlign);
        projects.set(s.id, p);
      }
      return p;
    };
    const queue = [...SHOWN];
    const step = () => {
      if (cancelled) return;
      const s = queue.shift();
      if (!s) return;
      let scene: Scene | null = null;
      try {
        scene = buildScene(projectFor(sampleFor(s.id)), { ...DEFAULT_OPTIONS, style: s.id, aspect: "16:9", titles: false, length: null, speed: 1 });
      } catch {
        scene = null;
      }
      setScenes((prev) => ({ ...prev, [s.id]: scene }));
      idle(step);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && !started) {
          started = true;
          idle(step);
          io.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, []);

  return (
    <div ref={root} className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
      {SHOWN.map((s) => {
        const scene = scenes[s.id];
        if (scene === null) return null; // failed to build: leave it out rather than show a broken card
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onOpen(sampleFor(s.id), s.id)}
            onMouseEnter={() => setActive(s.id)}
            onMouseLeave={() => setActive((a) => (a === s.id ? null : a))}
            onFocus={() => setActive(s.id)}
            onBlur={() => setActive((a) => (a === s.id ? null : a))}
            data-reveal
            className="group text-left"
          >
            <span className="paper relative block aspect-video overflow-hidden rounded-xl bg-[#f6f4ef] ring-1 ring-black/[0.07] transition-[box-shadow,transform] duration-200 ease-out group-hover:shadow-pop group-active:scale-[0.985]">
              {scene ? (
                <Preview scene={scene} style={s.id} playing={active === s.id} fonts={fonts} />
              ) : (
                <span className="absolute inset-0 animate-pulse bg-black/[0.025]" aria-hidden />
              )}
              <span className="absolute right-2.5 bottom-2.5 flex size-7 translate-y-1 items-center justify-center rounded-full bg-white/90 opacity-0 shadow-card ring-1 ring-black/[0.06] transition-[opacity,transform] duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                <ArrowUpRight className="size-3.5 text-ink" />
              </span>
            </span>
            <span className="mt-3 flex items-center gap-2 text-sm font-medium text-ink">
              {s.name}
              {s.inputs === "pair" && <span className="rounded-full bg-ink/[0.08] px-1.5 py-px text-[11px] font-normal text-muted">2 files</span>}
            </span>
            <span className="mt-0.5 block text-sm leading-snug text-pretty text-muted">{s.blurb}</span>
          </button>
        );
      })}
    </div>
  );
}

const Preview = memo(function Preview({ scene, style, playing, fonts }: { scene: Scene; style: StyleId; playing: boolean; fonts: Fonts }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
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
    const still = heroTime(style, scene);
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw(still);
      const ro = new ResizeObserver(() => (fit(), draw(still)));
      ro.observe(c);
      return () => ro.disconnect();
    }
    let raf = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      draw((((now - t0) / 1000) * 1.4) % scene.duration);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scene, style, playing, fonts]);
  return <canvas ref={ref} className="absolute inset-0 size-full" aria-hidden />;
});
