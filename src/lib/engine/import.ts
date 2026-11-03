import type { Logo, Matrix, Shape, Subpath } from "./types";
import {
  IDENTITY,
  ellipseSubpath,
  flattenSubpath,
  matrixScale,
  multiply,
  parsePathData,
  parseTransform,
  polySubpath,
  rectSubpath,
  subpathBounds,
  transformSubpath,
  unionBounds,
} from "./path";

const DRAWABLE = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const SKIP = new Set([
  "defs", "clipPath", "mask", "symbol", "pattern", "marker", "linearGradient",
  "radialGradient", "filter", "metadata", "title", "desc", "style", "script", "foreignObject",
]);

export class ImportError extends Error {}

const num = (el: Element, name: string, fallback = 0) => {
  const v = parseFloat(el.getAttribute(name) ?? "");
  return Number.isFinite(v) ? v : fallback;
};

function geometryOf(el: Element): Subpath[] {
  switch (el.localName) {
    case "path":
      return parsePathData(el.getAttribute("d") || "");
    case "rect": {
      const w = num(el, "width"),
        h = num(el, "height");
      if (w <= 0 || h <= 0) return [];
      return [rectSubpath(num(el, "x"), num(el, "y"), w, h, num(el, "rx"), num(el, "ry"))];
    }
    case "circle": {
      const r = num(el, "r");
      return r > 0 ? [ellipseSubpath(num(el, "cx"), num(el, "cy"), r, r)] : [];
    }
    case "ellipse": {
      const rx = num(el, "rx"),
        ry = num(el, "ry");
      return rx > 0 && ry > 0 ? [ellipseSubpath(num(el, "cx"), num(el, "cy"), rx, ry)] : [];
    }
    case "line":
      return [
        polySubpath(
          [
            { x: num(el, "x1"), y: num(el, "y1") },
            { x: num(el, "x2"), y: num(el, "y2") },
          ],
          false,
        ),
      ];
    case "polyline":
    case "polygon": {
      const v = (el.getAttribute("points") || "").match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi);
      if (!v || v.length < 4) return [];
      const pts = [];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push({ x: +v[i], y: +v[i + 1] });
      return [polySubpath(pts, el.localName === "polygon")];
    }
  }
  return [];
}

/** Resolves a computed paint to a CSS colour, following gradients to their first stop. */
function resolvePaint(paint: string, root: Element): string | null {
  if (!paint || paint === "none" || paint === "transparent") return null;
  const url = paint.match(/url\(["']?#([^"')]+)["']?\)/);
  if (url) {
    const grad = root.querySelector(`[id="${CSS.escape(url[1])}"]`);
    const stop = grad?.querySelector("stop");
    if (stop) {
      const c = getComputedStyle(stop).stopColor || stop.getAttribute("stop-color");
      return c || "#000";
    }
    return "#000";
  }
  if (isTransparent(paint)) return null;
  return paint;
}

/**
 * True only when a colour's alpha is zero: rgba(r, g, b, 0) or rgb(r g b / 0).
 * Plain black, rgb(0, 0, 0), is the default fill and must count as visible.
 */
export function isTransparent(color: string): boolean {
  const c = color.replace(/\s+/g, "");
  const legacy = c.match(/^rgba\([^,]+,[^,]+,[^,]+,([\d.]+%?)\)$/i);
  const modern = c.match(/^rgba?\([^/]+\/([\d.]+%?)\)$/i);
  const alpha = legacy?.[1] ?? modern?.[1];
  if (alpha === undefined) return false;
  return parseFloat(alpha) === 0;
}

function isHidden(el: Element, root: Element): boolean {
  for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) {
    if (SKIP.has(n.localName)) return true;
    const cs = getComputedStyle(n);
    if (cs.display === "none") return true;
  }
  return getComputedStyle(el).visibility === "hidden";
}

function opacityChain(el: Element, root: Element) {
  let o = 1;
  for (let n: Element | null = el; n && n !== root.parentElement; n = n.parentElement) {
    const v = parseFloat(getComputedStyle(n).opacity);
    if (Number.isFinite(v)) o *= v;
  }
  return o;
}

/** Transform from element space to the root <svg> user space. */
function ctmOf(el: Element, root: Element): Matrix {
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) chain.unshift(n);
  let m: Matrix = IDENTITY;
  for (const n of chain) {
    if (n.localName === "use") {
      m = multiply(m, parseTransform(n.getAttribute("transform")));
      m = multiply(m, [1, 0, 0, 1, num(n, "x"), num(n, "y")]);
      continue;
    }
    m = multiply(m, parseTransform(n.getAttribute("transform")));
  }
  return m;
}

/** Inline <use> references so their geometry is analysed like any other shape. */
function expandUses(root: Element) {
  for (let pass = 0; pass < 4; pass++) {
    const uses = Array.from(root.querySelectorAll("use"));
    if (!uses.length) return;
    for (const use of uses) {
      const href = use.getAttribute("href") || use.getAttribute("xlink:href") || "";
      const target = href.startsWith("#") ? root.querySelector(`[id="${CSS.escape(href.slice(1))}"]`) : null;
      if (!target || target.contains(use)) {
        use.remove();
        continue;
      }
      const g = root.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      for (const a of Array.from(use.attributes)) {
        if (!["href", "xlink:href", "x", "y", "width", "height", "transform"].includes(a.name))
          g.setAttribute(a.name, a.value);
      }
      const t = use.getAttribute("transform") || "";
      g.setAttribute("transform", `${t} translate(${num(use, "x")} ${num(use, "y")})`);
      const clone = target.cloneNode(true) as Element;
      clone.removeAttribute("id");
      if (clone.localName === "symbol") {
        while (clone.firstChild) g.appendChild(clone.firstChild);
      } else g.appendChild(clone);
      use.replaceWith(g);
    }
  }
}

