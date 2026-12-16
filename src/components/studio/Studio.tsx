"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "motion/react";
import { MotionProvider, pop, springSoft } from "@/components/motion";
import { ArrowRightLeft, Circle, CircleQuestionMark, Download, Ellipsis, Keyboard, Maximize2, Minimize2, Minus, MoveVertical, Plus, Redo2, Trash2, Undo2, Upload, X } from "lucide-react";
import { importSvg } from "@/lib/engine/import";
import { prepare, buildScene, StyleNeedsPair, type Fit, type Project } from "@/lib/engine";
import { DEFAULT_OPTIONS, STYLES, mergeOptions, paletteOf, type Options } from "@/lib/engine/options";
import { changedKeys, replayPoint, type ChangedKey } from "@/lib/engine/replay";
import { NO_EDITS, applyEdits, isEdited, nudgeEdits, stepSelection, type Edits, type Nudge } from "@/lib/engine/edits";
import type { Logo } from "@/lib/engine/types";
import type { Scene } from "@/lib/engine/scene";
import { UNIT } from "@/lib/engine/parts";
import { Clock } from "@/lib/clock";
import { useHistory, useIsMac, useMediaQuery, usePersistedHistory } from "@/lib/hooks";
import { matchShortcut, shortcutText } from "@/lib/shortcuts";
import { handleOpenRouterCallback, isOpenRouterCallback, type CallbackResult } from "@/lib/ai";
import { loadProject, projectId, removeRecent, saveEdits, saveProject, type RecentProject } from "@/lib/project-store";
import { SAMPLES, type Sample } from "@/lib/samples";
import { Button, IconButton, Menu, Spinner, cx, type MenuItem } from "@/components/ui";
import { Logo as BrandMark } from "@/components/Logo";
import { BRAND } from "@/lib/brand";
import { parseDeepLink, stripDeepLink } from "@/lib/deeplink";
import { DropZone, readSvgFile } from "./DropZone";
import { Stage, type Fonts } from "./Stage";
import { Timeline } from "./Timeline";
import { StyleGallery } from "./StyleGallery";
import { Inspector } from "./Inspector";
import { DescribePanel } from "./DescribePanel";
import { ExportDialog } from "./ExportDialog";
import { ShortcutsDialog } from "./ShortcutsDialog";

type Loaded = { svg: string; name: string; logo: Logo };

/** How long a setting must stay unchanged before the preview replays. Long enough to outlast a slider or colour drag. */
const REPLAY_SETTLE_MS = 300;
/** In full screen, the controls hide after this long without the pointer moving. */
const CONTROLS_HIDE_MS = 2500;
/** Arrow-key presses on a guide closer together than this are one undo step. */
const NUDGE_BURST_MS = 800;

/** Settings are plain data, so two sets are the same when they are written the same. */
const sameOptions = (a: Options, b: Options) => JSON.stringify(a) === JSON.stringify(b);
/** Names what differs between two sets of options. Changes with the same name, made close together, are one undo step. */
const changeTag = (prev: Options, next: Options) => [...changedKeys(prev, next), ...(prev.loop !== next.loop ? ["loop"] : [])].sort().join(",");

const messageOf = (e: unknown) => (e instanceof Error && e.message ? e.message : "Something went wrong. Try again.");
const baseName = (f: File) => f.name.replace(/\.svg$/i, "");

/** Analysing a logo is the expensive step, so the latest result is kept per logo. */
const prepared = new WeakMap<Logo, { after: Logo | null; align: Options["pairAlign"]; project: Project }>();
function prepareCached(before: Logo, after: Logo | null, align: Options["pairAlign"]): Project {
  const hit = prepared.get(before);
  if (hit && hit.after === after && hit.align === align) return hit.project;
  const project = prepare(before, after, align);
  prepared.set(before, { after, align, project });
  return project;
}

/**
 * Parses and analyses a file up front. A logo we can't handle fails here, where the caller can
 * show a message and keep what is on screen, and not later in the middle of a render.
 */
function load(svg: string, name: string, align: Options["pairAlign"], pairWith?: Logo): Loaded {
  const logo = importSvg(svg, name); // its errors are already written for the user
  try {
    if (pairWith) prepareCached(pairWith, logo, align);
    else prepareCached(logo, null, align);
  } catch (e) {
    console.error(e);
    throw new Error(
      pairWith
        ? `We couldn't compare “${name}” with your logo. Check that both files show the same logo, or try another file.`
        : `We couldn't work out the shapes in “${name}”. Export it again as a plain SVG, or try another logo.`,
    );
  }
  return { svg, name, logo };
}

