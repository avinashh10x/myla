import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND, MARK, TAGLINE } from "@/lib/brand";

// Brand tokens (mirror src/app/globals.css).
const canvas = "#f3f1ec";
const ink = "#1c1b18";
const muted = "#7a746a";
const accent = "#e2552c";
const guide = "#cfc8ba";

export const alt = `${BRAND}: ${TAGLINE}. Turn your SVG logo into a construction animation and export it as MP4, GIF or animated SVG.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Geist in the two weights the site uses. Read at module scope so the image stays static.
const regular = await readFile(join(process.cwd(), "assets/Geist-Regular.ttf"));
const semibold = await readFile(join(process.cwd(), "assets/Geist-SemiBold.ttf"));

/* The right-hand card mirrors the hero demo: the mark mid-construction, drawn from MARK's grid. */
const CARD = { x: 660, y: 64, w: 470, h: 502 };
const S = 3.5; // mark units → px
const OX = CARD.w / 2 - 60 * S; // mark centre (60, 60) at card centre
const OY = CARD.h / 2 - 62 * S;
const X = (u: number) => OX + u * S;
const Y = (u: number) => OY + u * S;

function Drawing() {
  const { dot } = MARK;
  const g = { stroke: guide, strokeWidth: 1 };
  const dash = { fill: "none", stroke: accent, strokeWidth: 1.4, strokeDasharray: "6 6" };
  const bowl = { cx: 60, cy: 52, r: 47.5 };
  const handles = [
    [20, 55.5], [100, 55.5], [20, 99.5], [100, 99.5], [30.5, 55.5], [89.5, 55.5],
  ];
  const points = [
    [dot.cx, dot.cy], [bowl.cx, bowl.cy], [60, 84.5], [60, 99.5],
  ];
  return (
    <svg width={CARD.w} height={CARD.h} viewBox={`0 0 ${CARD.w} ${CARD.h}`}>
      <defs>
        <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="0.9" fill="#ddd7cc" />
        </pattern>
      </defs>
      <rect width={CARD.w} height={CARD.h} fill="url(#dots)" />

      {/* guides: dot top, dot centre, stem tops, bowl, baseline, centre, stems */}
      {[dot.cy - dot.r, dot.cy, 55.5, 84.5, 99.5].map((u) => (
        <line key={u} x1="0" y1={Y(u)} x2={CARD.w} y2={Y(u)} {...g} />
      ))}
      {[20, 31, 60, 89, 100].map((u) => (
        <line key={u} x1={X(u)} y1="0" x2={X(u)} y2={CARD.h} {...g} strokeDasharray={u === 60 ? "0" : "3 5"} />
      ))}

      {/* the finished mark */}
      <circle cx={X(dot.cx)} cy={Y(dot.cy)} r={dot.r * S} fill={ink} />
      <path d={MARK.m} fill={ink} transform={`translate(${OX} ${OY}) scale(${S})`} />

      {/* construction circles, over the shape */}
      <circle cx={X(dot.cx)} cy={Y(dot.cy)} r={(dot.r + 9) * S} {...dash} />
      <circle cx={X(bowl.cx)} cy={Y(bowl.cy)} r={bowl.r * S} {...dash} stroke={muted} strokeOpacity="0.7" />

      {/* stem width measure */}
      <line x1={X(20)} y1={Y(108)} x2={X(31)} y2={Y(108)} stroke={accent} strokeWidth="1.4" />
      <line x1={X(20)} y1={Y(106)} x2={X(20)} y2={Y(110)} stroke={accent} strokeWidth="1.4" />
      <line x1={X(31)} y1={Y(106)} x2={X(31)} y2={Y(110)} stroke={accent} strokeWidth="1.4" />

      {handles.map(([x, y], i) => (
        <rect key={i} x={X(x) - 5} y={Y(y) - 5} width="10" height="10" fill="#fff" stroke={ink} strokeWidth="1.3" />
      ))}
      {points.map(([x, y], i) => (
        <circle key={i} cx={X(x)} cy={Y(y)} r="5" fill={accent} stroke="#f7f5f0" strokeWidth="2" />
      ))}
    </svg>
  );
}

function Mark({ px }: { px: number }) {
  return (
    <svg width={px} height={px} viewBox="0 0 120 120">
      <rect width="120" height="120" rx={MARK.radius} fill={ink} />
      <circle cx={MARK.dot.cx} cy={MARK.dot.cy} r={MARK.dot.r} fill="#fff" />
      <path d={MARK.m} fill="#fff" />
    </svg>
  );
}

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: canvas, color: ink, fontFamily: "Geist" }}>
        {/* copy, as in the hero */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 600, height: "100%", padding: "64px 0 66px 72px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mark px={40} />
            <div style={{ fontSize: 30, fontWeight: 600, letterSpacing: "-0.02em" }}>{BRAND}</div>
          </div>

          {/* the name, spelled out: Make Your Logo Animate */}
          <div style={{ display: "flex", flexDirection: "column", fontSize: 76, fontWeight: 600, lineHeight: 1.02, letterSpacing: "-0.04em" }}>
            {[TAGLINE.split(" ").slice(0, 2), TAGLINE.split(" ").slice(2)].map((line, i) => (
              <div key={i} style={{ display: "flex", gap: "0.24em" }}>
                {line.map((w) => (
                  <div key={w} style={{ display: "flex" }}>
                    <span style={{ color: ink }}>{w[0]}</span>
                    <span style={{ color: "#a59e92" }}>{w.slice(1)}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* the demo card */}
        <div
          style={{
            position: "absolute",
            left: CARD.x,
            top: CARD.y,
            width: CARD.w,
            height: CARD.h,
            display: "flex",
            overflow: "hidden",
            borderRadius: 30,
            background: "#f7f5f0",
            border: "1px solid rgba(28,27,24,0.08)",
            boxShadow: "0 1px 2px rgba(28,27,24,0.05), 0 30px 60px -30px rgba(28,27,24,0.35)",
          }}
        >
          <Drawing />
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Geist", data: regular, weight: 400, style: "normal" },
        { name: "Geist", data: semibold, weight: 600, style: "normal" },
      ],
    },
  );
}
