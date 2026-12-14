import type { Item, Key, Scene, Track } from "./scene";
import { EASE_BEZIER, evalNum, evalPt } from "./scene";
import { renderFrame, viewAt, inPass, LAYER_ORDER, type RenderOpts, type RenderPass } from "./render";
import { pointsToD } from "./path";

export type Progress = (fraction: number) => void;

export function outputSize(scene: Scene, longSide: number) {
  const r = scene.frame.w / scene.frame.h;
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return r >= 1 ? { W: even(longSide), H: even(longSide / r) } : { W: even(longSide * r), H: even(longSide) };
}

function canvasFor(W: number, H: number) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c;
}

// ---------- PNG ----------

export async function exportPng(scene: Scene, t: number, longSide = 2400, opts: RenderOpts = {}): Promise<Blob> {
  const { W, H } = outputSize(scene, longSide);
  const c = canvasFor(W, H);
  renderFrame(c.getContext("2d")!, scene, t, W, H, opts);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't create the PNG."))), "image/png"));
}

// ---------- video ----------

export async function videoSupport(): Promise<{ mp4: boolean; webm: boolean }> {
  if (typeof window === "undefined" || typeof window.VideoEncoder !== "function") return { mp4: false, webm: false };
  const { canEncodeVideo } = await import("mediabunny");
  const [mp4, webm] = await Promise.all([canEncodeVideo("avc", { width: 1280, height: 720 }), canEncodeVideo("vp9", { width: 1280, height: 720 })]);
  return { mp4, webm: webm || (await canEncodeVideo("vp8", { width: 1280, height: 720 })) };
}

