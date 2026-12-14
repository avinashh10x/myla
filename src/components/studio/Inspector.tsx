"use client";

import { useState } from "react";
import { ChevronDown, PencilRuler, RotateCcw, TriangleAlert } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import type { Aspect, Density, Focus, LayerToggles, Options, ThemeId } from "@/lib/engine/options";
import { DEFAULT_OPTIONS, STYLES, THEMES } from "@/lib/engine/options";
import type { Project } from "@/lib/engine";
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

export function Inspector({
  project,
  options,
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
  set: (patch: Partial<Options>) => void;
  warnings: string[];
  editing: boolean;
  onEditGuides: () => void;
  edited: boolean;
  onResetEdits: () => void;
  children?: React.ReactNode;
}) {
  const [more, setMore] = useState(false);
  const style = STYLES.find((s) => s.id === options.style)!;
  const a = project.analysis;
  const usesFocus = ["construct", "afterlook"].includes(options.style);
  const pair = project.after && (style.inputs === "pair" || style.inputs === "either");
  // What the on-screen tool does in this style, so the setting never silently does nothing.
  const noTool = options.style === "glide" || options.style === "hyper" || (options.style === "letters" && !!project.after);
  const dragsShapes = ["shapes", "custom", "minor"].includes(options.style);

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
        {!editing && <p className="text-xs leading-snug text-muted">Baseline off or a circle that doesn&apos;t belong? Fix it and the animation updates.</p>}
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
                onClick={() => set({ theme: id })}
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
        <Switch checked={options.length === null} onChange={(auto) => set({ length: auto ? null : 10 })} label="Fit length to the drawing" hint={options.length === null ? "Each style takes the time it needs" : undefined} />
        {options.length !== null ? (
          <>
            <Slider label="Length" min={3} max={40} step={0.5} value={Math.min(40, Math.max(3, options.length))} onChange={(v) => set({ length: v })} format={(v) => `${v}s`} />
            <label className="flex items-center justify-between gap-3 text-[13px] text-ink">
              Exact length
              <span className="flex items-center gap-1.5">
                <input
                  key={options.length}
                  type="number"
                  inputMode="decimal"
                  min={1}
                  max={120}
                  step={0.1}
                  defaultValue={options.length}
                  onBlur={(e) => {
                    const v = Math.round(Math.min(120, Math.max(1, +e.currentTarget.value || options.length!)) * 100) / 100;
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
          <Slider label="Pace" min={0.5} max={2} step={0.05} value={options.speed} onChange={(v) => set({ speed: v })} format={(v) => `${v.toFixed(2)}×`} />
        )}
      </Section>

      <Section title="Show">
        <div className="grid grid-cols-2 gap-1.5">
          {LAYERS.map(([k, label]) => {
            const on = options.layers[k];
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => set({ layers: { ...options.layers, [k]: !on } })}
                className={cx(
                  "flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] transition-colors",
                  on ? "bg-ink/[0.06] text-ink" : "text-muted hover:bg-sunken",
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
      </Section>

      <section className="px-4 py-3">
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex w-full items-center justify-between py-1 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase hover:text-ink">
          More settings
          <ChevronDown className={cx("size-4 transition-transform duration-200", more && "rotate-180")} />
        </button>
        <AnimatePresence initial={false}>
        {more && (
          <m.div key="more" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          <div className="space-y-3 pt-3">
            <div>
              <p className="mb-1.5 text-[13px] text-ink">Tool on screen</p>
              {noTool ? (
                <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-muted">{style.name} morphs between versions, so it doesn&apos;t use a drawing tool.</p>
              ) : (
                <>
                  <Segmented<Options["tool"]>
                    label="Tool on screen"
                    size="sm"
                    value={options.tool}
                    onChange={(v) => set({ tool: v })}
                    options={[
                      { value: "pen", label: "Pen" },
                      { value: "cursor", label: "Cursor" },
                      { value: "none", label: "None" },
                    ]}
                  />
                  {dragsShapes && options.tool !== "none" && (
                    <p className="mt-1.5 text-xs text-muted">In {style.name} the tool drags shapes, so it always shows as a cursor.</p>
                  )}
                </>
              )}
            </div>
            <Switch checked={options.camera} onChange={(v) => set({ camera: v })} label="Camera moves" hint="Close-ups that follow the action" />
            <Switch checked={options.titles} onChange={(v) => set({ titles: v })} label="Step titles" />
            <Slider label="Margin" min={0.05} max={0.6} step={0.01} value={options.margin} onChange={(v) => set({ margin: v })} format={(v) => `${Math.round(v * 100)}%`} />
            <div>
              <p className="mb-1.5 text-[13px] text-ink">Colours</p>
              <div className="grid grid-cols-3 gap-2">
                {(["bg", "fill", "accent"] as const).map((k) => {
                  const pal = { ...THEMES[options.theme].palette, ...options.colors };
                  const val = pal[k] || "#14213d";
                  return (
                    <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 ring-1 ring-line hover:bg-sunken">
                      <input type="color" value={val} onChange={(e) => set({ colors: { ...options.colors, [k]: e.target.value } })} className="size-5 cursor-pointer appearance-none rounded border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded [&::-webkit-color-swatch]:border-black/10 [&::-webkit-color-swatch-wrapper]:p-0" />
                      <span className="text-xs text-ink-2">{k === "bg" ? "Background" : k === "fill" ? "Logo" : "Accent"}</span>
                    </label>
                  );
                })}
              </div>
            </div>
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
