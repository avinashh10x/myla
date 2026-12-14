import { ImageResponse } from "next/og";
import { MARK } from "@/lib/brand";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS adds its own rounded mask, so the tile here is full-bleed.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#111110" }}>
        <svg width="180" height="180" viewBox="0 0 120 120">
          <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill="#fff" />
          <path d={MARK.m} fill="#fff" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
