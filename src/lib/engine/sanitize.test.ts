import { describe, expect, it } from "vitest";
import { SVG_NS, hasScriptUrl, isAllowedElement, isLocalReference, sanitizeAttribute, sanitizeCss } from "./sanitize";

describe("isAllowedElement", () => {
  it("keeps the shapes and structure a logo is made of", () => {
    for (const tag of ["svg", "g", "defs", "use", "symbol", "path", "rect", "circle", "linearGradient", "stop", "clipPath", "mask", "style", "text"])
      expect(isAllowedElement(tag, SVG_NS), tag).toBe(true);
  });

  it("removes anything that can run or load", () => {
    for (const tag of ["script", "foreignObject", "image", "iframe", "object", "embed", "audio", "video", "animate", "set", "animateTransform", "animateMotion", "feImage", "filter", "handler", "listener"])
      expect(isAllowedElement(tag, SVG_NS), tag).toBe(false);
  });

  it("removes elements from other namespaces", () => {
    expect(isAllowedElement("style", "http://www.w3.org/1999/xhtml")).toBe(false);
    expect(isAllowedElement("svg", null)).toBe(false);
    expect(isAllowedElement("img", "http://www.w3.org/1999/xhtml")).toBe(false);
  });
});

describe("isLocalReference", () => {
  it("accepts only a plain #id", () => {
    expect(isLocalReference("#a")).toBe(true);
    expect(isLocalReference("#paint0_linear_1_2")).toBe(true);
    expect(isLocalReference("")).toBe(false);
    expect(isLocalReference("#a b")).toBe(false);
    expect(isLocalReference("#a)url(http://example.com")).toBe(false);
    expect(isLocalReference("x.svg#a")).toBe(false);
  });
});

