import { beforeEach, describe, expect, it } from "vitest";
import { NO_EDITS, type Edits } from "./engine/edits";
import { MAX_RECENT, MAX_SAVED_CHARS, NO_RECENT, cleanEdits, clearRecent, listRecent, loadProject, projectId, recentSnapshot, removeRecent, saveEdits, saveProject, subscribeRecent, timeAgo } from "./project-store";

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  };
});

/** A different logo each time: the same shape at another size. */
const logo = (n: number) => `<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H${n}V${n}Z"/></svg>`;
const open = (n: number, at: number) => saveProject({ before: { svg: logo(n), name: `Logo ${n}` }, after: null }, at);
const names = () => listRecent().map((r) => r.before.name);

const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0H10V10Z"/></svg>';
const edits: Edits = {
  hidden: ["g1"],
  moved: { "m-Baseline": { y: 120 } },
  addedGuides: [{ id: "u1", at: { x: 1, y: 2 }, theta: 0, kind: "edge", tier: 1 }],
  addedCircles: [{ id: "u2", cx: 5, cy: 6, r: 7, spans: [], whole: true, tier: 1, parts: [] }],
};

describe("project store", () => {
  it("restores the files and the guide edits", () => {
    expect(saveProject({ before: { svg, name: "Mark" }, after: null })).toBe(true);
    saveEdits(projectId(svg, null), edits);
    expect(loadProject()).toEqual({ before: { svg, name: "Mark" }, after: null, edits });
  });

  it("ignores edits made for a different logo", () => {
    saveProject({ before: { svg, name: "Mark" }, after: null });
    saveEdits(projectId(svg + " ", null), edits);
    expect(loadProject()?.edits).toBe(NO_EDITS);
  });

  it("opens nothing after a reload once the project is closed, and keeps it under Recent", () => {
    saveProject({ before: { svg, name: "Mark" }, after: null }, 1000);
    saveEdits(projectId(svg, null), edits);
    expect(saveProject(null)).toBe(false);
    expect(loadProject()).toBeNull();
    expect(listRecent()).toEqual([{ id: projectId(svg, null), before: { svg, name: "Mark" }, after: null, edits, at: 1000 }]);
  });

  it("does not keep a logo that is too large, and does not bring back the one it replaced", () => {
    saveProject({ before: { svg, name: "Mark" }, after: null });
    expect(saveProject({ before: { svg: "x".repeat(MAX_SAVED_CHARS + 1), name: "Huge" }, after: null })).toBe(false);
    expect(loadProject()).toBeNull();
    expect(names()).toEqual(["Mark"]);
  });

  it("ignores corrupt saved values and never throws", () => {
    mem.set("lom:recent:v1", "{not json");
    expect(loadProject()).toBeNull();
    expect(listRecent()).toEqual([]);
    mem.set("lom:recent:v1", JSON.stringify({ current: 4, list: "nope" }));
    expect(listRecent()).toEqual([]);
    const id = projectId(svg, null);
    mem.set("lom:recent:v1", JSON.stringify({ current: id, list: [null, 7, { before: { svg: 42 } }, { before: { svg, name: "Mark" }, after: "nope", at: "soon" }] }));
    mem.set("lom:edits:v2", JSON.stringify({ [id]: { hidden: "x", moved: [1], addedGuides: [{ id: 1 }, null], addedCircles: [{ id: "c", cx: 1, cy: 1, r: -1 }] } }));
    expect(loadProject()).toEqual({ before: { svg, name: "Mark" }, after: null, edits: NO_EDITS });
    expect(names()).toEqual(["Mark"]);
    mem.set("lom:edits:v2", "[broken");
    expect(loadProject()?.edits).toBe(NO_EDITS);
    (globalThis as { localStorage?: unknown }).localStorage = undefined;
    expect(loadProject()).toBeNull();
    expect(listRecent()).toEqual([]);
    expect(saveProject({ before: { svg, name: "Mark" }, after: null })).toBe(false);
    expect(() => saveEdits("x", edits)).not.toThrow();
    expect(() => removeRecent("x")).not.toThrow();
    expect(() => clearRecent()).not.toThrow();
    expect(recentSnapshot()).toBe(NO_RECENT);
  });

  it("moves the project saved by an older version into the list", () => {
    mem.set("lom:project:v1", JSON.stringify({ id: "whatever", before: { svg, name: "Mark" }, after: null }));
    mem.set("lom:edits:v1", JSON.stringify({ id: projectId(svg, null), edits }));
    expect(loadProject(5000)).toEqual({ before: { svg, name: "Mark" }, after: null, edits });
    expect(mem.has("lom:project:v1")).toBe(false);
    expect(mem.has("lom:edits:v1")).toBe(false);
    expect(listRecent()).toEqual([{ id: projectId(svg, null), before: { svg, name: "Mark" }, after: null, edits, at: 5000 }]);
    // a broken old save is dropped, not carried along
    mem.clear();
    mem.set("lom:project:v1", "{not json");
    expect(loadProject()).toBeNull();
    expect(mem.size).toBe(0);
  });
});

