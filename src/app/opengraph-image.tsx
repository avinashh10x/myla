import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_PROMISE, SITE_TAGLINE } from "@/lib/site";
import { MARK_BG, MarkArt } from "./_brand/art";

export const alt = `${SITE_NAME}. ${SITE_TAGLINE}: ${SITE_PROMISE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const FORMATS = ["MP4", "GIF", "SVG", "PNG"];
const SOFT = "rgba(255,255,255,0.62)";
const LINE = "rgba(255,255,255,0.16)";

/** Construction guides behind the mark, echoing what the tool does. */
function Guides() {
  return (
    <svg width={460} height={460} viewBox="57 43 288 288" style={{ position: "absolute" }}>
      <circle cx="201" cy="131" r="39" fill="none" stroke="#e2552c" strokeWidth="1.2" strokeDasharray="4 4" />
      <circle cx="200" cy="200" r="118" fill="none" stroke={LINE} strokeWidth="1" />
      <path d="M57 174H345M57 282H345M105 43V331M297 43V331M201 43V331" stroke={LINE} strokeWidth="1" />
      <path d="M57 246H345" stroke="#e2552c" strokeWidth="1" strokeDasharray="3 5" />
    </svg>
  );
}

// No request data, no fetches and the bundled default font, so Next.js renders this once at build time.
// Next.js also uses this image for twitter:image because no twitter-image file exists.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 72px", background: MARK_BG, color: "#fff" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", height: 486, width: 620 }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <MarkArt size={56} />
            <div style={{ marginLeft: 14, fontSize: 36, letterSpacing: -0.8 }}>{SITE_NAME}</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 80, lineHeight: 1.04, letterSpacing: -3 }}>{SITE_TAGLINE}</div>
            <div style={{ marginTop: 24, fontSize: 28, lineHeight: 1.3, color: SOFT }}>{SITE_PROMISE}</div>
          </div>
          <div style={{ display: "flex", alignItems: "center" }}>
            {FORMATS.map((f) => (
              <div key={f} style={{ display: "flex", marginRight: 10, padding: "8px 16px", border: `2px solid ${LINE}`, borderRadius: 999, fontSize: 22, letterSpacing: 1, color: SOFT }}>
                {f}
              </div>
            ))}
            <div style={{ marginLeft: 10, fontSize: 22, color: SOFT }}>Free, in your browser</div>
          </div>
        </div>
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: 460, height: 460 }}>
          <Guides />
          <MarkArt size={460} />
        </div>
      </div>
    ),
    { ...size },
  );
}
