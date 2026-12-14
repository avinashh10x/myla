/**
 * Keeps the logos opened in this browser: the one on screen, so a reload doesn't lose it, and a
 * short list of recent ones for the home screen. A project is the SVG source of the logo (and its
 * "after" version), their names, and the guide edits. Nothing here ever throws; when storage is
 * full, blocked or holds something unreadable, the project just isn't kept.
 */
import type { Circle, GuideLine, Tier } from "./engine/analysis";
import { NO_EDITS, isEdited, type Edits } from "./engine/edits";

/** The recent projects, newest first, and which of them is open. The SVG sources live here. */
const RECENT_KEY = "lom:recent:v1";
/** Guide edits by project id. Kept apart from the files because they are saved on every edit and are small. */
const EDITS_KEY = "lom:edits:v2";
/** Where the single saved project lived before there was a list. Read once, then removed. */
const OLD_PROJECT_KEY = "lom:project:v1";
const OLD_EDITS_KEY = "lom:edits:v1";

/**
 * localStorage holds about 5 MB per site. A bigger logo is not saved, and the whole list stays
 * under the same total, so everything else still fits.
 */
export const MAX_SAVED_CHARS = 1_500_000;
export const MAX_RECENT = 5;

export type SavedFile = { svg: string; name: string };
export type SavedProject = { before: SavedFile; after: SavedFile | null; edits: Edits };
export type RecentProject = SavedProject & { id: string; /** When it was last opened, in ms. */ at: number };

type Entry = { id: string; before: SavedFile; after: SavedFile | null; at: number; /** A built-in sample: kept only while it is open, never listed. */ sample: boolean };
type State = { current: string | null; list: Entry[] };

/** A short fingerprint of the loaded files. Two projects with the same files are the same project. */
export function projectId(before: string, after: string | null): string {
  const hash = (s: string) => {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return `${s.length.toString(36)}.${(h >>> 0).toString(36)}`;
  };
  return after == null ? hash(before) : `${hash(before)}+${hash(after)}`;
}

// ---------- storage ----------

const get = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const remove = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
};

