import type { Analysis, Circle, GuideLine } from "./analysis";

/** User corrections layered over the automatic analysis. Plain data, so undo/redo is a snapshot stack. */
export type Edits = {
  hidden: string[];
  moved: Record<string, { x?: number; y?: number; r?: number }>;
  addedGuides: GuideLine[];
  addedCircles: Circle[];
};

export const NO_EDITS: Edits = { hidden: [], moved: {}, addedGuides: [], addedCircles: [] };

export function applyEdits(a: Analysis, e: Edits): Analysis {
  const hidden = new Set(e.hidden);
  const guides = [...a.guides, ...e.addedGuides]
    .filter((g) => !hidden.has(g.id))
    .map((g) => {
      const m = e.moved[g.id];
      return m ? { ...g, at: { x: m.x ?? g.at.x, y: m.y ?? g.at.y } } : g;
    });
  const circles = [...a.circles, ...e.addedCircles]
    .filter((c) => !hidden.has(c.id))
    .map((c) => {
      const m = e.moved[c.id];
      return m ? { ...c, cx: m.x ?? c.cx, cy: m.y ?? c.cy, r: m.r ?? c.r } : c;
    });
  // metric values follow edited metric lines so measurements stay consistent
  const metrics = { ...a.metrics };
  const key: Record<string, keyof typeof metrics> = {
    "m-Baseline": "baseline", "m-x-height": "xheight", "m-Cap height": "cap", "m-Descender": "descender",
  };
  for (const [id, k] of Object.entries(key)) {
    if (hidden.has(id)) delete metrics[k];
    else if (e.moved[id]?.y !== undefined) (metrics[k] as number) = e.moved[id].y!;
  }
  return { ...a, guides, circles, metrics, centers: a.centers.filter((p) => circles.some((c) => Math.hypot(c.cx - p.x, c.cy - p.y) < 2)) };
}

export const isEdited = (e: Edits) =>
  e.hidden.length > 0 || Object.keys(e.moved).length > 0 || e.addedGuides.length > 0 || e.addedCircles.length > 0;

// ---------- editing with the keyboard ----------

/** A guide that only moves along one axis: "y" for a horizontal line, "x" for a vertical one. */
export function guideAxis(theta: number): "x" | "y" | "free" {
  return Math.abs(Math.sin(theta)) < 0.01 ? "y" : Math.abs(Math.cos(theta)) < 0.01 ? "x" : "free";
}

/** The smallest radius a circle can be given by hand. */
export const MIN_RADIUS = 2;

/** A step in world units: `dx`, `dy` move, `dr` grows or shrinks a circle. */
export type Nudge = { dx?: number; dy?: number; dr?: number };

/**
 * Moves the guide or circle `id` by a small step. `base` is the analysis without edits.
 * A horizontal guide only moves up and down, a vertical one only sideways, and only a circle has a radius.
 * Returns `e` itself when the step changes nothing.
 */
export function nudgeEdits(base: Analysis, e: Edits, id: string, { dx = 0, dy = 0, dr = 0 }: Nudge): Edits {
  if (e.hidden.includes(id)) return e;
  const m = e.moved[id];
  const g = base.guides.find((x) => x.id === id) ?? e.addedGuides.find((x) => x.id === id);
  if (g) {
    const axis = guideAxis(g.theta);
    const x = (m?.x ?? g.at.x) + (axis === "y" ? 0 : dx), y = (m?.y ?? g.at.y) + (axis === "x" ? 0 : dy);
    if (x === (m?.x ?? g.at.x) && y === (m?.y ?? g.at.y)) return e;
    // like a drag: a guide on one axis stores only that axis
    const next = axis === "y" ? { ...m, y } : axis === "x" ? { ...m, x } : { ...m, x, y };
    return { ...e, moved: { ...e.moved, [id]: next } };
  }
  const c = base.circles.find((x) => x.id === id) ?? e.addedCircles.find((x) => x.id === id);
  if (!c) return e;
  const was = { x: m?.x ?? c.cx, y: m?.y ?? c.cy, r: m?.r ?? c.r };
  const now = { x: was.x + dx, y: was.y + dy, r: dr ? Math.max(MIN_RADIUS, was.r + dr) : was.r };
  if (now.x === was.x && now.y === was.y && now.r === was.r) return e;
  const next = { ...m };
  if (now.x !== was.x || now.y !== was.y) Object.assign(next, { x: now.x, y: now.y });
  if (now.r !== was.r) next.r = now.r;
  return { ...e, moved: { ...e.moved, [id]: next } };
}

/** Everything that can be selected in the guide editor, in a fixed order: guides, then circles. `a` has the edits applied. */
export function selectableIds(a: Analysis): string[] {
  return [...a.guides.map((g) => g.id), ...a.circles.map((c) => c.id)];
}

/**
 * The next (dir 1) or previous (dir -1) guide or circle. From nothing selected it is the first or the last.
 * Null past either end, so that Tab can leave the editor instead of trapping the keyboard in it.
 */
export function stepSelection(a: Analysis, current: string | null, dir: 1 | -1): string | null {
  const ids = selectableIds(a);
  if (!ids.length) return null;
  const i = current === null ? -1 : ids.indexOf(current);
  if (i < 0) return dir === 1 ? ids[0] : ids[ids.length - 1];
  return ids[i + dir] ?? null;
}

/** A short name for a guide or circle, for screen readers. */
export function describeSelection(a: Analysis, id: string | null): string {
  if (id === null) return "";
  const g = a.guides.find((x) => x.id === id);
  if (g) {
    const axis = guideAxis(g.theta);
    const dir = axis === "y" ? "Horizontal" : axis === "x" ? "Vertical" : "Slanted";
    return `${dir} guide${g.label ? `, ${g.label}` : ""}, ${a.guides.indexOf(g) + 1} of ${a.guides.length}`;
  }
  const i = a.circles.findIndex((x) => x.id === id);
  return i < 0 ? "" : `Circle ${i + 1} of ${a.circles.length}`;
}
