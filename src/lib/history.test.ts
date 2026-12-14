import { describe, expect, it } from "vitest";
import { COALESCE_MS, HISTORY_LIMIT, pushHistory, redoHistory, replaceHistory, sealHistory, startHistory, undoHistory } from "./history";

type S = { a: number; b: number };
const same = (x: S, y: S) => x.a === y.a && x.b === y.b;
const start = () => startHistory<S>({ a: 0, b: 0 });

describe("settings history", () => {
  it("undoes and redoes single changes", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0 });
    h = pushHistory(h, { a: 1, b: 5 }, { tag: "b", now: 10 });
    expect(h.past).toHaveLength(2);
    h = undoHistory(h);
    expect(h.present).toEqual({ a: 1, b: 0 });
    h = undoHistory(h);
    expect(h.present).toEqual({ a: 0, b: 0 });
    expect(undoHistory(h)).toBe(h);
    h = redoHistory(redoHistory(h));
    expect(h.present).toEqual({ a: 1, b: 5 });
    expect(redoHistory(h)).toBe(h);
  });

  it("makes one step from a slider drag, however long it takes", () => {
    let h = start();
    for (let i = 1; i <= 50; i++) h = pushHistory(h, { a: i, b: 0 }, { tag: "a", now: i * 2000, held: true });
    expect(h.past).toEqual([{ a: 0, b: 0 }]);
    expect(undoHistory(h).present).toEqual({ a: 0, b: 0 });
  });

  it("joins quick changes to the same setting, and splits slow ones", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0 });
    h = pushHistory(h, { a: 2, b: 0 }, { tag: "a", now: COALESCE_MS });
    expect(h.past).toHaveLength(1);
    // the window slides: it counts from the last change, not the first
    h = pushHistory(h, { a: 3, b: 0 }, { tag: "a", now: COALESCE_MS * 2 });
    expect(h.past).toHaveLength(1);
    h = pushHistory(h, { a: 4, b: 0 }, { tag: "a", now: COALESCE_MS * 3 + 1 });
    expect(h.past).toHaveLength(2);
  });

  it("never joins changes to different settings", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0, held: true });
    h = pushHistory(h, { a: 1, b: 1 }, { tag: "b", now: 1, held: true });
    expect(h.past).toHaveLength(2);
  });

  it("starts a new step after the pointer is released", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0, held: true });
    h = sealHistory(h);
    h = pushHistory(h, { a: 2, b: 0 }, { tag: "a", now: 1, held: true });
    expect(h.past).toHaveLength(2);
    const sealed = sealHistory(h);
    expect(sealHistory(sealed)).toBe(sealed);
  });

  it("starts a new step after an undo or a redo", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0 });
    h = pushHistory(h, { a: 1, b: 1 }, { tag: "b", now: 1 });
    h = undoHistory(h);
    h = pushHistory(h, { a: 2, b: 0 }, { tag: "a", now: 2 });
    expect(h.past).toEqual([{ a: 0, b: 0 }, { a: 1, b: 0 }]);
    expect(h.future).toEqual([]);
  });

  it("ignores a change to the same value, and drops a step that ends where it began", () => {
    let h = start();
    expect(pushHistory(h, { a: 0, b: 0 }, { tag: "a", now: 0, same })).toBe(h);
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0, held: true, same });
    h = pushHistory(h, { a: 0, b: 0 }, { tag: "a", now: 1, held: true, same });
    expect(h.past).toEqual([]);
    expect(h.present).toEqual({ a: 0, b: 0 });
  });

  it("changes the value without a step when asked to", () => {
    let h = start();
    h = pushHistory(h, { a: 1, b: 0 }, { tag: "a", now: 0 });
    h = replaceHistory(h, { a: 1, b: 9 });
    expect(h.past).toHaveLength(1);
    expect(h.present).toEqual({ a: 1, b: 9 });
    expect(undoHistory(h).present).toEqual({ a: 0, b: 0 });
    expect(replaceHistory(h, h.present)).toBe(h);
  });

  it("keeps a limited number of steps", () => {
    let h = start();
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = pushHistory(h, { a: i, b: 0 }, { tag: `a${i}`, now: i });
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toEqual({ a: 20, b: 0 });
  });
});
