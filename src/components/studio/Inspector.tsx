"use client";

import { useDeferredValue, useId, useMemo } from "react";
import { ChevronDown, PencilRuler, RotateCcw, TriangleAlert } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import type { Aspect, Backdrop, Density, Focus, LayerToggles, Options, Palette, ThemeId } from "@/lib/engine/options";
import { DEFAULT_OPTIONS, RANGES, STYLES, THEMES, hasCustomColors, hex6, paletteOf, withTheme } from "@/lib/engine/options";
import type { Fit, Project } from "@/lib/engine";
import { controlsInUse, type ControlsInUse } from "@/lib/engine/controls";
import type { Edits } from "@/lib/engine/edits";
import { usePersisted } from "@/lib/hooks";
import { Button, Section, Segmented, Slider, Switch, cx } from "@/components/ui";

const LAYERS: [keyof LayerToggles, string][] = [
  ["guides", "Guides"],
  ["circles", "Circles"],
  ["outline", "Outline"],
  ["anchors", "Points"],
  ["handles", "Handles"],
  ["fill", "Fill"],
  ["measures", "Measures"],
  ["labels", "Labels"],
];

const COLOURS: [keyof Palette, string][] = [
  ["bg", "Background"],
  ["fill", "Logo"],
  ["accent", "Accent"],
  ["guide", "Guides"],
  ["circle", "Circles"],
  ["outline", "Outline"],
  ["label", "Labels"],
];

const times = (digits: number) => (v: number) => `${v.toFixed(digits)}×`;
const secs = (v: number) => (v === 0 ? "Off" : `${v}s`);

/** A small titled block inside "More settings". */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={title} className="border-t border-line pt-3 first:border-t-0 first:pt-0">
      <p className="mb-1.5 text-xs font-semibold text-ink-2">{title}</p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

/** Which Detail levels give the same picture, said in words. Null when all three differ. */
function sameDetail(d: ControlsInUse["density"]): string | null {
  if (d.minimal === d.balanced && d.balanced !== d.dense) return "Minimal and Balanced look the same for this logo.";
  if (d.balanced === d.dense && d.minimal !== d.balanced) return "Balanced and Everything look the same for this logo.";
  return null;
}

function controlsOrNull(project: Project, options: Options, fit: Fit | null, edits: Edits): ControlsInUse | null {
  try {
    return controlsInUse(project, options, { fit, edits });
  } catch {
    return null;
  }
}

/** Styles whose work cannot be shared between tools, and why. Other styles split it unless the logo is a single piece. */
const CURSORS_WHY: Partial<Record<Options["style"], string>> = {
  continuous: "Single line draws one unbroken line",
  minor: "Fine-tuning shows one fix at a time",
};

