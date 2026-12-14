import type { ReactNode } from "react";
import { STYLES, type StyleId, type StyleInfo } from "@/lib/engine/options";
import { FAQ, faqJsonLd } from "@/lib/faq";
import { ConstructionFigure } from "./ConstructionFigure";

/**
 * Static content below the tool on the home screen. No state, no effects, no event handlers:
 * it renders the same on the server and the client, so it can also be used from a server component.
 */

// ---------- copy ----------

const STEPS: { title: string; body: string }[] = [
  {
    title: "Drop in your SVG",
    body: "Drag the file onto the page, choose it from your computer or paste the SVG code. To compare two versions of a logo, add the second file as the after version.",
  },
  {
    title: "Construct measures it",
    body: "It looks for the circles behind each curve, the lines that edges share, the angles of slanted cuts and, in a wordmark, the baseline, x-height, stems and gaps between letters.",
  },
  {
    title: "Pick a style and adjust it",
    body: "Choose one of 10 animation styles, a theme (Paper, Ink, Blueprint or your brand colours) and a frame: 16:9, 1:1, 9:16, 4:5 or the logo's own shape. Press G to move, hide or add a guide the analysis got wrong.",
  },
  {
    title: "Export the animation",
    body: "Download an MP4 or WebM video, a GIF, an animated SVG or a PNG still. The file is rendered on your computer.",
  },
];

/** What each style shows, keyed by id so a new style can't be left without a description. */
const STYLE_COPY: Record<StyleId, string> = {
  construct: "Guides and circles appear first. A pen then draws every anchor point of the outline, and the logo fills in at the end.",
  afterlook: "Opens on the finished logo, then lays the construction grid over it while the camera pushes in.",
  golden: "Shows the circles behind every curve with a key of their sizes. If the sizes follow the golden ratio, it says so.",
  continuous: "One glowing line traces every outline at a steady pace. No guides, only the drawing.",
  shapes: "Each part starts as a square, a circle or a triangle and gets pulled into its final form.",
  minor: "A cursor nudges curves and corners onto their guides, the kind of small fix a designer makes at the end. Works with one logo or with two versions.",
  letters: "Every letter of a wordmark gets a close-up with its type metrics, then the camera pulls back to the whole word.",
  glide: "For two versions of a logo. The metrics shift first, then smooth close-ups show each change as it morphs into place.",
  hyper: "For two versions of a logo. Tight framing and hard cuts flip between the old one and the new one.",
  custom: "You describe how the logo was built, for example “a circle, cut on a slant, with a hole punched out”. Your AI account plans the steps and the geometry solver fits them to the real outline. Without AI you get an automatic plan.",
};

const INPUT_LABEL: Record<StyleInfo["inputs"], string> = {
  one: "One logo",
  pair: "Two versions",
  either: "One or two",
};

const STYLE_GROUPS: { name: StyleInfo["group"]; styles: StyleInfo[] }[] = [];
for (const s of STYLES) {
  const g = STYLE_GROUPS.find((x) => x.name === s.group);
  if (g) g.styles.push(s);
  else STYLE_GROUPS.push({ name: s.group, styles: [s] });
}

const EXPORTS: { name: string; spec: string; body: string }[] = [
  {
    name: "Video (MP4 or WebM)",
    spec: "Long side 1280, 1920 or 3840 px · 30 or 60 fps",
    body: "The one to use for Instagram, LinkedIn, Behance case studies and pitch decks. MP4 uses H.264, which plays in Keynote, PowerPoint and on nearly every phone and browser. At 16:9 the three sizes are 720p, 1080p and 4K.",
  },
  {
    name: "GIF",
    spec: "Long side 480, 800 or 1200 px · 15, 20 or 25 fps",
    body: "Loops on its own in places that won't play video, such as email, Slack, Notion and README files. GIF is limited to 256 colours, so flat logo colours hold up well and soft glows less so.",
  },
  {
    name: "Animated SVG",
    spec: "Vector · sharp at any size · optional transparent background",
    body: "A single self-contained SVG file that animates without any JavaScript. Put it on a website with an img tag or copy the code straight into your HTML. It stays crisp on every screen.",
  },
  {
    name: "PNG still",
    spec: "Long side 1200, 2400 or 4800 px · optional transparent background",
    body: "One frame of the animation, taken from wherever the playhead is. Use it as the construction grid page in a brand guidelines PDF or as a video thumbnail.",
  },
];

const PREP: { title: string; body: ReactNode }[] = [
  {
    title: "Convert text to outlines",
    body: (
      <>
        Live text is skipped because the browser may not have your font. In Figma, select the text and choose <em>Flatten</em>. In Illustrator, choose <em>Type</em>, then{" "}
        <em>Create Outlines</em>. Then export the SVG again.
      </>
    ),
  },
  {
    title: "Use vector shapes only",
    body: "Paths, rectangles, circles, ellipses, polygons and lines all work, filled or stroked. Embedded PNG or JPG images are skipped, and an SVG that only wraps a bitmap has nothing to animate.",
  },
  {
    title: "Expect flat colour",
    body: "A gradient fill becomes one colour, taken from its first stop. If the gradient matters, export a version of the logo in flat colours.",
  },
  {
    title: "Outline strokes, release masks",
    body: (
      <>
        If a shape has both a fill and a stroke, only the fill is kept. Convert the stroke to a shape first with <em>Outline Stroke</em>, which has the same name in Figma and Illustrator. Clip paths and
        masks are ignored, so the shapes they trim show in full.
      </>
    ),
  },
  {
    title: "Leave the background out",
    body: "Construct removes a plain rectangle that fills the whole artboard, but the cleanest result comes from exporting the logo on its own.",
  },
  {
    title: "Keep the file under 8 MB",
    body: "A logo SVG is normally a few kilobytes. If yours is larger than 8 MB, it almost always contains an embedded image.",
  },
];

