import type { Item, Key, Scene, Track } from "./scene";
import { EASE_BEZIER, evalNum, evalPt, lookOf } from "./scene";
import { renderFrame, viewAt, dashScale, inPass, BACKDROP, CREW_TAG, LAYER_ORDER, type RenderOpts, type RenderPass } from "./render";
import { pointsToD } from "./path";

export type Progress = (fraction: number) => void;

/** Pixel size of an exported file. */
export type OutSize = { W: number; H: number };

/**
 * How big to make an export: a long side in pixels (the short side follows the scene's shape),
 * or an exact width and height, for destinations that name one, such as 1080×1350.
 */
export type Size = number | OutSize;

// Video encoders need even dimensions, so every size is rounded to even numbers.
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Pixel size for a shape (`ratio` is width / height). Exact sizes pass through, rounded to even numbers. */
export function sizeForRatio(ratio: number, size: Size): OutSize {
  if (typeof size !== "number") return { W: even(size.W), H: even(size.H) };
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
  return r >= 1 ? { W: even(size), H: even(size / r) } : { W: even(size * r), H: even(size) };
}

export function outputSize(scene: Scene, size: Size): OutSize {
  return sizeForRatio(scene.frame.w / scene.frame.h, size);
}

/** An error whose message is written for the person exporting, safe to show as is. */
export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

const cancelled = () => new DOMException("Export cancelled.", "AbortError");
const TOO_BIG = "This size is too large for this browser. Try a smaller one.";

function canvasFor(W: number, H: number) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c;
}

/** Frees the pixel buffer now instead of waiting for garbage collection (matters at 4K, and on Safari). */
function release(c: HTMLCanvasElement) {
  c.width = 0;
  c.height = 0;
}

// ---------- PNG ----------

/** `opts.transparent` leaves the background out, so the PNG has an alpha channel. */
export async function exportPng(scene: Scene, t: number, size: Size = 2400, opts: RenderOpts = {}): Promise<Blob> {
  const { W, H } = outputSize(scene, size);
  const c = canvasFor(W, H);
  try {
    const g = c.getContext("2d");
    if (!g) throw new ExportError(TOO_BIG);
    renderFrame(g, scene, t, W, H, opts);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new ExportError(TOO_BIG))), "image/png"));
  } finally {
    release(c);
  }
}

// ---------- video ----------

export type VideoFormat = "mp4" | "webm";

const VIDEO_CODECS = { mp4: ["avc", "hevc"], webm: ["vp9", "vp8", "av1"] } as const;

async function encodableCodec(format: VideoFormat, W: number, H: number, fps: number) {
  if (typeof window === "undefined" || typeof window.VideoEncoder !== "function") return null;
  const mb = await import("mediabunny");
  try {
    return await mb.getFirstEncodableVideoCodec([...VIDEO_CODECS[format]], { width: W, height: H, quality: mb.QUALITY_HIGH, frameRate: fps });
  } catch {
    return null;
  }
}

async function alphaCodec(W: number, H: number, fps: number) {
  if (typeof window === "undefined" || typeof window.VideoEncoder !== "function") return null;
  const mb = await import("mediabunny");
  try {
    return await mb.getFirstEncodableVideoCodec(["vp9"], { width: W, height: H, quality: mb.QUALITY_HIGH, frameRate: fps });
  } catch {
    return null;
  }
}

/** Asks the browser whether it can encode each exact output size, per container. Same check exportVideo runs. */
export async function videoSizeSupport(sizes: OutSize[], fps = 30): Promise<Record<VideoFormat, boolean[]>> {
  const probe = (f: VideoFormat) => Promise.all(sizes.map(async ({ W, H }) => (await encodableCodec(f, W, H, fps)) !== null));
  const [mp4, webm] = await Promise.all([probe("mp4"), probe("webm")]);
  return { mp4, webm };
}

