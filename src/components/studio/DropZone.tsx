"use client";

import { useRef, useState } from "react";
import { Upload, ClipboardPaste } from "lucide-react";
import { SAMPLES, type Sample } from "@/lib/samples";
import { cx, Kbd } from "@/components/ui";
import { useIsMac } from "@/lib/hooks";

export async function readSvgFile(f: File): Promise<string> {
  if (!/svg/i.test(f.type) && !/\.svg$/i.test(f.name)) throw new Error(`“${f.name}” isn't an SVG. Export your logo as SVG and try again.`);
  if (f.size > 8 * 1024 * 1024) throw new Error("That SVG is over 8 MB — try exporting it without embedded images.");
  return f.text();
}

export function DropZone({
  onSvg,
  onSample,
  error,
}: {
  onSvg: (svg: string, name: string) => void;
  onSample: (s: Sample) => void;
  error: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const shown = localError ?? error;
  const mac = useIsMac();

  const take = async (f: File | undefined) => {
    if (!f) return;
    try {
      setLocalError(null);
      onSvg(await readSvgFile(f), f.name.replace(/\.svg$/i, ""));
    } catch (e) {
      setLocalError((e as Error).message);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-3xl flex-col items-center justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <h1 className="text-[clamp(28px,4.4vw,44px)] leading-[1.05] font-semibold tracking-[-0.025em] text-balance text-ink">
          Show how your logo was built
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-[15px] leading-relaxed text-pretty text-ink-2">
          Drop in an SVG. We find its circles, angles and type metrics, then animate the construction — ready to export as video, GIF or SVG.
        </p>
      </div>

      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
        className={cx(
          "group relative flex w-full flex-col items-center justify-center rounded-[20px] border-[1.5px] border-dashed px-6 py-14 transition-[border-color,background-color,transform] duration-200",
          over ? "scale-[1.01] border-accent bg-accent-soft/60" : "border-line-strong bg-panel/70 hover:border-ink/40 hover:bg-panel",
        )}
      >
        <span className={cx("mb-4 flex size-12 items-center justify-center rounded-2xl transition-colors", over ? "bg-accent text-white" : "bg-ink text-white")}>
          <Upload className="size-5" strokeWidth={2} />
        </span>
        <span className="text-[17px] font-semibold text-ink">{over ? "Drop to start" : "Drop your logo SVG here"}</span>
        <span className="mt-1.5 text-sm text-muted">
          or <span className="font-medium text-ink underline decoration-line-strong underline-offset-4 group-hover:decoration-ink">choose a file</span>
        </span>
        <span className="mt-5 inline-flex items-center gap-1.5 text-xs text-muted">
          <ClipboardPaste className="size-3.5" /> Paste SVG code anywhere with <Kbd>{mac ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>V</Kbd>
        </span>
      </button>
      <input ref={input} type="file" suppressHydrationWarning accept=".svg,image/svg+xml" className="sr-only" onChange={(e) => take(e.target.files?.[0])} />

      {shown && (
        <p role="alert" className="mt-4 w-full animate-rise rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm text-accent-ink">
          {shown}
        </p>
      )}

      <div className="mt-8 w-full">
        <p className="mb-3 text-center text-xs font-medium tracking-[0.06em] text-muted uppercase">Or try a sample</p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSample(s)}
              className="group flex flex-col items-center rounded-xl border border-line bg-panel p-3 text-left shadow-card transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-line-strong active:translate-y-0"
            >
              <span className="flex h-14 w-full items-center justify-center" aria-hidden>
                <span className="block h-11 w-20 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: s.svg }} />
              </span>
              <span className="mt-2 w-full truncate text-[13px] font-medium text-ink">{s.name}</span>
              <span className="w-full truncate text-xs text-muted">{s.note}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="mt-10 max-w-md text-center text-xs leading-relaxed text-muted text-pretty">
        Everything runs in your browser — your logo never leaves this device. Live text in SVGs must be converted to outlines first (Figma: <em>Flatten</em>, Illustrator: <em>Create Outlines</em>).
      </p>
    </div>
  );
}