// ---------- layout ----------

function Block({ id, index, title, lead, aside, children }: { id: string; index: string; title: string; lead: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-6 gap-x-14 gap-y-8 border-t border-line py-14 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:py-20"
      id={id}
    >
      <div>
        <p className="tabular font-mono text-xs text-muted" aria-hidden>
          {index}
        </p>
        <h2 id={`${id}-title`} className="mt-2 text-[clamp(22px,2.6vw,28px)] leading-[1.15] font-semibold tracking-[-0.02em] text-balance text-ink">
          {title}
        </h2>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-pretty text-ink-2">{lead}</p>
        {aside}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const h3 = "text-[15px] font-semibold text-ink";
const body = "mt-1 text-[15px] leading-relaxed text-pretty text-ink-2";

export function Landing() {
  return (
    <div className="border-t border-line bg-sunken">
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8">
        <Block
          id="how-it-works"
          index="01"
          title="How it works"
          lead="A logo construction animation shows the geometry a logo was drawn on, one step at a time. Construct works that geometry out from the SVG, so you don't have to rebuild the grid by hand in After Effects."
          aside={<ConstructionFigure className="mt-8 max-w-md" />}
        >
          <ol className="-mt-5 divide-y divide-line">
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] py-5">
                <span className="tabular pt-0.5 font-mono text-xs text-muted" aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <h3 className={h3}>{s.title}</h3>
                  <p className={body}>{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Block>

        <Block
          id="styles"
          index="02"
          title="10 animation styles"
          lead="Each style tells the story of the same logo differently. You can switch between them after loading a file, and the timing, colours and layers stay editable in all of them."
        >
          <div className="-mt-5 space-y-8">
            {STYLE_GROUPS.map((g) => (
              <div key={g.name}>
                <h3 className="pt-5 text-xs font-medium tracking-[0.06em] text-ink-2 uppercase">{g.name}</h3>
                <dl className="mt-1 divide-y divide-line">
                  {g.styles.map((s) => (
                    <div key={s.id} className="py-4">
                      <dt className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <span className={h3}>{s.name}</span>
                        <span className="font-mono text-xs text-ink-2">{INPUT_LABEL[s.inputs]}</span>
                      </dt>
                      <dd className={body}>{STYLE_COPY[s.id]}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Block>

        <Block
          id="export"
          index="03"
          title="What you can export"
          lead="Four formats, each for a different place. You pick the size when you export, and the file has no watermark."
        >
          <dl className="-mt-5 divide-y divide-line">
            {EXPORTS.map((e) => (
              <div key={e.name} className="py-5">
                <dt>
                  <span className={`block ${h3}`}>{e.name}</span>
                  <span className="tabular mt-0.5 block font-mono text-xs text-ink-2">{e.spec}</span>
                </dt>
                <dd className={`${body} mt-2`}>{e.body}</dd>
              </div>
            ))}
          </dl>
        </Block>

        <Block
          id="prepare"
          index="04"
          title="Preparing your SVG"
          lead="Most logo files work as they are. These six things cover nearly every case where something looks wrong after import."
        >
          <ul className="-mt-5 divide-y divide-line">
            {PREP.map((p) => (
              <li key={p.title} className="py-5">
                <h3 className={h3}>{p.title}</h3>
                <p className={body}>{p.body}</p>
              </li>
            ))}
          </ul>
        </Block>

        <Block id="faq" index="05" title="Questions" lead="Short answers about cost, privacy, file types and what you can do with the result.">
          <div className="-mt-1 divide-y divide-line border-b border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 rounded-md py-4 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                  <h3 className="text-pretty">{f.q}</h3>
                  <svg viewBox="0 0 16 16" className="mt-1 size-4 shrink-0 text-muted transition-transform duration-200 group-open:rotate-45" aria-hidden>
                    <path d="M8 2.5V13.5M2.5 8H13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </summary>
                <p className="pr-8 pb-5 text-[15px] leading-relaxed text-pretty text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
          {/* Structured data for the questions above. "<" is escaped as the Next.js JSON-LD guide recommends. */}
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd()).replace(/</g, "\\u003c") }} />
        </Block>

        <footer className="flex flex-col gap-4 border-t border-line py-8 text-[13px] text-ink-2 sm:flex-row sm:items-baseline sm:justify-between">
          <p className="max-w-md text-pretty">
            <span className="font-semibold text-ink">Construct</span> is a free tool that turns an SVG logo into a construction animation. It runs in your browser and needs no account.
          </p>
          <nav aria-label="On this page">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {[
                ["#tool", "Drop a logo"],
                ["#styles", "Styles"],
                ["#export", "Export"],
                ["#prepare", "SVG tips"],
                ["#faq", "Questions"],
              ].map(([href, label]) => (
                <li key={href}>
                  <a href={href} className="rounded-sm underline decoration-line-strong underline-offset-4 hover:text-ink hover:decoration-ink">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </footer>
      </div>
    </div>
  );
}
