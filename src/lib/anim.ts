import { animate, cubicBezier, type AnimationParams } from "animejs";

/** Strong ease-out for anything entering or responding: starts fast, settles softly. */
export const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
/** Strong ease-in-out for things moving across the screen. */
export const EASE_IN_OUT = cubicBezier(0.77, 0, 0.175, 1);

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The site's one entrance: things come into focus (blur, opacity and a hair of scale morph
 * to rest) instead of fading or sliding in. Its inline styles are removed afterwards so no
 * leftover filter or transform lingers on the element.
 */
export function morphIn(targets: Element | Element[], o: { delay?: AnimationParams["delay"]; duration?: number; blur?: number; scale?: number } = {}) {
  return animate(targets, {
    opacity: [0, 1],
    filter: [`blur(${o.blur ?? 10}px)`, "blur(0px)"],
    scale: [o.scale ?? 0.97, 1],
    duration: o.duration ?? 720,
    delay: o.delay ?? 0,
    ease: EASE_OUT,
    // Clear only what this animated. (cleanInlineStyles would restore the pre-animation inline
    // styles, which include the opacity: 0 used to hide the element, so it would vanish again.)
    onComplete: () => {
      for (const el of [targets].flat() as HTMLElement[]) for (const p of ["opacity", "filter", "transform"]) el.style.removeProperty(p);
    },
  });
}
