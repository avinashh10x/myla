"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createTimeline, svg, type Timeline } from "animejs";
import { MARK } from "@/lib/brand";
import { SAMPLES } from "@/lib/samples";
import { THEMES } from "@/lib/engine/options";
import { cx } from "@/components/ui";
import { EASE_IN_OUT, EASE_OUT } from "@/lib/anim";

/* Colours that match the engine's Paper theme, so the visuals read as the product. */
const INK = "#1c1b18";
const GUIDE = "#cdc6b8";
const ACCENT = "#e2552c";
const BLUE = "#2f6fe4";
const PAPER = "#f7f5f0";

/** An element's offset (seconds) within its visual's loop. */
const d = (s: number) => ({ "data-d": s });

/**
 * Builds one looping anime.js timeline for a visual from the `v-*` roles on its elements:
 *   v-draw  stroke draws on      v-pop   point pops in        v-fill  solid fill arrives
 *   v-cycle one-at-a-time glow   v-press key press            v-tap   button tap
 *   v-type  line types out       v-nudge guide dragged        v-spin  slow orbit
 *   v-xfade-a / v-xfade-b  before ⇄ after crossfade          v-bar   progress fills
 * Elements' resting styles are the finished drawing, so without the timeline (reduced motion)
 * every visual is a complete still.
 */
function build(root: HTMLElement, T: number): Timeline {
  const tl = createTimeline({ loop: true, autoplay: false, defaults: { ease: EASE_OUT } });
  const at = (el: Element) => Number((el as HTMLElement).dataset.d ?? 0) * 1000;
  const all = (cls: string) => Array.from(root.querySelectorAll(`.${cls}`));
  const out = T * 0.86; // everything clears together before the loop starts again
  const fadeOut = (el: Element) => tl.add(el, { opacity: [1, 0], duration: T * 0.07, ease: "outQuad" }, out);

  for (const el of all("v-draw")) {
    tl.add(svg.createDrawable(el), { draw: ["0 0", "0 1"], duration: T * 0.26 }, at(el));
    fadeOut(el);
  }
  for (const el of all("v-pop")) {
    tl.add(el, { opacity: [0, 1], scale: [0.6, 1], duration: 420 }, at(el));
    fadeOut(el);
  }
  for (const el of all("v-fill")) {
    tl.add(el, { opacity: [0, 1], duration: T * 0.14, ease: "inOutSine" }, T * 0.38);
    fadeOut(el);
  }
  for (const el of all("v-cycle")) {
    tl.add(el, { opacity: [0, 1], duration: 220 }, at(el));
    tl.add(el, { opacity: [1, 0], duration: 320, ease: "inOutSine" }, at(el) + T * 0.22);
  }
  for (const el of all("v-press")) {
    tl.add(el, { y: [0, 1.5], backgroundColor: ["#ffffff", "#e5e1d8"], duration: 80 }, at(el) + 100);
    tl.add(el, { y: [1.5, 0], backgroundColor: ["#e5e1d8", "#ffffff"], duration: 320 }, at(el) + 180);
  }
  for (const el of all("v-tap")) {
    tl.add(el, { scale: [1, 0.94], duration: 90 }, at(el));
    tl.add(el, { scale: [0.94, 1], duration: 300 }, at(el) + 90);
  }
  for (const el of all("v-type")) {
    tl.add(el, { clipPath: ["inset(0% 100% 0% 0%)", "inset(0% 0% 0% 0%)"], duration: T * 0.17, ease: "steps(28)" }, at(el));
    fadeOut(el);
  }
  for (const el of all("v-nudge")) {
    tl.set(el, { y: -16 }, 0);
    tl.add(el, { y: [-16, 12], duration: T * 0.36, ease: EASE_IN_OUT }, T * 0.12);
    tl.add(el, { y: [12, -16], duration: T * 0.36, ease: EASE_IN_OUT }, T * 0.6);
  }
  for (const el of all("v-spin")) tl.add(el, { rotate: [0, 360], duration: T, ease: "linear" }, 0);
  for (const el of all("v-xfade-a")) {
    tl.add(el, { opacity: [1, 0], filter: ["blur(0px)", "blur(2px)"], duration: T * 0.1, ease: "inOutSine" }, T * 0.4);
    tl.add(el, { opacity: [0, 1], filter: ["blur(2px)", "blur(0px)"], duration: T * 0.1, ease: "inOutSine" }, T * 0.9);
  }
  for (const el of all("v-xfade-b")) {
    tl.add(el, { opacity: [0, 1], filter: ["blur(2px)", "blur(0px)"], duration: T * 0.1, ease: "inOutSine" }, T * 0.4);
    tl.add(el, { opacity: [1, 0], filter: ["blur(0px)", "blur(2px)"], duration: T * 0.1, ease: "inOutSine" }, T * 0.9);
  }
  for (const el of all("v-bar")) {
    tl.add(el, { scaleX: [0, 1], duration: T * 0.38, ease: EASE_IN_OUT }, at(el));
    fadeOut(el);
  }
  // pin the loop length so every visual repeats on its own beat
  tl.add({ duration: 1 }, T - 1);
  return tl;
}

