/**
 * Site-wide constants for metadata, icons, the manifest and structured data.
 * Set NEXT_PUBLIC_SITE_URL to the production origin (see .env.example).
 */

function resolveSiteUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.VERCEL_PROJECT_PRODUCTION_URL)?.trim();
  if (!raw) return "http://localhost:3000";
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withProtocol.replace(/\/+$/, "");
}

/** Origin without a trailing slash, for example "https://example.com". */
export const SITE_URL = resolveSiteUrl();

export const SITE_NAME = "Myla";

/** Home page title. Other pages use "<page> | Myla". */
export const SITE_TITLE = "Logo Construction Animation Maker | Myla";

/** Myla is short for this. */
export const SITE_TAGLINE = "Make Your Logo Animate";

export const SITE_DESCRIPTION =
  "Drop in an SVG logo and Myla animates how it was built, with the grid, guides, circles and a pen tracing every point. Free, in your browser. Export MP4, GIF, SVG or PNG.";

/** Short line for the share image and the manifest. */
export const SITE_PROMISE = "Turn an SVG logo into a construction animation.";

export const SITE_LOCALE = "en_US";

export const BRAND = {
  canvas: "#f3f1ec",
  panel: "#ffffff",
  line: "#e5e1d8",
  ink: "#1c1b18",
  ink2: "#4a463f",
  muted: "#7a746a",
  accent: "#e2552c",
} as const;

/** Absolute URL for a path on this site. */
export function absoluteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
