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