/**
 * Wraps an animated visual. Its anime.js timeline plays only while on screen, and is never
 * built for people who prefer reduced motion.
 */
export function Viz({ children, className, T = 6 }: { children: ReactNode; className?: string; T?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tl = build(el, T * 1000);
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? tl.play() : tl.pause()));
    io.observe(el);
    return () => {
      io.disconnect();
      tl.revert();
    };
  }, [T]);
  return (
    <div ref={ref} className={cx("viz", className)}>
      {children}
    </div>
  );
}

/** The mark's glyph placed on a canvas: unit (u) → px. */
function place(ox: number, oy: number, s: number) {
  return { X: (u: number) => ox + u * s, Y: (u: number) => oy + u * s, t: `translate(${ox} ${oy}) scale(${s})` };
}

/* ------------------------------ how it works ------------------------------ */

/** 01 — guides, circles and key points are found on the logo. */
export function DetectViz() {
  const { X, Y, t } = place(54, 10, 1.1);
  const dot = MARK.dot;
  return (
    <Viz T={6}>
      <svg viewBox="0 0 240 150" className="w-full" aria-hidden>
        <g transform={t}>
          <circle cx={dot.cx} cy={dot.cy} r={dot.r} fill={INK} opacity="0.1" />
          <path d={MARK.m} fill={INK} opacity="0.1" />
        </g>
        {[Y(21), Y(55.5), Y(99.5)].map((y, i) => (
          <line key={y} className="v-draw" {...d(i * 0.15)} pathLength={1} x1="6" y1={y} x2="234" y2={y} stroke={GUIDE} />
        ))}
        {[X(20), X(60), X(100)].map((x, i) => (
          <line key={x} className="v-draw" {...d(0.3 + i * 0.15)} pathLength={1} x1={x} y1="4" x2={x} y2="146" stroke={i === 1 ? ACCENT : GUIDE} strokeOpacity={i === 1 ? 0.5 : 1} />
        ))}
        <circle className="v-draw" {...d(0.9)} pathLength={1} cx={X(dot.cx)} cy={Y(dot.cy)} r={(dot.r + 5) * 1.1} fill="none" stroke={ACCENT} strokeWidth="1.3" />
        <circle className="v-draw" {...d(1.15)} pathLength={1} cx={X(60)} cy={Y(52)} r={47.5 * 1.1} fill="none" stroke={ACCENT} strokeWidth="1.1" strokeOpacity="0.55" />
        {[
          [X(dot.cx), Y(dot.cy)],
          [X(60), Y(52)],
          [X(60), Y(99.5)],
          [X(60), Y(84.5)],
        ].map(([x, y], i) => (
          <circle key={i} className="v-pop" {...d(1.6 + i * 0.12)} cx={x} cy={y} r="3.2" fill={ACCENT} stroke={PAPER} strokeWidth="1.5" />
        ))}
        <text className="v-pop" {...d(2.1)} x={X(dot.cx) + 27} y={Y(dot.cy) - 16} fontSize="8" fontFamily="var(--font-mono)" fill={ACCENT}>
          r 16
        </text>
        <text className="v-pop" {...d(2.25)} x="8" y={Y(99.5) - 4} fontSize="8" fontFamily="var(--font-mono)" fill="#8a8478">
          baseline
        </text>
      </svg>
    </Viz>
  );
}

