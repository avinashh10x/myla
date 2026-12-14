/**
 * The Construct mark: a head (circle) over a curved M, white on a dark rounded tile.
 * Same geometry as the app icons; see src/app/_brand/art.tsx and src/app/icon.svg.
 */

const PATH =
  "M105 174H125C150 196 170 246 200 246C230 246 250 196 275 174H297V281H271V236C250 262 225 282 200 282C175 282 150 262 131 236V281H105Z";

function join(...parts: (string | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="57 43 288 288" width="24" height="24" className={className} aria-hidden="true" focusable="false">
      <rect x="57" y="43" width="288" height="288" rx="64" fill="#0a0106" />
      <circle cx="201" cy="131" r="39" fill="#fff" />
      <path d={PATH} fill="#fff" />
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