export async function exportVideo(
  scene: Scene,
  o: { format: VideoFormat; size?: Size; fps?: number; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts },
): Promise<Blob> {
  const mb = await import("mediabunny");
  const { W, H } = outputSize(scene, o.size ?? 1920);
  const fps = o.fps ?? 30;
  // Transparent video only exists as WebM with VP9, which carries the alpha channel alongside the colour.
  const alpha = o.format === "webm" && !!o.render?.transparent;
  const codec = alpha ? await alphaCodec(W, H, fps) : await encodableCodec(o.format, W, H, fps);
  if (!codec)
    throw new ExportError(
      alpha
        ? "This browser can't make transparent WebM video. Export a PNG sequence instead."
        : `This browser can't make ${o.format.toUpperCase()} video at ${W}×${H}. Try a smaller size, the other video format, or GIF.`,
    );
  if (o.signal?.aborted) throw cancelled();
  const canvas = canvasFor(W, H);
  try {
    const g = canvas.getContext("2d", { alpha: !!o.render?.transparent });
    if (!g) throw new ExportError(TOO_BIG);
    const output = new mb.Output({
      format: o.format === "mp4" ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(),
      target: new mb.BufferTarget(),
    });
    const source = new mb.CanvasSource(canvas, { codec, quality: mb.QUALITY_HIGH, keyFrameInterval: 2, ...(alpha ? { alpha: "keep" as const } : {}) });
    output.addVideoTrack(source, { frameRate: fps });
    await output.start();
    const frames = Math.max(1, Math.round(scene.duration * fps));
    try {
      for (let i = 0; i < frames; i++) {
        if (o.signal?.aborted) throw cancelled();
        renderFrame(g, scene, i / fps, W, H, o.render);
        await source.add(i / fps, 1 / fps);
        o.onProgress?.((i + 1) / frames);
      }
      await output.finalize();
    } catch (e) {
      await output.cancel().catch(() => {});
      throw e;
    }
    const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
    if (!buf) throw new ExportError("The video came out empty. Try again, or pick a smaller size.");
    return new Blob([buf], { type: o.format === "mp4" ? "video/mp4" : "video/webm" });
  } finally {
    release(canvas);
  }
}

// ---------- PNG sequence (ZIP) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A minimal STORE-only ZIP writer. PNGs are already compressed, so deflating them again gains nothing. */
export function zip(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(12, 0x21, true); // 1980-01-01
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const cd = new Uint8Array(46 + name.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);
    parts.push(local as BlobPart, f.data as BlobPart);
    offset += local.length + f.data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...parts, ...(central as BlobPart[]), end as BlobPart], { type: "application/zip" });
}

/** Every frame as a numbered PNG inside a ZIP — drops straight into After Effects, Premiere, Resolve or Final Cut. */
export async function exportPngSequence(
  scene: Scene,
  o: { size?: Size; fps?: number; name?: string; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts } = {},
): Promise<Blob> {
  const { W, H } = outputSize(scene, o.size ?? 1920);
  const fps = o.fps ?? 30;
  const c = canvasFor(W, H);
  try {
    const g = c.getContext("2d");
    if (!g) throw new ExportError(TOO_BIG);
    const frames = Math.max(1, Math.round(scene.duration * fps));
    const pad = Math.max(4, String(frames).length);
    const base = o.name ?? "frame";
    const files: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < frames; i++) {
      if (o.signal?.aborted) throw cancelled();
      renderFrame(g, scene, i / fps, W, H, o.render);
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new ExportError("Couldn't create a frame. Try a smaller size."))), "image/png"));
      files.push({ name: `${base}_${String(i).padStart(pad, "0")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      o.onProgress?.((i + 1) / frames);
    }
    return zip(files);
  } finally {
    release(c);
  }
}

// ---------- markers ----------

export type MarkerFormat = "csv" | "edl" | "youtube" | "json";

/** HH:MM:SS:FF at an integer frame rate (non-drop-frame). */
export function timecode(t: number, fps: number) {
  const total = Math.round(t * fps);
  const f = total % fps;
  const s = Math.floor(total / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f)}`;
}

/** The scene's chapters (detect, guides, draw, fill...) as markers an editor can import. */
export function exportMarkers(scene: Scene, format: MarkerFormat, fps = 30, title = "Logo"): string {
  const marks = [...scene.chapters].sort((a, b) => a.t - b.t).filter((c) => c.t <= scene.duration + 1e-6);
  if (format === "json") {
    return JSON.stringify(
      { title, fps, duration: +scene.duration.toFixed(3), markers: marks.map((m) => ({ time: +m.t.toFixed(3), frame: Math.round(m.t * fps), timecode: timecode(m.t, fps), label: m.label })) },
      null,
      2,
    );
  }
  if (format === "csv") {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    return ["Name,Start,Frame,Seconds", ...marks.map((m) => `${q(m.label)},${timecode(m.t, fps)},${Math.round(m.t * fps)},${m.t.toFixed(3)}`)].join("\n") + "\n";
  }
  if (format === "youtube") {
    const mmss = (t: number) => {
      const s = Math.floor(t);
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    };
    // YouTube needs the first chapter at 0:00
    const list = marks.length && marks[0].t > 0.5 ? [{ t: 0, label: "Intro" }, ...marks] : marks;
    return list.map((m, i) => `${i === 0 ? "0:00" : mmss(m.t)} ${m.label}`).join("\n") + "\n";
  }
  // DaVinci Resolve marker EDL (Timeline > Import > Timeline Markers from EDL)
  const lines = [`TITLE: ${title}`, "FCM: NON-DROP FRAME", ""];
  marks.forEach((m, i) => {
    const a = timecode(m.t, fps), b = timecode(m.t + 1 / fps, fps);
    lines.push(`${String(i + 1).padStart(3, "0")}  001      V     C        ${a} ${b} ${a} ${b}`);
    lines.push(` |C:ResolveColorBlue |M:${m.label.replace(/\|/g, "/")} |D:1`, "");
  });
  return lines.join("\n");
}

// ---------- GIF ----------

/**
 * Per-frame delays in GIF's unit, hundredths of a second. A GIF can't store 1/15 s or 1/30 s exactly, and rounding
 * every frame the same way makes the whole animation run slow or fast (30 fps would play 10% fast). Rounding the
 * running total instead keeps the overall length right, e.g. 15 fps becomes 7, 6, 7, 7, 6, 7...
 * Delays under 2 are avoided because browsers replace them with 100 ms.
 */
export function gifDelays(frames: number, fps: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < frames; i++) out.push(Math.max(2, Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)));
  return out;
}

