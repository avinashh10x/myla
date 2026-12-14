/**
 * Brand artwork for generated images (apple-icon, opengraph-image) and the static icons.
 * The mark is a head (circle) over a curved M, traced on a 400 unit grid.
 * Plain inline SVG with literal colours, because ImageResponse cannot read CSS variables.
 * Keep src/app/icon.svg in step with MARK_PATH and MARK_HEAD.
 */

export const MARK_BG = "#0a0106";
export const MARK_FG = "#ffffff";
export const MARK_PATH =
  "M105 174H125C150 196 170 246 200 246C230 246 250 196 275 174H297V281H271V236C250 262 225 282 200 282C175 282 150 262 131 236V281H105Z";
export const MARK_HEAD = { cx: 201, cy: 131, r: 39 };
/** Square box around the mark with some breathing room, centred on it. */
const BOX = { x: 57, y: 43, s: 288 };

/** The mark alone, in `color`, on a transparent background. */
export function MarkArt({ size, color = MARK_FG }: { size: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox={`${BOX.x} ${BOX.y} ${BOX.s} ${BOX.s}`}>
      <circle cx={MARK_HEAD.cx} cy={MARK_HEAD.cy} r={MARK_HEAD.r} fill={color} />
      <path d={MARK_PATH} fill={color} />
    </svg>
  );
}

/**
 * The app icon: the white mark on the dark tile.
 * `inset` adds empty space around the mark (in 400-grid units); `radius` rounds the tile (0 for platform-masked icons).
 */
export function TileArt({ size, inset = 0, radius = 64 }: { size: number; inset?: number; radius?: number }) {
  const s = BOX.s + inset * 2;
  const x = BOX.x - inset, y = BOX.y - inset;
  return (
    <svg width={size} height={size} viewBox={`${x} ${y} ${s} ${s}`}>
      <rect x={x} y={y} width={s} height={s} rx={radius} fill={MARK_BG} />
      <circle cx={MARK_HEAD.cx} cy={MARK_HEAD.cy} r={MARK_HEAD.r} fill={MARK_FG} />
      <path d={MARK_PATH} fill={MARK_FG} />
    </svg>
  );
}
