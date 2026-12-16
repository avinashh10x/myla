/**
 * The Myla mark, traced from the supplied artwork on a 120-unit grid: a rounded tile, a dot, and
 * an "M" whose middle is a bowl. Every surface (header, favicon, OG image, the hero demo) draws
 * from these numbers, so the mark is identical everywhere.
 */
export const BRAND = "Myla";
/** What the name stands for. */
export const TAGLINE = "Make Your Logo Animate";
/** Who makes Myla, for the footer and share cards. */
export const AUTHOR = {
  handle: "avinash10x",
  x: "https://x.com/avinash10x",
  coffee: "https://buymeacoffee.com/avinash10x",
  repo: "https://github.com/avinashh10x/myla",
} as const;

export const MARK = {
  size: 120,
  radius: 26,
  dot: { cx: 60, cy: 37, r: 16 },
  m: "M20 55.5H30.5C38 68 48 84 60 84.5C72 84 82 68 89.5 55.5H100V99.5H89V80.5C82 92 73 99.5 60 99.5C47 99.5 38 92 31 80.5V99.5H20Z",
} as const;

/**
 * An earlier draft of the mark, for the before → after demos: a smaller, higher dot, wider
 * stems and a flatter bowl. Same path structure as the final, so changes morph cleanly.
 */
export const MARK_V1 = {
  dot: { cx: 60, cy: 33, r: 12.5 },
  m: "M20 58H33C40 70 49 80.5 60 80.5C71 80.5 80 70 87 58H100V99.5H87V85C80 94 71 99.5 60 99.5C49 99.5 40 94 33 85V99.5H20Z",
} as const;

/** The mark as a standalone SVG string. `tile` false gives just the glyph, for the animation engine. */
export function markSvg({ tile = true, ink = "#111110", paper = "#ffffff", draft = false } = {}) {
  const { size, radius } = MARK;
  const { dot, m } = draft ? MARK_V1 : MARK;
  const fg = tile ? paper : ink;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${tile ? `0 0 ${size} ${size}` : "12 13 96 96"}">${
    tile ? `<rect width="${size}" height="${size}" rx="${radius}" fill="${ink}"/>` : ""
  }<circle cx="${dot.cx}" cy="${dot.cy}" r="${dot.r}" fill="${fg}"/><path fill="${fg}" d="${m}"/></svg>`;
}
