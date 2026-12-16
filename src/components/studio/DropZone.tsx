"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRight, Check, ClipboardPaste, Upload, X } from "lucide-react";
import { NO_RECENT, clearRecent, recentSnapshot, removeRecent, subscribeRecent, timeAgo, type RecentProject } from "@/lib/project-store";
import { BRAND_SAMPLES, SAMPLES, type Sample } from "@/lib/samples";
import { cx, IconButton, Kbd } from "@/components/ui";
import { useIsMac } from "@/lib/hooks";
import { HeroDemo } from "./HeroDemo";
import { StyleShowcase } from "@/components/landing/StyleShowcase";
import { Features, Formats, Faq, SectionHead, Trust } from "@/components/landing/Sections";
import { DetectViz, BuildViz, ExportViz } from "@/components/landing/Viz";
import { useIntro, useReveal } from "@/components/landing/useReveal";
import { useSpotlight } from "@/components/landing/useSpotlight";
import { animate, stagger, svg } from "animejs";
import { EASE_OUT, prefersReducedMotion } from "@/lib/anim";
import { Logo } from "@/components/Logo";
import { Tagline } from "@/components/Tagline";
import { CoffeeButton, MadeBy } from "@/components/Support";
import { AUTHOR, BRAND } from "@/lib/brand";
import Threads from "@/components/reactbits/Threads";
import ShinyText from "@/components/reactbits/ShinyText";
import { RotatingWord } from "@/components/landing/RotatingWord";
import type { StyleId } from "@/lib/engine";
import type { Fonts } from "./Stage";

export async function readSvgFile(f: File): Promise<string> {
  if (!/svg/i.test(f.type) && !/\.svg$/i.test(f.name)) throw new Error(`“${f.name}” isn't an SVG. Export your logo as SVG and try again.`);
  if (f.size > 8 * 1024 * 1024) throw new Error("That SVG is over 8 MB. Try exporting it again without embedded images.");
  return f.text();
}

const TRUST = ["Free", "No sign-up", "No watermark", "Your file stays on your computer"];

