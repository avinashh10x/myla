"use client";

import type { ReactNode } from "react";
import { Minus, MoveVertical, Circle, Undo2, HardDrive, UserRoundX, EyeOff, KeyRound, FileCheck2 } from "lucide-react";
import { GuidesViz, LooksViz, FormatsViz, MorphViz, KeysViz, DescribeViz, PrivateViz } from "./Viz";
import { cx } from "@/components/ui";

/* ---------------------------------- shared ---------------------------------- */

export function SectionHead({ id, eyebrow, title, sub }: { id: string; eyebrow: string; title: string; sub?: string }) {
  return (
    <div data-reveal className="mb-10 max-w-xl">
      <p className="mb-2 text-xs font-medium text-accent-ink">{eyebrow}</p>
      <h2 id={id} className="text-[clamp(24px,3.2vw,32px)] leading-[1.1] font-semibold tracking-[-0.03em] text-balance text-ink">
        {title}
      </h2>
      {sub && <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted">{sub}</p>}
    </div>
  );
}

function Tile({ title, body, children, className }: { title: string; body: string; children: ReactNode; className?: string }) {
  return (
    <li data-reveal className={cx("flex flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-card", className)}>
      <div className="relative flex min-h-[180px] flex-1 items-center justify-center border-b border-line bg-sunken/60 p-6">{children}</div>
      <div className="p-5">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-pretty text-muted">{body}</p>
      </div>
    </li>
  );
}

/* --------------------------------- features --------------------------------- */

export function Features() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Tile className="lg:col-span-2" title="Fix any guide by hand" body="If a baseline is off or a circle doesn't belong, drag it, delete it or add your own. The animation updates as you go, and you can undo anything.">
        <div className="relative w-full max-w-[420px] pt-8">
          <GuidesViz />
          <div className="absolute top-0 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl bg-panel p-1 shadow-pop ring-1 ring-line">
            <span className="px-2 text-[11px] font-medium whitespace-nowrap text-ink-2">Fix guides</span>
            <span className="mx-0.5 h-4 w-px bg-line" />
            {[Minus, MoveVertical, Circle, Undo2].map((I, i) => (
              <span key={i} className="flex size-6 items-center justify-center rounded-md text-ink-2">
                <I className="size-3.5" />
              </span>
            ))}
            <span className="ml-1 rounded-md bg-ink px-2 py-1 text-[11px] font-medium text-white">Done</span>
          </div>
        </div>
      </Tile>

      <Tile title="Four looks" body="Paper, Ink, Blueprint, or your logo's own colours. You can change any of them.">
        <LooksViz />
      </Tile>

      <Tile title="Every format" body="16:9 for case studies, 1:1 and 4:5 for feeds, 9:16 for stories and reels.">
        <FormatsViz />
      </Tile>

      <Tile title="Before → After" body="Add the old version of your logo and the new one morphs out of it, one change at a time.">
        <MorphViz />
      </Tile>

      <Tile title="Keyboard first" body="Play, scrub, fix guides and export from the keyboard if you prefer.">
        <KeysViz />
      </Tile>

      <Tile className="lg:col-span-2" title="Describe it and let your AI plan it" body="Write how the logo was built in your own words. Your AI turns that into a sequence and Myla handles the exact geometry. It's optional, and your browser talks to the AI directly.">
        <DescribeViz />
      </Tile>

      <Tile title="Stays on your device" body="Everything runs in your browser, so your file is never uploaded.">
        <PrivateViz />
      </Tile>
    </ul>
  );
}

/* ---------------------------------- privacy ---------------------------------- */

/* Every claim here is checkable in the code: no server routes for files, no analytics scripts,
   AI keys only in localStorage, no watermark in any exporter. Keep it that way, or edit this. */
const PROMISES = [
  { icon: HardDrive, title: "Your file stays on your device", body: "Myla reads, renders and exports your logo inside your browser. There's no upload step and no server that could keep a copy." },
  { icon: UserRoundX, title: "You don't need an account", body: "We never ask for your email. Open the page and drop in a file." },
  { icon: EyeOff, title: "We don't track you", body: "This page doesn't load analytics, ad pixels or session recorders." },
  { icon: KeyRound, title: "AI is optional", body: "Only the Describe it style uses AI. Your key is saved in this browser and goes straight to the provider you picked. They get a text description of the shapes, never the file." },
  { icon: FileCheck2, title: "What you export is yours", body: "Exports are plain MP4, WebM, GIF, SVG and PNG files without a watermark or credit line. We don't claim any rights over what you make." },
];