/** 02 — the outline is drawn point by point, then the logo fills in. */
export function BuildViz() {
  const { X, Y, t } = place(54, 10, 1.1);
  const dot = MARK.dot;
  const anchors = [
    [20, 55.5], [30.5, 55.5], [60, 84.5], [89.5, 55.5], [100, 55.5], [100, 99.5], [89, 99.5], [89, 80.5], [60, 99.5], [31, 80.5], [31, 99.5], [20, 99.5],
  ];
  return (
    <Viz T={6}>
      <svg viewBox="0 0 240 150" className="w-full" aria-hidden>
        {[Y(55.5), Y(99.5)].map((y) => (
          <line key={y} x1="6" y1={y} x2="234" y2={y} stroke={GUIDE} strokeDasharray="3 4" />
        ))}
        <g transform={t}>
          <g className="v-fill">
            <circle cx={dot.cx} cy={dot.cy} r={dot.r} fill={INK} />
            <path d={MARK.m} fill={INK} />
          </g>
          <circle className="v-draw" {...d(0)} pathLength={1} cx={dot.cx} cy={dot.cy} r={dot.r} fill="none" stroke={INK} strokeWidth={1.3 / 1.1} />
          <path className="v-draw" {...d(0.25)} pathLength={1} d={MARK.m} fill="none" stroke={INK} strokeWidth={1.3 / 1.1} strokeLinejoin="round" />
        </g>
        {anchors.map(([x, y], i) => (
          <rect key={i} className="v-pop" {...d(0.35 + i * 0.1)} x={X(x) - 2.8} y={Y(y) - 2.8} width="5.6" height="5.6" fill="#fff" stroke={BLUE} strokeWidth="1.1" />
        ))}
      </svg>
    </Viz>
  );
}

/** 03 — the render finishes and the files come out. */
export function ExportViz() {
  const files = ["mp4", "gif", "svg", "png"];
  return (
    <Viz T={6}>
      <svg viewBox="0 0 240 150" className="w-full" aria-hidden>
        <rect x="18" y="22" width="120" height="78" rx="9" fill={PAPER} stroke="#e1dbcf" />
        <g transform="translate(58 34) scale(0.42)">
          <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill={INK} />
          <path d={MARK.m} fill={INK} />
        </g>
        <rect x="30" y="110" width="96" height="4" rx="2" fill="#e7e2d8" />
        <rect className="v-bar" x="30" y="110" width="96" height="4" rx="2" fill={INK} />
        {files.map((f, i) => (
          <g key={f} className="v-pop" {...d(2.3 + i * 0.16)}>
            <rect x="156" y={22 + i * 27} width="64" height="20" rx="6" fill="#fff" stroke="#e1dbcf" />
            <circle cx="168" cy={32 + i * 27} r="3" fill={i === 0 ? ACCENT : "#c8c1b3"} />
            <text x="177" y={35.5 + i * 27} fontSize="9.5" fontFamily="var(--font-mono)" fill={INK}>
              .{f}
            </text>
          </g>
        ))}
      </svg>
    </Viz>
  );
}

/* -------------------------------- features -------------------------------- */

