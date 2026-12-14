/**
 * The Construct mark: a circle, two guides and the anchor point where the guides meet on the circle.
 *
 * Drawn on a 24 unit grid. The circle has its centre at (12.5, 11) and a radius of 7.5, so the point
 * (8, 17) sits exactly on it (a 4.5 / 6 / 7.5 triangle). Both guides run through that point on whole
 * pixels, which keeps them sharp at 24px and readable at 16px.
 * The app icons in src/app use the same geometry on a 32 unit grid (see src/app/_brand/art.tsx).
 */

const ACCENT = "var(--color-accent, #e2552c)";

function join(...parts: (string | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" className={className} aria-hidden="true" focusable="false">
      <circle cx="12.5" cy="11" r="7.5" stroke="currentColor" strokeWidth="2" />
      <path d="M2 17H22M8 2V22" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
      <rect x="6" y="15" width="4" height="4" fill="var(--color-panel, #fff)" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={join("inline-flex items-center gap-2 font-semibold tracking-[-0.01em] text-ink", className)}>
      <LogoMark className="size-6 shrink-0" />
      <span className="text-[15px] leading-none">Construct</span>
    </span>
  );
}
