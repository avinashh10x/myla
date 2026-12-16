"use client";

import { useEffect, useState } from "react";

/**
 * Cycles through `words`, each one morphing in from a blur. The first word is what the server
 * renders, so there is nothing to mismatch; with reduced motion it stays on the first word.
 */
export function RotatingWord({ words, interval = 2200, className }: { words: string[]; interval?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % words.length), interval);
    return () => window.clearInterval(t);
  }, [words.length, interval]);
  return (
    <span className={className} aria-live="off">
      <span key={i} className="rotword inline-block">
        {words[i]}
      </span>
    </span>
  );
}