export function gifFrameCount(duration: number, fps: number) {
  return Math.max(1, Math.round(duration * fps));
}

/**
 * Rough GIF size. Flat-colour logo animations compress to about 0.018 bytes per pixel per frame
 * (measured: 13 s at 800 px and 20 fps came out at 2.5 MB). Busy scenes run larger, so treat it as a guide.
 */
export function estimateGifBytes(W: number, H: number, frames: number) {
  return W * H * frames * 0.018;
}

export async function exportGif(
  scene: Scene,
  o: { size?: Size; fps?: number; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts } = {},
): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const { W, H } = outputSize(scene, o.size ?? 800);
  const fps = o.fps ?? 20;
  const c = canvasFor(W, H);
  try {
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) throw new ExportError(TOO_BIG);
    // one shared palette sampled across the animation keeps colours stable between frames
    const sampleAt = [0.15, 0.4, 0.65, 0.9].map((f) => f * scene.duration);
    const parts: Uint8ClampedArray[] = [];
    for (const t of sampleAt) {
      renderFrame(g, scene, t, W, H, o.render);
      parts.push(g.getImageData(0, 0, W, H).data);
    }
    const all = new Uint8ClampedArray(parts.reduce((s, p) => s + p.length, 0));
    let off = 0;
    for (const p of parts) {
      all.set(p, off);
      off += p.length;
    }
    const palette = quantize(all, 256);
    const enc = GIFEncoder();
    const frames = gifFrameCount(scene.duration, fps);
    const delays = gifDelays(frames, fps);
    for (let i = 0; i < frames; i++) {
      if (o.signal?.aborted) throw cancelled();
      renderFrame(g, scene, i / fps, W, H, o.render);
      const { data } = g.getImageData(0, 0, W, H);
      // gifenc takes milliseconds and stores Math.round(delay / 10), so a multiple of 10 passes through exactly
      enc.writeFrame(applyPalette(data, palette), W, H, { palette: i === 0 ? palette : undefined, delay: delays[i] * 10, repeat: scene.loop ? 0 : -1 });
      o.onProgress?.((i + 1) / frames);
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (o.signal?.aborted) throw cancelled();
    enc.finish();
    return new Blob([enc.bytes() as BlobPart], { type: "image/gif" });
  } catch (e) {
    if (e instanceof RangeError) throw new ExportError("This GIF is too big for the browser's memory. Try a smaller size or a lower frame rate.");
    throw e;
  } finally {
    release(c);
  }
}

// ---------- animated SVG ----------

