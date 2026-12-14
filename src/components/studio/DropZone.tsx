"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Upload, ClipboardPaste, X } from "lucide-react";
import { SAMPLES, type Sample } from "@/lib/samples";
import { NO_RECENT, clearRecent, recentSnapshot, removeRecent, subscribeRecent, timeAgo, type RecentProject } from "@/lib/project-store";
import { cx, IconButton, Kbd } from "@/components/ui";
import { useIsMac } from "@/lib/hooks";
import { Landing } from "@/components/landing/Landing";

export async function readSvgFile(f: File): Promise<string> {
  if (!/svg/i.test(f.type) && !/\.svg$/i.test(f.name)) throw new Error(`“${f.name}” isn't an SVG. Export your logo as SVG and try again.`);
  if (f.size > 8 * 1024 * 1024) throw new Error("That SVG is over 8 MB. Export it again without embedded images.");
  return f.text();
}

/**
 * A saved logo as an image address. The file came from the user, so it is only ever shown through
 * an <img>: there it cannot run scripts or load anything, which markup put into the page could.
 */
function thumbUrl(svg: string): string {
  // An <img> only draws an SVG that names its namespace; pasted code often leaves it out.
  const named = /<svg[^>]*\sxmlns=/i.test(svg) ? svg : svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(named)}`;
}

const noRecent = () => NO_RECENT;

export function DropZone({
  onSvg,
  onSample,
  onRecent,
  error,
}: {
  onSvg: (svg: string, name: string) => void;
  onSample: (s: Sample) => void;
  onRecent: (r: RecentProject) => void;
  error: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const shown = localError ?? error;
  const mac = useIsMac();
  const errorId = useId();
  // Read from this browser after the page has loaded; the server's HTML never has this row.
  const recent = useSyncExternalStore(subscribeRecent, recentSnapshot, noRecent);
  const thumbs = useMemo(() => new Map(recent.items.map((r) => [r.id, thumbUrl(r.before.svg)])), [recent]);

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
    <main>
      <div id="tool" className="mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-3xl flex-col items-center justify-center px-5 py-8 sm:py-10">
        <div className="mb-8 text-center">
          <h1 className="text-[clamp(28px,4.4vw,44px)] leading-[1.05] font-semibold tracking-[-0.025em] text-balance text-ink">
            Make a logo construction animation from your SVG
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-[15px] leading-relaxed text-pretty text-ink-2">
            Drop in a logo. Construct finds the circles, angles and type metrics behind it, draws the logo grid and animates how it was built. Export as video, GIF or animated SVG. Free, with no account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => input.current?.click()}
          aria-describedby={shown ? errorId : undefined}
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
            "group relative flex w-full flex-col items-center justify-center rounded-[20px] border-[1.5px] border-dashed px-6 py-10 sm:py-14 transition-[border-color,background-color,transform] duration-200",
            over ? "scale-[1.01] border-accent bg-accent-soft/60" : "border-line-strong bg-panel/70 hover:border-ink/40 hover:bg-panel",
          )}
        >
          <span className={cx("mb-4 flex size-12 items-center justify-center rounded-2xl transition-colors", over ? "bg-accent text-white" : "bg-ink text-white")}>
            <Upload className="size-5" strokeWidth={2} aria-hidden />
          </span>
          <span className="text-[17px] font-semibold text-ink">{over ? "Drop to start" : "Drop your logo SVG here"}</span>
          <span className="mt-1.5 text-sm text-ink-2">
            or <span className="font-medium text-ink underline decoration-line-strong underline-offset-4 group-hover:decoration-ink">choose a file</span>
          </span>
          <span className="mt-5 inline-flex items-center gap-1.5 text-xs text-ink-2">
            <ClipboardPaste className="size-3.5" aria-hidden /> Paste SVG code anywhere with <Kbd>{mac ? "⌘" : "Ctrl"}</Kbd>
            <Kbd>V</Kbd>
          </span>
        </button>
        {/* Opened by the button above, so it stays out of the tab order and the accessibility tree. */}
        <input
          ref={input}
          type="file"
          suppressHydrationWarning
          accept=".svg,image/svg+xml"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        {shown && (
          <p id={errorId} role="alert" className="mt-4 w-full animate-rise rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-sm text-accent-ink">
            {shown}
          </p>
        )}

        {recent.items.length > 0 && (
          <section aria-labelledby="recent-title" className="mt-8 w-full animate-fade-in">
            <div className="relative mb-3 flex items-center justify-center">
              <h2 id="recent-title" className="text-xs font-medium tracking-[0.06em] text-ink-2 uppercase">
                Recent
              </h2>
              <button type="button" onClick={() => clearRecent()} className="absolute right-0 rounded px-1 text-xs text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
                Clear all
              </button>
            </div>
            <ul className="flex flex-wrap justify-center gap-2.5">
              {recent.items.map((r) => (
                <li key={r.id} className="relative flex w-[calc(50%-5px)] sm:w-[calc(25%-7.5px)]">
                  <button
                    type="button"
                    onClick={() => onRecent(r)}
                    className="group flex w-full min-w-0 flex-col items-center rounded-xl border border-line bg-panel p-3 text-left shadow-card transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-line-strong active:translate-y-0"
                  >
                    <span className="flex h-14 w-full items-center justify-center" aria-hidden>
                      {/* eslint-disable-next-line @next/next/no-img-element -- a data: address of the user's own file; there is nothing for next/image to optimise */}
                      <img
                        src={thumbs.get(r.id)}
                        alt=""
                        width={80}
                        height={44}
                        draggable={false}
                        className="h-11 w-20 object-contain"
                        onError={(e) => {
                          e.currentTarget.style.visibility = "hidden";
                        }}
                      />
                    </span>
                    <span className="mt-2 w-full truncate text-[13px] font-medium text-ink">{r.before.name}</span>
                    <span className="w-full truncate text-xs text-ink-2">
                      {r.after ? "Before and after · " : ""}
                      {timeAgo(r.at, recent.now)}
                    </span>
                  </button>
                  <span className="absolute top-1 right-1 flex">
                    <IconButton label={`Remove ${r.before.name} from recent`} size="xs" onClick={() => removeRecent(r.id)}>
                      <X className="size-3" />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="samples-title" className="mt-8 w-full">
          <h2 id="samples-title" className="mb-3 text-center text-xs font-medium tracking-[0.06em] text-ink-2 uppercase">
            Or try a sample logo
          </h2>
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SAMPLES.map((s) => (
              <li key={s.id} className="flex">
                <button
                  type="button"
                  onClick={() => onSample(s)}
                  className="group flex w-full flex-col items-center rounded-xl border border-line bg-panel p-3 text-left shadow-card transition-[border-color,transform] duration-150 hover:-translate-y-0.5 hover:border-line-strong active:translate-y-0"
                >
                  <span className="flex h-14 w-full items-center justify-center" aria-hidden>
                    <span className="block h-11 w-20 [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: s.svg }} />
                  </span>
                  <span className="mt-2 w-full truncate text-[13px] font-medium text-ink">{s.name}</span>
                  <span className="w-full truncate text-xs text-ink-2">{s.note}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-10 max-w-lg text-center text-xs leading-relaxed text-ink-2 text-pretty">
          Your logo file stays on this device: import, animation and export all run in your browser. If you connect an AI account, it receives a text description of the shapes, not the file. Convert live text to outlines first (Figma: <em>Flatten</em>, Illustrator: <em>Create Outlines</em>).
        </p>
      </div>
      <Landing />
    </main>
  );
}
