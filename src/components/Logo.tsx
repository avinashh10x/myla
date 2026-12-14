"use client";

import { useEffect, useRef } from "react";
import { createTimeline, utils, type Timeline } from "animejs";
import { BRAND as SITE_BRAND, MARK, MARK_V1 } from "@/lib/brand";
import { EASE_IN_OUT, prefersReducedMotion } from "@/lib/anim";

/**
 * The Myla mark. The tile takes the current text colour; the glyph is cut out in the page colour.
 * With `morph`, the glyph starts as the v1 draft and morphs into the final mark the first time
 * it comes into view (the same before → after the product makes).
 */
export function Logo({ className, morph = false, delay = 0, ...rest }: { className?: string; morph?: boolean; delay?: number } & React.SVGProps<SVGSVGElement>) {
  const ref = useRef<SVGSVGElement>(null);
  const { size, radius, dot, m } = MARK;

  useEffect(() => {
    const svg = ref.current;
    if (!morph || !svg || prefersReducedMotion()) return;
    const path = svg.querySelector("path")!;
    const circle = svg.querySelector("circle")!;
    utils.set(path, { d: MARK_V1.m });
    utils.set(circle, { cy: MARK_V1.dot.cy, r: MARK_V1.dot.r });
    let tl: Timeline | undefined;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        tl = createTimeline({ delay, defaults: { duration: 1100, ease: EASE_IN_OUT } })
          .add(path, { d: [MARK_V1.m, MARK.m] }, 0)
          .add(circle, { cy: [MARK_V1.dot.cy, MARK.dot.cy], r: [MARK_V1.dot.r, MARK.dot.r] }, 80);
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(svg);
    return () => {
      io.disconnect();
      tl?.revert();
      utils.set(path, { d: MARK.m });
      utils.set(circle, { cy: MARK.dot.cy, r: MARK.dot.r });
    };
  }, [morph, delay]);

  return (
    <svg ref={ref} viewBox={`0 0 ${size} ${size}`} className={className} aria-hidden {...rest}>
      <rect width={size} height={size} rx={radius} fill="currentColor" />
      <circle cx={dot.cx} cy={dot.cy} r={dot.r} fill="var(--color-canvas, #fff)" />
      <path d={m} fill="var(--color-canvas, #fff)" />
    </svg>
  );
}

/** Same mark, for places that only need the icon. */
export const LogoMark = Logo;

/** The mark next to the name, for error and 404 pages. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={["inline-flex items-center gap-2 font-semibold tracking-[-0.01em] text-ink", className].filter(Boolean).join(" ")}>
      <Logo className="size-6 shrink-0" />
      <span className="text-[15px] leading-none">{SITE_BRAND}</span>
    </span>
  );
}