type Built = { scene: Scene | null; /** Why a different style is showing. */ notice: string | null; /** Something failed; says what the user can do. */ problem: string | null };

/** Builds the scene and, if that throws, falls back step by step so there is always something to show. */
function buildSafely(project: Project, options: Options, fit: Fit | null, edits: Edits): Built {
  const run = (o: Options, extra: { fit?: Fit | null; edits?: Edits }): { scene?: Scene; error?: unknown } => {
    try {
      return { scene: buildScene(project, o, extra) };
    } catch (error) {
      if (!(error instanceof StyleNeedsPair)) console.error(error);
      return { error };
    }
  };
  let o = options;
  let notice: string | null = null;
  let r = run(o, { fit, edits });
  if (r.error instanceof StyleNeedsPair) {
    notice = r.error.message;
    o = { ...o, style: "construct" };
    r = run(o, { edits });
  }
  if (r.scene) return { scene: r.scene, notice, problem: null };
  if (isEdited(edits)) {
    const plain = run(o, { fit }).scene;
    if (plain) return { scene: plain, notice, problem: "Your guide fixes couldn't be applied, so this plays without them. Undo the last change or reset the guides." };
  }
  if (o.style !== "construct") {
    const basic = run({ ...o, style: "construct" }, {}).scene;
    const name = STYLES.find((x) => x.id === o.style)?.name ?? "This style";
    if (basic) return { scene: basic, notice, problem: `${name} doesn't work with this logo, so you're seeing Construction. Pick another style or try a different logo.` };
  }
  return { scene: null, notice, problem: "We couldn't build an animation from this logo. Try another one." };
}

const noSubscription = () => () => {};

export function Studio() {
  // The sign-in popup lands back on this page. It only finishes the sign-in; it is not a second studio.
  const signInReturn = useSyncExternalStore(noSubscription, isOpenRouterCallback, () => false);
  return <MotionProvider>{signInReturn ? <SignInReturn /> : <StudioInner />}</MotionProvider>;
}