const parse = (raw: string | null): unknown => {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const sizeOf = (e: { before: SavedFile; after: SavedFile | null }) => e.before.svg.length + (e.after?.svg.length ?? 0);

function file(v: unknown): SavedFile | null {
  const f = v as { svg?: unknown; name?: unknown } | null;
  if (!f || typeof f !== "object" || typeof f.svg !== "string" || !f.svg.trim()) return null;
  return { svg: f.svg, name: typeof f.name === "string" && f.name ? f.name.slice(0, 200) : "Logo" };
}

/** One project from untrusted JSON, or null. The id is worked out again from the files. */
function entry(v: unknown, now: number): Entry | null {
  const r = v as { before?: unknown; after?: unknown; at?: unknown; sample?: unknown } | null;
  if (!r || typeof r !== "object") return null;
  const before = file(r.before);
  if (!before) return null;
  const after = r.after == null ? null : file(r.after);
  if (sizeOf({ before, after }) > MAX_SAVED_CHARS) return null;
  const at = typeof r.at === "number" && Number.isFinite(r.at) ? Math.min(r.at, now) : now;
  return { id: projectId(before.svg, after?.svg ?? null), before, after, at, sample: r.sample === true };
}

/** Keeps the list inside its limits: newest first, no doubles, five listed projects, one total size. */
function tidy(s: State): State {
  const seen = new Set<string>();
  let list = [...s.list]
    .sort((a, b) => b.at - a.at)
    .filter((e) => {
      if (seen.has(e.id) || (e.sample && e.id !== s.current)) return false;
      seen.add(e.id);
      return true;
    });
  // The open project is never the one to go, as long as anything older can go instead.
  const dropOldest = () => {
    const i = list.findLastIndex((e) => e.id !== s.current);
    list = list.filter((_, k) => k !== (i < 0 ? list.length - 1 : i));
  };
  while (list.filter((e) => !e.sample).length > MAX_RECENT) dropOldest();
  while (list.length > 1 && list.reduce((n, e) => n + sizeOf(e), 0) > MAX_SAVED_CHARS) dropOldest();
  return { current: list.some((e) => e.id === s.current) ? s.current : null, list };
}

function readEdits(): Record<string, unknown> {
  const raw = parse(get(EDITS_KEY));
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

function writeEdits(map: Record<string, unknown>) {
  try {
    if (Object.keys(map).length) localStorage.setItem(EDITS_KEY, JSON.stringify(map));
    else localStorage.removeItem(EDITS_KEY);
  } catch {
    /* storage full or unavailable */
  }
}

/** Writes the list. If storage is full, the oldest projects go until it fits. Returns what was stored. */
function write(state: State): State {
  let s = tidy(state);
  for (;;) {
    try {
      if (s.list.length) localStorage.setItem(RECENT_KEY, JSON.stringify(s));
      else localStorage.removeItem(RECENT_KEY);
      break;
    } catch {
      if (!s.list.length) break;
      // drop the oldest and try again; the last one to go is the newest
      s = tidy({ current: s.current, list: s.list.slice(0, -1) });
      if (!s.list.length) remove(RECENT_KEY);
    }
  }
  // edits of projects that are gone go with them
  const edits = readEdits();
  const kept = Object.fromEntries(Object.entries(edits).filter(([id]) => s.list.some((e) => e.id === id)));
  if (Object.keys(kept).length !== Object.keys(edits).length) writeEdits(kept);
  emit();
  return s;
}

function read(now: number): State {
  const raw = parse(get(RECENT_KEY)) as { current?: unknown; list?: unknown } | null;
  if (raw && typeof raw === "object" && Array.isArray(raw.list)) {
    const list = raw.list.map((v) => entry(v, now)).filter((e): e is Entry => !!e);
    return tidy({ current: typeof raw.current === "string" ? raw.current : null, list });
  }
  return migrate(now);
}

/** Moves the single project saved by an older version into the list, as the open project. */
function migrate(now: number): State {
  const oldRaw = get(OLD_PROJECT_KEY);
  if (oldRaw === null) return { current: null, list: [] };
  const old = entry(parse(oldRaw), now);
  const oldEdits = parse(get(OLD_EDITS_KEY)) as { id?: unknown; edits?: unknown } | null;
  remove(OLD_PROJECT_KEY);
  remove(OLD_EDITS_KEY);
  if (!old) return { current: null, list: [] };
  const state = write({ current: old.id, list: [{ ...old, at: now }] });
  if (state.current && oldEdits && typeof oldEdits === "object" && oldEdits.id === old.id) saveEdits(old.id, cleanEdits(oldEdits.edits));
  return state;
}

// ---------- the open project ----------

/**
 * Saves the open project and puts it first in the recent list, or, given null, notes that no
 * project is open (the list keeps it). Returns false when nothing was stored.
 */
export function saveProject(p: { before: SavedFile; after: SavedFile | null; sample?: boolean } | null, now = Date.now()): boolean {
  try {
    const state = read(now);
    if (!p || sizeOf(p) > MAX_SAVED_CHARS) {
      // Too large to keep: a reload must not bring back the logo this one replaced.
      if (state.current !== null) write({ ...state, current: null });
      return false;
    }
    const id = projectId(p.before.svg, p.after?.svg ?? null);
    const open = state.list.find((e) => e.id === state.current);
    const next: Entry = { id, before: { svg: p.before.svg, name: p.before.name }, after: p.after ? { svg: p.after.svg, name: p.after.name } : null, at: now, sample: !!p.sample };
    if (open?.id === id) {
      // Already open, for example after a reload: it keeps its place and its time.
      if (open.before.name === next.before.name && (open.after?.name ?? null) === (next.after?.name ?? null) && open.sample === next.sample) return true;
      next.at = open.at;
    }
    // Adding or removing the after version changes the open project; it doesn't make a second one.
    const replaced = open && open.before.svg === next.before.svg ? open.id : null;
    const list = [next, ...state.list.filter((e) => e.id !== id && e.id !== replaced)];
    return write({ current: id, list }).current === id;
  } catch {
    return false;
  }
}

/** Saves the guide edits for the project with this id (see `projectId`). */
export function saveEdits(id: string, edits: Edits): void {
  try {
    const map = readEdits();
    const had = id in map;
    if (isEdited(edits)) map[id] = edits;
    else if (had) delete map[id];
    else return;
    writeEdits(map);
    emit();
  } catch {
    /* storage unavailable */
  }
}

const editsOf = (map: Record<string, unknown>, id: string): Edits => (id in map ? cleanEdits(map[id]) : NO_EDITS);

/** The project that was open, to bring back after a reload. */
export function loadProject(now = Date.now()): SavedProject | null {
  try {
    const state = read(now);
    const e = state.list.find((x) => x.id === state.current);
    return e ? { before: e.before, after: e.after, edits: editsOf(readEdits(), e.id) } : null;
  } catch {
    return null;
  }
}

// ---------- recent projects ----------

/** Recent projects, newest first. Built-in samples are left out. */
export function listRecent(now = Date.now()): RecentProject[] {
  try {
    const edits = readEdits();
    return read(now)
      .list.filter((e) => !e.sample)
      .map((e) => ({ id: e.id, before: e.before, after: e.after, edits: editsOf(edits, e.id), at: e.at }));
  } catch {
    return [];
  }
}

export function removeRecent(id: string, now = Date.now()): void {
  try {
    const state = read(now);
    if (state.list.some((e) => e.id === id)) write({ current: state.current === id ? null : state.current, list: state.list.filter((e) => e.id !== id) });
  } catch {
    /* storage unavailable */
  }
}

/** Forgets every recent project except the one that is open. */
export function clearRecent(now = Date.now()): void {
  try {
    const state = read(now);
    write({ current: state.current, list: state.list.filter((e) => e.id === state.current) });
  } catch {
    /* storage unavailable */
  }
}

// ---------- watching the list ----------

const listeners = new Set<() => void>();
function emit() {
  for (const fn of [...listeners]) fn();
}

/** Calls `fn` when the list changes, here or in another tab. For `useSyncExternalStore`. */
export function subscribeRecent(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === RECENT_KEY || e.key === EDITS_KEY) fn();
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export type RecentSnapshot = { items: RecentProject[]; /** When the list was read, for "5 min ago". */ now: number };
/** What the server and the first client render see: nothing. */
export const NO_RECENT: RecentSnapshot = { items: [], now: 0 };

let cache: { raw: string; snap: RecentSnapshot } | null = null;
/** The recent list, as the same object until storage changes. For `useSyncExternalStore`. */
export function recentSnapshot(): RecentSnapshot {
  // An older save is moved into the list on the first read, so it counts as a change too.
  const raw = `${get(RECENT_KEY)}\n${get(EDITS_KEY)}\n${get(OLD_PROJECT_KEY) === null ? "" : "old"}`;
  if (cache?.raw === raw) return cache.snap;
  const now = Date.now();
  const items = listRecent(now);
  // Reading may have moved an older save, which changes what is stored.
  const after = `${get(RECENT_KEY)}\n${get(EDITS_KEY)}\n${get(OLD_PROJECT_KEY) === null ? "" : "old"}`;
  cache = { raw: after, snap: items.length ? { items, now } : NO_RECENT };
  return cache.snap;
}

/** "5 min ago" for a time in the past. */
export function timeAgo(at: number, now: number): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return "Over a month ago";
}

// ---------- reading edits back safely ----------

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const tier = (v: unknown): Tier => (v === 2 || v === 3 ? v : 1);
const GUIDE_KINDS: GuideLine["kind"][] = ["edge", "metric", "axis", "tangent", "grid"];

/** Rebuilds edits from untrusted JSON, keeping only entries that are fully well-formed. */
export function cleanEdits(v: unknown): Edits {
  const e = (v ?? {}) as Record<string, unknown>;
  const list = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((i) => i && typeof i === "object") : []);

  const moved: Edits["moved"] = {};
  if (e.moved && typeof e.moved === "object" && !Array.isArray(e.moved))
    for (const [id, m] of Object.entries(e.moved as Record<string, Record<string, unknown> | null>)) {
      if (!m || typeof m !== "object") continue;
      const out: { x?: number; y?: number; r?: number } = {};
      if (num(m.x)) out.x = m.x;
      if (num(m.y)) out.y = m.y;
      if (num(m.r) && m.r > 0) out.r = m.r;
      if (Object.keys(out).length) moved[id] = out;
    }

  const addedGuides: GuideLine[] = [];
  for (const g of list(e.addedGuides)) {
    const at = g.at as { x?: unknown; y?: unknown } | null;
    if (typeof g.id !== "string" || !at || !num(at.x) || !num(at.y) || !num(g.theta)) continue;
    addedGuides.push({ id: g.id, at: { x: at.x, y: at.y }, theta: g.theta, kind: GUIDE_KINDS.includes(g.kind as GuideLine["kind"]) ? (g.kind as GuideLine["kind"]) : "edge", tier: tier(g.tier) });
  }

  const addedCircles: Circle[] = [];
  for (const c of list(e.addedCircles)) {
    if (typeof c.id !== "string" || !num(c.cx) || !num(c.cy) || !num(c.r) || c.r <= 0) continue;
    addedCircles.push({ id: c.id, cx: c.cx, cy: c.cy, r: c.r, spans: [], whole: true, tier: tier(c.tier), parts: [] });
  }

  const hidden = Array.isArray(e.hidden) ? e.hidden.filter((x): x is string => typeof x === "string") : [];
  const edits = { hidden, moved, addedGuides, addedCircles };
  return isEdited(edits) ? edits : NO_EDITS;
}