/** A guide being dragged, with its handle; the edit toolbar sits above. */
export function GuidesViz() {
  const { X, Y, t } = place(112, 18, 0.8);
  return (
    <Viz T={4}>
      <svg viewBox="0 0 320 130" className="w-full" aria-hidden>
        <line x1="0" y1={Y(21)} x2="320" y2={Y(21)} stroke={GUIDE} strokeDasharray="3 4" />
        <line x1="0" y1={Y(99.5)} x2="320" y2={Y(99.5)} stroke={GUIDE} strokeDasharray="3 4" />
        <line x1={X(60)} y1="0" x2={X(60)} y2="130" stroke={GUIDE} strokeDasharray="3 4" />
        <g transform={t}>
          <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill={INK} />
          <path d={MARK.m} fill={INK} />
        </g>
        <circle cx={X(60)} cy={Y(37)} r={23 * 0.8} fill="none" stroke={ACCENT} strokeWidth="1.2" />
        <g className="v-nudge">
          <line x1="0" y1={Y(70)} x2="320" y2={Y(70)} stroke={ACCENT} strokeWidth="1.5" />
          <rect x="232" y={Y(70) - 6} width="12" height="12" rx="2" fill="#fff" stroke={ACCENT} strokeWidth="1.5" />
          <path d={`M246 ${Y(70) + 4} l9 7 -4 1 2 5 -2 1 -2 -5 -3 3 z`} fill={INK} stroke="#fff" strokeWidth="0.8" />
        </g>
      </svg>
    </Viz>
  );
}

/** The four looks, with the construction circle drawing on each in turn. */
export function LooksViz() {
  const ids = ["paper", "ink", "blueprint", "brand"] as const;
  return (
    <Viz T={4}>
      <div className="grid grid-cols-2 gap-2.5">
        {ids.map((id, i) => {
          const p = THEMES[id].palette;
          return (
            <figure key={id} className="text-center">
              <svg viewBox="0 0 120 120" className="size-[68px] rounded-xl ring-1 ring-black/[0.08]" style={{ background: p.bg }} aria-hidden>
                <line x1="0" y1="55.5" x2="120" y2="55.5" stroke={p.guide} strokeWidth="1.2" />
                <line x1="0" y1="99.5" x2="120" y2="99.5" stroke={p.guide} strokeWidth="1.2" />
                <g transform="translate(15 12) scale(0.75)">
                  <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill={p.fill || INK} />
                  <path d={MARK.m} fill={p.fill || INK} />
                </g>
                <circle className="v-draw" {...d(i * 0.35)} pathLength={1} cx={15 + MARK.dot.cx * 0.75} cy={12 + MARK.dot.cy * 0.75} r={MARK.dot.r * 0.75 + 6} fill="none" stroke={p.circle} strokeWidth="1.6" />
              </svg>
              <figcaption className="mt-1 text-[11px] text-muted">{THEMES[id].name.split(" ")[0]}</figcaption>
            </figure>
          );
        })}
      </div>
    </Viz>
  );
}

