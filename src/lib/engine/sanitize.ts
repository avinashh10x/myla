/**
 * Makes an uploaded SVG safe to mount in the page.
 *
 * The importer has to put the user's SVG into a live document so the browser resolves its CSS.
 * A hostile file could use that moment to run script or call out to the network, and the page
 * holds API keys in localStorage. So everything that can execute or fetch is removed first,
 * while the tree is still inert (straight out of DOMParser).
 *
 * The decisions live in pure functions so they can be tested without a DOM.
 */

export const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * The only elements that survive. Anything else is removed with its whole subtree: script,
 * foreignObject, image, iframe, object, embed, audio, video, animate, set, filter, and every
 * element from another namespace (HTML, Inkscape, RDF).
 */
const ALLOWED_ELEMENTS = new Set([
  "svg", "g", "defs", "symbol", "use", "a", "switch",
  "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "textPath",
  "linearGradient", "radialGradient", "stop", "pattern",
  "clipPath", "mask", "marker",
  "style", "title", "desc", "metadata",
]);

export function isAllowedElement(localName: string, namespaceURI: string | null): boolean {
  return namespaceURI === SVG_NS && ALLOWED_ELEMENTS.has(localName);
}

/** Attributes that only exist to load or submit something. None of them mean anything to the importer. */
const LOADING_ATTRIBUTES = new Set([
  "src", "srcset", "srcdoc", "action", "formaction", "data", "poster", "ping", "background",
  "manifest", "codebase", "base",
]);

/** Browsers ignore whitespace and control characters inside a URL scheme, so "java\tscript:" still runs. */
export function hasScriptUrl(value: string): boolean {
  let compact = "";
  for (const ch of value) {
    const c = ch.codePointAt(0)!;
    const invisible = c <= 0x20 || (c >= 0x7f && c <= 0xa0) || (c >= 0x200b && c <= 0x200f) || c === 0x2028 || c === 0x2029 || c === 0xfeff;
    if (!invisible) compact += ch;
  }
  return /(?:java|vb)script:/i.test(compact);
}

/** A reference is safe only when it points inside the same file, like "#logo". */
export function isLocalReference(value: string): boolean {
  return /^#[^\s"'()<>\\]+$/.test(value.trim());
}

const URL_FN = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)?/gi;
const FETCH_FN = /(?:-webkit-)?image-set\s*\(|\bimage\s*\(|\bsrc\s*\(|\bexpression\s*\(/gi;
const SCRIPT_SCHEME = /(?:j\s*a\s*v\s*a|v\s*b)\s*s\s*c\s*r\s*i\s*p\s*t\s*:/gi;

function cssPass(css: string): string {
  return (
    css
      // Comments and escapes can hide "url(" or "@import" from the checks below, so they go first.
      .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, " ")
      .replace(/\\/g, " ")
      .replace(/@import\b[^;]*;?/gi, " ")
      .replace(URL_FN, (_all, dq?: string, sq?: string, bare?: string) => {
        const target = (dq ?? sq ?? bare ?? "").trim();
        return isLocalReference(target) ? `url(${target})` : "none";
      })
      .replace(FETCH_FN, "blocked(")
      .replace(SCRIPT_SCHEME, " ")
  );
}

/**
 * Cleans a stylesheet or a style attribute. Ordinary rules such as ".a{fill:#c00}" and local
 * references such as "url(#grad)" pass through. External url(), @import, image-set() and
 * javascript: are neutralised.
 */
export function sanitizeCss(css: string): string {
  let out = css;
  // Removing one thing can splice a new one together ("@im@import x;port"), so repeat until stable.
  for (let i = 0; i < 6; i++) {
    const next = cssPass(out);
    if (next === out) return out;
    out = next;
  }
  return cssPass(out) === out ? out : "";
}

/**
 * Decides what happens to one attribute. Returns the value to keep, or null to remove it.
 * - on* event handlers: removed
 * - href and xlink:href: kept only for same-file "#id" references
 * - src, action and similar loading attributes: removed
 * - style: cleaned as CSS
 * - anything containing javascript: is removed, and external url() values become "none"
 */
export function sanitizeAttribute(name: string, value: string): string | null {
  const lower = name.toLowerCase();
  const local = lower.includes(":") ? lower.slice(lower.lastIndexOf(":") + 1) : lower;
  if (lower.startsWith("on") || local.startsWith("on")) return null;
  if (local === "href") return isLocalReference(value) ? value.trim() : null;
  if (LOADING_ATTRIBUTES.has(local)) return null;
  if (hasScriptUrl(value)) return null;
  if (local === "style") return sanitizeCss(value);
  // Presentation attributes can carry url() too: fill="url(http://...)", filter, mask, cursor.
  if (value.includes("(")) return sanitizeCss(value);
  return value;
}

/**
 * Cleans a parsed SVG in place. Call it on the inert DOMParser tree, before the node is
 * imported into the live document.
 */
export function sanitizeSvgTree(root: Element): void {
  const elements = [root, ...Array.from(root.querySelectorAll("*"))];
  for (const el of elements) {
    if (el !== root && !isAllowedElement(el.localName, el.namespaceURI)) {
      el.remove();
      continue;
    }
    for (const node of Array.from(el.childNodes)) {
      // Comments and processing instructions (such as <?xml-stylesheet?>) carry nothing we need.
      if (node.nodeType === 7 || node.nodeType === 8) node.remove();
    }
    for (const attr of Array.from(el.attributes)) {
      const kept = sanitizeAttribute(attr.name, attr.value);
      if (kept === null) el.removeAttributeNode(attr);
      else if (kept !== attr.value) attr.value = kept;
    }
    if (el.localName === "style") el.textContent = sanitizeCss(el.textContent ?? "");
  }
}
