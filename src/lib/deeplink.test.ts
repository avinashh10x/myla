import { describe, expect, it } from "vitest";
import { MAX_INLINE_SVG, parseDeepLink, stripDeepLink } from "./deeplink";

describe("deep links", () => {
  it("returns null when no deep-link params are present", () => {
    expect(parseDeepLink("")).toBeNull();
    expect(parseDeepLink("?utm_source=x")).toBeNull();
  });

  it("opens built-in and brand samples", () => {
    expect(parseDeepLink("?sample=myla")?.sample?.id).toBe("myla");
    expect(parseDeepLink("?sample=Figma")?.sample?.id).toBe("figma");
    expect(parseDeepLink("?sample=nope")?.sample).toBeNull();
  });

  it("applies valid options and ignores unknown values", () => {
    const d = parseDeepLink("?sample=figma&style=golden&theme=ink&format=1%3A1&detail=dense");
    expect(d?.options).toEqual({ style: "golden", theme: "ink", aspect: "1:1", density: "dense" });
    const bad = parseDeepLink("?style=nope&theme=neon&format=3:2&detail=max");
    expect(bad?.options).toEqual({});
    expect(parseDeepLink("?format=9:16")?.options.aspect).toBe("9:16");
  });

  it("accepts short inline SVG only, and it wins over sample", () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10Z"/></svg>';
    const d = parseDeepLink(`?svg=${encodeURIComponent(svg)}&sample=figma`);
    expect(d?.svg).toBe(svg);
    expect(d?.sample).toBeNull();
    expect(parseDeepLink("?svg=https%3A%2F%2Fexample.com%2Flogo.svg")?.svg).toBeNull();
    const huge = `<svg>${"x".repeat(MAX_INLINE_SVG)}</svg>`;
    expect(parseDeepLink(`?svg=${encodeURIComponent(huge)}`)?.svg).toBeNull();
  });

  it("strips only deep-link params from the URL", () => {
    expect(stripDeepLink("http://h/?sample=figma&style=golden&ref=a#x")).toBe("/?ref=a#x");
    expect(stripDeepLink("http://h/?sample=figma")).toBe("/");
  });
});
