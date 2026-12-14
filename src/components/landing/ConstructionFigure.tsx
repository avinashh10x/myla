/**
 * Static illustration: the "Orbit" sample (see src/lib/samples.ts) with the construction
 * Construct draws over it. Geometry matches orbit(36, 48, 14): ring r80 with a r48 hole at
 * (100, 100), a blade from x150 to x186 leaning 40 units over 160, and a r14 dot at (205, 45).
 */
export function ConstructionFigure({ className }: { className?: string }) {
  const ring = "M20 100a80 80 0 1 0 160 0a80 80 0 1 0 -160 0Z M52 100a48 48 0 1 1 96 0a48 48 0 1 1 -96 0Z";
  return (
    <figure className={className}>
      <svg
        viewBox="-14 -14 268 228"
        role="img"
        aria-labelledby="construction-figure-title"
        className="block h-auto w-full rounded-[14px] border border-line bg-panel"
      >
        <title id="construction-figure-title">
          A ring-shaped logo with its construction drawn over it: two circles for the ring, guide lines along its edges, a 76 degree angle and the anchor points.
        </title>

        {/* the logo, faint */}
        <g fill="var(--color-ink)" fillOpacity="0.12">
          <path fillRule="evenodd" d={ring} />
          <path d="M150 20H186L146 180H110Z" />
        </g>
        <circle cx="205" cy="45" r="14" fill="var(--color-accent)" fillOpacity="0.2" />

        {/* guide lines */}
        <g stroke="var(--color-line-strong)" strokeWidth="0.75" fill="none">
          <path d="M-14 20H254M-14 180H254M-14 100H254" />
          <path d="M20 -14V214M100 -14V214M180 -14V214" />
          <path d="M158.5 -14L101.5 214M194.5 -14L137.5 214" strokeDasharray="3 3" />
        </g>

        {/* circles behind the curves */}
        <g stroke="var(--color-accent)" strokeWidth="1" fill="none">
          <circle cx="100" cy="100" r="80" />
          <circle cx="100" cy="100" r="48" />
          <circle cx="205" cy="45" r="14" />
          <path d="M100 100H180" strokeDasharray="2 3" />
        </g>

        {/* outline */}
        <path d="M150 20H186L146 180H110Z" fill="none" stroke="var(--color-ink)" strokeWidth="1.25" strokeLinejoin="round" />

        {/* anchor points */}
        <g fill="var(--color-panel)" stroke="var(--color-ink)" strokeWidth="1">
          <rect x="147.5" y="17.5" width="5" height="5" />
          <rect x="183.5" y="17.5" width="5" height="5" />
          <rect x="143.5" y="177.5" width="5" height="5" />
          <rect x="107.5" y="177.5" width="5" height="5" />
          <rect x="17.5" y="97.5" width="5" height="5" />
          <rect x="97.5" y="17.5" width="5" height="5" />
          <rect x="97.5" y="177.5" width="5" height="5" />
        </g>
        <circle cx="100" cy="100" r="1.8" fill="var(--color-accent)" />

        {/* measurements */}
        <g fontFamily="var(--font-mono)" fontSize="7.5" fill="var(--color-ink-2)">
          <text x="126" y="96">r 80</text>
          <text x="193" y="176">76°</text>
          <text x="209" y="71">r 14</text>
        </g>
      </svg>
      <figcaption className="mt-3 text-[13px] leading-relaxed text-ink-2">
        What Construct finds in the Orbit sample: two circles for the ring, the guides its edges sit on and the 76° lean of the blade.
      </figcaption>
    </figure>
  );
}
