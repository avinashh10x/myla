/**
 * Every keyboard shortcut of the studio, in one table. The key handler in Studio.tsx asks
 * `matchShortcut` which row a key press belongs to, and the shortcuts dialog and the button
 * tooltips are drawn from the same rows, so the list can't say something the keys don't do.
 */

export type ShortcutId =
  | "play" | "step" | "jump" | "fullscreen" | "export"
  | "undo" | "redo" | "guides" | "help" | "escape" | "paste"
  | "select" | "nudge" | "nudgeFar" | "resize" | "remove";

export type Combo = {
  /** `KeyboardEvent.key`, lower case. */
  key?: string;
  /** `KeyboardEvent.code`, for keys whose character depends on the layout or on Shift and Alt. */
  code?: string;
  /** Command on a Mac, Ctrl elsewhere. */
  mod?: true;
  /** The Ctrl key itself, not Command. Such a combination is not listed on a Mac. */
  ctrl?: true;
  shift?: true | "any";
  alt?: true;
  /** Works, but is left out of the list. */
  quiet?: true;
};

export type ShortcutGroup = "Preview" | "Anywhere" | "Fixing guides";

export type Shortcut = {
  id: ShortcutId;
  label: string;
  group: ShortcutGroup;
  /** Where it works: in the preview, while fixing guides, or both. */
  when: "preview" | "editing" | "any";
  combos: Combo[];
  /** Keys to show in place of the ones worked out from `combos`, e.g. one "arrow keys" in place of four arrows. */
  show?: string[][];
  /** Not a key press: the browser's paste event does the work. */
  event?: "paste";
};

const ARROWS = ["arrowleft", "arrowright", "arrowup", "arrowdown"];

export const SHORTCUTS: Shortcut[] = [
  { id: "play", group: "Preview", when: "preview", label: "Play or pause", combos: [{ key: " " }] },
  { id: "step", group: "Preview", when: "preview", label: "Step one frame back or forward", combos: [{ key: "arrowleft" }, { key: "arrowright" }] },
  { id: "jump", group: "Preview", when: "preview", label: "Jump one second back or forward", combos: [{ key: "arrowleft", shift: true }, { key: "arrowright", shift: true }] },
  { id: "fullscreen", group: "Preview", when: "preview", label: "Full screen on or off", combos: [{ key: "f" }] },

  { id: "undo", group: "Anywhere", when: "any", label: "Undo", combos: [{ key: "z", mod: true }] },
  { id: "redo", group: "Anywhere", when: "any", label: "Redo", combos: [{ key: "z", mod: true, shift: true }, { key: "y", ctrl: true }] },
  { id: "export", group: "Anywhere", when: "any", label: "Export", combos: [{ key: "e", mod: true }] },
  { id: "paste", group: "Anywhere", when: "any", label: "Open SVG code from the clipboard", combos: [{ key: "v", mod: true }], event: "paste" },
  { id: "guides", group: "Anywhere", when: "any", label: "Fix guides on or off", combos: [{ key: "g" }] },
  { id: "help", group: "Anywhere", when: "any", label: "Show this list", combos: [{ key: "?", shift: "any" }] },
  { id: "escape", group: "Anywhere", when: "any", label: "Deselect, or leave guide fixing or full screen", combos: [{ key: "escape" }] },

  { id: "select", group: "Fixing guides", when: "editing", label: "Select the next or previous guide", combos: [{ key: "tab" }, { key: "tab", shift: true }] },
  { id: "nudge", group: "Fixing guides", when: "editing", label: "Move the selection by 1 pixel", combos: ARROWS.map((key) => ({ key })), show: [["Arrow keys"]] },
  { id: "nudgeFar", group: "Fixing guides", when: "editing", label: "Move the selection by 10 pixels", combos: ARROWS.map((key) => ({ key, shift: true as const })), show: [["shift", "Arrow keys"]] },
  {
    id: "resize",
    group: "Fixing guides",
    when: "editing",
    label: "Shrink or grow the selected circle",
    combos: [
      { code: "BracketLeft", shift: "any" },
      { code: "BracketRight", shift: "any" },
      { key: "arrowdown", alt: true, shift: "any", quiet: true },
      { key: "arrowup", alt: true, shift: "any", quiet: true },
    ],
    show: [["["], ["]"]],
  },
  { id: "remove", group: "Fixing guides", when: "editing", label: "Remove the selection", combos: [{ key: "delete" }, { key: "backspace", quiet: true }] },
];

export const SHORTCUT_GROUPS: ShortcutGroup[] = ["Preview", "Anywhere", "Fixing guides"];

/** The parts of a key press that decide a shortcut. A `KeyboardEvent` fits. */
export type KeyPress = { key: string; code?: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };

function fits(c: Combo, e: KeyPress): boolean {
  if (c.code !== undefined ? e.code !== c.code : (e.key ?? "").toLowerCase() !== c.key) return false;
  if (c.ctrl) {
    if (!e.ctrlKey || e.metaKey) return false;
  } else if (!!c.mod !== (e.metaKey || e.ctrlKey)) return false;
  if (!!c.alt !== e.altKey) return false;
  return c.shift === "any" || !!c.shift === e.shiftKey;
}

/** The shortcut a key press belongs to, with the exact combination that matched. Null if it is no shortcut. */
export function matchShortcut(e: KeyPress, editing: boolean): { id: ShortcutId; combo: Combo } | null {
  for (const s of SHORTCUTS) {
    if (s.event || (s.when === "editing" && !editing) || (s.when === "preview" && editing)) continue;
    const combo = s.combos.find((c) => fits(c, e));
    if (combo) return { id: s.id, combo };
  }
  return null;
}

const NAMES: Record<string, string> = {
  " ": "Space", escape: "Esc", tab: "Tab", delete: "Delete", backspace: "Backspace",
  arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓",
  BracketLeft: "[", BracketRight: "]",
};

const modifier = (name: string, mac: boolean): string | null =>
  name === "mod" ? (mac ? "⌘" : "Ctrl") : name === "ctrl" ? "Ctrl" : name === "shift" ? (mac ? "⇧" : "Shift") : name === "alt" ? (mac ? "⌥" : "Alt") : null;

function capsOf(c: Combo, mac: boolean): string[] {
  const k = c.code ?? c.key ?? "";
  const name = NAMES[k] ?? (k.length === 1 ? k.toUpperCase() : k);
  // modifiers in the order each platform writes them
  const mods = mac ? [c.alt && "alt", c.shift === true && "shift", c.mod && "mod"] : [(c.mod || c.ctrl) && "mod", c.alt && "alt", c.shift === true && "shift"];
  return [...mods.filter((x): x is string => !!x).map((x) => modifier(x, mac)!), name];
}

/** The key caps to draw for a shortcut: one list of caps per way of pressing it. */
export function shortcutCaps(s: Shortcut, mac: boolean): string[][] {
  if (s.show) return s.show.map((caps) => caps.map((c) => modifier(c, mac) ?? c));
  return s.combos.filter((c) => !c.quiet && !(c.ctrl && mac)).map((c) => capsOf(c, mac));
}

/** A shortcut as short text for a tooltip: "⇧⌘Z" on a Mac, "Ctrl+Shift+Z" elsewhere. */
export function shortcutText(id: ShortcutId, mac: boolean): string {
  const s = SHORTCUTS.find((x) => x.id === id);
  const caps = s ? shortcutCaps(s, mac)[0] : undefined;
  return caps ? caps.join(mac ? "" : "+") : "";
}