describe("recent projects", () => {
  it("lists the newest first and keeps five", () => {
    for (let n = 1; n <= MAX_RECENT + 2; n++) expect(open(n, n * 1000)).toBe(true);
    expect(names()).toEqual(["Logo 7", "Logo 6", "Logo 5", "Logo 4", "Logo 3"]);
    expect(loadProject()?.before.name).toBe("Logo 7");
  });

  it("lists a logo once, and moves it to the front when it is opened again", () => {
    open(1, 1000);
    open(2, 2000);
    saveProject(null);
    saveProject({ before: { svg: logo(1), name: "Renamed" }, after: null }, 3000);
    expect(listRecent().map((r) => [r.before.name, r.at])).toEqual([["Renamed", 3000], ["Logo 2", 2000]]);
  });

  it("keeps the time of a project that is still open, as after a reload", () => {
    open(1, 1000);
    const stored = mem.get("lom:recent:v1");
    expect(open(1, 9000)).toBe(true);
    expect(mem.get("lom:recent:v1")).toBe(stored);
    expect(listRecent()[0].at).toBe(1000);
  });

  it("treats adding or removing the after version as a change to the open project", () => {
    open(1, 1000);
    saveEdits(projectId(logo(1), null), edits);
    saveProject({ before: { svg: logo(1), name: "Logo 1" }, after: { svg: logo(9), name: "v2" } }, 2000);
    expect(listRecent().map((r) => r.after?.name ?? null)).toEqual(["v2"]);
    // edits of the entry that was replaced are not left behind
    expect(mem.has("lom:edits:v2")).toBe(false);
    open(1, 3000);
    expect(listRecent().map((r) => r.after)).toEqual([null]);
  });

  it("keeps each project's own guide edits", () => {
    open(1, 1000);
    saveEdits(projectId(logo(1), null), edits);
    open(2, 2000);
    expect(listRecent().map((r) => r.edits)).toEqual([NO_EDITS, edits]);
    saveEdits(projectId(logo(1), null), NO_EDITS);
    expect(listRecent().map((r) => r.edits)).toEqual([NO_EDITS, NO_EDITS]);
  });

  it("drops the oldest projects when the list is over the size limit", () => {
    const big = (c: string) => `<svg>${c.repeat(MAX_SAVED_CHARS / 2 - 100)}</svg>`;
    saveProject({ before: { svg: big("a"), name: "A" }, after: null }, 1000);
    saveProject({ before: { svg: big("b"), name: "B" }, after: null }, 2000);
    expect(names()).toEqual(["B", "A"]);
    expect(saveProject({ before: { svg: big("c"), name: "C" }, after: null }, 3000)).toBe(true);
    expect(names()).toEqual(["C", "B"]);
  });

  it("drops the oldest projects when the browser's storage is full", () => {
    open(1, 1000);
    open(2, 2000);
    const full = { ...(globalThis as unknown as { localStorage: Storage }).localStorage };
    (globalThis as { localStorage?: unknown }).localStorage = {
      ...full,
      setItem: (k: string, v: string) => {
        if (v.length > 300) throw new Error("QuotaExceededError");
        mem.set(k, v);
      },
    };
    expect(open(3, 3000)).toBe(true);
    expect(names()).toEqual(["Logo 3"]);
    // nothing fits at all: the open project is not saved, and nothing throws
    (globalThis as { localStorage?: unknown }).localStorage = { ...full, setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(open(4, 4000)).toBe(false);
    expect(loadProject()).toBeNull();
  });

  it("keeps a sample only while it is open, and never lists it", () => {
    open(1, 1000);
    expect(saveProject({ before: { svg, name: "Orbit" }, after: null, sample: true }, 2000)).toBe(true);
    expect(loadProject()?.before.name).toBe("Orbit");
    expect(names()).toEqual(["Logo 1"]);
    for (let n = 2; n <= MAX_RECENT; n++) open(n, 2000 + n);
    expect(names()).toHaveLength(MAX_RECENT);
    expect(mem.get("lom:recent:v1")).not.toContain("Orbit");
  });

  it("removes one project, or all of them", () => {
    open(1, 1000);
    open(2, 2000);
    open(3, 3000);
    saveEdits(projectId(logo(1), null), edits);
    removeRecent(projectId(logo(1), null));
    expect(names()).toEqual(["Logo 3", "Logo 2"]);
    expect(mem.has("lom:edits:v2")).toBe(false);
    removeRecent(projectId(logo(3), null));
    expect(loadProject()).toBeNull();
    open(4, 4000);
    clearRecent();
    // the project that is open stays, so a reload still brings it back
    expect(names()).toEqual(["Logo 4"]);
    saveProject(null);
    clearRecent();
    expect(mem.size).toBe(0);
  });

  it("gives the same snapshot until the list changes, and tells subscribers", () => {
    expect(recentSnapshot()).toBe(NO_RECENT);
    let calls = 0;
    const stop = subscribeRecent(() => calls++);
    open(1, 1000);
    expect(calls).toBeGreaterThan(0);
    const snap = recentSnapshot();
    expect(snap.items.map((r) => r.before.name)).toEqual(["Logo 1"]);
    expect(recentSnapshot()).toBe(snap);
    open(2, 2000);
    expect(recentSnapshot()).not.toBe(snap);
    stop();
    const before = calls;
    open(3, 3000);
    expect(calls).toBe(before);
  });

  it("says how long ago in plain words", () => {
    const min = 60_000, hour = 60 * min, day = 24 * hour;
    expect(timeAgo(1000, 500)).toBe("Just now");
    expect(timeAgo(0, 59_000)).toBe("Just now");
    expect(timeAgo(0, 5 * min)).toBe("5 min ago");
    expect(timeAgo(0, 3 * hour + 5 * min)).toBe("3 hr ago");
    expect(timeAgo(0, day + hour)).toBe("Yesterday");
    expect(timeAgo(0, 6 * day)).toBe("6 days ago");
    expect(timeAgo(0, 45 * day)).toBe("Over a month ago");
  });
});

describe("saved guide edits", () => {
  it("keeps only well-formed edits", () => {
    expect(cleanEdits({ hidden: ["a", 3], moved: { a: { x: 1, y: "2", r: 0 }, b: null }, addedGuides: [{ id: "g", at: { x: 0, y: NaN }, theta: 0 }] })).toEqual({
      hidden: ["a"], moved: { a: { x: 1 } }, addedGuides: [], addedCircles: [],
    });
  });
});