const n2 = (n: number) => (Math.round(n * 100) / 100).toString();
const pct = (t: number, D: number) => `${Math.max(0, Math.min(100, (t / D) * 100)).toFixed(3)}%`;
// NUL is not allowed in XML, and it is the stand-in for the keyframe prefix while the file is being built
const esc = (s: string) => s.replace(/\0/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function timing(k: Key<unknown> | undefined) {
  const e = k?.ease ?? "inOut";
  if (e === "step") return "steps(1,end)";
  const [a, b, c, d] = EASE_BEZIER[e];
  return `cubic-bezier(${a},${b},${c},${d})`;
}

/**
 * CSS keyframes for a track. `decl` turns a value into a CSS declaration, `at` evaluates the track at a time.
 * The stops always start at 0%, end at 100% and strictly increase:
 * - keys are sorted by time first;
 * - keys past the end of the animation are cut, and 100% gets the value the track has at that moment;
 * - two keys at the same time with the same value are merged;
 * - two keys at the same time with different values (a jump) keep both, the first one a hair earlier,
 *   because CSS would otherwise merge them and ease into the new value instead of jumping.
 */
export function cssKeyframes<T>(track: Track<T>, D: number, decl: (v: T) => string, at: (t: number) => T): string {
  const keys = [...track].sort((a, b) => a.t - b.t);
  const pts: { t: number; css: string; tf: string | null }[] = [];
  if (!keys.length) return "";
  if (keys[0].t > 0) pts.push({ t: 0, css: decl(at(0)), tf: "steps(1,end)" });
  keys.forEach((k, i) => {
    if (k.t <= D) pts.push({ t: Math.max(0, k.t), css: decl(k.v), tf: timing(keys[i + 1]) });
  });
  if (pts[pts.length - 1].t < D) pts.push({ t: D, css: decl(at(D)), tf: null });
  const stops: { p: number; css: string; tf: string | null }[] = [];
  for (const pt of pts) {
    const p = Math.round((pt.t / D) * 1e5) / 1e3;
    const prev = stops[stops.length - 1];
    if (prev && p <= prev.p) {
      const floor = stops.length > 1 ? stops[stops.length - 2].p : -1;
      if (prev.css !== pt.css && prev.p >= 0.001 && prev.p - 0.001 > floor) prev.p = Math.round((prev.p - 0.001) * 1e3) / 1e3;
      else stops.pop();
    }
    stops.push({ p, css: pt.css, tf: pt.tf });
  }
  return stops.map((s, i) => `${s.p}%{${s.css}${s.tf && i < stops.length - 1 ? `;animation-timing-function:${s.tf}` : ""}}`).join("");
}

const GENERIC_FAMILY = /^(serif|sans-serif|monospace|cursive|fantasy|math|emoji|fangsong|inherit|initial|unset)$/i;
const FALLBACK_FONTS = {
  sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
  mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "Liberation Mono", "monospace"],
};

/**
 * font-family for exported text. The app's webfont will not exist where the SVG ends up, so the named fonts are
 * always followed by a chain of fonts that ship with Mac, Windows, Android and Linux, ending in a generic family.
 * Names that only mean something inside this app (next/font's hashed names and its "Fallback" faces) are dropped.
 */
