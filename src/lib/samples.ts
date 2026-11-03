/** Original sample logos, so the app can be explored without a file. */

const ring = (cx: number, cy: number, r: number, hole: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z M${cx - hole} ${cy}a${hole} ${hole} 0 1 1 ${2 * hole} 0a${hole} ${hole} 0 1 1 ${-2 * hole} 0Z`;

/** "Orbit": a ring crossed by a slanted blade, with a small moon. */
const orbit = (bladeW: number, hole: number, moonR: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 200">
  <path fill="#1d1b26" d="${ring(100, 100, 80, hole)}"/>
  <path fill="#1d1b26" d="M150 20H${150 + bladeW}L${110 + bladeW} 180H110Z"/>
  <circle fill="#e2552c" cx="205" cy="45" r="${moonR}"/>
</svg>`;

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

export const SAMPLES: Sample[] = [
  { id: "orbit", name: "Orbit", svg: orbit(36, 48, 14), note: "Circles and a slanted cut" },
  { id: "nova", name: "nova", svg: nova, note: "A wordmark with type metrics" },
  { id: "peak", name: "Peak", svg: peak, note: "Golden-ratio circles" },
  { id: "orbit-pair", name: "Orbit, v1 → v2", svg: orbit(30, 54, 11), after: orbit(36, 48, 14), note: "Two versions to compare" },
];
