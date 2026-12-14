"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, FileCode2, Film, Flag, ImageIcon, Images, Layers, X } from "lucide-react";
import type { Scene } from "@/lib/engine/scene";
import {
  download,
  exportAnimatedSvg,
  exportGif,
  exportMarkers,
  exportPng,
  exportPngSequence,
  exportVideo,
  outputSize,
  timecode,
  videoSupport,
  type MarkerFormat,
} from "@/lib/engine/export";
import type { RenderPass } from "@/lib/engine/render";
import type { Fonts } from "./Stage";
import { Button, IconButton, Segmented, cx } from "@/components/ui";

type Format = "video" | "frames" | "gif" | "svg" | "png" | "markers";

const FORMATS: { id: Format; name: string; note: string; icon: typeof Film }[] = [
  { id: "video", name: "Video", note: "MP4 or WebM, WebM can be transparent", icon: Film },
  { id: "frames", name: "PNG sequence", note: "Every frame in a ZIP, with alpha", icon: Layers },
  { id: "gif", name: "GIF", note: "Plays almost anywhere, 256 colours", icon: Images },
  { id: "svg", name: "Animated SVG", note: "Small, sharp, plays in any browser", icon: FileCode2 },
  { id: "png", name: "Still image", note: "PNG of the current frame", icon: ImageIcon },
  { id: "markers", name: "Markers", note: "Each step as a marker for your editor", icon: Flag },
];

const SIZES: Record<Format, number[]> = {
  video: [1280, 1920, 3840],
  frames: [1280, 1920, 3840],
  gif: [480, 800, 1200],
  svg: [1000],
  png: [1200, 2400, 4800],
  markers: [],
};

const FPS: Partial<Record<Format, number[]>> = { video: [24, 25, 30, 50, 60], frames: [24, 25, 30, 50, 60], gif: [10, 15, 20, 25], markers: [24, 25, 30, 50, 60] };

/** Formats that can carry an alpha channel. MP4 (H.264) and GIF can't, so they always keep the background. */
const CAN_ALPHA: Partial<Record<Format, true>> = { frames: true, svg: true, png: true, video: true };

const PASSES: { value: RenderPass; label: string; title: string }[] = [
  { value: "full", label: "Everything", title: "Logo and construction together" },
  { value: "logo", label: "Logo only", title: "Just the filled and outlined logo" },
  { value: "construction", label: "Construction", title: "Guides, circles, handles and labels, without the logo" },
];

const MARKERS: { value: MarkerFormat; label: string; ext: string; type: string; done: string }[] = [
  { value: "edl", label: "Resolve EDL", ext: "edl", type: "text/plain", done: "EDL saved. In Resolve: Timeline › Import › Timeline Markers from EDL." },
  { value: "csv", label: "CSV", ext: "csv", type: "text/csv", done: "CSV saved. Works with Premiere marker importers and spreadsheets." },
  { value: "youtube", label: "YouTube", ext: "txt", type: "text/plain", done: "Chapters saved. Paste them into your video description." },
  { value: "json", label: "JSON", ext: "json", type: "application/json", done: "JSON saved. Use it in After Effects scripts or your own tools." },
];

