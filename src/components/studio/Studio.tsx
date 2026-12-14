"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "motion/react";
import { MotionProvider, pop, springSoft } from "@/components/motion";
import { ArrowRightLeft, Circle, Download, Minus, MoveVertical, Redo2, Trash2, Undo2, Upload, X } from "lucide-react";
import { importSvg } from "@/lib/engine/import";
import { prepare, buildScene, StyleNeedsPair, type Fit, type Project } from "@/lib/engine";
import { DEFAULT_OPTIONS, STYLES, paletteOf, type Options } from "@/lib/engine/options";
import { NO_EDITS, isEdited, type Edits } from "@/lib/engine/edits";
import { applyEdits } from "@/lib/engine/edits";
import type { Logo } from "@/lib/engine/types";
import { UNIT } from "@/lib/engine/parts";
import { Clock } from "@/lib/clock";
import { useHistory, useMediaQuery, usePersisted } from "@/lib/hooks";
import { handleOpenRouterCallback } from "@/lib/ai";
import { SAMPLES, type Sample } from "@/lib/samples";
import { parseDeepLink, stripDeepLink } from "@/lib/deeplink";
import { Button, IconButton, cx } from "@/components/ui";
import { Logo as BrandMark } from "@/components/Logo";
import { BRAND } from "@/lib/brand";
import { DropZone, readSvgFile } from "./DropZone";
import { Stage, type Fonts } from "./Stage";
import { Timeline } from "./Timeline";
import { StyleGallery } from "./StyleGallery";
import { Inspector } from "./Inspector";
import { DescribePanel } from "./DescribePanel";
import { ExportDialog } from "./ExportDialog";

type Loaded = { svg: string; name: string; logo: Logo };

function mergeOptions(saved: unknown): Options {
  const s = (saved ?? {}) as Partial<Options>;
  return {
    ...DEFAULT_OPTIONS,
    ...s,
    layers: { ...DEFAULT_OPTIONS.layers, ...(s.layers ?? {}) },
    colors: { ...(s.colors ?? {}) },
    style: STYLES.some((x) => x.id === s.style) ? s.style! : DEFAULT_OPTIONS.style,
  };
}

function load(svg: string, name: string): Loaded {
  return { svg, name, logo: importSvg(svg, name) };
}

export function Studio() {
  return (
    <MotionProvider>
      <StudioInner />
    </MotionProvider>
  );
}

