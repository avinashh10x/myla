import type { NextConfig } from "next";

/**
 * Security headers for every response.
 *
 * The Content-Security-Policy is deliberately narrow. It has no script-src, connect-src, img-src
 * or default-src, because the page is prerendered (so there is no per-request nonce for the inline
 * scripts Next.js emits) and the app needs blob: downloads, WebCodecs, canvas, the Puter script
 * from js.puter.com and calls to OpenRouter and Gemini. The four directives below do not touch
 * any of those: they block plugins, <base> hijacking, framing by other sites and form posts to
 * other origins.
 *
 * Cross-Origin-Opener-Policy is left out on purpose: the OpenRouter and Puter sign-in popups
 * need window.opener to hand the result back.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Older browsers read X-Frame-Options, current ones read frame-ancestors in the CSP.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  {
    key: "Content-Security-Policy",
    value: "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
  },
  // The app uses none of these. Clipboard access is not listed, so copy and paste keep working.
  {
    key: "Permissions-Policy",
    value:
      "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