export function svgFontStack(family: string, mono = false): string {
  const named = family
    .split(",")
    .map((n) => n.trim().replace(/^['"]+|['"]+$/g, "").trim())
    .filter((n) => n && !GENERIC_FAMILY.test(n) && !/^__/.test(n) && !/\bFallback(_[\w]+)?$/i.test(n) && !/[()]/.test(n));
  const seen = new Set<string>();
  return [...named, ...FALLBACK_FONTS[mono ? "mono" : "sans"]]
    .filter((n) => !seen.has(n.toLowerCase()) && !!seen.add(n.toLowerCase()))
    .map((n) => (/^[a-zA-Z][\w-]*$|^-[a-zA-Z][\w-]*$/.test(n) ? n : `'${n.replace(/['"\\]/g, "")}'`))
    .join(", ");
}

function hash36(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, "0");
}

export type SvgExportOpts = {
  /** Leave out the background rectangle. */
  transparent?: boolean;
  /** Which layers to include (see RenderPass). */
  pass?: RenderPass;
  /**
   * Prefix for the @keyframes names. Keyframe names are global to a page, so two inlined SVGs with the same names
   * would animate each other. By default the prefix is derived from the file's content: the same export always
   * gives the same file, and different exports get different names.
   */
  prefix?: string;
};

/** Builds a self-contained animated SVG: CSS keyframes for opacity, drawing and motion; SMIL for shape morphs. */
export function exportAnimatedSvg(
  scene: Scene,
  size: Size = 1000,
  fonts = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" },
  opts: SvgExportOpts = {},
): string {
  const { W, H } = outputSize(scene, size);
  const D = Math.max(0.01, scene.duration);
  const css: string[] = [];
  let uid = 0;
  const P = "\0"; // stands in for the keyframe prefix until the content is known
  const numKf = (track: Track<number>, decl: (v: number) => string) => cssKeyframes(track, D, decl, (t) => evalNum(track, t, 0));
  const anim = (name: string) => `${P}${name} ${n2(D)}s linear 0s ${scene.loop ? "infinite" : "1"} both`;
  const addAnim = (props: string[]) => (props.length ? ` style="animation:${props.join(",")}"` : "");
  const v0 = viewAt(scene, 0, W, H);
  const px = v0.px;
  // the same multipliers the canvas renderer applies
  const look = lookOf(scene);
  const dashK = dashScale(look);

  // camera: sampled, since x/y/zoom have independent tracks
  const camMoves = [scene.camera.x, scene.camera.y, scene.camera.zoom].some((t) => t.length > 1);
  let camAttr = ` transform="matrix(${n2(v0.s)} 0 0 ${n2(v0.s)} ${n2(v0.ox)} ${n2(v0.oy)})"`;
  if (camMoves) {
    const steps = Math.ceil(D * 15);
    const frames: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * D;
      const v = viewAt(scene, t, W, H);
      frames.push(`${pct(t, D)}{transform:matrix(${n2(v.s)},0,0,${n2(v.s)},${n2(v.ox)},${n2(v.oy)})}`);
    }
    css.push(`@keyframes ${P}cam{${frames.join("")}}`);
    camAttr = ` style="animation:${anim("cam")}"`;
  }

  const world: string[] = [];
  const screen: string[] = [];
  const items = scene.items.filter((it) => inPass(it.layer, opts.pass)).sort((a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer));

  for (const it of items) {
    const id = `i${uid++}`;
    const props: string[] = [];
    if (it.opacity && it.opacity.length) {
      css.push(`@keyframes ${P}${id}o{${numKf(it.opacity, (v) => `opacity:${n2(v)}`)}}`);
      props.push(anim(`${id}o`));
    }
    const drawAnim = (track: Track<number> | undefined, suffix = "d") => {
      if (!track || track.length < 2) return "";
      css.push(`@keyframes ${P}${id}${suffix}{${numKf(track, (v) => `stroke-dashoffset:${n2(1 - Math.max(0, Math.min(1, v)))}`)}}`);
      return anim(`${id}${suffix}`);
    };
    // Widths are given in output pixels; convert to world units (pathLength-based drawing needs scaling strokes).
    const sw = (w: number) => n2((w * px * look.line) / v0.s);
    const nss = "";
    const dashAttr = (dash?: number[]) => (dash ? ` stroke-dasharray="${dash.map((d) => n2((d * px * dashK) / v0.s)).join(" ")}"` : "");
    const out = (it.type === "text" && it.screen) ? screen : world;

    switch (it.type) {
      case "path": {
        const d = it.d || it.rings.map((r) => pointsToD(r, it.closed)).join("");
        const g: string[] = [];
        if (it.fill) {
          const fp: string[] = [];
          if (it.fillOpacity && it.fillOpacity.length > 1) {
            css.push(`@keyframes ${P}${id}f{${numKf(it.fillOpacity, (v) => `fill-opacity:${n2(v)}`)}}`);
            fp.push(anim(`${id}f`));
          }
          const fo = it.fillOpacity ? evalNum(it.fillOpacity, 0, 1) : 1;
          g.push(`<path d="${esc(d)}" fill="${esc(it.fill)}" fill-rule="${it.fillRule ?? "nonzero"}" fill-opacity="${n2(fo)}"${addAnim(fp)}/>`);
        }
        if (it.stroke) {
          const da = it.dash ? "" : drawAnim(it.draw);
          const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
          g.push(`<path d="${esc(d)}" fill="none" stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth ?? 1)}"${nss}${dashing}${addAnim(da ? [da] : [])}/>`);
        }
        out.push(`<g${addAnim(props)}>${g.join("")}</g>`);
        break;
      }
      case "morph": {
        const toD = (rings: { x: number; y: number }[][]) => rings.map((r) => pointsToD(r, true)).join("");
        const keys = it.shapes;
        let inner = "";
        if (keys.length > 1) {
          // key times past the end would give keyTimes above 1, which makes browsers ignore the whole animation
          const ts = [0, ...keys.map((k) => k.t).filter((t) => t > 0 && t < D).sort((a, b) => a - b), D].filter((t, i, a) => i === 0 || t > a[i - 1] + 1e-6);
          const values: string[] = [];
          const splines: string[] = [];
          for (const t of ts) {
            const exact = keys.find((k) => Math.abs(k.t - t) < 1e-6) ?? keys.findLast((k) => k.t <= t) ?? keys[0];
            values.push(toD(exact.v));
          }
          for (let i = 1; i < ts.length; i++) {
            const k = keys.find((x) => Math.abs(x.t - ts[i]) < 1e-6);
            const [a, b, c, d] = EASE_BEZIER[k?.ease === "step" ? "linear" : (k?.ease ?? "inOut")];
            splines.push(`${a} ${b} ${c} ${d}`);
          }
          const keyTimes = ts.map((t) => (t / D).toFixed(4)).join(";");
          inner = `<animate attributeName="d" dur="${n2(D)}s" repeatCount="${scene.loop ? "indefinite" : "1"}" fill="freeze" calcMode="spline" keyTimes="${keyTimes}" keySplines="${splines.join(";")}" values="${values.join(";")}"/>`;
        }
        const fill = it.fill ? ` fill="${esc(it.fill)}"` : ` fill="none"`;
        const stroke = it.stroke ? ` stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth ?? 1)}"${nss}` : "";
        out.push(`<path d="${toD(keys[0].v)}"${fill}${stroke}${addAnim(props)}>${inner}</path>`);
        break;
      }
      case "line": {
        const dir = { x: Math.cos(it.theta), y: Math.sin(it.theta) };
        const L = it.span ? null : Math.hypot(scene.frame.w, scene.frame.h) * 3;
        const at = it.at;
        const segs = it.span
          ? [[{ x: at.x + dir.x * (it.span[0] + it.span[1]) / 2, y: at.y + dir.y * (it.span[0] + it.span[1]) / 2 }, { x: at.x + dir.x * it.span[0], y: at.y + dir.y * it.span[0] }], [{ x: at.x + dir.x * (it.span[0] + it.span[1]) / 2, y: at.y + dir.y * (it.span[0] + it.span[1]) / 2 }, { x: at.x + dir.x * it.span[1], y: at.y + dir.y * it.span[1] }]]
          : [[at, { x: at.x - dir.x * L!, y: at.y - dir.y * L! }], [at, { x: at.x + dir.x * L!, y: at.y + dir.y * L! }]];
        const da = it.dash ? "" : drawAnim(it.draw);
        const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
        const halves = segs.map(([a, b]) => `<path d="M${n2(a.x)} ${n2(a.y)}L${n2(b.x)} ${n2(b.y)}" stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim(da ? [da] : [])}/>`);
        if (it.move && it.move.length > 1) {
          // goes through cssKeyframes so the line holds its first and last position outside the keyed range
          const move = it.move;
          const kf = cssKeyframes(move, D, (v) => `transform:translate(${n2(v.x - at.x)}px,${n2(v.y - at.y)}px)`, (t) => evalPt(move, t, at));
          css.push(`@keyframes ${P}${id}m{${kf}}`);
          props.push(anim(`${id}m`));
        }
        out.push(`<g fill="none"${addAnim(props)}>${halves.join("")}</g>`);
        break;
      }
      case "circle": {
        const r = it.r;
        const a0 = it.start;
        const p0 = { x: it.cx + r * Math.cos(a0), y: it.cy + r * Math.sin(a0) };
        const pm = { x: it.cx + r * Math.cos(a0 + Math.PI), y: it.cy + r * Math.sin(a0 + Math.PI) };
        const d = `M${n2(p0.x)} ${n2(p0.y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(pm.x)} ${n2(pm.y)}A${n2(r)} ${n2(r)} 0 1 1 ${n2(p0.x)} ${n2(p0.y)}`;
        const da = it.dash ? "" : drawAnim(it.draw);
        const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
        out.push(`<path d="${esc(d)}" fill="none" stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim([...props, ...(da ? [da] : [])])}/>`);
        break;
      }
      case "dot": {
        const r = it.size / 2 / v0.s * px; // world units at zoom 1
        let shape = "";
        if (it.shape === "circle") shape = `<circle cx="${n2(it.at.x)}" cy="${n2(it.at.y)}" r="${n2(r)}"`;
        else if (it.shape === "square") shape = `<rect x="${n2(it.at.x - r)}" y="${n2(it.at.y - r)}" width="${n2(2 * r)}" height="${n2(2 * r)}"`;
        else shape = `<path d="M${n2(it.at.x)} ${n2(it.at.y - 1.3 * r)}l${n2(1.3 * r)} ${n2(1.3 * r)}l${n2(-1.3 * r)} ${n2(1.3 * r)}l${n2(-1.3 * r)} ${n2(-1.3 * r)}Z"`;
        const sp: string[] = [];
        if (it.scale && it.scale.length > 1) {
          css.push(`@keyframes ${P}${id}s{${numKf(it.scale, (v) => `transform:scale(${n2(Math.max(0, v))})`)}}`);
          sp.push(anim(`${id}s`));
        }
        const st = it.strokeWidth > 0 ? ` stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth)}"${nss}` : "";
        out.push(`<g${addAnim(props)}>${shape} fill="${esc(it.fill)}"${st} style="transform-box:fill-box;transform-origin:center;${sp.length ? `animation:${sp.join(",")}` : ""}"/></g>`);
        break;
      }
      case "seg": {
        const da = it.dash ? "" : drawAnim(it.draw);
        const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
        out.push(`<path d="M${n2(it.a.x)} ${n2(it.a.y)}L${n2(it.b.x)} ${n2(it.b.y)}" fill="none" stroke="${esc(it.stroke)}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim([...props, ...(da ? [da] : [])])}/>`);
        break;
      }
      case "text": {
        const ts = px * look.text;
        const size = it.screen ? it.size * ts * 1.15 : (it.size * ts) / v0.s;
        const x = it.screen ? it.at.x * W : it.at.x, y = it.screen ? it.at.y * H + (it.dy ?? 0) * ts : it.at.y;
        const anchor = it.align === "center" ? "middle" : it.align === "right" ? "end" : "start";
        const base = it.baseline === "top" ? "hanging" : it.baseline === "bottom" ? "text-after-edge" : "central";
        out.push(`<text x="${n2(x)}" y="${n2(y)}" font-family="${esc(svgFontStack(it.mono ? fonts.mono : fonts.sans, it.mono))}" font-size="${n2(size)}" font-weight="${it.weight ?? 500}" fill="${esc(it.color)}" text-anchor="${anchor}" dominant-baseline="${base}"${addAnim(props)}>${esc(it.text)}</text>`);
        break;
      }
      case "tool": {
        if (!it.pos.length) break;
        const steps = Math.ceil(D * 20);
        const kf: string[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = (i / steps) * D;
          const p = evalPt(it.pos, t, it.pos[0].v);
          kf.push(`${pct(t, D)}{transform:translate(${n2(p.x)}px,${n2(p.y)}px)}`);
        }
        css.push(`@keyframes ${P}${id}p{${kf.join("")}}`);
        const s = (1.15 * px * look.tool) / v0.s;
        // Pressing shows in the accent colour, as on canvas: the pen's cap lights up, the cursor gets a halo.
        const press = it.press;
        let pressed = "";
        if (it.kind !== "tip" && press && press.some((k) => k.v > 0)) {
          css.push(`@keyframes ${P}${id}c{${numKf(press, (v) => `opacity:${n2(Math.max(0, Math.min(1, v)))}`)}}`);
          const shape = it.kind === "pen" ? `<rect x="-4.5" y="-24" width="9" height="3.5" fill="${esc(it.accent)}"` : `<circle r="13" fill="${esc(it.accent)}" fill-opacity="0.27"`;
          pressed = `${shape} opacity="${n2(Math.max(0, Math.min(1, evalNum(press, 0, 0))))}" style="animation:${anim(`${id}c`)}"/>`;
        }
        const line = esc(it.crew?.color ?? "#111");
        const glyph =
          it.kind === "tip"
            ? `<circle r="${n2(8 * px / v0.s)}" fill="${esc(it.accent)}" opacity="0.45"/><circle r="${n2(2 * px / v0.s)}" fill="#fff"/>`
            : it.kind === "pen"
              ? `<g transform="scale(${n2(s)}) rotate(-45)"><path d="M0 0L-6 -11L-4.5 -20H4.5L6 -11Z" fill="#fff" stroke="${line}" stroke-width="1.3"/><path d="M0 0V-9" stroke="${line}" stroke-width="1.3"/><circle cy="-10.5" r="1.6" fill="${line}"/><rect x="-4.5" y="-24" width="9" height="3.5" fill="${line}"/>${pressed}</g>`
              : `<g transform="scale(${n2(s)})">${pressed}<path d="M0 0V17L4.2 13L7.4 20L10 18.8L6.9 12H12.4Z" fill="#fff" stroke="${line}" stroke-width="1.4" stroke-linejoin="round"/></g>`;
        // a crew member's name tag, as on canvas: a pill in the tool's colour beside the glyph
        let tag = "";
        if (it.crew?.name && it.kind !== "tip") {
          const fs = (CREW_TAG.size * px * look.text) / v0.s, h = fs * 1.5, w = Math.max(fs * 0.62 * it.crew.name.length + fs * 0.8, fs * 1.5);
          const x = CREW_TAG.dx * s, y = CREW_TAG.dy * s;
          tag = `<rect x="${n2(x - w / 2)}" y="${n2(y - h / 2)}" width="${n2(w)}" height="${n2(h)}" rx="${n2(h / 2)}" fill="${esc(it.crew.color)}"/><text x="${n2(x)}" y="${n2(y)}" font-family="${esc(svgFontStack(fonts.mono, true))}" font-size="${n2(fs)}" font-weight="700" fill="${esc(it.crew.ink)}" text-anchor="middle" dominant-baseline="central">${esc(it.crew.name)}</text>`;
        }
        out.push(`<g${addAnim(props)}><g style="animation:${anim(`${id}p`)}">${glyph}${tag}</g></g>`);
        break;
      }
    }
  }

  // The backdrop is a tiled pattern inside the camera group, so it moves and zooms with the logo as it does on canvas.
  let backdrop = "";
  const bd = look.backdrop;
  if (bd && bd.step > 0 && !opts.transparent) {
    const st = bd.step, half = st / 2;
    const cx = scene.frame.x + scene.frame.w / 2, cy = scene.frame.y + scene.frame.h / 2;
    const mark =
      bd.kind === "dots"
        ? `<circle cx="${n2(half)}" cy="${n2(half)}" r="${n2((BACKDROP.dots.r * px) / v0.s)}" fill="${esc(bd.color)}" fill-opacity="${BACKDROP.dots.alpha}"/>`
        : `<path d="M${n2(half)} 0V${n2(st)}M0 ${n2(half)}H${n2(st)}" fill="none" stroke="${esc(bd.color)}" stroke-opacity="${BACKDROP.grid.alpha}" stroke-width="${n2((BACKDROP.grid.w * px) / v0.s)}"/>`;
    // the tile is offset by half a cell so a mark lands on the centre of the frame; the sheet covers any camera move
    const span = Math.max(scene.frame.w, scene.frame.h) * 3;
    backdrop = `<defs><pattern id="${P}bd" patternUnits="userSpaceOnUse" x="${n2(cx - half)}" y="${n2(cy - half)}" width="${n2(st)}" height="${n2(st)}">${mark}</pattern></defs><rect x="${n2(cx - span)}" y="${n2(cy - span)}" width="${n2(2 * span)}" height="${n2(2 * span)}" fill="url(#${P}bd)"/>\n`;
  }

  // Round joins match the canvas renderer (SVG defaults to mitred corners, which spike on sharp logo corners).
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" stroke-linejoin="round">
<style>${css.join("\n")}</style>${opts.transparent ? "" : `\n<rect width="${W}" height="${H}" fill="${esc(scene.bg)}"/>`}
<g${camAttr}>
${backdrop}${world.join("\n")}
</g>
${screen.join("\n")}
</svg>`;
  const raw = opts.prefix ?? `c${hash36(body)}-`;
  const prefix = /^[a-zA-Z][\w-]*$/.test(raw) ? raw : `c${raw.replace(/[^\w-]/g, "")}`;
  return body.replaceAll(P, prefix);
}

/** Saves a blob or string to the user's downloads. */
export function download(name: string, data: Blob | string, type = "application/octet-stream") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking too early cancels the save in some browsers when the file is large, so give it a minute.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export type { Item };
