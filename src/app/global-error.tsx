"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { Logo } from "@/components/Logo";
// This file replaces the root layout when it is shown, so it loads the styles itself.
// The Geist fonts are not loaded here; the theme falls back to the system sans-serif.
import "./globals.css";

export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-dvh">
        <title>Something went wrong | Construct</title>
        <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12">
          <div role="alert" className="w-full max-w-md rounded-card border border-line bg-panel p-7 shadow-card sm:p-8">
            <Logo />
            <h1 className="mt-8 text-2xl font-semibold tracking-[-0.02em] text-ink">Construct failed to load</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
              The app hit an error before it could show the page. Your logo never left this browser. Try again, or
              reload to start from a clean page.
            </p>
            <div className="mt-7 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => retry()}
                className="inline-flex h-10 cursor-pointer items-center rounded-lg bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-ink-2"
              >
                Try again
              </button>
              {/* A plain link on purpose: a full page load also clears whatever state caused the error. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a
                href="/"
                className="inline-flex h-10 items-center rounded-lg border border-line bg-panel px-4 text-sm font-medium text-ink transition-colors hover:bg-sunken"
              >
                Reload Construct
              </a>
            </div>
            {digest && <p className="mt-6 font-mono text-xs text-muted">Error reference: {digest}</p>}
          </div>
        </main>
      </body>
    </html>
  );
}
