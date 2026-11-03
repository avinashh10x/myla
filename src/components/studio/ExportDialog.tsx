"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, FileCode2, Film, ImageIcon, Images, X } from "lucide-react";
import type { Scene } from "@/lib/engine/scene";
import { download, exportAnimatedSvg, exportGif, exportPng, exportVideo, outputSize, videoSupport } from "@/lib/engine/export";
import type { Fonts } from "./Stage";
import { Button, IconButton, Segmented, cx } from "@/components/ui";

type Format = "video" | "gif" | "svg" | "png";

const FORMATS: { id: Format; name: string; note: string; icon: typeof Film }[] = [
  { id: "video", name: "Video", note: "MP4 for anywhere, sharp at any size", icon: Film },
  { id: "gif", name: "GIF", note: "Loops everywhere, 256 colours", icon: Images },
  { id: "svg", name: "Animated SVG", note: "Tiny, crisp, plays in any browser", icon: FileCode2 },
  { id: "png", name: "Still image", note: "PNG of the current frame", icon: ImageIcon },
];

const SIZES: Record<Format, number[]> = { video: [1280, 1920, 3840], gif: [480, 800, 1200], svg: [1000], png: [1200, 2400, 4800] };

export function ExportDialog({ open, onClose, scene, t, name, fonts }: { open: boolean; onClose: () => void; scene: Scene; t: number; name: string; fonts: Fonts }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [format, setFormat] = useState<Format>("video");
  const [size, setSize] = useState<Record<Format, number>>({ video: 1920, gif: 800, svg: 1000, png: 2400 });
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

  const run = async () => {
    setError(null);
    setDone(null);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    setProgress(0);
    try {
      if (format === "png") {
        download(`${base}.png`, await exportPng(scene, t, size.png, { fonts }));
        setDone("PNG saved to your downloads.");
      } else if (format === "svg") {
        download(`${base}-animated.svg`, exportAnimatedSvg(scene, size.svg, fonts), "image/svg+xml");
        setDone("Animated SVG saved to your downloads.");
      } else if (format === "gif") {
        download(`${base}.gif`, await exportGif(scene, { longSide: size.gif, onProgress: setProgress, signal, render: { fonts } }));
        setDone("GIF saved to your downloads.");
      } else {
        const blob = await exportVideo(scene, { format: container, longSide: size.video, onProgress: setProgress, signal, render: { fonts } });
        download(`${base}.${container}`, blob);
        setDone(`${container.toUpperCase()} saved to your downloads.`);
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
      await navigator.clipboard.writeText(exportAnimatedSvg(scene, size.svg, fonts));
      setDone("SVG code copied — paste it into HTML, Figma or Webflow.");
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

      <div className="space-y-4 p-5">
        <div role="radiogroup" aria-label="Format" className="grid grid-cols-2 gap-2">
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
            value={container}
            onChange={setContainer}
            options={[
              ...(support.mp4 ? [{ value: "mp4" as const, label: "MP4 (H.264)" }] : []),
              ...(support.webm ? [{ value: "webm" as const, label: "WebM" }] : []),
            ]}
          />
        )}

        {SIZES[format].length > 1 && (
          <div>
            <p className="mb-1.5 text-[13px]">Size</p>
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
          </div>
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
            {W}×{H}
            {format !== "png" && ` · ${format === "gif" ? 20 : 30} fps`}
          </span>
        )}
        {busy ? (
          <Button size="sm" onClick={() => abort.current?.abort()}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={run}>
            Download {format === "video" ? container.toUpperCase() : format === "svg" ? "SVG" : format.toUpperCase()}
          </Button>
        )}
      </div>
    </dialog>
  );
}
