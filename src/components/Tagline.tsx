import { TAGLINE } from "@/lib/brand";
import { cx } from "@/components/ui";

/** "Make Your Logo Animate" with its initials set apart, so the name reads out of it: M·Y·L·A. */
export function Tagline({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex flex-wrap items-baseline gap-x-[0.3em]", className)} aria-label={TAGLINE}>
      {TAGLINE.split(" ").map((w) => (
        <span key={w} aria-hidden className="whitespace-nowrap">
          <span className="font-semibold text-ink">{w[0]}</span>
          {w.slice(1)}
        </span>
      ))}
    </span>
  );
}
