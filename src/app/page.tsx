import { Studio } from "@/components/studio/Studio";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, absoluteUrl } from "@/lib/site";

// Structured data for the site and the tool. The FAQ adds its own FAQPage block next to its content.
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: absoluteUrl("/"),
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      inLanguage: "en",
    },
    {
      "@type": "WebApplication",
      "@id": `${SITE_URL}/#app`,
      url: absoluteUrl("/"),
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript and a current desktop or mobile browser.",
      isAccessibleForFree: true,
      inLanguage: "en",
      image: absoluteUrl("/opengraph-image"),
      isPartOf: { "@id": `${SITE_URL}/#website` },
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      featureList: [
        "Logo construction animation from an SVG file",
        "Grid, guides, circles and type metrics",
        "A pen that draws each anchor point",
        "Export as MP4, WebM, GIF, animated SVG or PNG",
        "Transparent WebM video and PNG sequences for video editors",
        "Separate logo and construction layers",
        "Editor markers as a Resolve EDL, CSV, YouTube chapters or JSON",
        "Ten animation styles, including before and after morphs",
        "Runs in the browser, so the logo is never uploaded",
      ],
    },
  ],
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        // Escaping "<" keeps the JSON from closing the script tag early.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Studio />
    </>
  );
}
