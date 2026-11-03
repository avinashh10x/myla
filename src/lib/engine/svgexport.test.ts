import { it, expect } from "vitest";
import { prepare, buildScene } from "./index";
import { DEFAULT_OPTIONS, STYLES } from "./options";
import { exportAnimatedSvg } from "./export";
import { logoFromPaths, circleD, circleHoleD } from "./testkit";

it("writes a well-formed animated SVG for every single-logo style", () => {
  const p = prepare(logoFromPaths([circleD(60, 60, 60) + circleHoleD(60, 60, 28), "M150 0H190L150 120H110Z"]), null, "artboard");
  for (const s of STYLES.filter((x) => x.inputs !== "pair")) {
    const svg = exportAnimatedSvg(buildScene(p, { ...DEFAULT_OPTIONS, style: s.id }));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(svg.length).toBeLessThan(400_000);
  }
});