describe("sanitizeAttribute", () => {
  it("removes every event handler", () => {
    expect(sanitizeAttribute("onerror", "window.__x=1")).toBeNull();
    expect(sanitizeAttribute("onload", "alert(1)")).toBeNull();
    expect(sanitizeAttribute("ONCLICK", "x()")).toBeNull();
    expect(sanitizeAttribute("onbegin", "x()")).toBeNull();
  });

  it("keeps same-file references and removes every other href", () => {
    expect(sanitizeAttribute("href", "#mark")).toBe("#mark");
    expect(sanitizeAttribute("xlink:href", " #mark ")).toBe("#mark");
    expect(sanitizeAttribute("href", "http://example.com/a.png")).toBeNull();
    expect(sanitizeAttribute("xlink:href", "https://example.com/x.svg#mark")).toBeNull();
    expect(sanitizeAttribute("href", "//example.com/x.svg#mark")).toBeNull();
    expect(sanitizeAttribute("href", "other.svg#mark")).toBeNull();
    expect(sanitizeAttribute("href", "data:image/png;base64,AAAA")).toBeNull();
    expect(sanitizeAttribute("href", "javascript:alert(1)")).toBeNull();
    expect(sanitizeAttribute("href", "#")).toBeNull();
  });

  it("removes attributes that load or submit", () => {
    expect(sanitizeAttribute("src", "http://example.com/a.png")).toBeNull();
    expect(sanitizeAttribute("xml:base", "http://example.com/")).toBeNull();
    expect(sanitizeAttribute("formaction", "http://example.com/")).toBeNull();
  });

  it("removes javascript: wherever it hides", () => {
    expect(sanitizeAttribute("fill", "javascript:alert(1)")).toBeNull();
    expect(sanitizeAttribute("values", "java\tscript:alert(1)")).toBeNull();
    expect(sanitizeAttribute("to", " JaVa\nScRiPt:alert(1)")).toBeNull();
    expect(hasScriptUrl("java\u0000script:1")).toBe(true);
    expect(hasScriptUrl("M0 0h10")).toBe(false);
  });

  it("neutralises external url() in presentation attributes and keeps local ones", () => {
    expect(sanitizeAttribute("fill", "url(#grad)")).toBe("url(#grad)");
    expect(sanitizeAttribute("clip-path", "url(#clip0)")).toBe("url(#clip0)");
    expect(sanitizeAttribute("fill", "url(http://example.com/p.svg#g)")).toBe("none");
    expect(sanitizeAttribute("filter", "url('//example.com/f.svg#f')")).toBe("none");
    expect(sanitizeAttribute("mask", "url(other.svg#m)")).toBe("none");
  });

  it("cleans style attributes", () => {
    expect(sanitizeAttribute("style", "fill:#c00;stroke:url(#s)")).toBe("fill:#c00;stroke:url(#s)");
    expect(sanitizeAttribute("style", "fill:red;background:url(http://example.com/x)")).toBe("fill:red;background:none");
  });

  it("leaves ordinary attributes alone", () => {
    expect(sanitizeAttribute("d", "M60 100h80v20H60z")).toBe("M60 100h80v20H60z");
    expect(sanitizeAttribute("transform", "translate(10 20) rotate(45)")).toBe("translate(10 20) rotate(45)");
    expect(sanitizeAttribute("fill", "rgb(204, 0, 0)")).toBe("rgb(204, 0, 0)");
    expect(sanitizeAttribute("class", "a b")).toBe("a b");
    expect(sanitizeAttribute("viewBox", "0 0 200 200")).toBe("0 0 200 200");
    expect(sanitizeAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink")).toBe("http://www.w3.org/1999/xlink");
    expect(sanitizeAttribute("opacity", "0.5")).toBe("0.5");
  });
});

describe("sanitizeCss", () => {
  const external = /example\.com|@import|javascript/i;

  it("keeps ordinary rules untouched", () => {
    expect(sanitizeCss(".a{fill:#c00}")).toBe(".a{fill:#c00}");
    const css = ".cls-1{fill:#1a1a1a;stroke-width:2px}\n.st0,.st1{fill:rgb(0,0,0);opacity:.5}";
    expect(sanitizeCss(css)).toBe(css);
  });

  it("keeps local references", () => {
    expect(sanitizeCss(".a{fill:url(#g)}")).toBe(".a{fill:url(#g)}");
    expect(sanitizeCss('.a{clip-path:url("#c")}')).toBe(".a{clip-path:url(#c)}");
  });

  it("neutralises external url()", () => {
    for (const css of [
      ".a{fill:url(http://example.com/p.svg#g)}",
      '.a{background:url("https://example.com/x.png")}',
      ".a{background:url( '//example.com/x.png' )}",
      ".a{background:URL(http://example.com/x.png)}",
      ".a{background:url(http://example.com/x.png",
      "@font-face{font-family:x;src:url(http://example.com/f.woff)}",
      ".a{cursor:url(data:image/png;base64,example.com),auto}",
    ])
      expect(sanitizeCss(css), css).not.toMatch(/example\.com/);
    expect(sanitizeCss(".a{fill:url(http://example.com/p.svg#g)}")).toBe(".a{fill:none}");
  });

  it("removes @import in every spelling", () => {
    for (const css of [
      '@import "http://example.com/a.css";.a{fill:red}',
      "@import url(http://example.com/a.css);",
      "@IMPORT 'http://example.com/a.css' screen;",
      "@im@import x;port 'http://example.com/a.css';",
      "@im/**/port 'http://example.com/a.css';",
      "@\\69mport 'http://example.com/a.css';",
    ])
      expect(sanitizeCss(css), css).not.toMatch(/@import/i);
    expect(sanitizeCss('@import "http://example.com/a.css";.a{fill:red}')).toContain(".a{fill:red}");
  });

  it("is not fooled by comments or escapes", () => {
    for (const css of [
      ".a{background:u\\72l(http://example.com/x)}",
      ".a{background:\\75 rl(http://example.com/x)}",
      ".a{background:url(ht\\74p://example.com/x)}",
    ])
      expect(sanitizeCss(css), css).not.toMatch(/url\(\s*["']?(?!#)/i);
  });

  it("blocks the other ways CSS can fetch", () => {
    expect(sanitizeCss('.a{background:image-set("http://example.com/x.png" 1x)}')).not.toMatch(/image-set\(/);
    expect(sanitizeCss('.a{background:-webkit-image-set("http://example.com/x.png" 1x)}')).not.toMatch(/image-set\(/);
    expect(sanitizeCss('.a{background:image("http://example.com/x.png")}')).not.toMatch(/\bimage\(/);
    expect(sanitizeCss('@font-face{src:src("http://example.com/f.woff")}')).not.toMatch(/\bsrc\(/);
  });

  it("strips javascript:", () => {
    expect(sanitizeCss(".a{background:url(javascript:alert(1))}")).not.toMatch(external);
    expect(sanitizeCss(".a{x:java script:alert(1)}")).not.toMatch(/script:/i);
  });

  it("is stable when run twice", () => {
    for (const css of [".a{fill:url(#g)}", ".a{fill:url(http://example.com/p.svg#g)}", '@import "x";.b{fill:red}']) {
      const once = sanitizeCss(css);
      expect(sanitizeCss(once)).toBe(once);
    }
  });
});
