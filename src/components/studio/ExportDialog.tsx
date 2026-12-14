"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Copy, FileCode2, Film, ImageIcon, Images, X } from "lucide-react";
import type { Clock } from "@/lib/clock";
import type { Scene } from "@/lib/engine/scene";
import type { Aspect, Options } from "@/lib/engine/options";
import { renderFrame, type RenderPass } from "@/lib/engine/render";
import {
  ExportError,
  download,
  estimateGifBytes,
  exportAnimatedSvg,
  exportGif,
  exportMarkers,
  exportPng,
  exportPngSequence,
  exportVideo,
  gifFrameCount,
  outputSize,
  videoSizeSupport,
  type MarkerFormat,
  type VideoFormat,
} from "@/lib/engine/export";
import {
  DEFAULT_EXPORT_SETTINGS,
  FPS,
  PRESETS,
  applyPreset,
  exportFileName,
  frameMatchesAspect,
  loadExportSettings,
  matchPreset,
  nearestSupported,
  saveExportSettings,
  sizeOptions,
  type ExportKind,
  type ExportSettings,
  type Preset,
} from "@/lib/engine/presets";
import type { Fonts } from "./Stage";
import { Button, IconButton, Segmented, Spinner, Switch, cx } from "@/components/ui";

const FORMATS: { id: ExportKind; name: string; note: string; icon: typeof Film }[] = [
  { id: "video", name: "Video", note: "MP4, WebM or a PNG sequence for your editor", icon: Film },
  { id: "gif", name: "GIF", note: "Plays almost anywhere, 256 colours", icon: Images },
  { id: "svg", name: "Animated SVG", note: "Small, sharp, plays in any browser", icon: FileCode2 },
  { id: "png", name: "Still image", note: "PNG of one frame", icon: ImageIcon },
];

const SHAPES: { value: Aspect; label: string; title: string }[] = [
  { value: "16:9", label: "16:9", title: "Landscape video" },
  { value: "1:1", label: "1:1", title: "Square post" },
  { value: "4:5", label: "4:5", title: "Portrait post" },
  { value: "9:16", label: "9:16", title: "Story / Reel" },
  { value: "logo", label: "Fit", title: "Tight around the logo" },
];

/** Frames times pixels above which a GIF gets heavy (about 6 MB and a slow export). */
const GIF_HEAVY = 300e6;

const FAILED: Record<ExportKind, string> = {
  video: "The video export stopped partway. Try a smaller size or the other video format.",
  gif: "The GIF export stopped partway. Try a smaller size or a lower frame rate.",
  svg: "Couldn't create the SVG. Try again.",
  png: "Couldn't create the image. Try a smaller size.",
};

const PASSES: { value: RenderPass; label: string; title: string }[] = [
  { value: "full", label: "Everything", title: "Logo and construction together" },
  { value: "logo", label: "Logo only", title: "Just the filled and outlined logo" },
  { value: "construction", label: "Construction", title: "Guides, circles, handles and labels, without the logo" },
];

const MARKERS: { value: MarkerFormat; label: string; ext: string; type: string; done: string }[] = [
  { value: "edl", label: "Resolve EDL", ext: "edl", type: "text/plain", done: "Markers saved. In Resolve: Timeline › Import › Timeline Markers from EDL." },
  { value: "csv", label: "CSV", ext: "csv", type: "text/csv", done: "Markers saved as CSV." },
  { value: "youtube", label: "YouTube", ext: "txt", type: "text/plain", done: "Chapters saved. Paste them into your video description." },
  { value: "json", label: "JSON", ext: "json", type: "application/json", done: "Markers saved as JSON." },
];

const CHECKER = "repeating-conic-gradient(#e5e1d8 0% 25%, #ffffff 0% 50%) 0 0 / 12px 12px";