/** One frame trying each aspect ratio in turn. */
export function FormatsViz() {
  const ratios = [
    { r: "16:9", w: 80, h: 45 },
    { r: "1:1", w: 54, h: 54 },
    { r: "4:5", w: 48, h: 60 },
    { r: "9:16", w: 38, h: 68 },
  ];
  return (
    <Viz T={6}>
      <div className="flex items-end gap-3">
        {ratios.map((a, i) => (
          <figure key={a.r} className="flex flex-col items-center gap-1.5">
            <span className="relative flex items-center justify-center rounded-md border border-ink/25 bg-panel" style={{ width: a.w, height: a.h }}>
              <span className="v-cycle absolute -inset-px rounded-md border-[1.5px] border-accent" {...d(i * 1.5)} aria-hidden />
              <svg viewBox="0 0 120 120" className="size-4" aria-hidden>
                <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill={INK} />
                <path d={MARK.m} fill={INK} />
              </svg>
            </span>
            <figcaption className="tabular relative font-mono text-[11px] text-muted">
              {a.r}
              <span className="v-cycle absolute inset-0 text-accent-ink" {...d(i * 1.5)}>
                {a.r}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </Viz>
  );
}

/** A redesign: v1 and v2 crossfade in place, with the label following. */
export function MorphViz() {
  const pair = SAMPLES.find((s) => s.id === "myla-pair")!;
  return (
    <Viz T={4.5}>
      <div className="flex flex-col items-center gap-3">
        <div className="relative size-[96px]">
          <span className="v-xfade-a absolute inset-0 [&>svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: pair.svg }} />
          <span className="v-xfade-b absolute inset-0 [&>svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: pair.after! }} />
        </div>
        <div className="relative flex rounded-full bg-black/[0.05] p-0.5 text-[11px] font-medium">
          <span className="v-xfade-a absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-panel shadow-card ring-1 ring-line" aria-hidden />
          <span className="v-xfade-b absolute inset-y-0.5 right-0.5 w-[calc(50%-2px)] rounded-full bg-panel shadow-card ring-1 ring-line" aria-hidden />
          <span className="relative w-14 py-1 text-center text-ink">Before</span>
          <span className="relative w-14 py-1 text-center text-ink">After</span>
        </div>
      </div>
    </Viz>
  );
}

/** The shortcuts, pressed one after another. */
export function KeysViz() {
  const rows: [string[], string][] = [
    [["Space"], "Play / pause"],
    [["←", "→"], "Step a frame"],
    [["G"], "Fix guides"],
    [["⌘", "E"], "Export"],
    [["⌘", "Z"], "Undo"],
  ];
  return (
    <Viz T={5}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 text-[13px]">
        {rows.map(([keys, label], i) => (
          <div key={label} className="contents">
            <dt className="flex justify-end gap-1">
              {keys.map((k) => (
                <kbd
                  key={k}
                  className="v-press inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-panel px-1 font-mono text-[11px] text-ink-2 shadow-[0_1px_0_var(--color-line)]"
                  {...d(i * 1)}
                >
                  {k}
                </kbd>
              ))}
            </dt>
            <dd className="relative pl-3.5 text-ink-2">
              <span className="v-cycle absolute top-1/2 left-0 size-1.5 -translate-y-1/2 rounded-full bg-accent" {...d(i * 1)} aria-hidden />
              {label}
            </dd>
          </div>
        ))}
      </dl>
    </Viz>
  );
}

/** A description typed line by line, then planned. */
export function DescribeViz() {
  const lines = ["Start from one circle for the dot.", "Cut the bowl of the M from a larger circle,", "then raise the two stems."];
  return (
    <Viz T={7}>
      <div className="w-full max-w-[440px] rounded-xl border border-line bg-panel p-3 text-left shadow-card">
        <div className="min-h-[4.4em] text-[13px] leading-relaxed text-ink-2">
          {lines.map((l, i) => (
            <span key={l} className="v-type block w-fit whitespace-nowrap" {...d(i * 1.3)}>
              {l}
            </span>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
          <div className="flex gap-1.5">
            {["OpenRouter", "Gemini", "Puter"].map((p, i) => (
              <span key={p} className={cx("rounded-full px-2 py-0.5 text-[11px]", i === 0 ? "bg-ink text-white" : "bg-black/[0.05] text-muted")}>
                {p}
              </span>
            ))}
          </div>
          <span className="v-tap inline-block rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-white" {...d(4.2)}>
            Plan it
          </span>
        </div>
      </div>
    </Viz>
  );
}

/** The file orbits the device and never leaves it. */
export function PrivateViz() {
  return (
    <Viz T={10}>
      <svg viewBox="0 0 160 120" className="w-[180px]" aria-hidden>
        <g className="v-spin">
          <circle cx="80" cy="60" r="46" fill="none" stroke={GUIDE} strokeDasharray="3 5" />
          <circle cx="126" cy="60" r="4" fill={ACCENT} />
        </g>
        <rect x="52" y="36" width="56" height="44" rx="6" fill="#fff" stroke="#d9d3c7" />
        <rect x="46" y="80" width="68" height="5" rx="2.5" fill="#d9d3c7" />
        <g transform="translate(68 44) scale(0.2)">
          <rect width="120" height="120" rx={MARK.radius} fill={INK} />
          <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill="#fff" />
          <path d={MARK.m} fill="#fff" />
        </g>
      </svg>
    </Viz>
  );
}