function StudioInner() {
  const [before, setBefore] = useState<Loaded | null>(null);
  const [after, setAfter] = useState<Loaded | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [options, setOptions] = usePersisted<Options>("lom:opts:v1", DEFAULT_OPTIONS, mergeOptions);
  const edits = useHistory<Edits>(NO_EDITS);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // An AI plan belongs to one project; it is ignored once the logo changes.
  const [fitState, setFitState] = useState<{ for: Project | null; fit: (Fit & { model?: string }) | null }>({ for: null, fit: null });
  const [exportOpen, setExportOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<"styles" | "adjust">("styles");
  // Canvas text needs real font family names; they never appear in server markup.
  const [fonts] = useState<Fonts>(readFonts);
  const [toast, setToast] = useState<string | null>(null);
  const clock = useMemo(() => new Clock(), []);
  // Panels mount once, for the current layout, so thumbnails never render twice.
  const desktop = useMediaQuery("(min-width: 1024px)");
  const afterInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);

  const set = useCallback((patch: Partial<Options>) => setOptions((o) => ({ ...o, ...patch })), [setOptions]);

  // When this window is the OpenRouter sign-in popup, hand the code back and close.
  useEffect(() => {
    handleOpenRouterCallback();
  }, []);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3200);
  }, []);

  const openBefore = useCallback(
    (svg: string, name: string) => {
      try {
        const l = load(svg, name);
        setBefore(l);
        setAfter(null);
        setImportError(null);
        edits.reset(NO_EDITS);
        setEditing(false);
        clock.seek(0);
        requestAnimationFrame(() => clock.play());
      } catch (e) {
        setImportError((e as Error).message);
      }
    },
    [clock, edits],
  );

  const openAfter = useCallback(
    (svg: string, name: string) => {
      try {
        setAfter(load(svg, name));
        const st = STYLES.find((s) => s.id === options.style)!;
        if (st.inputs === "one") set({ style: "glide" });
        clock.seek(0);
        clock.play();
      } catch (e) {
        flash((e as Error).message);
      }
    },
    [clock, flash, options.style, set],
  );

  const openSample = (s: Sample) => {
    openBefore(s.svg, s.name);
    if (s.after) {
      setAfter(load(s.after, `${s.name} (after)`));
      set({ style: "glide" });
    } else if (STYLES.find((x) => x.id === options.style)?.inputs === "pair") set({ style: "construct" });
  };

  // Deep links (see src/lib/deeplink.ts): apply ?sample= / ?svg= / ?style= … once on mount, then
  // drop those params from the URL so a refresh keeps the user's own (persisted) choices.
  // Runs in the next frame (a callback, not the effect body) and is cancelled on unmount, so
  // StrictMode's double mount applies it exactly once.
  useEffect(() => {
    const link = parseDeepLink(window.location.search);
    if (!link) return;
    const id = requestAnimationFrame(() => {
      if (link.svg) openBefore(link.svg, "Linked logo");
      else if (link.sample) openSample(link.sample);
      // After the sample, so an explicit style wins over the sample's default.
      if (Object.keys(link.options).length) set(link.options);
      window.history.replaceState(window.history.state, "", stripDeepLink(window.location.href));
    });
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, []);

  // paste SVG code anywhere
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => /svg/.test(f.type));
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (file) {
        e.preventDefault();
        readSvgFile(file).then((s) => openBefore(s, "Pasted logo"));
      } else if (/<svg[\s>]/i.test(text)) {
        e.preventDefault();
        openBefore(text, "Pasted logo");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [openBefore]);

  // drop anywhere once a logo is loaded (replaces it)
  useEffect(() => {
    if (!before) return;
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const f = e.dataTransfer?.files[0];
      if (f) readSvgFile(f).then((s) => openBefore(s, f.name.replace(/\.svg$/i, ""))).catch((err) => flash(err.message));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [before, openBefore, flash]);

  const project: Project | null = useMemo(() => {
    if (!before) return null;
    try {
      return prepare(before.logo, after?.logo ?? null, options.pairAlign);
    } catch {
      return null;
    }
  }, [before, after, options.pairAlign]);

  const fit = fitState.for === project ? fitState.fit : null;
  const setFit = (f: (Fit & { model?: string }) | null) => setFitState({ for: project, fit: f });

  // Controls update instantly; the preview rebuilds from a deferred copy so input never waits on it.
  const sceneOptions = useDeferredValue(options);
  const sceneEdits = useDeferredValue(edits.value);
  const sceneResult = useMemo(() => {
    if (!project) return null;
    try {
      return { scene: buildScene(project, sceneOptions, { fit, edits: sceneEdits }), notice: null as string | null };
    } catch (e) {
      if (e instanceof StyleNeedsPair) return { scene: buildScene(project, { ...sceneOptions, style: "construct" }, { edits: sceneEdits }), notice: e.message };
      throw e;
    }
  }, [project, sceneOptions, fit, sceneEdits]);
  const scene = sceneResult?.scene ?? null;

  useEffect(() => {
    if (scene) clock.setDuration(scene.duration, scene.loop);
  }, [scene, clock]);

  const editedAnalysis = useMemo(() => (project ? applyEdits(project.analysis, edits.value) : null), [project, edits.value]);

  // ---------- guide editing ----------

  const addGuide = (kind: "h" | "v" | "c") => {
    if (!project) return;
    const b = project.analysis.bounds;
    const id = `u${Date.now().toString(36)}`;
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    edits.set((e) =>
      kind === "c"
        ? { ...e, addedCircles: [...e.addedCircles, { id, cx: c.x, cy: c.y, r: 0.2 * UNIT, spans: [], whole: true, tier: 1, parts: [] }] }
        : { ...e, addedGuides: [...e.addedGuides, { id, at: c, theta: kind === "h" ? 0 : Math.PI / 2, kind: "edge", tier: 1 }] },
    );
    setSelected(id);
  };

  const removeSelected = useCallback(() => {
    if (!selected) return;
    edits.set((e) =>
      e.addedGuides.some((g) => g.id === selected) || e.addedCircles.some((c) => c.id === selected)
        ? { ...e, addedGuides: e.addedGuides.filter((g) => g.id !== selected), addedCircles: e.addedCircles.filter((c) => c.id !== selected) }
        : { ...e, hidden: [...e.hidden, selected] },
    );
    setSelected(null);
  }, [selected, edits]);

  const toggleEditing = useCallback(() => {
    setEditing((v) => {
      if (!v) clock.pause();
      else {
        setSelected(null);
        clock.seek(0);
        clock.play();
      }
      return !v;
    });
  }, [clock]);

  // ---------- keyboard ----------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable);
      if (typing || !scene || exportOpen) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) edits.redo();
        else edits.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setExportOpen(true);
        return;
      }
      if (mod || e.altKey) return;
      if (e.key === " " && !(el instanceof HTMLButtonElement) && el.getAttribute("role") !== "slider") {
        e.preventDefault();
        if (!editing) clock.toggle();
      } else if (e.key.toLowerCase() === "g") toggleEditing();
      else if (editing && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape") {
        if (selected) setSelected(null);
        else if (editing) toggleEditing();
      } else if (!editing && el.getAttribute("role") !== "slider" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        clock.pause();
        clock.seek(clock.t + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 1 : 1 / 30));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scene, exportOpen, editing, selected, edits, clock, toggleEditing, removeSelected]);

  // ---------- render ----------

  if (!before || !project || !scene || !editedAnalysis) {
    return (
      <div className="min-h-dvh">
        <Header contained>
          <LandingNav onTry={() => openSample(SAMPLES[0])} />
        </Header>
        <div>
          <DropZone
            onSvg={openBefore}
            onSample={openSample}
            onOpenStyle={(s, style) => {
              openSample(s);
              set({ style });
            }}
            error={importError}
            fonts={fonts}
          />
        </div>
      </div>
    );
  }

  const pal = paletteOf(options);
  const warnings = [...before.logo.warnings, ...(after?.logo.warnings ?? []), ...(sceneResult?.notice ? [sceneResult.notice] : [])];

  const fileChips = (
    <div className="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        onClick={() => replaceInput.current?.click()}
        className="flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-2 text-[13px] font-medium text-ink-2 hover:bg-black/[0.05] hover:text-ink"
        title="Replace logo (or drop a new SVG anywhere)"
      >
        <Upload className="size-3.5 shrink-0" />
        <span className="truncate">{before.name}</span>
      </button>
      {after ? (
        <span className="flex min-w-0 items-center gap-1 rounded-lg bg-sunken py-0.5 pr-0.5 pl-2 text-[13px] text-ink-2 ring-1 ring-line">
          <ArrowRightLeft className="size-3.5 shrink-0 text-muted" />
          <span className="max-w-[10rem] truncate">{after.name}</span>
          <IconButton
            label="Remove the after version"
            className="size-6"
            onClick={() => {
              setAfter(null);
              if (STYLES.find((s) => s.id === options.style)?.inputs === "pair") set({ style: "construct" });
            }}
          >
            <X className="size-3" />
          </IconButton>
        </span>
      ) : (
        <button type="button" onClick={() => afterInput.current?.click()} className="hidden h-8 items-center gap-1 rounded-lg px-2 text-[13px] text-muted hover:bg-black/[0.05] hover:text-ink sm:flex">
          + After version
        </button>
      )}
    </div>
  );

  const inspector = (
    <Inspector
      project={project}
      options={options}
      set={set}
      warnings={warnings}
      editing={editing}
      onEditGuides={toggleEditing}
      edited={isEdited(edits.value)}
      onResetEdits={() => edits.set(NO_EDITS)}
    >
      {options.style === "custom" && <DescribePanel project={project} fit={fit} onFit={setFit} />}
    </Inspector>
  );

  const gallery = <StyleGallery project={project} options={options} fonts={fonts} onPick={(s) => { set({ style: s }); clock.seek(0); clock.play(); }} onAddAfter={() => afterInput.current?.click()} />;

  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={springSoft} className="flex h-dvh flex-col overflow-hidden">
      <Header>
        {fileChips}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="primary" size="sm" onClick={() => setExportOpen(true)} title="Export (⌘E)">
            <Download className="size-3.5" /> Export
          </Button>
        </div>
      </Header>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[296px_minmax(0,1fr)_320px]">
        {desktop && <aside className="scroll-quiet min-h-0 overflow-y-auto border-r border-line bg-canvas">{gallery}</aside>}

        <main className="flex h-[52dvh] min-h-[300px] shrink-0 flex-col lg:h-auto lg:min-h-0">
          <div className="relative min-h-0 flex-1">
            <Stage
              scene={scene}
              clock={clock}
              fonts={fonts}
              editing={editing}
              model={project.model}
              analysis={editedAnalysis}
              palette={pal}
              selected={selected}
              onSelect={setSelected}
              onBeginDrag={edits.begin}
              onEdit={(fn, commit) => {
                if (!commit) edits.replace(fn);
              }}
            />
            <AnimatePresence>
            {editing && (
              <m.div key="toolbar" {...pop} className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-xl bg-panel p-1 shadow-pop ring-1 ring-line" style={{ x: "-50%" }}>
                <span className="px-2 text-xs font-medium text-ink-2">Fix guides</span>
                <span className="mx-0.5 h-5 w-px bg-line" />
                <IconButton label="Add a horizontal guide" onClick={() => addGuide("h")}>
                  <Minus className="size-4" />
                </IconButton>
                <IconButton label="Add a vertical guide" onClick={() => addGuide("v")}>
                  <MoveVertical className="size-4" />
                </IconButton>
                <IconButton label="Add a circle (Shift-drag to resize)" onClick={() => addGuide("c")}>
                  <Circle className="size-4" />
                </IconButton>
                <IconButton label="Remove selected (Delete)" onClick={removeSelected} disabled={!selected} className={selected ? "text-accent-ink" : ""}>
                  <Trash2 className="size-4" />
                </IconButton>
                <span className="mx-0.5 h-5 w-px bg-line" />
                <IconButton label="Undo (⌘Z)" onClick={edits.undo} disabled={!edits.canUndo}>
                  <Undo2 className="size-4" />
                </IconButton>
                <IconButton label="Redo (⇧⌘Z)" onClick={edits.redo} disabled={!edits.canRedo}>
                  <Redo2 className="size-4" />
                </IconButton>
                <Button size="sm" variant="primary" onClick={toggleEditing} className="ml-1">
                  Done
                </Button>
              </m.div>
            )}
            {editing && (
              <m.p key="hint" {...pop} style={{ x: "-50%" }} className="pointer-events-none absolute bottom-3 left-1/2 rounded-full bg-ink/80 px-3 py-1 text-xs whitespace-nowrap text-white">
                {selected ? "Drag to move · Shift-drag a circle to resize · Delete to remove" : "Click a guide or circle to select it"}
              </m.p>
            )}
            </AnimatePresence>
          </div>
          {!editing && <Timeline clock={clock} chapters={scene.chapters} loop={options.loop} onLoop={(v) => set({ loop: v })} />}
        </main>

        {desktop && <aside className="scroll-quiet min-h-0 overflow-y-auto border-l border-line bg-panel">{inspector}</aside>}

        {/* mobile: tabs under the stage */}
        {!desktop && (
        <div className="flex min-h-0 flex-1 flex-col border-t border-line bg-panel">
          <div role="tablist" className="flex shrink-0 gap-1 border-b border-line px-3 pt-2">
            {(["styles", "adjust"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={mobileTab === t}
                onClick={() => setMobileTab(t)}
                className={cx("relative h-9 px-3 text-[13px] font-medium", mobileTab === t ? "text-ink" : "text-muted")}
              >
                {t === "styles" ? "Style" : "Adjust"}
                {mobileTab === t && <m.span layoutId="mobile-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-ink" />}
              </button>
            ))}
          </div>
          <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">{mobileTab === "styles" ? gallery : inspector}</div>
        </div>
        )}
      </div>

      <input ref={afterInput} type="file" suppressHydrationWarning accept=".svg,image/svg+xml" className="sr-only" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) readSvgFile(f).then((s) => openAfter(s, f.name.replace(/\.svg$/i, ""))).catch((err) => flash(err.message));
        e.target.value = "";
      }} />
      <input ref={replaceInput} type="file" suppressHydrationWarning accept=".svg,image/svg+xml" className="sr-only" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) readSvgFile(f).then((s) => openBefore(s, f.name.replace(/\.svg$/i, ""))).catch((err) => flash(err.message));
        e.target.value = "";
      }} />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} scene={scene} t={clock.t} name={before.name} fonts={fonts} />

      <AnimatePresence>
        {toast && (
          <m.div key="toast" role="status" {...pop} style={{ x: "-50%" }} className="fixed bottom-5 left-1/2 z-50 rounded-xl bg-ink px-4 py-2.5 text-sm text-white shadow-pop">
            {toast}
          </m.div>
        )}
      </AnimatePresence>
    </m.div>
  );
}