function SignInReturn() {
  const [result, setResult] = useState<CallbackResult | null>(null);
  useEffect(() => {
    let live = true;
    handleOpenRouterCallback()?.then((r) => {
      if (live) setResult(r);
    });
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="min-h-dvh">
      <Header />
      <div className="mx-auto flex min-h-[calc(100dvh-56px)] max-w-sm flex-col items-center justify-center gap-3 px-5 text-center" role="status">
        {!result ? (
          <>
            <Spinner className="text-muted" />
            <p className="text-sm text-ink-2">Finishing your OpenRouter sign-in…</p>
          </>
        ) : (
          <>
            <p className="text-[17px] font-semibold text-ink">{result.ok ? "You're signed in to OpenRouter" : "The sign-in didn't finish"}</p>
            <p className="text-sm leading-relaxed text-ink-2">{result.ok ? "You can close this window and go back to your logo." : result.message}</p>
            <div className="mt-2 flex gap-2">
              <Button variant="primary" onClick={() => window.close()}>
                Close this window
              </Button>
              <Button onClick={() => location.replace(location.pathname)}>Open Myla here</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StudioInner() {
  const [before, setBefore] = useState<Loaded | null>(null);
  const [after, setAfter] = useState<Loaded | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  // The settings are saved in this browser; their undo steps last until the page is closed.
  const settings = usePersistedHistory<Options>("lom:opts:v1", DEFAULT_OPTIONS, mergeOptions, sameOptions);
  const options = settings.value;
  const { change: changeSettings, replace: replaceSettings, undo: stepSettingsBack, redo: stepSettingsForward } = settings;
  const edits = useHistory<Edits>(NO_EDITS);
  const { reset: resetEdits } = edits;
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // An AI plan belongs to one project; it is ignored once the logo changes.
  const [fitState, setFitState] = useState<{ for: Project | null; fit: (Fit & { model?: string }) | null }>({ for: null, fit: null });
  const [exportOpen, setExportOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // Full screen: only the stage and the timeline show. `idle` is true once the pointer has rested for a while.
  const [full, setFull] = useState(false);
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef(0);
  const stageArea = useRef<HTMLElement>(null);
  const [mobileTab, setMobileTab] = useState<"styles" | "adjust">("styles");
  // Canvas text needs real font family names; they never appear in server markup.
  const [fonts] = useState<Fonts>(readFonts);
  const [toast, setToast] = useState<string | null>(null);
  // The saved project is read after hydration (the server always renders the drop zone). Nothing is saved before that.
  const [restored, setRestored] = useState(false);
  const clock = useMemo(() => new Clock(), []);
  // Panels mount once, for the current layout, so thumbnails never render twice.
  const desktop = useMediaQuery("(min-width: 1024px)");
  const touch = useMediaQuery("(pointer: coarse)", false);
  const mac = useIsMac();
  const playing = useSyncExternalStore(clock.subscribe, () => clock.playing, () => false);
  const afterInput = useRef<HTMLInputElement>(null);
  /** Whether the open logo made it into this browser's storage. */
  const projectSaved = useRef(false);
  const replaceInput = useRef<HTMLInputElement>(null);

  /** Changes settings without an undo step. For changes the app makes itself, such as picking a style that fits a new file. */
  const set = useCallback((patch: Partial<Options>) => replaceSettings((o) => ({ ...o, ...patch })), [replaceSettings]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 4000);
  }, []);

  // ---------- project and scene ----------

  const project: Project | null = useMemo(() => {
    if (!before) return null;
    try {
      return prepareCached(before.logo, after?.logo ?? null, options.pairAlign);
    } catch (e) {
      console.error(e);
      return null;
    }
  }, [before, after, options.pairAlign]);

  const fit = fitState.for === project ? fitState.fit : null;
  const setFit = (f: (Fit & { model?: string }) | null) => setFitState({ for: project, fit: f });

  // Controls update instantly; the preview rebuilds from a deferred copy so input never waits on it.
  const sceneOptions = useDeferredValue(options);
  const sceneEdits = useDeferredValue(edits.value);
  const built = useMemo(() => (project ? buildSafely(project, sceneOptions, fit, sceneEdits) : null), [project, sceneOptions, fit, sceneEdits]);
  const scene = built?.scene ?? null;

  useEffect(() => {
    if (scene) clock.setDuration(scene.duration, scene.loop);
  }, [scene, clock]);

  // ---------- replay after a setting changes ----------

  // A change made in the settings panel plays the preview again, so its effect is seen. Three steps:
  // 1. `noteChange` notes which settings changed and counts the change. `setFromPanel`, undo and redo call it.
  // 2. Once no change has come for a moment (a slider or colour drag has ended), that count is marked as settled.
  // 3. When the preview has been rebuilt with those settings, it plays once from the point the change shows.
  // Loading saved settings and the timeline's loop button do not replay. Picking a style restarts the preview at once.
  const changed = useRef(new Set<ChangedKey>());
  const [changeCount, setChangeCount] = useState(0);
  const [settledCount, setSettledCount] = useState(0);
  const replayedCount = useRef(0);

  const noteChange = (keys: ChangedKey[]) => {
    if (!keys.length) return;
    for (const k of keys) changed.current.add(k);
    setChangeCount((n) => n + 1);
  };

  /** A change the user made: it can be undone, and the preview plays again to show it (unless `replay` is false). */
  const setFromPanel = (patch: Partial<Options>, replay = true) => {
    const next = { ...options, ...patch };
    const tag = changeTag(options, next);
    if (!tag) return;
    changeSettings((o) => ({ ...o, ...patch }), tag);
    if (replay) noteChange(changedKeys(options, next));
  };

  const undoSettings = () => {
    if (!settings.undoTo) return;
    noteChange(changedKeys(options, settings.undoTo));
    stepSettingsBack();
  };
  const redoSettings = () => {
    if (!settings.redoTo) return;
    noteChange(changedKeys(options, settings.redoTo));
    stepSettingsForward();
  };

  useEffect(() => {
    if (!changeCount) return;
    const id = window.setTimeout(() => setSettledCount(changeCount), REPLAY_SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [changeCount]);

  useEffect(() => {
    // wait until the value has settled and the scene on screen was built from it (the scene follows a deferred copy)
    if (!scene || settledCount !== changeCount || sceneOptions !== options || replayedCount.current === settledCount) return;
    replayedCount.current = settledCount;
    const keys = [...changed.current];
    changed.current.clear();
    if (!keys.length || editing || exportOpen) return;
    clock.seek(replayPoint(scene, keys));
    clock.play();
  }, [scene, settledCount, changeCount, sceneOptions, options, editing, exportOpen, clock]);

  const editedAnalysis = useMemo(() => {
    if (!project) return null;
    try {
      return applyEdits(project.analysis, edits.value);
    } catch (e) {
      console.error(e);
      return project.analysis;
    }
  }, [project, edits.value]);

  /** The studio is on screen (otherwise it is the drop zone, which shows its own errors). */
  const inStudio = !!(before && project && scene && editedAnalysis);

  // ---------- full screen ----------

  /** Shows the controls again and restarts the wait before they hide. */
  const wake = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), CONTROLS_HIDE_MS);
  }, []);

  const leaveFull = useCallback(() => {
    window.clearTimeout(idleTimer.current);
    setIdle(false);
    setFull(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  const enterFull = useCallback(() => {
    setFull(true);
    wake();
    // The stage also fills the window by its own styles. That is all there is where the browser
    // can't put an element in full screen (an iPhone), or refuses to.
    const el = stageArea.current;
    if (typeof el?.requestFullscreen === "function") el.requestFullscreen().catch(() => {});
  }, [wake]);

  /** For the on-screen button. A mouse click leaves the button focused, where Space would press it again and not play or pause. */
  const toggleFull = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.detail > 0) e.currentTarget.blur();
    if (full) leaveFull();
    else enterFull();
  };

  useEffect(() => {
    // The browser can leave full screen by itself: Escape, a swipe, another app.
    const onChange = () => {
      if (document.fullscreenElement) return;
      window.clearTimeout(idleTimer.current);
      setIdle(false);
      setFull(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.clearTimeout(idleTimer.current);
    };
  }, []);

  // ---------- opening, replacing and closing logos ----------

  const fail = useCallback(
    (e: unknown) => {
      if (inStudio) flash(messageOf(e));
      else setImportError(messageOf(e));
    },
    [inStudio, flash],
  );

  const start = useCallback(
    (b: Loaded, a: Loaded | null, e: Edits) => {
      setBefore(b);
      setAfter(a);
      setImportError(null);
      resetEdits(e);
      setEditing(false);
      setSelected(null);
      clock.seek(0);
      requestAnimationFrame(() => clock.play());
    },
    [clock, resetEdits],
  );

  const openBefore = useCallback(
    (svg: string, name: string) => {
      try {
        start(load(svg, name, options.pairAlign), null, NO_EDITS);
      } catch (e) {
        fail(e);
      }
    },
    [start, fail, options.pairAlign],
  );

  const openAfter = useCallback(
    (svg: string, name: string) => {
      if (!before) return;
      try {
        setAfter(load(svg, name, options.pairAlign, before.logo));
        const st = STYLES.find((s) => s.id === options.style)!;
        if (st.inputs === "one") set({ style: "glide" });
        clock.seek(0);
        clock.play();
      } catch (e) {
        fail(e);
      }
    },
    [before, clock, fail, options.style, options.pairAlign, set],
  );

  const openSample = (s: Sample) => {
    try {
      const b = load(s.svg, s.name, options.pairAlign);
      const a = s.after ? load(s.after, `${s.name} (after)`, options.pairAlign, b.logo) : null;
      start(b, a, NO_EDITS);
      if (a) set({ style: "glide" });
      else if (STYLES.find((x) => x.id === options.style)?.inputs === "pair") set({ style: "construct" });
    } catch (e) {
      fail(e);
    }
  };

  const openRecent = (r: RecentProject) => {
    try {
      const b = load(r.before.svg, r.before.name, options.pairAlign);
      let a: Loaded | null = null;
      try {
        if (r.after) a = load(r.after.svg, r.after.name, options.pairAlign, b.logo);
      } catch {
        /* the first logo is still worth opening */
      }
      start(b, a, r.edits);
      if (!a && STYLES.find((x) => x.id === options.style)?.inputs === "pair") set({ style: "construct" });
    } catch (e) {
      // A saved logo that no longer opens would fail every time, so it leaves the list.
      removeRecent(r.id);
      fail(e);
    }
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

  /** Closes the logo and goes back to the home screen, where it stays listed under Recent with its guide fixes. */
  const startOver = () => {
    // A logo too large to save is not listed, so closing it loses the fixes for good.
    if (isEdited(edits.value) && !projectSaved.current && !window.confirm("Close this logo? It is too large to keep, so your guide fixes will be lost.")) return;
    leaveFull();
    clock.pause();
    clock.seek(0);
    setBefore(null);
    setAfter(null);
    setImportError(null);
    resetEdits(NO_EDITS);
    setEditing(false);
    setSelected(null);
    setExportOpen(false);
  };

  // ---------- keeping the project across reloads ----------

  const pairAlign = options.pairAlign;
  useEffect(() => {
    if (restored || isOpenRouterCallback()) return;
    const frame = requestAnimationFrame(() => {
      const saved = loadProject();
      if (saved) {
        try {
          const b = load(saved.before.svg, saved.before.name, pairAlign);
          let a: Loaded | null = null;
          try {
            if (saved.after) a = load(saved.after.svg, saved.after.name, pairAlign, b.logo);
          } catch {
            /* the first logo is still worth restoring */
          }
          start(b, a, saved.edits);
        } catch {
          /* a saved logo that no longer loads is dropped; the save below clears it */
        }
      }
      setRestored(true);
    });
    return () => cancelAnimationFrame(frame);
  }, [restored, pairAlign, start]);

  const pid = useMemo(() => (before ? projectId(before.svg, after?.svg ?? null) : null), [before, after]);
  // The built-in samples are saved for a reload, but they are not listed under Recent.
  const isSample = useMemo(() => !!before && SAMPLES.some((s) => s.svg === before.svg), [before]);
  useEffect(() => {
    if (!restored) return;
    // Only a logo that really opens is kept, so a reload can never get stuck on a broken one.
    projectSaved.current = saveProject(
      before && inStudio ? { before: { svg: before.svg, name: before.name }, after: after ? { svg: after.svg, name: after.name } : null, sample: isSample } : null,
    );
  }, [restored, before, after, inStudio, isSample]);
  useEffect(() => {
    if (restored && pid && projectSaved.current) saveEdits(pid, edits.value);
  }, [restored, pid, before, after, inStudio, edits.value]);

  // ---------- paste and drop ----------

  // paste SVG code anywhere
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => /svg/.test(f.type));
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (file) {
        e.preventDefault();
        readSvgFile(file).then((s) => openBefore(s, "Pasted logo")).catch(fail);
      } else if (/<svg[\s>]/i.test(text)) {
        e.preventDefault();
        openBefore(text, "Pasted logo");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [openBefore, fail]);

  // Drop a file anywhere, with or without a logo loaded. Without these handlers the browser
  // would leave the app and open the dropped file instead.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // The drop box on the home screen handles its own drops and marks them as taken.
      const taken = e.defaultPrevented;
      e.preventDefault();
      if (taken || exportOpen) return;
      const f = e.dataTransfer?.files[0];
      if (f) readSvgFile(f).then((s) => openBefore(s, baseName(f))).catch(fail);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [openBefore, fail, exportOpen]);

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

  // One screen pixel in the editor, in the logo's units. The stage reports it whenever its size changes.
  const pixelsPerUnit = useRef(1);
  const onScale = useCallback((s: number) => {
    pixelsPerUnit.current = s;
  }, []);

  // A run of arrow-key presses on one guide is one undo step. Anything else ends the run.
  const nudgeRun = useRef<{ id: string; at: number } | null>(null);
  useEffect(() => {
    const end = () => {
      nudgeRun.current = null;
    };
    window.addEventListener("pointerdown", end, true);
    return () => window.removeEventListener("pointerdown", end, true);
  }, []);

  const nudge = (id: string, step: Nudge) => {
    if (!project) return;
    const base = project.analysis;
    if (nudgeEdits(base, edits.value, id, step) === edits.value) return; // e.g. left or right on a horizontal guide
    const now = Date.now();
    const run = nudgeRun.current;
    if (!run || run.id !== id || now - run.at > NUDGE_BURST_MS) edits.begin();
    nudgeRun.current = { id, at: now };
    edits.replace((e) => nudgeEdits(base, e, id, step));
  };

  // Undo and redo act on the guides while they are being fixed, and on the settings otherwise.
  const canUndo = editing ? edits.canUndo : !!settings.undoTo;
  const canRedo = editing ? edits.canRedo : !!settings.redoTo;
  const undo = () => {
    nudgeRun.current = null;
    if (editing) edits.undo();
    else undoSettings();
  };
  const redo = () => {
    nudgeRun.current = null;
    if (editing) edits.redo();
    else redoSettings();
  };

  const toggleEditing = useCallback(() => {
    if (!editing) clock.pause();
    else {
      setSelected(null);
      clock.seek(0);
      clock.play();
    }
    setEditing(!editing);
  }, [editing, clock]);

  // ---------- keyboard ----------

  // The keys and what they are for are listed in lib/shortcuts.ts, which the shortcuts dialog shows.
  // This handler only says what each one does, so a key can't work without being on that list.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      // Sliders, checkboxes and colour pickers are inputs too, but nobody types in them.
      const typing =
        !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || (el instanceof HTMLInputElement && !["range", "checkbox", "radio", "color", "button", "file"].includes(el.type)));
      if (typing || !inStudio || !editedAnalysis || exportOpen || helpOpen) return;
      const hit = matchShortcut(e, editing);
      if (!hit) return;
      if (full) wake();
      const key = (e.key ?? "").toLowerCase();
      const slider = !!el && (el.getAttribute("role") === "slider" || (el instanceof HTMLInputElement && el.type === "range"));
      // Arrow keys already move a focused slider, and move between the options of a focused group of buttons.
      const arrowsTaken = slider || !!el?.closest('[role="radiogroup"], [role="tablist"], [role="menu"]');
      if (hit.id !== "nudge" && hit.id !== "nudgeFar" && hit.id !== "resize") nudgeRun.current = null;

      switch (hit.id) {
        case "undo":
          e.preventDefault();
          undo();
          break;
        case "redo":
          e.preventDefault();
          redo();
          break;
        case "export":
          e.preventDefault();
          if (!e.repeat) setExportOpen(true);
          break;
        case "help":
          if (!e.repeat) setHelpOpen(true);
          break;
        case "play":
          // Space already presses a focused button or link, and moves a focused slider's page.
          if (el instanceof HTMLButtonElement || el instanceof HTMLAnchorElement || el instanceof HTMLInputElement || slider) return;
          e.preventDefault();
          if (!e.repeat) clock.toggle();
          break;
        case "step":
        case "jump":
          if (arrowsTaken) return;
          e.preventDefault();
          clock.pause();
          clock.seek(clock.t + (key === "arrowright" ? 1 : -1) * (hit.id === "jump" ? 1 : 1 / 30));
          break;
        case "fullscreen":
          if (e.repeat) return;
          if (full) leaveFull();
          else enterFull();
          break;
        case "guides":
          if (e.repeat) return;
          // The guide tools sit beside the stage, so full screen ends first.
          if (full) leaveFull();
          toggleEditing();
          break;
        case "escape":
          if (selected) setSelected(null);
          else if (editing) toggleEditing();
          else if (full) leaveFull();
          break;
        case "select": {
          // Tab picks guides only from the canvas, or when nothing has the keyboard. Elsewhere it moves between controls as usual.
          if (el && el !== document.body && !el.hasAttribute("data-guide-editor")) return;
          const next = stepSelection(editedAnalysis, selected, e.shiftKey ? -1 : 1);
          // Past the last guide, Tab goes on to the next control, so the keyboard is never stuck here.
          if (next === null) return;
          e.preventDefault();
          setSelected(next);
          break;
        }
        case "nudge":
        case "nudgeFar": {
          if (arrowsTaken || !selected) return;
          e.preventDefault();
          const d = (hit.id === "nudgeFar" ? 10 : 1) / pixelsPerUnit.current;
          nudge(selected, { dx: key === "arrowleft" ? -d : key === "arrowright" ? d : 0, dy: key === "arrowup" ? -d : key === "arrowdown" ? d : 0 });
          break;
        }
        case "resize": {
          if (arrowsTaken || !selected) return;
          e.preventDefault();
          const d = (e.shiftKey ? 10 : 1) / pixelsPerUnit.current;
          nudge(selected, { dr: hit.combo.code === "BracketRight" || key === "arrowup" ? d : -d });
          break;
        }
        case "remove":
          e.preventDefault();
          removeSelected();
          break;
        case "paste":
          break; // the paste listener above opens the SVG
        default:
          hit.id satisfies never;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ---------- render ----------

  if (!before || !project || !scene || !editedAnalysis) {
    // A logo that is loaded but can't be shown says so here; this is never a silent trip back to the start.
    const stuck = before ? (project ? (built?.problem ?? null) : `We couldn't work out the shapes in “${before.name}”. Try another logo.`) : null;
    const shown = importError ?? stuck;
    return (
      <div className="landing-dark min-h-dvh">
        <Header contained>
          <LandingNav onTry={() => openSample(SAMPLES[0])} />
        </Header>
        {/* The key gives each new message a fresh drop zone, so an older message of its own can't hide it. */}
        <DropZone
          key={shown ?? ""}
          onSvg={openBefore}
          onSample={openSample}
          onRecent={openRecent}
          onOpenStyle={(sample, style) => {
            openSample(sample);
            set({ style });
          }}
          error={shown}
          fonts={fonts}
        />
      </div>
    );
  }

  const pal = paletteOf(options);
  const warnings = [...before.logo.warnings, ...(after?.logo.warnings ?? []), ...(built?.notice ? [built.notice] : [])];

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
      <IconButton label="Close this logo" size="sm" onClick={startOver}>
        <X className="size-3.5" />
      </IconButton>
      {after ? (
        <span className="flex min-w-0 items-center gap-1 rounded-lg bg-sunken py-0.5 pr-0.5 pl-2 text-[13px] text-ink-2 ring-1 ring-line">
          <ArrowRightLeft className="size-3.5 shrink-0 text-muted" />
          <span className="max-w-[10rem] truncate">{after.name}</span>
          <IconButton
            label="Remove the after version"
            size="xs"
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
      fit={fit}
      edits={sceneEdits}
      duration={scene.duration}
      set={setFromPanel}
      warnings={warnings}
      editing={editing}
      onEditGuides={toggleEditing}
      edited={isEdited(edits.value)}
      onResetEdits={() => edits.set(NO_EDITS)}
    >
      {options.style === "custom" && <DescribePanel project={project} fit={fit} onFit={setFit} />}
    </Inspector>
  );

  const controlsHidden = full && idle && playing;
  const selectedCircle = !!selected && editedAnalysis.circles.some((c) => c.id === selected);
  const hint = touch
    ? selected ? "Drag to move it" : "Tap a guide or circle to select it"
    : selectedCircle ? "Drag or press the arrow keys to move · Shift-drag or [ ] to resize · Delete to remove"
    : selected ? "Drag or press the arrow keys to move · Shift moves 10 pixels · Delete to remove"
    : "Click a guide or circle, or press Tab to select one";

  const undoLabel = editing ? "Undo guide change" : "Undo";
  const redoLabel = editing ? "Redo guide change" : "Redo";
  // On a phone these sit in one menu, so the header keeps room for the file name and Export.
  const menuItems: MenuItem[] = [
    { label: undoLabel, icon: <Undo2 className="size-4" />, onSelect: undo, disabled: !canUndo },
    { label: redoLabel, icon: <Redo2 className="size-4" />, onSelect: redo, disabled: !canRedo },
    ...(after ? [] : [{ label: "Add an after version", icon: <Plus className="size-4" />, onSelect: () => afterInput.current?.click() }]),
    ...(editing ? [] : [{ label: "Full screen", icon: <Maximize2 className="size-4" />, onSelect: enterFull }]),
    { label: "Keyboard shortcuts", icon: <Keyboard className="size-4" />, onSelect: () => setHelpOpen(true) },
  ];

  const gallery = <StyleGallery project={project} options={options} fonts={fonts} onPick={(s) => { setFromPanel({ style: s }, false); clock.seek(0); clock.play(); }} onAddAfter={() => afterInput.current?.click()} />;

  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={springSoft} className="flex h-dvh flex-col overflow-hidden">
      <Header inert={full}>
        {fileChips}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <div className="hidden items-center sm:flex">
            <IconButton label={`${undoLabel} (${shortcutText("undo", mac)})`} size="sm" onClick={undo} disabled={!canUndo}>
              <Undo2 className="size-4" />
            </IconButton>
            <IconButton label={`${redoLabel} (${shortcutText("redo", mac)})`} size="sm" onClick={redo} disabled={!canRedo}>
              <Redo2 className="size-4" />
            </IconButton>
            <IconButton label={`Keyboard shortcuts (${shortcutText("help", mac)})`} size="sm" onClick={() => setHelpOpen(true)}>
              <CircleQuestionMark className="size-4" />
            </IconButton>
            <span className="mx-1.5 h-5 w-px bg-line" />
          </div>
          <Menu label="More" items={menuItems} className="sm:hidden">
            <Ellipsis className="size-4" />
          </Menu>
          <Button variant="primary" size="sm" onClick={() => setExportOpen(true)} title={`Export (${shortcutText("export", mac)})`}>
            <Download className="size-3.5" /> Export
          </Button>
        </div>
      </Header>

      <div className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[296px_minmax(0,1fr)_320px]">
        {desktop && <aside inert={full} className="scroll-quiet min-h-0 overflow-y-auto border-r border-line bg-canvas">{gallery}</aside>}

        {/* In full screen this is the whole picture: it covers the window, and the browser's own full screen is asked for on it. */}
        <main
          ref={stageArea}
          onPointerMove={full ? wake : undefined}
          onPointerDown={full ? wake : undefined}
          className={cx("flex flex-col", full ? "fixed inset-0 z-40 bg-canvas" : "h-[52dvh] min-h-[300px] shrink-0 lg:h-auto lg:min-h-0", controlsHidden && "cursor-none")}
        >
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
              onEdit={edits.replace}
              onScale={onScale}
            />
            {!editing && (
              <span className={cx("absolute top-3 right-3 z-20 flex transition-opacity duration-300", controlsHidden && "pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100")}>
                <IconButton
                  label={full ? `Leave full screen (${shortcutText("escape", mac)})` : `Full screen (${shortcutText("fullscreen", mac)})`}
                  aria-pressed={full}
                  onClick={toggleFull}
                  className="bg-panel/90 shadow-card ring-1 ring-line backdrop-blur hover:bg-panel"
                >
                  {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </IconButton>
              </span>
            )}
            {built?.problem && !editing && (
              <p role="alert" className="absolute inset-x-14 top-3 mx-auto max-w-md rounded-xl bg-panel px-3.5 py-2.5 text-center text-[13px] leading-snug text-ink shadow-pop ring-1 ring-line">
                {built.problem}
              </p>
            )}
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
                <IconButton label={`Undo (${shortcutText("undo", mac)})`} onClick={edits.undo} disabled={!edits.canUndo}>
                  <Undo2 className="size-4" />
                </IconButton>
                <IconButton label={`Redo (${shortcutText("redo", mac)})`} onClick={edits.redo} disabled={!edits.canRedo}>
                  <Redo2 className="size-4" />
                </IconButton>
                <Button size="sm" variant="primary" onClick={toggleEditing} className="ml-1">
                  Done
                </Button>
              </m.div>
            )}
            {editing && (
              <m.p key="hint" {...pop} style={{ x: "-50%" }} className="pointer-events-none absolute bottom-3 left-1/2 w-max max-w-[calc(100%-24px)] rounded-2xl bg-ink/80 px-3 py-1 text-center text-xs text-pretty text-white">
                {hint}
              </m.p>
            )}
            </AnimatePresence>
          </div>
          {!editing && (
            // In full screen the timeline lies over the stage, so showing and hiding it never resizes the picture.
            <div
              className={
                full
                  ? cx(
                      "absolute inset-x-0 bottom-0 z-20 bg-panel pb-[env(safe-area-inset-bottom)] transition-opacity duration-300",
                      controlsHidden && "pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100",
                    )
                  : undefined
              }
            >
              <Timeline
                clock={clock}
                chapters={scene.chapters}
                loop={options.loop}
                onLoop={(v) => setFromPanel({ loop: v })}
                skipped={options.skip ?? []}
                onSkipped={(v) => setFromPanel({ skip: v })}
              />
            </div>
          )}

          {/* Inside the stage area so it also shows in full screen. */}
          <AnimatePresence>
            {toast && (
              <m.div key="toast" role="status" {...pop} style={{ x: "-50%" }} className="fixed bottom-5 left-1/2 z-50 rounded-xl bg-ink px-4 py-2.5 text-sm text-white shadow-pop">
                {toast}
              </m.div>
            )}
          </AnimatePresence>
        </main>

        {desktop && <aside inert={full} className="scroll-quiet min-h-0 overflow-y-auto border-l border-line bg-panel">{inspector}</aside>}

        {/* mobile: tabs under the stage */}
        {!desktop && (
        <div inert={full} className="flex min-h-0 flex-1 flex-col border-t border-line bg-panel">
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
        if (f) readSvgFile(f).then((s) => openAfter(s, baseName(f))).catch(fail);
        e.target.value = "";
      }} />
      <input ref={replaceInput} type="file" suppressHydrationWarning accept=".svg,image/svg+xml" className="sr-only" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) readSvgFile(f).then((s) => openBefore(s, baseName(f))).catch(fail);
        e.target.value = "";
      }} />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} scene={scene} clock={clock} name={before.name} fonts={fonts} options={options} onOptions={setFromPanel} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </m.div>
  );
}

function Header({
  children,
  inert,
  contained,
}: {
  children?: React.ReactNode;
  /** Hidden behind the full-screen stage: out of reach of the keyboard too. */
  inert?: boolean;
  /** The landing page: content width, sticky, the mark morphs in. */
  contained?: boolean;
}) {
  return (
    // Above the stage, so the menu that opens from it is not covered.
    <header inert={inert} className={cx("z-30 shrink-0 border-b border-line bg-canvas/80 backdrop-blur-md", contained ? "sticky top-0" : "relative")}>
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
        <a key={l.href} href={l.href} className="hidden h-8 items-center rounded-lg px-2.5 text-[13px] text-ink-2 transition-colors duration-150 hover:bg-ink/[0.06] hover:text-ink sm:flex">
          {l.label}
        </a>
      ))}
      <Button variant="primary" size="sm" onClick={onTry} className="ml-1.5">
        Try it now
      </Button>
    </nav>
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
