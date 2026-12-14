/**
 * Deep links: URL search params that preset the studio, so a person (or an AI assistant) can hand
 * someone a link like `/?sample=figma&style=golden&theme=ink`. Pure parsing and validation only;
 * nothing here fetches anything. Unknown or invalid values are ignored silently.
 */

import { STYLES, THEMES, type Aspect, type Density, type Options, type StyleId, type ThemeId } from "./engine/options";
import { BRAND_SAMPLES, SAMPLES, type Sample } from "./samples";

/** Longest inline `svg` param accepted (decoded characters). Bigger logos should be dropped in. */
export const MAX_INLINE_SVG = 8000;

export const DEEPLINK_PARAMS = ["sample", "svg", "style", "theme", "format", "detail"] as const;

const ASPECT_IDS: Aspect[] = ["16:9", "1:1", "4:5", "9:16", "logo"];
const DENSITY_IDS: Density[] = ["minimal", "balanced", "dense"];

export type DeepLink = {
  /** A built-in sample to open (ignored when `svg` is also given). */
  sample: Sample | null;
  /** Inline SVG markup to open. */
  svg: string | null;
  /** Option overrides, already validated. */
  options: Partial<Pick<Options, "style" | "theme" | "aspect" | "density">>;
};

const pick = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
  value != null && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;

export function findSample(id: string | null): Sample | null {
  if (!id) return null;
  const key = id.trim().toLowerCase();
  return [...SAMPLES, ...BRAND_SAMPLES].find((s) => s.id === key) ?? null;
}

/** Accepts only short markup that is actually an `<svg>` element; never a URL. */
export function inlineSvg(value: string | null): string | null {
  if (!value) return null;
  const s = value.trim();
  if (s.length === 0 || s.length > MAX_INLINE_SVG) return null;
  return /^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s) ? s : null;
}

export function parseDeepLink(search: string | URLSearchParams): DeepLink | null {
  const q = typeof search === "string" ? new URLSearchParams(search) : search;
  if (!DEEPLINK_PARAMS.some((k) => q.has(k))) return null;

  const options: DeepLink["options"] = {};
  const style = pick<StyleId>(q.get("style"), STYLES.map((s) => s.id));
  const theme = pick<ThemeId>(q.get("theme"), Object.keys(THEMES) as ThemeId[]);
  // ":" may arrive raw or as %3A; URLSearchParams decodes either.
  const aspect = pick(q.get("format"), ASPECT_IDS);
  const density = pick(q.get("detail"), DENSITY_IDS);
  if (style) options.style = style;
  if (theme) options.theme = theme;
  if (aspect) options.aspect = aspect;
  if (density) options.density = density;

  const svg = inlineSvg(q.get("svg"));
  return { svg, sample: svg ? null : findSample(q.get("sample")), options };
}

/** The URL with deep-link params removed (other params and the hash are kept). */
export function stripDeepLink(href: string): string {
  const url = new URL(href);
  for (const k of DEEPLINK_PARAMS) url.searchParams.delete(k);
  return url.pathname + url.search + url.hash;
}
