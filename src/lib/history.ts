/**
 * Undo and redo for a value that changes in small steps, such as the settings.
 * A slider or colour drag sends many changes; they are folded into one undo step.
 * Everything here is pure: the caller passes the time and whether a pointer is down.
 */

export type History<T> = {
  past: T[];
  present: T;
  future: T[];
  /** What the newest step changed. A change with the same tag soon after joins that step. Null: the step is closed. */
  tag: string | null;
  /** When the newest step last changed, in ms. */
  at: number;
};

/** Changes to the same setting closer together than this are one step. */
export const COALESCE_MS = 600;
/** Undo steps kept. */
export const HISTORY_LIMIT = 100;

export const startHistory = <T>(present: T): History<T> => ({ past: [], present, future: [], tag: null, at: 0 });

export type PushInfo<T> = {
  /** Names what changed, e.g. "lineWeight" or "colors.bg". */
  tag: string;
  now: number;
  /** A pointer is down, so this is part of a drag: it joins the open step however long the drag takes. */
  held?: boolean;
  same?: (a: T, b: T) => boolean;
};

/** Records a change made by the user. */
export function pushHistory<T>(h: History<T>, next: T, { tag, now, held = false, same = Object.is }: PushInfo<T>): History<T> {
  if (same(next, h.present)) return h;
  const joins = h.tag === tag && h.past.length > 0 && (held || now - h.at <= COALESCE_MS);
  if (joins) {
    // Dragged back to where it started: the step is gone again.
    if (same(next, h.past[h.past.length - 1])) return { past: h.past.slice(0, -1), present: next, future: [], tag: null, at: now };
    return { ...h, present: next, at: now };
  }
  return { past: [...h.past.slice(-(HISTORY_LIMIT - 1)), h.present], present: next, future: [], tag, at: now };
}

/** Changes the value without an undo step, for changes the user did not make directly. */
export function replaceHistory<T>(h: History<T>, next: T): History<T> {
  return Object.is(next, h.present) ? h : { ...h, present: next };
}

/** Closes the newest step, so the next change starts a new one. Call it when a pointer goes down or up. */
export function sealHistory<T>(h: History<T>): History<T> {
  return h.tag === null ? h : { ...h, tag: null };
}

export function undoHistory<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future], tag: null, at: h.at };
}

export function redoHistory<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1), tag: null, at: h.at };
}
