/** Original sample logos, so the app can be explored without a file. */

import { markSvg } from "./brand";
import { BRANDS, brandSvg } from "./brands";

const ring = (cx: number, cy: number, r: number, hole: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z M${cx - hole} ${cy}a${hole} ${hole} 0 1 1 ${2 * hole} 0a${hole} ${hole} 0 1 1 ${-2 * hole} 0Z`;

/** "nova": a geometric lowercase wordmark built from arcs and stems. */
const nova = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 130">
  <g fill="#14213d">
    <path d="M10 120V30H34V44A46 46 0 0 1 104 76V120H80V78A24 24 0 0 0 34 78V120Z"/>
    <path d="${ring(170, 75, 47, 25)}"/>
    <path d="M222 28H248L272 92L296 28H322L284 122H260Z"/>
    <path d="M375 28A47 47 0 1 0 375 122A47 47 0 0 0 398 116V120H422V75A47 47 0 0 0 375 28ZM375 52A23 23 0 1 1 375 98A23 23 0 0 1 375 52Z"/>
  </g>
</svg>`;

/** "Peak": a mountain monogram with a sun, for golden-ratio circles. */
const peak = (() => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const r0 = 70, r1 = r0 / phi, r2 = r1 / phi;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 200">
  <path fill="#0f3d3e" d="M10 190L95 50L135 115L160 80L210 190Z"/>
  <path fill="#e9a23b" d="${ring(150, 60, r1, r2)}"/>
  <circle fill="#0f3d3e" cx="${150 - r1 - r2 * 1.2}" cy="${60 - r1 + r2 * 0.6}" r="${r2 / phi}"/>
</svg>`;
})();

export type Sample = { id: string; name: string; svg: string; after?: string; note: string };

/** Well-known marks to try (see brands.ts for attribution). */
export const BRAND_SAMPLES: Sample[] = BRANDS.map((b) => ({ id: b.id, name: b.name, svg: brandSvg(b), note: `${b.name} logo, as an example` }));

export const SAMPLES: Sample[] = [
  { id: "myla", name: "Myla", svg: markSvg({ tile: false, ink: "#1c1b18" }), note: "Our own mark: a dot and a bowl" },
  { id: "nova", name: "nova", svg: nova, note: "A wordmark with type metrics" },
  { id: "peak", name: "Peak", svg: peak, note: "Golden-ratio circles" },
  {
    id: "myla-pair",
    name: "Myla, v1 → v2",
    svg: markSvg({ tile: false, ink: "#1c1b18", draft: true }),
    after: markSvg({ tile: false, ink: "#1c1b18" }),
    note: "Our redesign, before → after",
  },
];
