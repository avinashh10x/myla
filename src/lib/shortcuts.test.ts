import { describe, expect, it } from "vitest";
import { SHORTCUTS, SHORTCUT_GROUPS, matchShortcut, shortcutCaps, shortcutText, type KeyPress } from "./shortcuts";

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...mods });
const id = (key: string, mods: Partial<KeyPress> = {}, editing = false) => matchShortcut(press(key, mods), editing)?.id ?? null;

describe("keyboard shortcuts", () => {
  it("matches plain keys, whatever their case", () => {
    expect(id(" ")).toBe("play");
    expect(id("f")).toBe("fullscreen");
    expect(id("G")).toBe("guides");
    expect(id("Escape")).toBe("escape");
    expect(id("?", { shiftKey: true })).toBe("help");
    expect(id("?")).toBe("help");
    expect(id("x")).toBeNull();
  });

  it("tells undo from redo, on a Mac and elsewhere", () => {
    expect(id("z", { metaKey: true })).toBe("undo");
    expect(id("z", { ctrlKey: true })).toBe("undo");
    expect(id("Z", { metaKey: true, shiftKey: true })).toBe("redo");
    expect(id("y", { ctrlKey: true })).toBe("redo");
    // Command+Y belongs to the browser
    expect(id("y", { metaKey: true })).toBeNull();
    expect(id("z")).toBeNull();
  });

  it("leaves modified keys to the browser", () => {
    expect(id("f", { metaKey: true })).toBeNull();
    expect(id("g", { ctrlKey: true })).toBeNull();
    expect(id(" ", { altKey: true })).toBeNull();
    expect(id("e", { metaKey: true })).toBe("export");
    expect(id("e")).toBeNull();
  });

  it("uses the arrow keys for the timeline in the preview and for guides while fixing them", () => {
    expect(id("ArrowLeft")).toBe("step");
    expect(id("ArrowRight", { shiftKey: true })).toBe("jump");
    expect(id("ArrowUp")).toBeNull();
    expect(id("ArrowLeft", {}, true)).toBe("nudge");
    expect(id("ArrowUp", { shiftKey: true }, true)).toBe("nudgeFar");
    expect(id("ArrowUp", { altKey: true }, true)).toBe("resize");
    expect(id("ArrowDown", { altKey: true, shiftKey: true }, true)).toBe("resize");
  });

  it("keeps guide keys to guide fixing and preview keys to the preview", () => {
    expect(id("Tab", {}, true)).toBe("select");
    expect(id("Tab", { shiftKey: true }, true)).toBe("select");
    expect(id("Tab")).toBeNull();
    expect(id("Delete", {}, true)).toBe("remove");
    expect(id("Backspace", {}, true)).toBe("remove");
    expect(id("Delete")).toBeNull();
    expect(id(" ", {}, true)).toBeNull();
    expect(id("f", {}, true)).toBeNull();
    expect(id("g", {}, true)).toBe("guides");
  });

  it("matches the bracket keys by position, so Shift and Alt don't break them", () => {
    expect(matchShortcut({ ...press("["), code: "BracketLeft" }, true)?.combo.code).toBe("BracketLeft");
    expect(matchShortcut({ ...press("}", { shiftKey: true }), code: "BracketRight" }, true)?.id).toBe("resize");
    expect(matchShortcut({ ...press("["), code: "BracketLeft" }, false)).toBeNull();
  });

  it("never matches paste, which the browser's paste event handles", () => {
    expect(id("v", { metaKey: true })).toBeNull();
    expect(SHORTCUTS.find((s) => s.id === "paste")?.event).toBe("paste");
  });

  it("writes the keys the way each platform does", () => {
    expect(shortcutText("undo", true)).toBe("⌘Z");
    expect(shortcutText("undo", false)).toBe("Ctrl+Z");
    expect(shortcutText("redo", true)).toBe("⇧⌘Z");
    expect(shortcutText("redo", false)).toBe("Ctrl+Shift+Z");
    expect(shortcutText("play", true)).toBe("Space");
    const redo = SHORTCUTS.find((s) => s.id === "redo")!;
    expect(shortcutCaps(redo, true)).toEqual([["⇧", "⌘", "Z"]]);
    expect(shortcutCaps(redo, false)).toEqual([["Ctrl", "Shift", "Z"], ["Ctrl", "Y"]]);
    expect(shortcutCaps(SHORTCUTS.find((s) => s.id === "nudgeFar")!, true)).toEqual([["⇧", "Arrow keys"]]);
    expect(shortcutCaps(SHORTCUTS.find((s) => s.id === "remove")!, false)).toEqual([["Delete"]]);
  });

  it("lists every shortcut once, in a known group, with keys to show", () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
    for (const s of SHORTCUTS) {
      expect(SHORTCUT_GROUPS).toContain(s.group);
      for (const mac of [true, false]) expect(shortcutCaps(s, mac).length).toBeGreaterThan(0);
    }
  });
});