function Header({ children, contained }: { children?: React.ReactNode; contained?: boolean }) {
  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-line bg-canvas/85 backdrop-blur">
      <div className={cx("flex h-14 items-center gap-3", contained ? "mx-auto max-w-[1080px] px-5 sm:px-8" : "px-3 sm:px-4")}>
      <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-[-0.01em] text-ink" aria-label={`${BRAND} home`}>
        <BrandMark className="size-6" morph={contained} delay={250} />
        <span className={cx("text-[15px]", !contained && "hidden sm:inline")}>{BRAND}</span>
      </Link>
      {children && !contained && <span className="h-5 w-px bg-line" />}
      {children}
      </div>
    </header>
  );
}

function readFonts(): Fonts {
  const fallback = { sans: "system-ui, sans-serif", mono: "ui-monospace, monospace" };
  if (typeof document === "undefined") return fallback;
  const cs = getComputedStyle(document.documentElement);
  const sans = cs.getPropertyValue("--font-geist-sans").trim();
  const mono = cs.getPropertyValue("--font-geist-mono").trim();
  return sans ? { sans: `${sans}, system-ui, sans-serif`, mono: `${mono || "ui-monospace"}, monospace` } : fallback;
}

/** Landing-only header links: jump to a section, or open our own mark in the studio. */
function LandingNav({ onTry }: { onTry: () => void }) {
  const links = [
    { href: "#styles", label: "Styles" },
    { href: "#features", label: "Features" },
    { href: "#privacy", label: "Privacy" },
    { href: "#faq", label: "FAQ" },
  ];
  return (
    <nav aria-label="Page" className="ml-auto flex items-center gap-1">
      {links.map((l) => (
        <a key={l.href} href={l.href} className="hidden h-8 items-center rounded-lg px-2.5 text-[13px] text-ink-2 transition-colors duration-150 hover:bg-black/[0.04] hover:text-ink sm:flex">
          {l.label}
        </a>
      ))}
      <Button variant="primary" size="sm" onClick={onTry} className="ml-1.5">
        Try it now
      </Button>
    </nav>
  );
}
