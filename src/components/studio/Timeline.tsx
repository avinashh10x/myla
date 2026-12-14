"use client";

import { memo, useRef, useSyncExternalStore } from "react";
import { Check, Lock, Pause, Play, Repeat, SkipBack } from "lucide-react";
import type { Clock } from "@/lib/clock";
import { IconButton, cx } from "@/components/ui";

const fmt = (t: number) => {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

/** One step of the animation, as the scene lists it. A skipped step sits at the moment it was cut down to. */
type Step = { t: number; label: string; id: string; skipped?: boolean };

export function Timeline({
  clock,
  chapters,
  loop,
  onLoop,
  skipped,
  onSkipped,
}: {
  clock: Clock;
  chapters: Step[];
  loop: boolean;
  onLoop: (v: boolean) => void;
  /** Ids of the steps that are switched off. It may hold ids of other styles; those are kept as they are. */
  skipped: string[];
  onSkipped: (next: string[]) => void;
}) {
  const snap = useSyncExternalStore(clock.subscribe, clock.getSnapshot, clock.getSnapshot);
  const track = useRef<HTMLDivElement>(null);
  const D = clock.duration;
  const pct = (snap.t / D) * 100;
  const wasPlaying = useRef(false);

  const seekFromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    clock.seek(((clientX - r.left) / r.width) * D);
  };

  // only the steps that play get a tick and a name on the track
  const kept = chapters.filter((c) => !c.skipped);
  const current = kept.findLast((c) => c.t <= snap.t + 0.01);

  return (
    <div className="border-t border-line bg-panel">
      <div className="flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <IconButton label="Back to start" onClick={() => clock.seek(0)}>
          <SkipBack className="size-4" />
        </IconButton>
        <button
          type="button"
          aria-label={snap.playing ? "Pause" : "Play"}
          title={snap.playing ? "Pause (Space)" : "Play (Space)"}
          onClick={clock.toggle}
          className="relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-transform duration-150 hover:bg-black active:scale-[0.92] before:absolute before:-inset-1 before:content-['']"
        >
          {snap.playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4 translate-x-px" fill="currentColor" />}
        </button>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex h-4 items-center justify-between text-[11px] leading-none">
            <span className="truncate font-medium text-ink-2">{current?.label ?? " "}</span>
            <span className="tabular shrink-0 font-mono text-muted">
              {fmt(snap.t)} <span className="text-line-strong">/</span> {fmt(D)}
            </span>
          </div>
          <div
            ref={track}
            role="slider"
            tabIndex={0}
            aria-label="Timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(D * 10) / 10}
            aria-valuenow={Math.round(snap.t * 10) / 10}
            aria-valuetext={`${fmt(snap.t)} of ${fmt(D)}${current ? `, ${current.label}` : ""}`}
            className="group relative h-6 cursor-pointer touch-none"
            onPointerDown={(e) => {
              wasPlaying.current = clock.playing;
              clock.pause();
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              seekFromPointer(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons) seekFromPointer(e.clientX);
            }}
            onPointerUp={() => {
              if (wasPlaying.current) clock.play();
              wasPlaying.current = false;
            }}
            onPointerCancel={() => {
              if (wasPlaying.current) clock.play();
              wasPlaying.current = false;
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 1 : 1 / 30;
              if (e.key === "ArrowRight") clock.seek(clock.t + step);
              else if (e.key === "ArrowLeft") clock.seek(clock.t - step);
              else if (e.key === "Home") clock.seek(0);
              else if (e.key === "End") clock.seek(D);
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line" />
            <div className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-ink" style={{ width: `${pct}%` }} />
            {kept.map((c) => (
              <button
                key={c.id}
                type="button"
                tabIndex={-1}
                title={c.label}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  clock.seek(c.t);
                }}
                className="group/ch absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 p-1.5"
                style={{ left: `${(c.t / D) * 100}%` }}
              >
                <span className={cx("block h-2.5 w-[3px] rounded-full transition-colors", c.t <= snap.t ? "bg-white/90 ring-1 ring-ink/60" : "bg-line-strong group-hover/ch:bg-ink-2")} />
                <span className="pointer-events-none absolute bottom-full left-1/2 mb-1 -translate-x-1/2 rounded-md bg-ink px-1.5 py-0.5 text-[11px] whitespace-nowrap text-white opacity-0 transition-opacity group-hover/ch:opacity-100">
                  {c.label}
                </span>
              </button>
            ))}
            <div
              className="pointer-events-none absolute top-1/2 z-20 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_var(--color-ink),0_1px_3px_rgb(0_0_0/0.25)] transition-transform group-active:scale-110"
              style={{ left: `${pct}%` }}
            />
          </div>
        </div>

        <IconButton label={loop ? "Looping. Click to play once" : "Playing once. Click to loop"} onClick={() => onLoop(!loop)} className={loop ? "text-ink" : "text-muted"}>
          <Repeat className="size-4" />
          {!loop && <span className="absolute h-[1.5px] w-5 rotate-45 rounded bg-current" />}
        </IconButton>
      </div>

      {chapters.length > 1 && <Steps clock={clock} chapters={chapters} skipped={skipped} onSkipped={onSkipped} currentId={current?.id} />}
    </div>
  );
}

/**
 * The steps as a row of chips. The checkbox says whether a step plays. The name jumps to it.
 *
 * The timeline above renders on every frame while playing. This row is memoised and gets nothing that changes
 * per frame (`currentId` only changes when playback moves into another step), so it renders only when a step is
 * toggled, the scene is rebuilt, or the current step changes.
 */
const Steps = memo(function Steps({
  clock,
  chapters,
  skipped,
  onSkipped,
  currentId,
}: {
  clock: Clock;
  chapters: Step[];
  skipped: string[];
  onSkipped: (next: string[]) => void;
  currentId: string | undefined;
}) {
  const last = chapters.length - 1;
  // The list is read directly, not the scene's `skipped` marks: the scene is rebuilt a moment after a click, and the box should answer at once.
  const off = new Set(skipped);
  const offHere = chapters.filter((c, i) => i < last && off.has(c.id)).map((c) => c.id);
  const setPlays = (id: string, plays: boolean) => {
    const rest = skipped.filter((x) => x !== id);
    onSkipped(plays ? rest : [...rest, id]);
  };

  return (
    <div
      role="group"
      aria-label="Steps. Untick a step to leave it out."
      className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain px-3 pb-2 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
    >
      <span aria-hidden className="shrink-0 pr-0.5 text-[11px] font-medium text-muted">
        Steps
      </span>
      <ul className="flex items-center gap-1.5">
        {chapters.map((c, i) => {
          const locked = i === last;
          const plays = locked || !off.has(c.id);
          const current = c.id === currentId;
          return (
            <li
              key={c.id}
              className={cx(
                "flex h-7 shrink-0 items-center rounded-full border text-[12px] leading-none transition-colors",
                !plays ? "border-dashed border-line-strong text-muted" : current ? "border-ink/50 bg-sunken text-ink" : "border-line text-ink-2",
              )}
            >
              {locked ? (
                <span className="flex h-full w-6 items-center justify-end" title="The last step always plays">
                  <Lock aria-hidden className="size-3 text-muted" />
                </span>
              ) : (
                <label className="relative flex h-full w-7 cursor-pointer items-center justify-end" title={plays ? `Skip ${c.label}` : `Play ${c.label}`}>
                  <input type="checkbox" className="peer sr-only" checked={plays} onChange={(e) => setPlays(c.id, e.target.checked)} aria-label={`Play ${c.label}`} />
                  <span
                    aria-hidden
                    className={cx(
                      "flex size-3.5 items-center justify-center rounded-[4px] border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
                      plays ? "border-ink bg-ink text-white" : "border-line-strong bg-panel",
                    )}
                  >
                    {plays && <Check className="size-2.5" strokeWidth={3.5} />}
                  </span>
                </label>
              )}
              <button
                type="button"
                onClick={() => clock.seek(c.t)}
                aria-current={current ? "step" : undefined}
                aria-label={`Go to ${c.label}${locked ? ". The last step always plays" : plays ? "" : ". Skipped"}`}
                title={`Go to ${c.label}`}
                className={cx("h-full max-w-40 truncate rounded-r-full pr-2.5 pl-1.5 hover:text-ink", !plays && "line-through", current && "font-medium")}
              >
                {c.label}
              </button>
            </li>
          );
        })}
      </ul>
      {offHere.length > 0 && (
        <button
          type="button"
          // only this animation's steps come back; a cut made in another style stays as it is
          onClick={() => onSkipped(skipped.filter((id) => !offHere.includes(id)))}
          className="sticky right-0 ml-auto h-7 shrink-0 rounded-full bg-panel pr-0.5 pl-2.5 text-[12px] font-medium whitespace-nowrap text-accent-ink shadow-[-10px_0_8px_-2px_var(--color-panel)] hover:underline"
        >
          Play all steps
        </button>
      )}
    </div>
  );
});
