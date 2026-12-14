import type { Options } from "./options";
import type { Item, Scene, Track } from "./scene";

/**
 * After a setting changes, the preview plays again so the change is seen. These two functions decide
 * what changed and where to play from. They are pure: the studio does the waiting and the seeking.
 */

/**
 * A changed setting: an option's name, or `layers.<name>` and `colors.<name>` for the grouped ones.
 * A step switched on or off on the timeline is `skip.<step id>`.
 */
export type ChangedKey = string;

/** Seconds of run-up before the moment the change shows. */
const LEAD = 0.5;

/** After a step is switched off, at most this much of the step before it plays ahead of the cut. */
const CUT_RUN_UP = 2;

/** The settings that differ between two sets of options. Loop is left out: it changes nothing on screen. */
export function changedKeys(prev: Options, next: Options): ChangedKey[] {
  const out: ChangedKey[] = [];
  for (const k of Object.keys(next) as (keyof Options)[]) {
    if (k === "loop") continue;
    const a = prev[k], b = next[k];
    if (a === b) continue;
    if (k === "skip") {
      const x = new Set(Array.isArray(a) ? (a as string[]) : []), y = new Set(Array.isArray(b) ? (b as string[]) : []);
      for (const id of new Set([...x, ...y])) if (x.has(id) !== y.has(id)) out.push(`skip.${id}`);
    } else if (k === "layers" || k === "colors") {
      const x = (a ?? {}) as Record<string, unknown>, y = (b ?? {}) as Record<string, unknown>;
      for (const sub of new Set([...Object.keys(x), ...Object.keys(y)])) if ((x[sub] || undefined) !== (y[sub] || undefined)) out.push(`${k}.${sub}`);
    } else out.push(k);
  }
  return out;
}

/** When a track first leaves zero: the time of the key just before, where the rise begins. Null if it never does. */
function risesAt(track: Track<number> | undefined): number | null {
  if (!track || !track.length) return 0; // no track: on from the start
  for (let i = 0; i < track.length; i++) if (track[i].v > 0.002) return i === 0 ? 0 : track[i - 1].t;
  return null;
}

/** The moment an item starts to show, or null if it never shows. */
export function appearsAt(it: Item): number | null {
  const tracks: (Track<number> | undefined)[] = [it.opacity];
  if (it.type === "path") tracks.push(it.stroke ? it.draw : it.fillOpacity);
  else if (it.type === "line" || it.type === "circle" || it.type === "seg") tracks.push(it.draw);
  else if (it.type === "dot") tracks.push(it.scale);
  let at = 0;
  for (const tr of tracks) {
    const t = risesAt(tr);
    if (t === null) return null;
    at = Math.max(at, t);
  }
  return at;
}

function firstShown(scene: Scene, pick: (it: Item) => boolean): number | null {
  let best: number | null = null;
  for (const it of scene.items) {
    if (!pick(it)) continue;
    const t = appearsAt(it);
    if (t !== null && (best === null || t < best)) best = t;
  }
  return best;
}

/** When the camera first leaves its starting position. */
function cameraMovesAt(scene: Scene): number | null {
  let best: number | null = null;
  for (const track of [scene.camera.x, scene.camera.y, scene.camera.zoom])
    for (let i = 1; i < track.length; i++)
      if (Math.abs(track[i].v - track[0].v) > 1e-6) {
        if (best === null || track[i - 1].t < best) best = track[i - 1].t;
        break;
      }
  return best;
}

/** The moment one change shows in the new scene, or null when it has no single moment (then the replay starts at 0). */
function momentOf(scene: Scene, key: ChangedKey): number | null {
  if (key.startsWith("layers.")) {
    const layer = key.slice(7);
    return firstShown(scene, (it) => it.layer === layer);
  }
  if (key.startsWith("skip.")) return stepMoment(scene, key.slice(5));
  switch (key) {
    case "tool":
    case "cursors":
    case "toolSize":
      return firstShown(scene, (it) => it.layer === "tool");
    case "titles":
      return firstShown(scene, (it) => it.layer === "titles");
    case "textSize":
      return firstShown(scene, (it) => it.type === "text");
    case "camera":
      return cameraMovesAt(scene);
    case "hold":
      // show the end of the animation running into the hold
      return scene.duration - 1.5 - LEAD - holdOf(scene);
    default:
      return null;
  }
}

/**
 * Where to look after a step was switched on or off.
 * Switched on: the start of that step. Switched off: the start of the kept step before it, so the cut is seen
 * in context, but no more than a couple of seconds ahead of the cut. Null when the scene has no such step.
 */
function stepMoment(scene: Scene, id: string): number | null {
  const i = scene.chapters.findIndex((c) => c.id === id);
  if (i < 0) return null;
  const step = scene.chapters[i];
  if (!step.skipped) return step.t;
  const before = scene.chapters.slice(0, i).findLast((c) => !c.skipped);
  return Math.max(before?.t ?? 0, step.t - CUT_RUN_UP);
}

/** Length of the still at the end: the time after the last key of anything in the scene. */
function holdOf(scene: Scene): number {
  let last = 0;
  const see = (tr: Track<unknown> | undefined) => {
    if (tr?.length) last = Math.max(last, tr[tr.length - 1].t);
  };
  for (const it of scene.items) {
    const r = it as Record<string, unknown>;
    for (const k of ["opacity", "draw", "fillOpacity", "scale", "pos", "press", "shapes", "move"]) if (Array.isArray(r[k])) see(r[k] as Track<unknown>);
  }
  see(scene.camera.x);
  see(scene.camera.y);
  see(scene.camera.zoom);
  return Math.max(0, scene.duration - last);
}

/**
 * Where to play from after `changed` settings changed, in seconds into `scene` (the scene built with the new settings).
 * It is a little before the first moment a change shows. Anything that changes the whole picture, or that has no
 * moment to find (a layer that was switched off, a setting the style does not use), starts at 0.
 */
export function replayPoint(scene: Scene, changed: ChangedKey[]): number {
  let at = Infinity;
  for (const key of changed) {
    const t = momentOf(scene, key);
    if (t === null || !Number.isFinite(t)) return 0;
    at = Math.min(at, t);
  }
  if (!Number.isFinite(at)) return 0;
  at -= LEAD;
  // too close to the start to matter, or so close to the end that nothing would play
  return at < 0.3 || at > scene.duration - 0.5 ? 0 : at;
}