export function importSvg(source: string, name = "Your logo"): Logo {
  const warnings: string[] = [];
  let doc = new DOMParser().parseFromString(source, "image/svg+xml");
  let svg: Element | null = doc.documentElement;
  if (doc.querySelector("parsererror") || svg?.localName !== "svg") {
    doc = new DOMParser().parseFromString(source, "text/html");
    svg = doc.querySelector("svg");
  }
  if (!svg) throw new ImportError("That file isn't an SVG we can read.");

  // Mount off-screen so CSS (class styles, inherited fills) resolves.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:fixed;left:-99999px;top:0;width:1000px;height:1000px;opacity:0;pointer-events:none;overflow:hidden;contain:strict";
  const root = document.importNode(svg, true) as SVGSVGElement;
  root.querySelectorAll("script").forEach((s) => s.remove());
  host.appendChild(root);
  document.body.appendChild(host);

  try {
    expandUses(root);
    const texts = root.querySelectorAll("text").length;
    const images = root.querySelectorAll("image").length;
    if (texts)
      warnings.push(
        `${texts} live text element${texts > 1 ? "s were" : " was"} skipped. Convert text to outlines in your design tool (Figma: Flatten, Illustrator: Create Outlines) to include it.`,
      );
    if (images) warnings.push(`${images} embedded image${images > 1 ? "s" : ""} skipped — only vector shapes are animated.`);

    const shapes: Shape[] = [];
    for (const el of Array.from(root.querySelectorAll("*"))) {
      if (!DRAWABLE.has(el.localName) || isHidden(el, root)) continue;
      const cs = getComputedStyle(el);
      const alpha = opacityChain(el, root);
      const fillOpacity = (parseFloat(cs.fillOpacity) || (cs.fillOpacity === "0" ? 0 : 1)) * alpha;
      const strokeOpacity = (parseFloat(cs.strokeOpacity) || (cs.strokeOpacity === "0" ? 0 : 1)) * alpha;
      const fill = resolvePaint(cs.fill, root);
      const stroke = resolvePaint(cs.stroke, root);
      const m = ctmOf(el, root);
      const sw = (parseFloat(cs.strokeWidth) || 0) * matrixScale(m);
      const isFill = !!fill && fillOpacity > 0.02 && el.localName !== "line";
      const isStroke = !!stroke && strokeOpacity > 0.02 && sw > 0;
      if (!isFill && !isStroke) continue;

      let subs: Subpath[];
      try {
        subs = geometryOf(el).map((s) => transformSubpath(s, m));
      } catch {
        warnings.push("Skipped a path with unreadable data.");
        continue;
      }
      if (isFill) subs = subs.map((s) => ({ ...s, closed: true }));
      subs = subs.filter((s) => s.segs.length && flattenSubpath(s, 1).length > (s.closed ? 2 : 1));
      if (!subs.length) continue;
      const bounds = subs.reduce((b, s) => unionBounds(b, subpathBounds(s)), null as ReturnType<typeof unionBounds>)!;
      shapes.push({
        kind: isFill ? "fill" : "stroke",
        color: isFill ? fill! : stroke!,
        opacity: isFill ? fillOpacity : strokeOpacity,
        strokeWidth: isStroke ? sw : 0,
        fillRule: cs.fillRule === "evenodd" ? "evenodd" : "nonzero",
        subpaths: subs,
        bounds,
      });
    }

    // Drop full-artboard background rectangles: a single shape covering everything else.
    if (shapes.length > 1) {
      const all = shapes.reduce((b, s) => unionBounds(b, s.bounds), null as ReturnType<typeof unionBounds>)!;
      const first = shapes[0];
      const rest = shapes.slice(1).reduce((b, s) => unionBounds(b, s.bounds), null as ReturnType<typeof unionBounds>)!;
      const covers =
        first.kind === "fill" &&
        first.subpaths.length === 1 &&
        first.subpaths[0].segs.length <= 8 &&
        Math.abs(first.bounds.w - all.w) < 1e-6 &&
        Math.abs(first.bounds.h - all.h) < 1e-6 &&
        rest.w * rest.h < 0.9 * all.w * all.h;
      if (covers) {
        shapes.shift();
        warnings.push("Removed a background rectangle behind the logo.");
      }
    }

    if (!shapes.length) {
      // Say why, so the fix is obvious.
      if (images && !root.querySelector("path,rect,circle,ellipse,polygon,polyline,line"))
        throw new ImportError("This SVG only wraps a bitmap image (PNG/JPG) — there are no vector paths to animate. Export the logo as real vectors from your design tool.");
      if (texts) throw new ImportError("This SVG only contains live text. Convert the text to outlines (Figma: Flatten, Illustrator: Create Outlines) and try again.");
      throw new ImportError("We couldn't find any visible vector shapes in that SVG — every shape is hidden, transparent or has no size.");
    }
    const bounds = shapes.reduce((b, s) => unionBounds(b, s.bounds), null as ReturnType<typeof unionBounds>)!;
    if (bounds.w < 1e-6 && bounds.h < 1e-6) throw new ImportError("The shapes in that SVG have no size.");
    return { name, shapes, bounds, warnings };
  } finally {
    host.remove();
  }
}
