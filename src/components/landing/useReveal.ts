"use client";

import { useEffect, type RefObject } from "react";
import { splitText, stagger, utils } from "animejs";
import { morphIn, prefersReducedMotion } from "@/lib/anim";

/**
 * Elements marked `data-reveal` inside `root` come into focus once, the first time they scroll
 * into view; ones that arrive together are staggered. `data-reveal="words"` morphs a heading in
 * word by word. Anything already on screen at load is left alone, so nothing visible ever blinks
 * out, and reduced motion skips it entirely.
 */
export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || prefersReducedMotion()) return;
    const vh = window.innerHeight;
    const pending = Array.from(el.querySelectorAll<HTMLElement>("[data-reveal]")).filter((n) => n.getBoundingClientRect().top > vh);
    if (!pending.length) return;
    const splits = new Map<HTMLElement, HTMLElement[]>();
    const splitters: { revert(): unknown }[] = [];
    for (const n of pending) {
      if (n.dataset.reveal !== "words") continue;
      const splitter = splitText(n, { words: true });
      splitters.push(splitter);
      const words = splitter.words as HTMLElement[];
      words.forEach((w) => (w.style.display = "inline-block"));
      splits.set(n, words);
    }
    utils.set(pending.flatMap((n) => splits.get(n) ?? [n]), { opacity: 0 });
    const io = new IntersectionObserver(
      (entries) => {
        const shown = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        if (!shown.length) return;
        shown.forEach((n) => io.unobserve(n));
        const blocks = shown.filter((n) => !splits.has(n));
        if (blocks.length) morphIn(blocks, { delay: stagger(70) });
        shown.filter((n) => splits.has(n)).forEach((n) => morphIn(splits.get(n)!, { delay: stagger(60), blur: 12, scale: 0.92 }));
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    pending.forEach((n) => io.observe(n));
    return () => {
      io.disconnect();
      splitters.forEach((sp) => sp.revert());
      pending.forEach((n) => n.style.removeProperty("opacity"));
    };
  }, [root]);
}

/**
 * The hero's entrance, once on load. CSS keeps `[data-intro]` hidden until this runs (so there's
 * no flash of the final state); the headline then comes into focus word by word and the rest of
 * the hero follows in order. Reduced motion just shows everything.
 */
export function useIntro(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = Array.from(el.querySelectorAll<HTMLElement>("[data-intro]"));
    const show = () => items.forEach((n) => (n.dataset.intro = "done"));
    if (prefersReducedMotion()) return show();
    const heading = items.find((n) => n.dataset.intro === "words");
    const split = heading ? splitText(heading, { words: true }) : null;
    const words = (split?.words ?? []) as HTMLElement[];
    words.forEach((w) => (w.style.display = "inline-block"));
    const blocks = items.filter((n) => n !== heading);
    utils.set([...words, ...blocks], { opacity: 0 });
    show();
    const anims = [
      morphIn(words, { delay: stagger(55), duration: 820, blur: 14, scale: 0.9 }),
      morphIn(blocks, { delay: stagger(90, { start: 260 }), duration: 760 }),
    ];
    return () => {
      anims.forEach((a) => a.cancel());
      split?.revert();
      items.forEach((n) => (n.dataset.intro = n === heading ? "words" : ""));
    };
  }, [root]);
}