export function Inspector({
  project,
  options,
  fit,
  edits,
  duration,
  set,
  warnings,
  editing,
  onEditGuides,
  edited,
  onResetEdits,
  children,
}: {
  project: Project;
  options: Options;
  /** The AI plan and the guide fixes the preview is built with. They decide what is on screen, like the options do. */
  fit: Fit | null;
  edits: Edits;
  /** Length of the animation on screen, in seconds, with the wait and the hold. */
  duration: number;
  set: (patch: Partial<Options>) => void;
  warnings: string[];
  editing: boolean;
  onEditGuides: () => void;
  edited: boolean;
  onResetEdits: () => void;
  children?: React.ReactNode;
}) {
  // Open or closed is remembered, so it survives a reload and switching tabs on a phone.
  const [more, setMore] = usePersisted<boolean>("lom:more:v1", false, (v) => v === true);
  const moreId = useId();
  const style = STYLES.find((s) => s.id === options.style)!;
  const a = project.analysis;
  const pair = project.after && (style.inputs === "pair" || style.inputs === "either");

  // Which settings can change this logo in this style. Asked of the engine, from a deferred copy so typing and
  // dragging never wait on it. If the scene can't be built, nothing is greyed out.
  const probe = useDeferredValue(options);
  const use = useMemo(() => controlsOrNull(project, probe, fit, edits), [project, probe, fit, edits]);
  // The answer belongs to the style it was asked for. While a newer one is on its way, the names below follow it.
  const usedIn = STYLES.find((s) => s.id === probe.style)?.name ?? style.name;
  const unused = `Not used in ${usedIn}`;
  const usesFocus = use ? use.focus : !!style.focus;
  const noLayers = use ? LAYERS.filter(([k]) => !use.layers[k]).length : 0;
  // Why several tools can't share the work here, or null when they can.
  const cursorsOff: string | null = !use
    ? null
    : !use.tool
      ? unused
      : options.tool === "none"
        ? "Pick Pen or Cursor first"
        : use.cursors
          ? null
          : (CURSORS_WHY[probe.style] ?? "This logo has only one piece to work on");
  const pal = paletteOf(options);
  const custom = hasCustomColors(options);
  // "Brand colours" keeps each part's own colour, so its Logo swatch shows the logo's main colour.
  const logoColor = project.model.parts.reduce<{ area: number; color: string | null }>(
    (best, p) => (p.area > best.area && hex6(p.color) ? { area: p.area, color: hex6(p.color) } : best),
    { area: -1, color: null },
  ).color;

  return (
    <div>
      <Section title="What we found">
        <ul className="flex flex-wrap gap-1.5">
          {a.summary.map((s) => (
            <li key={s} className="rounded-full bg-sunken px-2.5 py-1 text-xs text-ink-2 ring-1 ring-line ring-inset">
              {s}
            </li>
          ))}
          {pair &&
            (() => {
              const n = project.after!.diff.changes.filter((c) => c.kind !== "unchanged").length;
              return <li className="rounded-full bg-accent-soft px-2.5 py-1 text-xs text-accent-ink">{n} change{n === 1 ? "" : "s"} between versions</li>;
            })()}
        </ul>
        {warnings.map((w) => (
          <p key={w} className="flex gap-2 rounded-lg bg-[#fdf3e0] px-3 py-2 text-xs leading-snug text-warn">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            {w}
          </p>
        ))}
        <div className="flex items-center gap-2">
          <Button size="sm" variant={editing ? "primary" : "secondary"} onClick={onEditGuides} className="flex-1">
            <PencilRuler className="size-3.5" />
            {editing ? "Done editing" : "Fix guides"}
          </Button>
          {edited && (
            <Button size="sm" variant="ghost" onClick={onResetEdits} title="Undo all guide edits">
              <RotateCcw className="size-3.5" /> Reset
            </Button>
          )}
        </div>
        {!editing && <p className="text-xs leading-snug text-muted">Wrong baseline or a stray circle? Fix it, and the animation follows your edits.</p>}
      </Section>

      {children}

      {pair && (
        <Section title="Comparing versions">
          <Segmented<Options["pairAlign"]>
            label="How to line up the two versions"
            value={options.pairAlign}
            onChange={(v) => set({ pairAlign: v })}
            options={[
              { value: "artboard", label: "As drawn", title: "Both files share one artboard" },
              { value: "fit", label: "Fit to each other", title: "Scale the after version onto the before version" },
            ]}
          />
        </Section>
      )}

      <Section title="Look">
        <div role="radiogroup" aria-label="Theme" className="grid grid-cols-4 gap-2">
          {(Object.keys(THEMES) as ThemeId[]).map((id) => {
            const p = THEMES[id].palette;
            const on = options.theme === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set(withTheme(id))}
                className={cx("group flex flex-col items-center gap-1 rounded-lg p-1 transition-colors", on ? "bg-sunken ring-1 ring-line-strong" : "hover:bg-sunken")}
              >
                <span className="relative block h-9 w-full overflow-hidden rounded-md ring-1 ring-black/10" style={{ background: p.bg }}>
                  <span className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px]" style={{ borderColor: p.circle }} />
                  <span className="absolute top-1/2 left-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-[3px]" style={{ background: p.fill || "linear-gradient(135deg,#e2552c,#14213d)" }} />
                </span>
                <span className={cx("text-[11px]", on ? "font-medium text-ink" : "text-muted")}>{THEMES[id].name.split(" ")[0]}</span>
              </button>
            );
          })}
        </div>
        <div>
          <p className="mb-1.5 text-[13px] text-ink">Format</p>
          <Segmented<Aspect>
            label="Format"
            size="sm"
            value={options.aspect}
            onChange={(v) => set({ aspect: v })}
            options={[
              { value: "16:9", label: "16:9", title: "Landscape video" },
              { value: "1:1", label: "1:1", title: "Square post" },
              { value: "4:5", label: "4:5", title: "Portrait post" },
              { value: "9:16", label: "9:16", title: "Story / Reel" },
              { value: "logo", label: "Fit", title: "Tight around the logo" },
            ]}
          />
        </div>
        <div>
          <p className="mb-1.5 text-[13px] text-ink">Detail</p>
          <Segmented<Density>
            label="Detail"
            value={options.density}
            onChange={(v) => set({ density: v })}
            disabled={!!use && !use.detail}
            hint={use ? (use.detail ? (sameDetail(use.density) ?? undefined) : unused) : undefined}
            options={[
              { value: "minimal", label: "Minimal" },
              { value: "balanced", label: "Balanced" },
              { value: "dense", label: "Everything" },
            ]}
          />
        </div>
        {usesFocus && (
          <div>
            <p className="mb-1.5 text-[13px] text-ink">Emphasis</p>
            <Segmented<Focus>
              label="Emphasis"
              size="sm"
              value={options.focus}
              onChange={(v) => set({ focus: v })}
              options={[
                { value: "auto", label: "Auto", title: "Geometry for the symbol, type metrics for lettering" },
                { value: "geometry", label: "Shapes", title: "Circles, centres, symmetry and angles" },
                { value: "typography", label: "Type", title: "Baseline, x-height, cap height, stems and spacing" },
                { value: "anatomy", label: "Points", title: "Anchor points and handles with the main lines" },
                { value: "grid", label: "Grid", title: "A modular grid and clear space" },
              ]}
            />
          </div>
        )}
      </Section>

      <Section title="Timing">
        <Switch
          checked={options.length === null}
          onChange={(auto) => {
            // Start the slider at the length that is playing now, so switching doesn't jump.
            const now = Math.round((duration - options.hold - options.startDelay) * 2) / 2;
            set({ length: auto ? null : Math.min(RANGES.length.max, Math.max(RANGES.length.min, Number.isFinite(now) ? now : 10)) });
          }}
          label="Fit length to the drawing"
          hint={options.length === null ? "Each style takes the time it needs" : undefined}
        />
        {options.length !== null ? (
          <>
            <Slider label="Length" {...RANGES.length} value={options.length} onChange={(v) => set({ length: v })} format={(v) => `${v}s`} />
            <label className="flex items-center justify-between gap-3 text-[13px] text-ink">
              Exact length
              <span className="flex items-center gap-1.5">
                <input
                  key={options.length}
                  type="number"
                  inputMode="decimal"
                  min={RANGES.length.min}
                  max={RANGES.length.max}
                  step={0.1}
                  defaultValue={options.length}
                  onBlur={(e) => {
                    const v = Math.round(Math.min(RANGES.length.max, Math.max(RANGES.length.min, +e.currentTarget.value || options.length!)) * 100) / 100;
                    if (v !== options.length) set({ length: v });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  className="tabular h-7 w-20 rounded-md bg-sunken px-2 text-right font-mono text-xs ring-1 ring-line outline-none focus:ring-2 focus:ring-ink"
                />
                <span className="text-xs text-muted">sec</span>
              </span>
            </label>
          </>
        ) : (
          <Slider label="Pace" {...RANGES.speed} value={options.speed} onChange={(v) => set({ speed: v })} format={times(2)} />
        )}
      </Section>

      <Section title="Show">
        <div className="grid grid-cols-2 gap-1.5">
          {LAYERS.map(([k, label]) => {
            const on = options.layers[k];
            const off = !!use && !use.layers[k];
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                disabled={off}
                title={off ? `Nothing to show in ${usedIn}` : undefined}
                onClick={() => set({ layers: { ...options.layers, [k]: !on } })}
                className={cx(
                  "flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  on ? "bg-ink/[0.06] text-ink" : "text-muted",
                  !on && !off && "hover:bg-sunken",
                )}
              >
                <span className={cx("flex size-3.5 items-center justify-center rounded-[4px] ring-1 transition-colors", on ? "bg-ink ring-ink" : "ring-line-strong")}>
                  {on && (
                    <svg viewBox="0 0 12 12" className="size-2.5 text-white" aria-hidden>
                      <path d="M2.5 6.2L5 8.5L9.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </span>
                {label}
              </button>
            );
          })}
        </div>
        {noLayers > 0 && <p className="text-xs leading-snug text-muted">Greyed-out items have nothing to show in {usedIn}.</p>}
      </Section>

      <section className="px-4 py-3">
        <button
          type="button"
          onClick={() => setMore(!more)}
          aria-expanded={more}
          aria-controls={moreId}
          className="flex w-full items-center justify-between rounded-md py-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase hover:text-ink"
        >
          More settings
          <ChevronDown className={cx("size-4 transition-transform duration-200", more && "rotate-180")} />
        </button>
        <AnimatePresence initial={false}>
          {more && (
            // The side padding keeps focus rings inside the clipped box while it opens and closes.
            <m.div id={moreId} key="more" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="-mx-1.5 overflow-hidden px-1.5">
              <div className="space-y-3 pt-3 pb-1">
                <Group title="On screen">
                  <div>
                    <p className={cx("mb-1.5 text-[13px]", use && !use.tool ? "text-muted" : "text-ink")}>Tool on screen</p>
                    <Segmented<Options["tool"]>
                      label="Tool on screen"
                      size="sm"
                      value={options.tool}
                      onChange={(v) => set({ tool: v })}
                      disabled={!!use && !use.tool}
                      hint={use && !use.tool ? unused : undefined}
                      options={[
                        { value: "pen", label: "Pen" },
                        { value: "cursor", label: "Cursor" },
                        { value: "none", label: "None" },
                      ]}
                    />
                  </div>
                  <div>
                    <p className={cx("mb-1.5 text-[13px]", cursorsOff ? "text-muted" : "text-ink")}>Cursors</p>
                    <Segmented<"1" | "2" | "3">
                      label="Cursors"
                      size="sm"
                      value={String(options.cursors) as "1" | "2" | "3"}
                      onChange={(v) => set({ cursors: Number(v) as Options["cursors"] })}
                      disabled={!!cursorsOff}
                      hint={cursorsOff ?? (options.cursors > 1 ? "Each tool takes its own part of the logo" : undefined)}
                      options={[
                        { value: "1", label: "1" },
                        { value: "2", label: "2" },
                        { value: "3", label: "3" },
                      ]}
                    />
                  </div>
                  <Slider
                    label="Tool size"
                    {...RANGES.toolSize}
                    value={options.toolSize}
                    onChange={(v) => set({ toolSize: v })}
                    format={times(1)}
                    disabled={!!use && !use.toolGlyph}
                    hint={use && !use.toolGlyph ? (use.tool ? "Pick Pen or Cursor to size it" : unused) : undefined}
                  />
                  <Switch
                    checked={options.camera}
                    onChange={(v) => set({ camera: v })}
                    label="Camera moves"
                    disabled={!!use && !use.camera}
                    hint={use && !use.camera ? unused : "Close-ups that follow the action"}
                  />
                  <Switch
                    checked={options.titles}
                    onChange={(v) => set({ titles: v })}
                    label="Step titles"
                    disabled={!!use && !use.titles}
                    hint={use && !use.titles ? unused : "A short caption for each step"}
                  />
                </Group>

                <Group title="Lines and text">
                  <Slider
                    label="Line weight"
                    {...RANGES.lineWeight}
                    value={options.lineWeight}
                    onChange={(v) => set({ lineWeight: v })}
                    format={times(1)}
                    disabled={!!use && !use.lines}
                    hint={use && !use.lines ? "No lines on screen right now" : undefined}
                  />
                  <Slider
                    label="Text size"
                    {...RANGES.textSize}
                    value={options.textSize}
                    onChange={(v) => set({ textSize: v })}
                    format={times(2)}
                    disabled={!!use && !use.text}
                    hint={use && !use.text ? "No text on screen right now" : undefined}
                  />
                  <Slider label="Margin" {...RANGES.margin} value={options.margin} onChange={(v) => set({ margin: v })} format={(v) => `${Math.round(v * 100)}%`} />
                  <div>
                    <p className="mb-1.5 text-[13px] text-ink">Backdrop</p>
                    <Segmented<Backdrop>
                      label="Backdrop"
                      size="sm"
                      value={options.backdrop}
                      onChange={(v) => set({ backdrop: v })}
                      options={[
                        { value: "none", label: "Plain" },
                        { value: "dots", label: "Dots", title: "Dotted paper behind the logo" },
                        { value: "grid", label: "Grid", title: "Squared paper behind the logo" },
                      ]}
                    />
                  </div>
                </Group>

                <Group title="Start and end">
                  <Slider label="Wait before it starts" {...RANGES.startDelay} value={options.startDelay} onChange={(v) => set({ startDelay: v })} format={secs} />
                  <Slider label="Hold on the finished logo" {...RANGES.hold} value={options.hold} onChange={(v) => set({ hold: v })} format={secs} />
                  {(options.hold > 0 || options.startDelay > 0) && Number.isFinite(duration) && (
                    <p className="text-xs leading-snug text-muted">
                      The whole animation is now {Math.round(duration * 10) / 10}s long{options.loop ? ", then it loops" : ""}.
                    </p>
                  )}
                </Group>

                <Group title="Colours">
                  <div className="grid grid-cols-2 gap-2">
                    {COLOURS.map(([k, name]) => {
                      const val = hex6(pal[k]) ?? (k === "fill" ? logoColor : null) ?? hex6(pal.outline) ?? "#222222";
                      const off = !!use && !use.colors[k];
                      return (
                        <label
                          key={k}
                          title={off ? "Nothing on screen uses this colour right now" : undefined}
                          className={cx("flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-line", off ? "cursor-not-allowed opacity-45" : "cursor-pointer hover:bg-sunken")}
                        >
                          <input
                            type="color"
                            value={val}
                            disabled={off}
                            onChange={(e) => set({ colors: { ...options.colors, [k]: e.target.value } })}
                            className="size-5 shrink-0 cursor-pointer appearance-none rounded border-0 bg-transparent p-0 disabled:cursor-not-allowed [&::-moz-color-swatch]:rounded [&::-moz-color-swatch]:border [&::-moz-color-swatch]:border-black/10 [&::-webkit-color-swatch]:rounded [&::-webkit-color-swatch]:border [&::-webkit-color-swatch]:border-black/10 [&::-webkit-color-swatch-wrapper]:p-0"
                          />
                          <span className="truncate text-xs text-ink-2">{name}</span>
                        </label>
                      );
                    })}
                  </div>
                  {custom && (
                    <button type="button" onClick={() => set({ colors: {} })} className="rounded text-xs text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
                      Use theme colours
                    </button>
                  )}
                </Group>

                <Button size="sm" variant="ghost" onClick={() => set({ ...DEFAULT_OPTIONS, style: options.style })} className="w-full">
                  <RotateCcw className="size-3.5" /> Reset all settings
                </Button>
              </div>
            </m.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
