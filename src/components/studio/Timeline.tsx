"use client";

import { useRef, useSyncExternalStore } from "react";
import { Pause, Play, Repeat, SkipBack } from "lucide-react";
import type { Clock } from "@/lib/clock";
import { IconButton, cx } from "@/components/ui";

const fmt = (t: number) => {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};

export function Timeline({
  clock,
  chapters,
  loop,
  onLoop,
}: {
  clock: Clock;
  chapters: { t: number; label: string }[];
  loop: boolean;
  onLoop: (v: boolean) => void;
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

  const current = [...chapters].reverse().find((c) => c.t <= snap.t + 0.01);

  return (
    <div className="flex items-center gap-2 border-t border-line bg-panel px-3 py-2 sm:gap-3 sm:px-4">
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
          {chapters.map((c, i) => (
            <button
              key={`${c.t}-${i}`}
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

      <IconButton label={loop ? "Looping — click to play once" : "Playing once — click to loop"} onClick={() => onLoop(!loop)} className={loop ? "text-ink" : "text-muted"}>
        <Repeat className="size-4" />
        {!loop && <span className="absolute h-[1.5px] w-5 rotate-45 rounded bg-current" />}
      </IconButton>
    </div>
  );
}