export function Trust() {
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-14">
      <ul className="grid gap-x-8 gap-y-7 sm:grid-cols-2">
        {PROMISES.map(({ icon: Icon, title, body }) => (
          <li key={title} data-reveal className="flex gap-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-panel text-ink shadow-card ring-1 ring-line">
              <Icon className="size-[17px]" strokeWidth={1.75} />
            </span>
            <div>
              <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-pretty text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      <aside data-reveal className="h-fit rounded-2xl border border-line bg-panel p-5 shadow-card">
        <p className="text-xs font-medium text-accent-ink">Check it yourself</p>
        <h3 className="mt-1.5 text-[15px] font-semibold text-ink">Watch the network while you export</h3>
        <ol className="mt-4 space-y-3 text-sm text-ink-2">
          {[
            <>Open your browser&apos;s developer tools and go to the <b className="font-medium text-ink">Network</b> tab.</>,
            <>Drop in your logo and export a video.</>,
            <>You won&apos;t find a request with your file in it, because the file never leaves the tab.</>,
          ].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="tabular flex size-5 shrink-0 items-center justify-center rounded-full bg-sunken font-mono text-[11px] text-ink ring-1 ring-line">{i + 1}</span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/* ---------------------------------- export ---------------------------------- */

const FORMATS = [
  { ext: "mp4", title: "Video", note: "Up to 4K at 24 to 60 fps, for case studies and reels." },
  { ext: "zip", title: "PNG sequence", note: "Every frame with a transparent background, ready for After Effects or Resolve." },
  { ext: "webm", title: "Transparent video", note: "WebM with alpha, so you can drop it over your own footage." },
  { ext: "gif", title: "GIF", note: "Plays in email, Notion and docs where video won't." },
  { ext: "svg", title: "Animated SVG", note: "A small file that stays sharp at any size on a website." },
  { ext: "edl", title: "Markers", note: "Each step of the build as a marker in Resolve, or as CSV or YouTube chapters." },
];

export function Formats() {
  return (
    <ul className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line lg:grid-cols-3">
      {FORMATS.map((f) => (
        <li key={f.ext} data-reveal className="bg-panel p-5 sm:p-6">
          <span className="inline-flex h-6 items-center rounded-md bg-sunken px-1.5 font-mono text-[12px] text-ink ring-1 ring-line">.{f.ext}</span>
          <h3 className="mt-4 text-[15px] font-semibold text-ink">{f.title}</h3>
          <p className="mt-1 text-sm leading-snug text-pretty text-muted">{f.note}</p>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------ faq ------------------------------------ */

const FAQ = [
  { q: "Is my logo uploaded anywhere?", a: "No. Everything happens in your browser and nothing is sent to a server." },
  {
    q: "My SVG uses live text. Will it work?",
    a: "Convert the text to outlines first. In Figma that's Flatten, in Illustrator it's Create Outlines. After that the letters are shapes Myla can measure.",
  },
  { q: "Do I need an AI key?", a: "No. Every style works without one. Only Describe it uses AI, and for that you bring your own key from OpenRouter, Gemini or Puter." },
  {
    q: "Can I use it in After Effects, Premiere or Resolve?",
    a: "Yes. Export a PNG sequence with a transparent background and import it as an image sequence. You can export the logo and the construction lines as separate layers, and download the steps as markers.",
  },
  { q: "What makes a logo animate well?", a: "Clean vector paths without many stray points. Logos made of circles and straight lines get the most interesting construction." },
  { q: "Is it free?", a: "Yes. There's no account and no watermark. The only limit is how much your browser can render." },
];

export function Faq() {
  return (
    <div data-reveal className="divide-y divide-line border-y border-line">
      {FAQ.map((f) => (
        <details key={f.q} className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-medium text-ink transition-colors duration-150 hover:text-ink-2 [&::-webkit-details-marker]:hidden">
            {f.q}
            <span className="relative size-3 shrink-0 text-muted" aria-hidden>
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-current" />
              <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-current transition-transform duration-200 ease-out group-open:rotate-90" />
            </span>
          </summary>
          <p className="max-w-2xl pb-5 text-sm leading-relaxed text-pretty text-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
