import { ImageResponse } from "next/og";
import { BRAND } from "@/lib/site";
import { TileArt } from "./_brand/art";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// No request data is read here, so Next.js renders this once at build time.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: BRAND.ink }}>
        <TileArt size={180} inset={3} radius={0} />
      </div>
    ),
    { ...size },
  );
}
