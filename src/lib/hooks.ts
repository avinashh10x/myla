"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Undo/redo over plain values. */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] });
  const set = useCallback((next: T | ((prev: T) => T)) => {
    setState((s) => {
      const value = typeof next === "function" ? (next as (p: T) => T)(s.present) : next;
      if (Object.is(value, s.present)) return s;
      return { past: [...s.past.slice(-99), s.present], present: value, future: [] };
    });
  }, []);
  const undo = useCallback(() => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past.at(-1)!, future: [s.present, ...s.future] } : s)), []);
  const redo = useCallback(() => setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s)), []);
  const reset = useCallback((v: T) => setState({ past: [], present: v, future: [] }), []);
  /** Starts a gesture: records one undo step now; `replace` then updates without adding more. */
  const begin = useCallback(() => setState((s) => ({ past: [...s.past.slice(-99), s.present], present: s.present, future: [] })), []);
  const replace = useCallback((fn: (prev: T) => T) => setState((s) => ({ ...s, present: fn(s.present) })), []);
  return { value: state.present, set, undo, redo, reset, begin, replace, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}

/**
 * localStorage-backed state, read once on first client render.
 * Only use it for state that doesn't change server-rendered markup (it isn't known on the server).
 */
export function usePersisted<T>(key: string, initial: T, merge: (saved: unknown) => T = (s) => s as T) {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = localStorage.getItem(key);
      return raw ? merge(JSON.parse(raw)) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or unavailable */
    }
  }, [key, value]);
  return [value, setValue] as const;
}

/** Element size via ResizeObserver. */
export function useSize<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

export const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

const noopSubscribe = () => () => {};
/** Platform check that is stable during hydration (server renders "not Mac"). */
export function useIsMac() {
  return useSyncExternalStore(noopSubscribe, isMac, () => false);
}

/** Media query match, stable during hydration (server assumes `serverDefault`). */
export function useMediaQuery(query: string, serverDefault = true) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverDefault,
  );
}