const STEPS = [
  { n: "01", title: "It finds the geometry", body: "Myla spots the circles, guides and angles in your logo. If it gets one wrong, you can move it." },
  { n: "02", title: "You pick a style", body: "There are ten. A pen can trace every point, or an old version of your logo can morph into the new one." },
  { n: "03", title: "You export it", body: "MP4 or GIF for social posts, animated SVG for a website, or a transparent PNG sequence for your editor." },
];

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
  onOpenStyle,
  error,
  fonts,
}: {
  onSvg: (svg: string, name: string) => void;
  onSample: (s: Sample) => void;
  onRecent: (r: RecentProject) => void;
  onOpenStyle: (s: Sample, style: StyleId) => void;
  error: string | null;
  fonts: Fonts;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const shown = localError ?? error;
  const mac = useIsMac();
  const page = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  useReveal(page);
  useIntro(hero);
  useSpotlight(page);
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
  const onDropFile = useEffectEvent((f: File | undefined) => take(f));

  // The whole window is the drop target; the zone just shows it. A counter rides out the
  // dragenter/dragleave pairs that fire on every child element.
  useEffect(() => {
    let depth = 0;
    const files = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      if (depth++ === 0) setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!files(e)) return;
      if (--depth > 0) return;
      depth = 0;
      setOver(false);
    };
    const dragover = (e: DragEvent) => {
      if (files(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      onDropFile(e.dataTransfer?.files[0]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", dragover);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", dragover);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return (
    <div ref={page}>
      {/* ---------- hero: flowing threads behind a big headline, then the drop zone ---------- */}
      <section ref={hero} className="relative isolate overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <Threads
            color="#ff6a3d"
            amplitude={1.4}
            distance={0.35}
            lineCount={40}
            thickness={0.4}
            speed={0.25}
            angle={-12}
            parting={1}
            opacity={0.32}
            enableMouseInteraction
            className="[mask-image:linear-gradient(to_bottom,black_0%,black_45%,transparent_92%)]"
          />
        </div>
        <noscript>
          <style>{"[data-intro]{opacity:1!important}"}</style>
        </noscript>
        <div className="mx-auto flex max-w-[1080px] flex-col items-center px-5 pt-20 pb-20 text-center sm:px-8 sm:pt-28 sm:pb-24">
          <a
            data-intro=""
            href={AUTHOR.repo}
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex h-7 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] text-muted transition-[border-color,color,transform] duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.97]"
          >
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            Free and open source
            <ArrowRight className="size-3.5 transition-transform duration-200 ease-out group-hover:translate-x-0.5" aria-hidden />
          </a>

          <h1 className="mt-8 text-[clamp(44px,12vw,92px)] leading-[0.98] font-semibold tracking-[-0.05em] text-ink">
            <span data-intro="words" className="block">Make your logo</span>
            <span data-intro="" className="block">
              <ShinyText
                text="animate."
                color="#ff6a3d"
                shineColor="#ffd2c2"
                speed={3}
                delay={2.5}
                className="pb-[0.08em]"
              />
            </span>
          </h1>

          <p data-intro="" className="mt-6 max-w-[30rem] text-[17px] leading-[1.55] text-pretty text-muted sm:text-[18px]">
            Drop in an SVG and watch how it was built, guide by guide. Export it as{" "}
            <RotatingWord words={["an MP4", "a GIF", "an animated SVG", "a PNG sequence"]} className="font-medium text-ink" />
            .
          </p>

        <div data-intro="" className="mt-12 w-full max-w-2xl">
          <button
            type="button"
            onClick={() => input.current?.click()}
            aria-describedby="drop-hint"
            className={cx(
              "group relative flex w-full flex-col items-center overflow-hidden rounded-[20px] border border-dashed px-6 py-12 transition-[border-color,background-color,transform] duration-200 ease-out active:scale-[0.995] sm:py-16",
              over ? "scale-[1.01] border-accent bg-accent-soft/50" : "border-line-strong bg-panel/40 hover:border-ink/25 hover:bg-panel/70",
            )}
          >
            <DropGuides over={over} />
            <span
              className={cx(
                "relative flex size-12 items-center justify-center rounded-2xl text-canvas shadow-card transition-[background-color,transform] duration-200 ease-out",
                over ? "-translate-y-1 bg-accent text-white" : "bg-ink group-hover:-translate-y-0.5",
              )}
            >
              <Upload className="size-5" strokeWidth={2} />
            </span>
            <span className="relative mt-5 text-[17px] font-semibold text-ink">
              {over ? (
                "Drop it here"
              ) : (
                <>
                  <span className="pointer-coarse:hidden">Drop your logo SVG here</span>
                  <span className="hidden pointer-coarse:inline">Choose your logo SVG</span>
                </>
              )}
            </span>
            <span className="relative mt-1.5 text-sm text-muted">
              <span className="pointer-coarse:hidden">or </span>
              <span className="font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors group-hover:decoration-ink">
                <span className="pointer-coarse:hidden">choose a file</span>
                <span className="hidden pointer-coarse:inline">from Files, iCloud or Drive</span>
              </span>
            </span>
            <span id="drop-hint" className="relative mt-6 inline-flex items-center gap-1.5 text-xs text-muted pointer-coarse:hidden">
              <ClipboardPaste className="size-3.5" /> Paste SVG code anywhere with <Kbd>{mac ? "⌘" : "Ctrl"}</Kbd>
              <Kbd>V</Kbd>
            </span>
          </button>
          <input ref={input} type="file" suppressHydrationWarning accept=".svg,image/svg+xml" className="sr-only" onChange={(e) => take(e.target.files?.[0])} />

          {shown && (
            <p role="alert" className="mt-4 animate-rise rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-left text-sm text-accent-ink">
              {shown}
            </p>
          )}
        </div>

        <ul data-intro="" className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-ink-2">
          {TRUST.map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <Check className="size-3.5 text-ok" strokeWidth={2.5} aria-hidden />
              {t}
            </li>
          ))}
        </ul>

        {recent.items.length > 0 && (
          <section aria-labelledby="recent-title" className="mt-12 w-full max-w-2xl">
            <div className="relative mb-3 flex items-center justify-center">
              <h2 id="recent-title" className="text-[13px] font-medium text-ink-2">
                Pick up where you left off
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
                    className="flex w-full min-w-0 flex-col items-center rounded-xl border border-line bg-panel p-3 text-left shadow-card transition-[border-color,transform] duration-150 ease-out hover:border-line-strong active:scale-[0.97]"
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

        <div data-intro="" className="mt-12 w-full max-w-2xl">
          <p className="mb-3 text-[13px] text-muted">Or try it on a logo you know</p>
          <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
            {BRAND_SAMPLES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSample(s)}
                aria-label={`Try with the ${s.name} logo`}
                className="group flex flex-col items-center gap-2 rounded-2xl border border-line bg-panel px-2 pt-4 pb-2.5 shadow-card transition-[border-color,box-shadow,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-line-strong hover:shadow-pop active:translate-y-0 active:scale-[0.97]"
              >
                <span
                  className="brand-icon block size-7 transition-transform duration-200 ease-out group-hover:scale-[1.08] sm:size-8 [&>svg]:size-full"
                  aria-hidden
                  dangerouslySetInnerHTML={{ __html: s.svg }}
                />
                <span className="w-full truncate text-center text-xs font-medium text-ink-2">{s.name}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-[11px] leading-relaxed text-muted">
            Logos are trademarks of their owners, shown only as examples. {BRAND} isn&apos;t affiliated with or endorsed by them.
          </p>
        </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1080px] px-5 sm:px-8">
      {/* ---------- the product, running ---------- */}
      <section aria-labelledby="demo-h" className="border-t border-line py-16 sm:py-24">
        <SectionHead id="demo-h" eyebrow="Live demo" title="Watch our logo get built" sub="This is the same engine you'll use, running live on our own logo. Switch tabs to try a few styles." />
        <div data-reveal>
          <HeroDemo fonts={fonts} onOpen={onSample} />
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section aria-labelledby="how-h" className="border-t border-line py-16 sm:py-24">
        <SectionHead id="how-h" eyebrow="How it works" title="What happens to your SVG" />
        <ol className="grid gap-4 sm:grid-cols-3">
          {STEPS.map((s, i) => {
            const Visual = [DetectViz, BuildViz, ExportViz][i];
            return (
              <li key={s.n} data-reveal className="spotlight overflow-hidden rounded-2xl border border-line bg-panel shadow-card">
                <div className="paper bg-sunken px-4 py-5">
                  <Visual />
                </div>
                <div className="p-5">
                  <span className="tabular font-mono text-xs text-accent-ink">{s.n}</span>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-ink">{s.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-pretty text-muted">{s.body}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section id="styles" aria-labelledby="styles-h" className="scroll-mt-20 border-t border-line py-16 sm:py-24">
        <SectionHead id="styles-h" eyebrow="Styles" title="Pick how it plays out" sub="Every style uses your logo's actual curves and lines, so the guides sit where they should. Hover a card to play it, or click to open it in the studio." />
        <StyleShowcase fonts={fonts} onOpen={onOpenStyle} />
      </section>

      <section id="features" aria-labelledby="features-h" className="scroll-mt-20 border-t border-line py-16 sm:py-24">
        <SectionHead id="features-h" eyebrow="Features" title="What's in the studio" sub="The tools you'd want for a construction video, and you won't need a tutorial to use them." />
        <Features />
      </section>

      <section id="export" aria-labelledby="export-h" className="scroll-mt-20 border-t border-line py-16 sm:py-24">
        <SectionHead id="export-h" eyebrow="Export" title="For a post, a website or your next edit" />
        <Formats />
      </section>

      <section id="privacy" aria-labelledby="privacy-h" className="scroll-mt-20 border-t border-line py-16 sm:py-24">
        <SectionHead id="privacy-h" eyebrow="Privacy" title="Built so you don't have to trust us" sub="Your logo might be unreleased work. So everything happens on your device, and you can check that for yourself." />
        <Trust />
      </section>

      <section id="faq" aria-labelledby="faq-h" className="scroll-mt-20 border-t border-line py-16 sm:py-24">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-16">
          <SectionHead id="faq-h" eyebrow="FAQ" title="Questions people ask" />
          <Faq />
        </div>
      </section>

      <section className="relative isolate -mx-5 overflow-hidden border-t border-line px-5 py-24 text-center sm:-mx-8 sm:px-8 sm:py-32">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <Threads
            color="#ff6a3d"
            amplitude={1.1}
            distance={0.3}
            lineCount={40}
            thickness={0.45}
            speed={0.3}
            angle={10}
            opacity={0.4}
            className="[mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]"
          />
        </div>
        <Logo className="mx-auto size-12 text-ink" morph />
        <h2 data-reveal="words" className="mt-7 text-[clamp(34px,5.6vw,64px)] leading-[1] font-semibold tracking-[-0.045em] text-balance text-ink">
          Got an SVG handy?
        </h2>
        <p data-reveal className="mx-auto mt-5 max-w-md text-[17px] leading-relaxed text-ink-2">
          See how it was built. Your file never leaves your browser.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2.5">
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 text-sm font-medium text-canvas shadow-card transition-[background-color,transform] duration-150 ease-out hover:bg-ink/85 active:scale-[0.97]"
          >
            <Upload className="size-4" /> Choose an SVG
          </button>
          <button
            type="button"
            onClick={() => onSample(SAMPLES[0])}
            className="inline-flex h-11 items-center rounded-xl border border-line bg-panel px-5 text-sm font-medium text-ink shadow-card transition-[border-color,transform] duration-150 ease-out hover:border-line-strong active:scale-[0.97]"
          >
            Try it with our logo
          </button>
        </div>
      </section>

      <footer className="border-t border-line pt-10 pb-8 text-xs text-muted">
        <p aria-hidden className="footer-word select-none text-center text-[min(30vw,300px)] leading-[0.8] font-semibold tracking-[-0.07em]">
          {BRAND}
        </p>
        <div className="mt-8 flex flex-col items-center justify-between gap-3 sm:flex-row">
        <span className="flex items-center gap-2">
          <Logo className="size-4 text-ink" />
          {BRAND} · <Tagline className="text-muted [&_.text-ink]:text-ink-2" />
        </span>
        <span className="flex items-center gap-4">
          <MadeBy />
          <CoffeeButton />
        </span>
        </div>
      </footer>
      </div>
    </div>
  );
}

/**
 * Faint construction lines behind the drop zone — a quiet hint of what the tool does. They firm up
 * on hover and turn accent while a file is dragged over the window.
 */
function DropGuides({ over }: { over: boolean }) {
  const ref = useRef<SVGGElement>(null);
  // Draw the guides in once, a beat after load: a quiet hint of what the tool does.
  useEffect(() => {
    const g = ref.current;
    if (!g || prefersReducedMotion()) return;
    const a = animate(svg.createDrawable(g.children), {
      draw: ["0 0", "0 1"],
      duration: 1400,
      ease: EASE_OUT,
      delay: stagger(110, { start: 300 }),
    });
    return () => {
      a.revert();
    };
  }, []);
  return (
    <svg
      viewBox="0 0 720 300"
      preserveAspectRatio="xMidYMid slice"
      className={cx(
        "pointer-events-none absolute inset-0 size-full transition-opacity duration-300 ease-out",
        over ? "text-accent opacity-60" : "text-ink opacity-[0.07] group-hover:opacity-[0.12]",
      )}
      aria-hidden
    >
      <g ref={ref} fill="none" stroke="currentColor" strokeWidth="1">
        <line x1="0" y1="150" x2="720" y2="150" />
        <line x1="360" y1="0" x2="360" y2="300" />
        <circle cx="360" cy="150" r="118" />
        <circle cx="360" cy="150" r="73" />
        <line x1="150" y1="0" x2="570" y2="300" />
        <line x1="570" y1="0" x2="150" y2="300" />
      </g>
    </svg>
  );
}