export function ExportDialog({ open, onClose, scene, t, name, fonts }: { open: boolean; onClose: () => void; scene: Scene; t: number; name: string; fonts: Fonts }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<Format>("video");
  const [size, setSize] = useState<Record<Format, number>>({ video: 1920, frames: 1920, gif: 800, svg: 1000, png: 2400, markers: 0 });
  const [fps, setFps] = useState<Partial<Record<Format, number>>>({ video: 30, frames: 30, gif: 20, markers: 30 });
  const [transparent, setTransparent] = useState(false);
  const [pass, setPass] = useState<RenderPass>("full");
  const [markerFormat, setMarkerFormat] = useState<MarkerFormat>("edl");
  const [container, setContainer] = useState<"mp4" | "webm">("mp4");
  const [support, setSupport] = useState<{ mp4: boolean; webm: boolean } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      setDone(null);
      setError(null);
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    if (!open || support) return;
    videoSupport().then((s) => {
      setSupport(s);
      if (!s.mp4 && s.webm) setContainer("webm");
    });
  }, [open, support]);

  const base = (name || "logo").replace(/[^\w-]+/g, "-").toLowerCase();
  const { W, H } = outputSize(scene, size[format]);
  const canVideo = !support || support.mp4 || support.webm;
  const canAlpha = !!CAN_ALPHA[format] && !(format === "video" && support && !support.webm);
  const alpha = transparent && canAlpha;
  // transparent video only exists as WebM (VP9 alpha)
  const videoContainer = alpha ? "webm" : container;
  const rate = fps[format] ?? 30;
  const render = { fonts, transparent: alpha, pass };
  const suffix = pass === "full" ? "" : `-${pass}`;
  const frameCount = Math.max(1, Math.round(scene.duration * rate));

  const run = async () => {
    setError(null);
    setDone(null);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    setProgress(0);
    try {
      if (format === "png") {
        download(`${base}${suffix}.png`, await exportPng(scene, t, size.png, render));
        setDone("PNG saved to your downloads.");
      } else if (format === "svg") {
        download(`${base}${suffix}-animated.svg`, exportAnimatedSvg(scene, size.svg, fonts, { transparent: alpha, pass }), "image/svg+xml");
        setDone("Animated SVG saved to your downloads.");
      } else if (format === "gif") {
        download(`${base}${suffix}.gif`, await exportGif(scene, { longSide: size.gif, fps: rate, onProgress: setProgress, signal, render: { ...render, transparent: false } }));
        setDone("GIF saved to your downloads.");
      } else if (format === "frames") {
        const name = `${base}${suffix}`;
        download(`${name}-${rate}fps.zip`, await exportPngSequence(scene, { longSide: size.frames, fps: rate, name, onProgress: setProgress, signal, render }));
        setDone(`${frameCount} frames saved as a ZIP. Import them as an image sequence at ${rate} fps.`);
      } else if (format === "markers") {
        const m = MARKERS.find((x) => x.value === markerFormat)!;
        download(`${base}-markers.${m.ext}`, exportMarkers(scene, markerFormat, rate, name || "Logo"), m.type);
        setDone(m.done);
      } else {
        const blob = await exportVideo(scene, { format: videoContainer, longSide: size.video, fps: rate, onProgress: setProgress, signal, render });
        download(`${base}${suffix}.${videoContainer}`, blob);
        setDone(`${videoContainer.toUpperCase()} saved to your downloads.`);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message || "Export failed.");
    } finally {
      setProgress(null);
      abort.current = null;
    }
  };

  const copySvg = async () => {
    try {
      await navigator.clipboard.writeText(exportAnimatedSvg(scene, size.svg, fonts, { transparent: alpha, pass }));
      setDone("SVG code copied. Paste it into HTML, Figma or Webflow.");
    } catch {
      setError("Your browser blocked clipboard access. Use Download instead.");
    }
  };

  const busy = progress !== null;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onClose();
      }}
      className="m-auto w-[min(520px,calc(100vw-24px))] rounded-2xl bg-panel p-0 text-ink shadow-pop backdrop:bg-ink/30 backdrop:backdrop-blur-[2px] open:animate-rise"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-semibold">Export</h2>
          <p className="tabular text-xs text-muted">
            {scene.duration.toFixed(1)}s · {scene.loop ? "loops" : "plays once"}
          </p>
        </div>
        <IconButton label="Close" onClick={onClose} disabled={busy}>
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="max-h-[min(640px,calc(100dvh-160px))] space-y-4 overflow-y-auto p-5">
        <div role="radiogroup" aria-label="Format" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {FORMATS.map((f) => {
            const on = format === f.id;
            const disabled = f.id === "video" && !canVideo;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled || busy}
                onClick={() => setFormat(f.id)}
                className={cx(
                  "flex items-start gap-2.5 rounded-xl p-3 text-left ring-1 transition-[box-shadow,background-color] duration-150 disabled:opacity-45",
                  on ? "bg-sunken ring-2 ring-ink" : "ring-line hover:ring-line-strong",
                )}
              >
                <f.icon className={cx("mt-0.5 size-4 shrink-0", on ? "text-ink" : "text-muted")} />
                <span>
                  <span className="block text-[13px] font-semibold">{f.name}</span>
                  <span className="block text-xs leading-snug text-muted">{disabled ? "Not supported in this browser" : f.note}</span>
                </span>
              </button>
            );
          })}
        </div>

        {format === "video" && support && (
          <Segmented<"mp4" | "webm">
            label="Video format"
            size="sm"
            value={videoContainer}
            onChange={(v) => {
              setContainer(v);
              if (v === "mp4") setTransparent(false);
            }}
            options={[
              ...(support.mp4 ? [{ value: "mp4" as const, label: "MP4 (H.264)" }] : []),
              ...(support.webm ? [{ value: "webm" as const, label: "WebM" }] : []),
            ]}
          />
        )}

        {SIZES[format].length > 1 && (
          <Field label="Size">
            <Segmented<string>
              label="Size"
              size="sm"
              value={String(size[format])}
              onChange={(v) => setSize({ ...size, [format]: +v })}
              options={SIZES[format].map((s) => {
                const o = outputSize(scene, s);
                return { value: String(s), label: `${o.W}×${o.H}` };
              })}
            />
          </Field>
        )}

        {format === "markers" ? (
          <Field label="Marker file">
            <Segmented<MarkerFormat> label="Marker file" size="sm" value={markerFormat} onChange={setMarkerFormat} options={MARKERS.map(({ value, label }) => ({ value, label }))} />
            <ol className="mt-2.5 divide-y divide-line rounded-lg bg-sunken text-xs ring-1 ring-line">
              {scene.chapters.length ? (
                [...scene.chapters]
                  .sort((a, b) => a.t - b.t)
                  .map((c, i) => (
                    <li key={i} className="flex items-center gap-3 px-3 py-1.5">
                      <span className="tabular font-mono text-muted">{timecode(c.t, rate)}</span>
                      <span>{c.label}</span>
                    </li>
                  ))
              ) : (
                <li className="px-3 py-1.5 text-muted">This style has no chapters to mark.</li>
              )}
            </ol>
          </Field>
        ) : (
          <>
            <Field label="Layers" hint={pass === "full" ? undefined : "Export each layer on its own, then stack them in your editor to style them separately."}>
              <Segmented<RenderPass> label="Layers" size="sm" value={pass} onChange={setPass} options={PASSES} />
            </Field>
            {format !== "gif" && (
              <Field label="Background" hint={!canAlpha ? "This browser can't encode transparent video. Use a PNG sequence." : alpha && format === "video" ? "Transparent video is saved as WebM (VP9 with alpha)." : undefined}>
                <Segmented<string>
                  label="Background"
                  size="sm"
                  value={alpha ? "clear" : "solid"}
                  onChange={(v) => setTransparent(v === "clear")}
                  options={[
                    { value: "solid", label: "Solid" },
                    ...(canAlpha ? [{ value: "clear", label: "Transparent" }] : []),
                  ]}
                />
              </Field>
            )}
          </>
        )}

        {FPS[format] && (
          <Field label="Frame rate">
            <Segmented<string>
              label="Frame rate"
              size="sm"
              value={String(rate)}
              onChange={(v) => setFps({ ...fps, [format]: +v })}
              options={FPS[format]!.map((f) => ({ value: String(f), label: `${f}` }))}
            />
          </Field>
        )}

        {busy && (
          <div aria-live="polite">
            <div className="mb-1 flex justify-between text-xs text-muted">
              <span>Rendering {Math.round((progress ?? 0) * 100)}%</span>
              <span className="tabular font-mono">
                {W}×{H}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-ink transition-[width] duration-150" style={{ width: `${(progress ?? 0) * 100}%` }} />
            </div>
          </div>
        )}
        {done && !busy && (
          <p role="status" className="flex animate-rise items-center gap-2 rounded-lg bg-[#e7f3ec] px-3 py-2 text-xs text-ok">
            <Check className="size-3.5" /> {done}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent-ink">
            {error}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line bg-sunken px-5 py-3">
        {format === "svg" ? (
          <Button size="sm" variant="ghost" onClick={copySvg} disabled={busy}>
            <Copy className="size-3.5" /> Copy code
          </Button>
        ) : (
          <span className="tabular font-mono text-xs text-muted">
            {format === "markers"
              ? `${scene.chapters.length} markers · ${rate} fps`
              : `${W}×${H}${format === "png" ? "" : ` · ${rate} fps · ${frameCount} frames`}`}
          </span>
        )}
        {busy ? (
          <Button size="sm" onClick={() => abort.current?.abort()}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={run}>
            Download {format === "video" ? videoContainer.toUpperCase() : format === "frames" ? "ZIP" : format === "markers" ? "markers" : format.toUpperCase()}
          </Button>
        )}
      </div>
    </dialog>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px]">{label}</p>
      {children}
      {hint && <p className="mt-1.5 text-xs leading-snug text-muted">{hint}</p>}
    </div>
  );
}
