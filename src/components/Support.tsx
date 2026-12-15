import { AUTHOR } from "@/lib/brand";
import { BRANDS } from "@/lib/brands";

const X_PATH = BRANDS.find((b) => b.id === "x")!.path;

/** "Made by @handle" with the X mark. */
export function MadeBy() {
  return (
    <a
      href={AUTHOR.x}
      target="_blank"
      rel="noopener noreferrer"
      className="group inline-flex items-center gap-1.5 rounded-md text-muted transition-colors duration-150 ease-out hover:text-ink"
    >
      Made by
      <svg viewBox="0 0 24 24" aria-hidden className="size-3 fill-current text-ink-2 group-hover:text-ink">
        <path d={X_PATH} />
      </svg>
      <span className="font-medium text-ink-2 group-hover:text-ink">@{AUTHOR.handle}</span>
    </a>
  );
}

/**
 * A small coffee pill. On hover the cup tips toward you and steam rises out of it;
 * with reduced motion the steam just shows.
 */
export function CoffeeButton() {
  return (
    <a
      href={AUTHOR.coffee}
      target="_blank"
      rel="noopener noreferrer"
      className="coffee group inline-flex h-8 items-center gap-2 rounded-full border border-line bg-panel pr-3.5 pl-2.5 text-xs font-medium text-ink shadow-card transition-[border-color,background-color,transform] duration-150 ease-out hover:border-accent/40 hover:bg-accent-soft active:scale-[0.97]"
    >
      <svg viewBox="0 0 20 20" aria-hidden className="coffee-cup size-4 overflow-visible text-ink" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path className="coffee-steam" d="M7 6.5c-.8-1 .8-1.8 0-3" />
        <path className="coffee-steam" d="M10 6.5c-.8-1 .8-1.8 0-3" />
        <path className="coffee-steam" d="M13 6.5c-.8-1 .8-1.8 0-3" />
        <path d="M4 9h11v3.5A4.5 4.5 0 0 1 10.5 17h-2A4.5 4.5 0 0 1 4 12.5Z" className="fill-panel group-hover:fill-accent-soft" />
        <path d="M15 10.5h.8a2 2 0 0 1 0 4H14.6" />
      </svg>
      Buy me a coffee
    </a>
  );
}
