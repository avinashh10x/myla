import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This address does not match a page on Construct.",
};

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md animate-rise rounded-card border border-line bg-panel p-7 shadow-card sm:p-8">
        <Logo />
        <p className="mt-8 font-mono text-xs tracking-[0.06em] text-muted uppercase">Error 404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.02em] text-ink">We can&apos;t find that page</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          The link may be old or mistyped. Construct has one page, and it is where you drop in your SVG logo.
        </p>
        <Link
          href="/"
          className="mt-7 inline-flex h-10 items-center rounded-lg bg-ink px-4 text-sm font-medium text-white transition-colors hover:bg-ink-2"
        >
          Go to Construct
        </Link>
      </div>
    </main>
  );
}
