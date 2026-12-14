import type { Bounds, Logo, Matrix, Pt, Shape, Subpath } from "./types";
import {
  IDENTITY,
  ellipseSubpath,
  flattenSubpath,
  matrixScale,
  multiply,
  parsePathData,
  parseTransform,
  polySubpath,
  polygonArea,
  rectSubpath,
  subpathBounds,
  transformSubpath,
  unionBounds,
} from "./path";
import { SVG_NS, sanitizeSvgTree } from "./sanitize";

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

const byId = (root: Element, id: string) => root.querySelector(`[id="${CSS.escape(id)}"]`);

/** Pulls the id out of a `url(#id)` value. Some browsers report it as an absolute URL ending in #id. */
function urlRefId(value: string): string | null {
  return value.match(/url\(\s*["']?[^"')#]*#([^"')\s]+)/)?.[1] ?? null;
}

type Paint = { color: string; /** True when a gradient or pattern was reduced to one colour. */ flattened: boolean };

/** Resolves a computed paint to a CSS colour. Gradients become their first stop colour. */
function resolvePaint(paint: string, root: Element): Paint | null {
  if (!paint || paint === "none" || paint === "transparent") return null;
  const id = urlRefId(paint);
  if (id) {
    // A gradient can borrow its stops from another one through href, so follow that chain.
    let server = byId(root, id);
    const found = !!server;
    let stop: Element | null = null;
    for (let hop = 0; server && !stop && hop < 5; hop++) {
      stop = server.querySelector("stop");
      if (stop) break;
      const href = server.getAttribute("href") || server.getAttribute("xlink:href") || "";
      server = href.startsWith("#") ? byId(root, href.slice(1)) : null;
    }
    const color = stop ? getComputedStyle(stop).stopColor || stop.getAttribute("stop-color") || "#000" : "#000";
    return { color, flattened: found };
  }
  if (/^url\(/.test(paint)) return { color: "#000", flattened: false };
  if (isTransparent(paint)) return null;
  return { color: paint, flattened: false };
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

/**
 * Reads an SVG length in user units. Percentages need `ref`, the size they are a share of.
 * Returns null when the value is missing or cannot be resolved (em, a percentage with no ref).
 */
export function parseLength(value: string | null | undefined, ref: number | null = null): number | null {
  const m = (value ?? "").trim().match(/^([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)\s*([a-z%]*)$/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch (m[2].toLowerCase()) {
    case "":
    case "px":
      return n;
    case "%":
      return ref === null ? null : (n / 100) * ref;
    case "pt":
      return (n * 4) / 3;
    case "pc":
      return n * 16;
    case "in":
      return n * 96;
    case "cm":
      return (n * 96) / 2.54;
    case "mm":
      return (n * 96) / 25.4;
  }
  return null;
}

export function parseViewBox(value: string | null | undefined): Bounds | null {
  const v = (value ?? "").match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi)?.map(Number);
  if (!v || v.length !== 4 || !(v[2] > 0) || !(v[3] > 0)) return null;
  return { x: v[0], y: v[1], w: v[2], h: v[3] };
}

/**
 * The box the root <svg> draws into, in the same coordinates as the imported shapes:
 * its viewBox, or 0,0 to width,height when there is no viewBox. Null when the file gives neither.
 */
export function artboardOf(viewBox: string | null, width: string | null, height: string | null): Bounds | null {
  const vb = parseViewBox(viewBox);
  if (vb) return vb;
  const w = parseLength(width),
    h = parseLength(height);
  return w && h && w > 0 && h > 0 ? { x: 0, y: 0, w, h } : null;
}

/**
 * The transform a nested <svg> applies to its content: move to x,y, then fit its viewBox into
 * its width and height the way preserveAspectRatio asks. Without a viewBox, or when the size is
 * unknown, it only moves.
 */
export function viewportMatrix(
  x: number,
  y: number,
  width: number | null,
  height: number | null,
  viewBox: Bounds | null,
  preserveAspectRatio: string | null = null,
): Matrix {
  if (!viewBox) return [1, 0, 0, 1, x, y];
  if (!width || !height || width <= 0 || height <= 0) return [1, 0, 0, 1, x - viewBox.x, y - viewBox.y];
  const par = (preserveAspectRatio ?? "").trim() || "xMidYMid meet";
  let sx = width / viewBox.w,
    sy = height / viewBox.h;
  let tx = x,
    ty = y;
  if (!/^none\b/.test(par)) {
    const s = /\bslice\b/.test(par) ? Math.max(sx, sy) : Math.min(sx, sy);
    const freeX = width - viewBox.w * s,
      freeY = height - viewBox.h * s;
    tx += /xMin/.test(par) ? 0 : /xMax/.test(par) ? freeX : freeX / 2;
    ty += /YMin/.test(par) ? 0 : /YMax/.test(par) ? freeY : freeY / 2;
    sx = sy = s;
  }
  return [sx, 0, 0, sy, tx - viewBox.x * sx, ty - viewBox.y * sy];
}

/** Size of the viewport a nested <svg> sits in, used to resolve its percentage width and height. */
function parentViewportSize(el: Element): { w: number | null; h: number | null } {
  for (let n = el.parentElement; n; n = n.parentElement) {
    if (n.localName !== "svg") continue;
    const box = artboardOf(n.getAttribute("viewBox"), n.getAttribute("width"), n.getAttribute("height"));
    return { w: box?.w ?? null, h: box?.h ?? null };
  }
  return { w: null, h: null };
}

/** Transform from element space to the root <svg> user space. */
function ctmOf(el: Element, root: Element): Matrix {
  const chain: Element[] = [];
  for (let n: Element | null = el; n && n !== root; n = n.parentElement) chain.unshift(n);
  let m: Matrix = IDENTITY;
  for (const n of chain) {
    m = multiply(m, parseTransform(n.getAttribute("transform")));
    if (n.localName === "use") {
      m = multiply(m, [1, 0, 0, 1, num(n, "x"), num(n, "y")]);
    } else if (n.localName === "svg") {
      // A nested <svg> places and scales its content with x, y, width, height and viewBox.
      const parent = parentViewportSize(n);
      m = multiply(
        m,
        viewportMatrix(
          num(n, "x"),
          num(n, "y"),
          parseLength(n.getAttribute("width") ?? "100%", parent.w),
          parseLength(n.getAttribute("height") ?? "100%", parent.h),
          parseViewBox(n.getAttribute("viewBox")),
          n.getAttribute("preserveAspectRatio"),
        ),
      );
    }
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
      const target = href.startsWith("#") ? byId(root, href.slice(1)) : null;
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

/**
 * True when a subpath is a plain rectangle: four straight sides, square corners, not rotated.
 * Rounded rectangles, circles and tilted squares all return false.
 */
export function isAxisAlignedRect(sub: Subpath): boolean {
  if (sub.segs.length < 3 || sub.segs.some((g) => g.type !== "L")) return false;
  const b = subpathBounds(sub);
  const eps = Math.max(b.w, b.h) * 1e-4;
  if (b.w <= eps || b.h <= eps) return false;
  const near = (p: Pt, q: Pt) => Math.abs(p.x - q.x) <= eps && Math.abs(p.y - q.y) <= eps;

  // Corner list: drop repeated points, then points that sit in the middle of a straight side.
  let pts: Pt[] = [];
  for (const p of [sub.segs[0].p0, ...sub.segs.map((g) => g.p3)]) if (!pts.length || !near(pts[pts.length - 1], p)) pts.push(p);
  if (pts.length > 1 && near(pts[0], pts[pts.length - 1])) pts.pop();
  pts = pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length],
      c = pts[(i + 1) % pts.length];
    const cross = (p.x - a.x) * (c.y - p.y) - (p.y - a.y) * (c.x - p.x);
    return Math.abs(cross) > eps * Math.max(b.w, b.h);
  });
  if (pts.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const p = pts[i],
      q = pts[(i + 1) % 4];
    if (Math.abs(p.x - q.x) > eps && Math.abs(p.y - q.y) > eps) return false;
  }
  return Math.abs(Math.abs(polygonArea(pts)) - b.w * b.h) <= 0.001 * b.w * b.h;
}

/**
 * Decides whether the first shape is an artboard background that should be dropped.
 *
 * Design tools export a frame's background as a plain rectangle the size of the viewBox,
 * placed first. That is the only thing removed here. All of these must hold:
 * - there is at least one other shape
 * - the shape is a fill made of one plain rectangle (see isAxisAlignedRect)
 * - the file states its artboard (viewBox, or width and height), and the rectangle covers it:
 *   every edge is on the artboard edge or beyond it, within 1% of the artboard's longer side
 *
 * A circle or rounded square behind a mark is part of the logo and stays. So does a square
 * that is smaller than the artboard. With no artboard to compare against, nothing is removed.
 */
export function isArtboardBackground(first: Shape, others: number, artboard: Bounds | null): boolean {
  if (others < 1 || !artboard || first.kind !== "fill" || first.subpaths.length !== 1) return false;
  if (!isAxisAlignedRect(first.subpaths[0])) return false;
  const b = first.bounds;
  const tol = 0.01 * Math.max(artboard.w, artboard.h);
  return (
    b.x <= artboard.x + tol &&
    b.y <= artboard.y + tol &&
    b.x + b.w >= artboard.x + artboard.w - tol &&
    b.y + b.h >= artboard.y + artboard.h - tol
  );
}

export type Losses = {
  /** Shapes painted with a gradient or pattern, now one flat colour. */
  gradients: number;
  /** Clip paths that would have trimmed an imported shape. */
  clips: number;
  /** Masks applied to an imported shape. */
  masks: number;
  /** Shapes that had both a fill and an outline. Only the fill is imported. */
  outlines: number;
  /** Paths whose data could not be read. */
  unreadable: number;
};

/** One plain sentence per kind of thing the import could not carry over. */
export function lossWarnings(l: Losses): string[] {
  const out: string[] = [];
  const many = (n: number) => n > 1;
  if (l.gradients)
    out.push(
      many(l.gradients)
        ? `${l.gradients} shapes use a gradient or pattern. Each one is shown in a single flat colour.`
        : "1 shape uses a gradient or pattern. It is shown in a single flat colour.",
    );
  if (l.clips)
    out.push(
      many(l.clips)
        ? `${l.clips} clip paths were ignored. The shapes they trim are shown in full.`
        : "1 clip path was ignored. The shapes it trims are shown in full.",
    );
  if (l.masks)
    out.push(
      many(l.masks)
        ? `${l.masks} masks were ignored. The shapes they hide or fade are shown in full.`
        : "1 mask was ignored. The shapes it hides or fades are shown in full.",
    );
  if (l.outlines)
    out.push(
      `${many(l.outlines) ? `${l.outlines} shapes have` : "1 shape has"} both a fill and an outline. Only the fill is kept. To include the outline, convert it to a shape in your design tool (Figma: Outline Stroke, Illustrator: Outline Stroke).`,
    );
  if (l.unreadable)
    out.push(many(l.unreadable) ? `Skipped ${l.unreadable} paths with unreadable data.` : "Skipped a path with unreadable data.");
  return out;
}

const isSet = (v: string | null | undefined) => !!v && v.trim() !== "" && !/^none\b/.test(v.trim());

/** The clip-path on an element, from its attribute or its CSS. Empty when there is none. */
function clipOf(el: Element): string {
  const css = getComputedStyle(el).getPropertyValue("clip-path");
  return isSet(css) ? css : isSet(el.getAttribute("clip-path")) ? el.getAttribute("clip-path")! : "";
}

function maskOf(el: Element): string {
  const cs = getComputedStyle(el);
  const css = cs.getPropertyValue("mask-image") || cs.getPropertyValue("-webkit-mask-image");
  return isSet(css) ? css : isSet(el.getAttribute("mask")) ? el.getAttribute("mask")! : "";
}

/**
 * Design tools wrap every frame in a clip the size of the frame. That clip trims nothing, so it
 * is not worth a warning. True when the clip is one plain rectangle that contains `inside`.
 */
function clipTrimsNothing(el: Element, clip: string, inside: Bounds, root: Element): boolean {
  const id = urlRefId(clip);
  const def = id ? byId(root, id) : null;
  if (!def || def.localName !== "clipPath") return false;
  if (def.getAttribute("clipPathUnits") === "objectBoundingBox" || isSet(def.getAttribute("clip-path"))) return false;
  const kids = Array.from(def.children);
  if (kids.length !== 1 || kids[0].localName !== "rect") return false;
  const [sub] = geometryOf(kids[0]);
  if (!sub) return false;
  const m = multiply(
    multiply(ctmOf(el, root), parseTransform(def.getAttribute("transform"))),
    parseTransform(kids[0].getAttribute("transform")),
  );
  const placed = transformSubpath(sub, m);
  if (!isAxisAlignedRect(placed)) return false;
  const c = subpathBounds(placed);
  const tol = 0.005 * Math.max(c.w, c.h);
  return (
    inside.x >= c.x - tol &&
    inside.y >= c.y - tol &&
    inside.x + inside.w <= c.x + c.w + tol &&
    inside.y + inside.h <= c.y + c.h + tol
  );
}

/** Parses the file into an inert <svg> element. Nothing in it can run or load yet. */
function parseSvg(source: string): Element | null {
  const xml = new DOMParser().parseFromString(source, "image/svg+xml");
  const svg = xml.documentElement;
  // Also fall back when the file forgot xmlns: its elements would not be real SVG elements.
  if (!xml.querySelector("parsererror") && svg?.localName === "svg" && svg.namespaceURI === SVG_NS) return svg;
  return new DOMParser().parseFromString(source, "text/html").querySelector("svg");
}

export function importSvg(source: string, name = "Your logo"): Logo {
  const warnings: string[] = [];
  const svg = parseSvg(source);
  if (!svg) throw new ImportError("That file isn't an SVG we can read.");

  // Count bitmaps first: the clean-up below removes them.
  const images = svg.querySelectorAll("image").length;
  // Strip everything that could run code or load a URL while the tree is still inert.
  sanitizeSvgTree(svg);

  // Mount off-screen so CSS (class styles, inherited fills) resolves. The shadow root keeps the
  // file's <style> rules away from the app, and the app's CSS away from the file.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "all:initial;position:fixed;left:-99999px;top:0;width:1000px;height:1000px;opacity:0;pointer-events:none;overflow:hidden;contain:strict;color:#000";
  let mount: Element | ShadowRoot = host;
  try {
    mount = host.attachShadow({ mode: "closed" });
  } catch {
    // No shadow DOM: mount directly. The tree is already sanitised.
  }
  const root = document.importNode(svg, true) as SVGSVGElement;
  mount.appendChild(root);
  document.body.appendChild(host);

  try {
    expandUses(root);
    const texts = root.querySelectorAll("text").length;
    if (texts)
      warnings.push(
        `${texts} live text element${texts > 1 ? "s were" : " was"} skipped. Convert text to outlines in your design tool (Figma: Flatten, Illustrator: Create Outlines) to include it.`,
      );
    if (images)
      warnings.push(`${images} embedded image${images > 1 ? "s were" : " was"} skipped. Only vector shapes are animated.`);

    const shapes: Shape[] = [];
    /** Bounds of what each element contributed, to tell which clips and masks matter. */
    const drawn = new Map<Element, Bounds>();
    const losses: Losses = { gradients: 0, clips: 0, masks: 0, outlines: 0, unreadable: 0 };
    let firstEl: Element | null = null;
    let firstHasOutline = false;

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
        losses.unreadable++;
        continue;
      }
      if (isFill) subs = subs.map((s) => ({ ...s, closed: true }));
      subs = subs.filter((s) => s.segs.length && flattenSubpath(s, 1).length > (s.closed ? 2 : 1));
      if (!subs.length) continue;
      const bounds = subs.reduce((b, s) => unionBounds(b, subpathBounds(s)), null as ReturnType<typeof unionBounds>)!;
      const paint = isFill ? fill! : stroke!;
      if (paint.flattened) losses.gradients++;
      if (isFill && isStroke) losses.outlines++;
      if (!shapes.length) {
        firstEl = el;
        firstHasOutline = isFill && isStroke;
      }
      drawn.set(el, bounds);
      shapes.push({
        kind: isFill ? "fill" : "stroke",
        color: paint.color,
        opacity: isFill ? fillOpacity : strokeOpacity,
        strokeWidth: isStroke ? sw : 0,
        fillRule: cs.fillRule === "evenodd" ? "evenodd" : "nonzero",
        subpaths: subs,
        bounds,
      });
    }

    // Clip paths and masks are not applied. Count the ones that would change an imported shape.
    let firstIsTrimmed = false;
    if (drawn.size) {
      for (const el of Array.from(root.querySelectorAll("*"))) {
        let inside: Bounds | null = drawn.get(el) ?? null;
        if (!inside && !el.firstElementChild) continue;
        const clip = clipOf(el),
          mask = maskOf(el);
        if (!clip && !mask) continue;
        for (const [node, b] of drawn) if (node !== el && el.contains(node)) inside = unionBounds(inside, b);
        if (!inside) continue;
        const trims = !!clip && !clipTrimsNothing(el, clip, inside, root);
        if (mask) losses.masks++;
        if (trims) losses.clips++;
        if ((mask || trims) && firstEl && el.contains(firstEl)) firstIsTrimmed = true;
      }
    }
    warnings.push(...lossWarnings(losses));

    // Drop the artboard background: a plain rectangle the size of the viewBox, exported first.
    // A rectangle with its own outline is a deliberate frame, and one that is clipped or masked
    // is really some other shape, so both are kept.
    const artboard = artboardOf(root.getAttribute("viewBox"), root.getAttribute("width"), root.getAttribute("height"));
    const firstIsPlain = !firstHasOutline && !firstIsTrimmed;
    if (shapes.length > 1 && firstIsPlain && isArtboardBackground(shapes[0], shapes.length - 1, artboard)) {
      shapes.shift();
      warnings.push("Removed a background rectangle that filled the whole artboard.");
    }

    if (!shapes.length) {
      // Say why, so the fix is obvious.
      if (images && !root.querySelector("path,rect,circle,ellipse,polygon,polyline,line"))
        throw new ImportError("This SVG only wraps a bitmap image (PNG or JPG), so there are no vector paths to animate. Export the logo as real vectors from your design tool.");
      if (texts) throw new ImportError("This SVG only contains live text. Convert the text to outlines (Figma: Flatten, Illustrator: Create Outlines) and try again.");
      throw new ImportError("We couldn't find any visible vector shapes in that SVG. Every shape is hidden, transparent or has no size.");
    }
    const bounds = shapes.reduce((b, s) => unionBounds(b, s.bounds), null as ReturnType<typeof unionBounds>)!;
    if (bounds.w < 1e-6 && bounds.h < 1e-6) throw new ImportError("The shapes in that SVG have no size.");
    return { name, shapes, bounds, warnings };
  } finally {
    host.remove();
  }
}