const secs = (t: number) => `${t.toFixed(1)}s`;
const megabytes = (bytes: number) => {
  const mb = bytes / 1e6;
  return mb < 1 ? "under 1 MB" : `about ${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
};
const noSubscription = () => () => {};
const other = (f: VideoFormat): VideoFormat => (f === "mp4" ? "webm" : "mp4");
const upper = (f: VideoFormat) => (f === "mp4" ? "MP4" : "WebM");

/**
 * The export settings last used in this browser. They are read from storage on first use and written on every
 * change. The server and the first client render use the defaults, so saved settings never break hydration.
 */
const settingsStore = (() => {
  let current: ExportSettings | null = null;
  const subscribers = new Set<() => void>();
  return {
    subscribe: (cb: () => void) => {
      subscribers.add(cb);
      return () => {
        subscribers.delete(cb);
      };
    },
    get: () => (current ??= loadExportSettings()),
    server: () => DEFAULT_EXPORT_SETTINGS,
    set: (next: ExportSettings) => {
      current = next;
      saveExportSettings(next);
      subscribers.forEach((cb) => cb());
    },
  };
})();

type Probe = { key: string } & Record<VideoFormat, boolean[]>;

export function ExportDialog({
  open,
  onClose,
  scene,
  clock,
  name,
  fonts,
  options,
  onOptions,
}: {
  open: boolean;
  onClose: () => void;
  scene: Scene;
  clock: Clock;
  name: string;
  fonts: Fonts;
  options: Options;
  /** Changes the animation's settings. The dialog only ever changes `aspect`. */
  onOptions: (patch: Partial<Options>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const s = useSyncExternalStore(settingsStore.subscribe, settingsStore.get, settingsStore.server);
  // The scene that was on screen when this dialog last changed the shape. It is out of date until a new one arrives.
  const [outdated, setOutdated] = useState<Scene | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [pass, setPass] = useState<RenderPass>("full");
  const [sequence, setSequence] = useState(false);
  const [markerFmt, setMarkerFmt] = useState<MarkerFormat>("edl");

  // The playhead only matters while the dialog is open, so don't re-render on every tick while it is closed.
  const now = useSyncExternalStore(open ? clock.subscribe : noSubscription, () => clock.t, () => 0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  // Hold the animation still while the dialog is open, so "current frame" is the frame on screen.
  useEffect(() => {
    if (!open) return;
    const wasPlaying = clock.playing;
    clock.pause();
    return () => {
      if (wasPlaying) clock.play();
    };
  }, [open, clock]);

  // However the dialog goes away (button, Escape, unmount), a running export stops with it.
  useEffect(() => {
    if (!open) return;
    return () => abort.current?.abort();
  }, [open]);

  const aspect = options.aspect;
  const ratio = scene.frame.w / scene.frame.h;
  // The scene is rebuilt a moment after the shape changes. Until it has the requested shape, nothing is exported.
  const ready = scene !== outdated && frameMatchesAspect(scene.frame, aspect);
  const fpsVideo = s.fps.video;

  // Ask the browser which exact video sizes it can encode, before anyone clicks Download.
  const probeKey = `${sizeOptions("video", aspect, ratio).map((z) => `${z.W}x${z.H}`).join(",")}@${fpsVideo}`;
  useEffect(() => {
    if (!open) return;
    let live = true;
    videoSizeSupport(sizeOptions("video", aspect, ratio), fpsVideo)
      .then((r) => {
        if (live) setProbe({ key: probeKey, ...r });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [open, aspect, ratio, fpsVideo, probeKey]);

  const support = probe && probe.key === probeKey ? probe : null;
  const any = (f: VideoFormat) => !support || support[f].some(Boolean);
  const canVideo = any("mp4") || any("webm");
  const fmt: ExportKind = s.kind === "video" && !canVideo ? "gif" : s.kind;
  const kind: VideoFormat = any(s.container) ? s.container : other(s.container);
  const sizes = sizeOptions(fmt, aspect, ratio);
  const want = Math.min(s.size[fmt], sizes.length - 1);
  const sizeOk = (i: number, f: VideoFormat = kind) => fmt !== "video" || !support || support[f][i];
  // When the browser can't encode the chosen video size, the nearest one it can encode is used instead.
  const usable = fmt === "video" && support ? nearestSupported(support[kind], want) : want;
  const blocked = usable < 0;
  const at = blocked ? want : usable;
  const out = sizes[at];
  const { W, H } = out;
  // A destination stays picked while the shape and the settings still add up to it.
  const preset = fmt === s.kind ? matchPreset(s, aspect) : null;

  const stillT = s.still === "final" ? scene.duration : Math.min(now, scene.duration);
  const pv = outputSize(scene, 288);
  const fpsNow = fmt === "gif" ? s.fps.gif : fpsVideo;
  const gifFrames = gifFrameCount(scene.duration, s.fps.gif);
  const busy = progress !== null;
  const transparent = s.transparent;
  // Transparent video only exists as WebM (VP9 with alpha); a PNG sequence keeps alpha in every frame.
  const videoKind: VideoFormat = fmt === "video" && transparent && !sequence ? "webm" : kind;
  const passSlug = pass === "full" ? "" : `-${pass}`;
  const fileName = (ext: string) => exportFileName(name, { slug: preset?.slug, W, H, ext }).replace(new RegExp(`\\.${ext}$`), `${passSlug}.${ext}`);

  useEffect(() => {
    const c = preview.current;
    if (!open || fmt !== "png" || !c) return;
    const g = c.getContext("2d");
    if (g) renderFrame(g, scene, stillT, c.width, c.height, { fonts, transparent, pass });
  }, [open, fmt, scene, stillT, fonts, transparent, pass, pv.W, pv.H]);

  const change = (patch: Partial<ExportSettings>) => {
    setDone(null);
    setError(null);
    settingsStore.set({ ...s, ...patch });
  };

  const reshape = (next: Aspect) => {
    if (next === aspect) return;
    setDone(null);
    setError(null);
    setOutdated(scene);
    onOptions({ aspect: next });
  };

  const pick = (p: Preset) => {
    const next = applyPreset(p, s);
    change(next.settings);
    reshape(next.aspect);
  };

  const cancel = () => {
    abort.current?.abort();
    abort.current = null;
    setProgress(null);
  };

  const close = () => {
    cancel();
    setDone(null);
    setError(null);
    onClose();
  };

  const run = async () => {
    // `out` was worked out for this scene, and only a scene that has the requested shape gets exported
    if (abort.current || blocked || !ready) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const signal = ctrl.signal;
    setError(null);
    setDone(null);
    setProgress(0);
    try {
      let file: { name: string; data: Blob | string; type?: string; saved: string };
      if (fmt === "png") {
        // read the clock now: this is the frame on screen at the moment of the click
        const t = s.still === "final" ? scene.duration : Math.min(clock.t, scene.duration);
        file = { name: fileName("png"), data: await exportPng(scene, t, out, { fonts, transparent, pass }), saved: "PNG saved to your downloads." };
      } else if (fmt === "svg") {
        file = { name: fileName("svg"), data: exportAnimatedSvg(scene, out, fonts, { transparent, pass }), type: "image/svg+xml", saved: "Animated SVG saved to your downloads." };
      } else if (fmt === "gif") {
        const data = await exportGif(scene, { size: out, fps: s.fps.gif, onProgress: setProgress, signal, render: { fonts, pass } });
        file = { name: fileName("gif"), data, saved: `GIF saved to your downloads (${megabytes(data.size).replace("about ", "")}).` };
      } else if (sequence) {
        const base = fileName("zip").replace(/\.zip$/, "");
        const data = await exportPngSequence(scene, { size: out, fps: fpsVideo, name: base, onProgress: setProgress, signal, render: { fonts, transparent, pass } });
        const count = Math.max(1, Math.round(scene.duration * fpsVideo));
        file = { name: `${base}-${fpsVideo}fps.zip`, data, saved: `${count} frames saved as a ZIP. Import them as an image sequence at ${fpsVideo} fps.` };
      } else {
        const data = await exportVideo(scene, { format: videoKind, size: out, fps: fpsVideo, onProgress: setProgress, signal, render: { fonts, transparent: transparent && videoKind === "webm", pass } });
        file = { name: fileName(videoKind), data, saved: `${upper(videoKind)} saved to your downloads.` };
      }
      // cancelled or closed while the file was being finished: don't save anything
      if (signal.aborted) return;
      download(file.name, file.data, file.type);
      setDone(file.saved);
    } catch (e) {
      if (signal.aborted || (e as Error)?.name === "AbortError") return;
      console.error(e);
      setError(e instanceof ExportError ? e.message : FAILED[fmt]);
    } finally {
      // a newer export may already own these if this one was cancelled
      if (abort.current === ctrl) {
        abort.current = null;
        setProgress(null);
      }
    }
  };

  const copySvg = async () => {
    if (!ready) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(exportAnimatedSvg(scene, out, fonts, { transparent, pass }));
      setDone("SVG code copied. Paste it into HTML, Figma or Webflow.");
    } catch {
      setError("Your browser blocked clipboard access. Use Download instead.");
    }
  };

  const saveMarkers = () => {
    const m = MARKERS.find((x) => x.value === markerFmt)!;
    const base = (name || "logo").replace(/[^\w-]+/g, "-").toLowerCase();
    download(`${base}-markers.${m.ext}`, exportMarkers(scene, markerFmt, fpsVideo, name || "Logo"), m.type);
    setError(null);
    setDone(m.done);
  };

  const transparentSwitch = (hint: string) => <Switch label="Transparent background" hint={hint} checked={transparent} onChange={(v) => change({ transparent: v })} />;
  const chip = (on: boolean) =>
    cx(
      "h-8 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap ring-1 transition-[box-shadow,background-color,color] duration-150 disabled:opacity-45",
      on ? "bg-sunken text-ink ring-2 ring-ink" : "text-ink-2 ring-line hover:text-ink hover:ring-line-strong",
    );

  return (
    <dialog
      ref={ref}
      onClose={close}
      onCancel={(e) => {
        // Escape during an export cancels the export and keeps the dialog. Chrome closes the dialog on a second
        // Escape whatever we do here; onClose then stops the export.
        if (busy) {
          e.preventDefault();
          cancel();
        }
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) close();
      }}
      // `open:flex`, not `flex`: a closed dialog must stay hidden. The middle part scrolls on short screens.
      className="m-auto max-h-[calc(100dvh-24px)] w-[min(520px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl bg-panel p-0 text-ink shadow-pop backdrop:bg-ink/30 backdrop:backdrop-blur-[2px] open:flex open:animate-rise"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-line px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-semibold">Export</h2>
          <p className="tabular text-xs text-muted">
            {secs(scene.duration)} · {scene.loop ? "loops" : "plays once"}
          </p>
        </div>
        <IconButton label="Close" onClick={close} disabled={busy}>
          <X className="size-4" />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
        <div>
          <p className="mb-1.5 text-[13px]">Where is it going?</p>
          <div role="radiogroup" aria-label="Where is it going?" className="flex flex-wrap gap-1.5 p-px">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={preset === p} disabled={busy} onClick={() => pick(p)} className={chip(preset === p)}>
                {p.name}
              </button>
            ))}
            {!preset && (
              <button type="button" role="radio" aria-checked disabled={busy} className={chip(true)}>
                Custom
              </button>
            )}
          </div>
          <p className="mt-1.5 text-xs leading-snug text-muted">{preset ? preset.note : "Your own mix of the settings below."}</p>
        </div>

        <div>
          <p className="mb-1.5 text-[13px]">File type</p>
          <div role="radiogroup" aria-label="File type" className="grid grid-cols-2 gap-2 p-px">
            {FORMATS.map((f) => {
              const on = fmt === f.id;
              const disabled = f.id === "video" && !canVideo;
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled || busy}
                  onClick={() => change({ kind: f.id })}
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
        </div>

        <fieldset disabled={busy} className="min-w-0 space-y-4 disabled:opacity-60">
          {fmt === "video" && support && (
            <div>
              <Segmented<VideoFormat>
                label="Video format"
                size="sm"
                value={kind}
                onChange={(v) => change({ container: v })}
                options={[
                  ...(any("mp4") ? [{ value: "mp4" as const, label: "MP4 (H.264)" }] : []),
                  ...(any("webm") ? [{ value: "webm" as const, label: "WebM" }] : []),
                ]}
              />
              {kind !== s.container && (
                <p role="status" className="mt-1.5 text-xs text-accent-ink">
                  This browser can&apos;t make {upper(s.container)}, so you get {upper(kind)}. Try another browser if you need {upper(s.container)}.
                </p>
              )}
            </div>
          )}

          {fmt === "png" && (
            <div className="flex items-center gap-3">
              <canvas
                ref={preview}
                width={pv.W}
                height={pv.H}
                aria-label={`Preview of the frame at ${secs(stillT)}`}
                role="img"
                style={{ width: pv.W / 2, height: pv.H / 2, background: transparent ? CHECKER : undefined }}
                className="shrink-0 rounded-lg ring-1 ring-line"
              />
              <div className="min-w-0 flex-1">
                <p className="mb-1.5 text-[13px]">Frame</p>
                <Segmented<ExportSettings["still"]>
                  label="Frame"
                  size="sm"
                  value={s.still}
                  onChange={(v) => change({ still: v })}
                  options={[
                    { value: "current", label: "Current", title: "The frame on screen right now" },
                    { value: "final", label: "Final", title: "The last frame of the animation" },
                  ]}
                />
                <p className="tabular mt-1.5 text-xs text-muted">
                  {s.still === "final" ? "The last frame" : "The frame on screen now"}, at {secs(stillT)} of {secs(scene.duration)}.
                </p>
              </div>
            </div>
          )}

          <div>
            <p className="mb-1.5 text-[13px]">Shape</p>
            <Segmented<Aspect> label="Shape" size="sm" value={aspect} onChange={reshape} options={SHAPES} />
          </div>

          {sizes.length > 1 && (
            <div>
              <p className="mb-1.5 text-[13px]">Size</p>
              <Segmented<string>
                label="Size"
                size="sm"
                value={String(at)}
                onChange={(v) => change({ size: { ...s.size, [fmt]: +v } })}
                options={sizes.map((o, i) => {
                  const off = !sizeOk(i);
                  return {
                    value: String(i),
                    label: off ? <span className="line-through opacity-60">{`${o.W}×${o.H}`}</span> : `${o.W}×${o.H}`,
                    title: off ? `This browser can't make ${upper(kind)} video at this size` : undefined,
                  };
                })}
              />
              {at !== want && (
                <p role="status" className="mt-1.5 text-xs text-accent-ink">
                  This browser can&apos;t make {upper(kind)} video at {sizes[want].W}×{sizes[want].H}. You get {W}×{H}, the nearest size it can make.
                  {sizeOk(want, other(kind)) && any(other(kind)) ? ` ${upper(other(kind))} works at the full size.` : ""}
                </p>
              )}
            </div>
          )}

          {(fmt === "video" || fmt === "gif") && (
            <div>
              <p className="mb-1.5 text-[13px]">Frame rate</p>
              <Segmented<string>
                label="Frame rate"
                size="sm"
                value={String(fpsNow)}
                onChange={(v) => change({ fps: { ...s.fps, [fmt]: +v } })}
                options={FPS[fmt].map((f) => ({ value: String(f), label: `${f} fps` }))}
              />
              {fmt === "gif" && (
                <p className={cx("mt-1.5 text-xs", W * H * gifFrames > GIF_HEAVY ? "text-warn" : "text-muted")}>
                  {gifFrames} frames, {megabytes(estimateGifBytes(W, H, gifFrames))} as a rough guide.
                  {W * H * gifFrames > GIF_HEAVY && " That is a heavy GIF and it will take a while to make. A smaller size or a lower frame rate helps."}
                </p>
              )}
            </div>
          )}

          {fmt === "video" && (
            <div>
              <p className="mb-1.5 text-[13px]">Save as</p>
              <Segmented<string>
                label="Save as"
                size="sm"
                value={sequence ? "seq" : "file"}
                onChange={(v) => setSequence(v === "seq")}
                options={[
                  { value: "file", label: "Video file" },
                  { value: "seq", label: "PNG sequence (ZIP)", title: "Every frame as a numbered PNG, for After Effects, Premiere, Resolve or Final Cut" },
                ]}
              />
            </div>
          )}

          <div>
            <p className="mb-1.5 text-[13px]">Layers</p>
            <Segmented<RenderPass> label="Layers" size="sm" value={pass} onChange={setPass} options={PASSES} />
            {pass !== "full" && <p className="mt-1.5 text-xs text-muted">Export each layer on its own, then stack them in your editor to style them separately.</p>}
          </div>

          {fmt === "video" &&
            transparentSwitch(sequence ? "Every PNG keeps its alpha channel" : "Saved as WebM with an alpha channel. MP4 can't be transparent.")}
          {fmt === "png" && transparentSwitch("Leaves out the background colour")}
          {fmt === "svg" && transparentSwitch("Leaves out the background, so the page shows through")}

          {fmt === "video" && scene.chapters.length > 0 && (
            <div>
              <p className="mb-1.5 text-[13px]">Markers for your editor</p>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Segmented<MarkerFormat> label="Marker file" size="sm" value={markerFmt} onChange={setMarkerFmt} options={MARKERS.map(({ value, label }) => ({ value, label }))} />
                </div>
                <Button size="sm" variant="ghost" onClick={saveMarkers} disabled={busy}>
                  Download
                </Button>
              </div>
              <p className="mt-1.5 text-xs text-muted">Each step of the animation ({scene.chapters.map((c) => c.label).join(", ")}) as a marker, timed at {fpsVideo} fps.</p>
            </div>
          )}
        </fieldset>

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
            <Check className="size-3.5 shrink-0" /> {done}
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent-ink">
            {error}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-line bg-sunken px-5 py-3">
        {!ready ? (
          <span role="status" className="flex items-center gap-1.5 text-xs text-muted">
            <Spinner className="size-3.5" /> Updating preview
          </span>
        ) : fmt === "svg" ? (
          <Button size="sm" variant="ghost" onClick={copySvg} disabled={busy}>
            <Copy className="size-3.5" /> Copy code
          </Button>
        ) : (
          <span className="tabular font-mono text-xs text-muted">
            {W}×{H}
            {fmt === "png" ? ` · ${secs(stillT)}` : ` · ${fpsNow} fps`}
          </span>
        )}
        {busy ? (
          <Button size="sm" onClick={cancel}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={run} disabled={blocked || !ready}>
            Download {fmt === "video" ? (sequence ? "ZIP" : upper(videoKind)) : fmt === "svg" ? "SVG" : fmt.toUpperCase()}
          </Button>
        )}
      </div>
    </dialog>
  );
}
