import { BRAND } from "@/lib/site";

/**
 * Brand artwork for generated images (apple-icon, opengraph-image).
 * Plain inline SVG with literal colours, because ImageResponse cannot read CSS variables.
 * Keep the geometry in step with src/components/Logo.tsx and src/app/icon.svg.
 */

/** The mark for light backgrounds, on the same 24 unit grid as LogoMark. */
export function MarkArt({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12.5" cy="11" r="7.5" stroke={BRAND.ink} strokeWidth="2" />
      <path d="M2 17H22M8 2V22" stroke={BRAND.accent} strokeWidth="2" strokeLinecap="round" />
      <rect x="6" y="15" width="4" height="4" fill={BRAND.panel} stroke={BRAND.ink} strokeWidth="1.5" />
    </svg>
  );
}

/**
 * The app icon: the mark in light strokes on an ink tile, on a 32 unit grid.
 * `inset` adds empty space around the artwork (in grid units) and `radius` rounds the tile.
 * Use radius 0 for icons the platform masks itself (Apple touch icon, maskable icons).
 */
export function TileArt({ size, inset = 0, radius = 7 }: { size: number; inset?: number; radius?: number }) {
  const box = 32 + inset * 2;
  return (
    <svg width={size} height={size} viewBox={`${-inset} ${-inset} ${box} ${box}`} fill="none">
      <rect x={-inset} y={-inset} width={box} height={box} rx={radius} fill={BRAND.ink} />
      <circle cx="17" cy="15" r="10" stroke={BRAND.canvas} strokeWidth="2.5" />
      <path d="M4 23H28M11 4V28" stroke={BRAND.accent} strokeWidth="2.5" strokeLinecap="round" />
      <rect x="8" y="20" width="6" height="6" fill={BRAND.canvas} stroke={BRAND.ink} strokeWidth="1" />
    </svg>
  );
}
