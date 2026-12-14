import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { BRAND, TAGLINE } from "@/lib/brand";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : `http://localhost:${process.env.PORT ?? 3000}`);

const title = `${BRAND}: ${TAGLINE}`;
const description =
  "Drop in an SVG logo and Myla animates how it was built, with guides, circles and a pen tracing every point. Export MP4, GIF, animated SVG or a PNG sequence.";
const shortDescription = "Drop in an SVG logo and watch how it was built. It's free and runs in your browser.";

// Images come from the opengraph-image / twitter-image / icon file conventions in this folder.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  applicationName: BRAND,
  keywords: ["logo construction", "logo animation", "SVG animation", "construction lines", "brand guidelines"],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: BRAND,
    title,
    description: shortDescription,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description: shortDescription,
  },
};

export const viewport: Viewport = {
  themeColor: "#f3f1ec",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Browser extensions often add attributes to <html> before React loads; ignore those differences here only.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