export async function exportVideo(
  scene: Scene,
  o: { format: "mp4" | "webm"; longSide?: number; fps?: number; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts },
): Promise<Blob> {
  const mb = await import("mediabunny");
  const { W, H } = outputSize(scene, o.longSide ?? 1920);
  const fps = o.fps ?? 30;
  const canvas = canvasFor(W, H);
  const g = canvas.getContext("2d", { alpha: !!o.render?.transparent })!;
  const alpha = o.format === "webm" && !!o.render?.transparent;
  const codecs = o.format === "mp4" ? (["avc", "hevc"] as const) : alpha ? (["vp9"] as const) : (["vp9", "vp8", "av1"] as const);
  const codec = await mb.getFirstEncodableVideoCodec([...codecs], { width: W, height: H });
  if (!codec)
    throw new Error(
      alpha
        ? "This browser can't encode transparent WebM (VP9). Try a PNG sequence instead."
        : `This browser can't encode ${o.format.toUpperCase()} at ${W}×${H}. Try a smaller size, the other format, or GIF.`,
    );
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
      if (o.signal?.aborted) throw new DOMException("Export cancelled.", "AbortError");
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
  if (!buf) throw new Error("The video came out empty.");
  return new Blob([buf], { type: o.format === "mp4" ? "video/mp4" : "video/webm" });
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
  o: { longSide?: number; fps?: number; name?: string; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts } = {},
): Promise<Blob> {
  const { W, H } = outputSize(scene, o.longSide ?? 1920);
  const fps = o.fps ?? 30;
  const c = canvasFor(W, H);
  const g = c.getContext("2d")!;
  const frames = Math.max(1, Math.round(scene.duration * fps));
  const pad = Math.max(4, String(frames).length);
  const base = o.name ?? "frame";
  const files: { name: string; data: Uint8Array }[] = [];
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) throw new DOMException("Export cancelled.", "AbortError");
    renderFrame(g, scene, i / fps, W, H, o.render);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't create a frame."))), "image/png"));
    files.push({ name: `${base}_${String(i).padStart(pad, "0")}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
    o.onProgress?.((i + 1) / frames);
  }
  return zip(files);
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

export async function exportGif(
  scene: Scene,
  o: { longSide?: number; fps?: number; onProgress?: Progress; signal?: AbortSignal; render?: RenderOpts } = {},
): Promise<Blob> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const { W, H } = outputSize(scene, o.longSide ?? 800);
  const fps = o.fps ?? 20;
  const c = canvasFor(W, H);
  const g = c.getContext("2d", { willReadFrequently: true })!;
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
  const frames = Math.max(1, Math.round(scene.duration * fps));
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) throw new DOMException("Export cancelled.", "AbortError");
    renderFrame(g, scene, i / fps, W, H, o.render);
    const { data } = g.getImageData(0, 0, W, H);
    enc.writeFrame(applyPalette(data, palette), W, H, { palette: i === 0 ? palette : undefined, delay: 1000 / fps, repeat: scene.loop ? 0 : -1 });
    o.onProgress?.((i + 1) / frames);
    if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
  }
  enc.finish();
  return new Blob([enc.bytes() as BlobPart], { type: "image/gif" });
}

// ---------- animated SVG ----------

const n2 = (n: number) => (Math.round(n * 100) / 100).toString();
const pct = (t: number, D: number) => `${Math.max(0, Math.min(100, (t / D) * 100)).toFixed(3)}%`;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function timing(k: Key<unknown> | undefined) {
  const e = k?.ease ?? "inOut";
  if (e === "step") return "steps(1,end)";
  const [a, b, c, d] = EASE_BEZIER[e];
  return `cubic-bezier(${a},${b},${c},${d})`;
}

/** CSS keyframes from a numeric track; value mapped to a CSS declaration. */
function keyframes(track: Track<number>, D: number, decl: (v: number) => string): string {
  const parts: string[] = [];
  const first = track[0];
  if (first.t > 0) parts.push(`0%{${decl(first.v)};animation-timing-function:steps(1,end)}`);
  track.forEach((k, i) => {
    const next = track[i + 1];
    parts.push(`${pct(k.t, D)}{${decl(k.v)};animation-timing-function:${timing(next)}}`);
  });
  const last = track.at(-1)!;
  if (last.t < D) parts.push(`100%{${decl(last.v)}}`);
  return parts.join("");
}

/** Builds a self-contained animated SVG: CSS keyframes for opacity, drawing and motion; SMIL for shape morphs. */
export function exportAnimatedSvg(
  scene: Scene,
  longSide = 1000,
  fonts = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" },
  o: { transparent?: boolean; pass?: RenderPass } = {},
): string {
  const { W, H } = outputSize(scene, longSide);
  const D = Math.max(0.01, scene.duration);
  const css: string[] = [];
  let uid = 0;
  const anim = (name: string) => `${name} ${n2(D)}s linear 0s ${scene.loop ? "infinite" : "1"} both`;
  const addAnim = (props: string[]) => (props.length ? ` style="animation:${props.join(",")}"` : "");
  const v0 = viewAt(scene, 0, W, H);
  const px = v0.px;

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
    css.push(`@keyframes cam{${frames.join("")}}`);
    camAttr = ` style="animation:${anim("cam")}"`;
  }

  const world: string[] = [];
  const screen: string[] = [];
  const items = scene.items.filter((it) => inPass(it.layer, o.pass)).sort((a, b) => LAYER_ORDER.indexOf(a.layer) - LAYER_ORDER.indexOf(b.layer));

  for (const it of items) {
    const id = `i${uid++}`;
    const props: string[] = [];
    if (it.opacity && it.opacity.length) {
      css.push(`@keyframes ${id}o{${keyframes(it.opacity, D, (v) => `opacity:${n2(v)}`)}}`);
      props.push(anim(`${id}o`));
    }
    const drawAnim = (track: Track<number> | undefined, suffix = "d") => {
      if (!track || track.length < 2) return "";
      css.push(`@keyframes ${id}${suffix}{${keyframes(track, D, (v) => `stroke-dashoffset:${n2(1 - Math.max(0, Math.min(1, v)))}`)}}`);
      return anim(`${id}${suffix}`);
    };
    // Widths are given in output pixels; convert to world units (pathLength-based drawing needs scaling strokes).
    const sw = (w: number) => n2((w * px) / v0.s);
    const nss = "";
    const dashAttr = (dash?: number[]) => (dash ? ` stroke-dasharray="${dash.map((d) => n2((d * px) / v0.s)).join(" ")}"` : "");
    const out = (it.type === "text" && it.screen) ? screen : world;

    switch (it.type) {
      case "path": {
        const d = it.d || it.rings.map((r) => pointsToD(r, it.closed)).join("");
        const g: string[] = [];
        if (it.fill) {
          const fp: string[] = [];
          if (it.fillOpacity && it.fillOpacity.length > 1) {
            css.push(`@keyframes ${id}f{${keyframes(it.fillOpacity, D, (v) => `fill-opacity:${n2(v)}`)}}`);
            fp.push(anim(`${id}f`));
          }
          const fo = it.fillOpacity ? evalNum(it.fillOpacity, 0, 1) : 1;
          g.push(`<path d="${d}" fill="${it.fill}" fill-rule="${it.fillRule ?? "nonzero"}" fill-opacity="${n2(fo)}"${addAnim(fp)}/>`);
        }
        if (it.stroke) {
          const da = it.dash ? "" : drawAnim(it.draw);
          const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
          g.push(`<path d="${d}" fill="none" stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth ?? 1)}"${nss}${dashing}${addAnim(da ? [da] : [])}/>`);
        }
        out.push(`<g${addAnim(props)}>${g.join("")}</g>`);
        break;
      }
      case "morph": {
        const toD = (rings: { x: number; y: number }[][]) => rings.map((r) => pointsToD(r, true)).join("");
        const keys = it.shapes;
        let inner = "";
        if (keys.length > 1) {
          const ts = [0, ...keys.map((k) => k.t), D].filter((t, i, a) => i === 0 || t > a[i - 1] + 1e-6);
          const values: string[] = [];
          const splines: string[] = [];
          for (const t of ts) {
            let i = keys.findIndex((k) => k.t >= t);
            if (i < 0) i = keys.length - 1;
            const exact = keys.find((k) => Math.abs(k.t - t) < 1e-6) ?? (t < keys[0].t ? keys[0] : keys[keys.length - 1]);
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
        const fill = it.fill ? ` fill="${it.fill}"` : ` fill="none"`;
        const stroke = it.stroke ? ` stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth ?? 1)}"${nss}` : "";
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
        const halves = segs.map(([a, b]) => `<path d="M${n2(a.x)} ${n2(a.y)}L${n2(b.x)} ${n2(b.y)}" stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim(da ? [da] : [])}/>`);
        let moveAttr = "";
        if (it.move && it.move.length > 1) {
          const kf = it.move.map((k, i) => `${pct(k.t, D)}{transform:translate(${n2(k.v.x - at.x)}px,${n2(k.v.y - at.y)}px);animation-timing-function:${timing(it.move![i + 1])}}`).join("");
          css.push(`@keyframes ${id}m{${kf}}`);
          props.push(anim(`${id}m`));
          moveAttr = "";
        }
        out.push(`<g fill="none"${moveAttr}${addAnim(props)}>${halves.join("")}</g>`);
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
        out.push(`<path d="${d}" fill="none" stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim([...props, ...(da ? [da] : [])])}/>`);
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
          css.push(`@keyframes ${id}s{${keyframes(it.scale, D, (v) => `transform:scale(${n2(Math.max(0, v))})`)}}`);
          sp.push(anim(`${id}s`));
        }
        const st = it.strokeWidth > 0 ? ` stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth)}"${nss}` : "";
        out.push(`<g${addAnim(props)}>${shape} fill="${it.fill}"${st} style="transform-box:fill-box;transform-origin:center;${sp.length ? `animation:${sp.join(",")}` : ""}"/></g>`);
        break;
      }
      case "seg": {
        const da = it.dash ? "" : drawAnim(it.draw);
        const dashing = da ? ` pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${n2(1 - evalNum(it.draw, 0, 1))}"` : dashAttr(it.dash);
        out.push(`<path d="M${n2(it.a.x)} ${n2(it.a.y)}L${n2(it.b.x)} ${n2(it.b.y)}" fill="none" stroke="${it.stroke}" stroke-width="${sw(it.strokeWidth)}"${nss}${dashing}${addAnim([...props, ...(da ? [da] : [])])}/>`);
        break;
      }
      case "text": {
        const size = it.screen ? it.size * px * 1.15 : (it.size * px) / v0.s;
        const x = it.screen ? it.at.x * W : it.at.x, y = it.screen ? it.at.y * H : it.at.y;
        const anchor = it.align === "center" ? "middle" : it.align === "right" ? "end" : "start";
        const base = it.baseline === "top" ? "hanging" : it.baseline === "bottom" ? "text-after-edge" : "central";
        out.push(`<text x="${n2(x)}" y="${n2(y)}" font-family="${esc(it.mono ? fonts.mono : fonts.sans)}" font-size="${n2(size)}" font-weight="${it.weight ?? 500}" fill="${it.color}" text-anchor="${anchor}" dominant-baseline="${base}"${addAnim(props)}>${esc(it.text)}</text>`);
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
        css.push(`@keyframes ${id}p{${kf.join("")}}`);
        const s = (1.15 * px) / v0.s;
        const glyph =
          it.kind === "tip"
            ? `<circle r="${n2(8 * px / v0.s)}" fill="${it.accent}" opacity="0.45"/><circle r="${n2(2 * px / v0.s)}" fill="#fff"/>`
            : it.kind === "pen"
              ? `<g transform="scale(${n2(s)}) rotate(-45)"><path d="M0 0L-6 -11L-4.5 -20H4.5L6 -11Z" fill="#fff" stroke="#111" stroke-width="1.3"/><path d="M0 0V-9" stroke="#111" stroke-width="1.3"/><circle cy="-10.5" r="1.6" fill="#111"/><rect x="-4.5" y="-24" width="9" height="3.5" fill="#111"/></g>`
              : `<g transform="scale(${n2(s)})"><path d="M0 0V17L4.2 13L7.4 20L10 18.8L6.9 12H12.4Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></g>`;
        out.push(`<g${addAnim(props)}><g style="animation:${anim(`${id}p`)}">${glyph}</g></g>`);
        break;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<style>${css.join("\n")}</style>
${o.transparent ? "" : `<rect width="${W}" height="${H}" fill="${scene.bg}"/>\n`}<g${camAttr}>
${world.join("\n")}
</g>
${screen.join("\n")}
</svg>`;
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
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export type { Item };
