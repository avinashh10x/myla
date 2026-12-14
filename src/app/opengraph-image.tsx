import { ImageResponse } from "next/og";
import { BRAND, SITE_NAME, SITE_PROMISE, SITE_TAGLINE } from "@/lib/site";
import { MarkArt, TileArt } from "./_brand/art";

export const alt = "Construct. Show how your logo is built: turn an SVG logo into a construction animation.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FORMATS = ["MP4", "GIF", "SVG", "PNG"];

// No request data, no fetches and the bundled default font, so Next.js renders this once at build time.
// Next.js also uses this image for twitter:image because no twitter-image file exists.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "stretch",
          justifyContent: "space-between",
          padding: 72,
          background: BRAND.canvas,
          color: BRAND.ink,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 624 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <TileArt size={60} />
            <div style={{ marginLeft: 18, fontSize: 38, letterSpacing: -0.8 }}>{SITE_NAME}</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 82, lineHeight: 1.04, letterSpacing: -3 }}>{SITE_TAGLINE}</div>
            <div style={{ marginTop: 26, fontSize: 28, lineHeight: 1.3, color: BRAND.ink2 }}>{SITE_PROMISE}</div>
          </div>

          <div style={{ display: "flex", alignItems: "center" }}>
            {FORMATS.map((format) => (
              <div
                key={format}
                style={{
                  display: "flex",
                  marginRight: 10,
                  padding: "8px 16px",
                  border: `2px solid ${BRAND.line}`,
                  borderRadius: 999,
                  background: BRAND.panel,
                  fontSize: 22,
                  letterSpacing: 1,
                  color: BRAND.ink2,
                }}
              >
                {format}
              </div>
            ))}
            <div style={{ marginLeft: 10, fontSize: 22, color: BRAND.muted }}>Free, in your browser</div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 392,
            height: 486,
            border: `2px solid ${BRAND.line}`,
            borderRadius: 28,
            background: BRAND.panel,
          }}
        >
          <MarkArt size={336} />
        </div>
      </div>
    ),
    { ...size },
  );
}
