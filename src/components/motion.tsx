"use client";

import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import type { ReactNode } from "react";

/** One spring for all UI motion: quick, settled, no wobble. */
export const spring = { type: "spring", duration: 0.32, bounce: 0.12 } as const;
export const springSoft = { type: "spring", duration: 0.45, bounce: 0.08 } as const;

/** Enter/exit used by popovers, toolbars and toasts: transform + opacity only (GPU-composited). */
export const pop = {
  initial: { opacity: 0, y: 6, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 4, scale: 0.98 },
  transition: spring,
} as const;

/**
 * Loads only Motion's DOM animation features (~15kb instead of the full bundle)
 * and follows the user's reduced-motion setting.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={spring}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}
