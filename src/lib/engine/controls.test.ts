import { describe, expect, it } from "vitest";
import { prepare, buildScene, type Project } from "./index";
import { DEFAULT_OPTIONS, RANGES, STYLES, THEMES, mergeOptions, type Density, type Focus, type LayerToggles, type Options, type Palette } from "./options";
import { controlsInUse, sceneSignature } from "./controls";
import { exportAnimatedSvg } from "./export";
import { evalNum, evalPt } from "./scene";
import { renderFrame } from "./render";
import { logoFromPaths, circleD, circleHoleD, rectD } from "./testkit";

// ---------- logos ----------

const ring = (cx: number, cy: number, r: number, hole: number) => `${circleD(cx, cy, r)}${circleHoleD(cx, cy, hole)}`;

/** The same four-part mark scenes.test.ts uses, and a slightly changed second version. */
const mark = (hole = 28, shift = 0) => logoFromPaths([ring(60, 60, 60, hole), `M150 0H${190 + shift}L${230 + shift} 120H190Z`, rectD(250, 30, 30, 90), rectD(300, 30, 30, 90)]);

/** The "nova" wordmark sample: lettering with type metrics. */
const nova = () =>
  logoFromPaths([
    "M10 120V30H34V44A46 46 0 0 1 104 76V120H80V78A24 24 0 0 0 34 78V120Z",
    ring(170, 75, 47, 25),
    "M222 28H248L272 92L296 28H322L284 122H260Z",
    "M375 28A47 47 0 1 0 375 122A47 47 0 0 0 398 116V120H422V75A47 47 0 0 0 375 28ZM375 52A23 23 0 1 1 375 98A23 23 0 0 1 375 52Z",
  ]);

/** The "Orbit" sample: a ring, a slanted blade and a small moon. */
const orbit = (bladeW: number, hole: number, moonR: number) => logoFromPaths([ring(100, 100, 80, hole), `M150 20H${150 + bladeW}L${110 + bladeW} 180H110Z`, circleD(205, 45, moonR)]);

const PROJECTS: [string, Project][] = [
  ["the test mark", prepare(mark(), null, "artboard")],
  ["the test mark, two versions", prepare(mark(), mark(22, 5), "artboard")],
  ["the nova wordmark", prepare(nova(), null, "artboard")],
  ["the Orbit pair", prepare(orbit(30, 54, 11), orbit(36, 48, 14), "artboard")],
];

const stylesFor = (p: Project) => STYLES.filter((s) => s.inputs !== "pair" || p.after);

/** What ends up on screen, as text. The SVG export samples the camera and the tool, so it is a fair stand-in for the canvas. */
const picture = (p: Project, o: Options) => exportAnimatedSvg(buildScene(p, o), 1000, undefined, { prefix: "t" });

const LAYERS = Object.keys(DEFAULT_OPTIONS.layers) as (keyof LayerToggles)[];
const DENSITIES: Density[] = ["minimal", "balanced", "dense"];
const FOCUSES: Focus[] = ["auto", "geometry", "typography", "anatomy", "grid"];
const COLOURS = Object.keys(THEMES.paper.palette) as (keyof Palette)[];

// ---------- the guard: no control is live and does nothing, none is greyed out while it works ----------

describe("controlsInUse matches what each setting really does", () => {
  for (const [name, p] of PROJECTS)
    for (const s of stylesFor(p)) {
      it(`${s.name} with ${name}`, () => {
        const base: Options = { ...DEFAULT_OPTIONS, style: s.id };
        const use = controlsInUse(p, base);
        const pic = picture(p, base);
        const changes = (patch: Partial<Options>) => picture(p, { ...base, ...patch }) !== pic;
        const said: Record<string, boolean> = {}, real: Record<string, boolean> = {};
        const check = (control: string, inUse: boolean, changed: boolean) => {
          said[control] = inUse;
          real[control] = changed;
        };

        for (const k of LAYERS) check(`Show ${k}`, use.layers[k], changes({ layers: { ...base.layers, [k]: false } }));
        check("Tool: None", use.tool, changes({ tool: "none" }));
        check("Tool: Cursor", use.tool, changes({ tool: "cursor" }));
        check("Camera moves", use.camera, changes({ camera: false }));
        check("Step titles", use.titles, changes({ titles: false }));
        check("Emphasis", use.focus, FOCUSES.some((focus) => changes({ focus })));
        for (const [a, b] of [["minimal", "balanced"], ["balanced", "dense"], ["minimal", "dense"]] as [Density, Density][])
          check(`Detail ${a} vs ${b}`, use.density[a] !== use.density[b], picture(p, { ...base, density: a }) !== picture(p, { ...base, density: b }));
        check("Detail", use.detail, DENSITIES.some((density) => changes({ density })));
        for (const k of COLOURS) check(`Colour ${k}`, use.colors[k], changes({ colors: { [k]: "#12ab34" } }));
        check("Line weight", use.lines, changes({ lineWeight: 2 }));
        check("Text size", use.text, changes({ textSize: 1.5 }));
        check("Tool size", use.toolGlyph, changes({ toolSize: 2 }));
        check("Cursors", use.cursors, changes({ cursors: 2 }) || changes({ cursors: 3 }));

        expect(said).toEqual(real);
        // every new setting at once still gives a well-formed file
        expect(picture(p, { ...base, lineWeight: 2.5, textSize: 1.8, toolSize: 2.5, hold: 5, startDelay: 3, backdrop: "grid", density: "dense", colors: { guide: "#111111", circle: "#222222", outline: "#333333", label: "#444444" } })).not.toMatch(/NaN|undefined|Infinity|\0/);
        // settings that always apply
        for (const patch of [{ margin: 0.4 }, { backdrop: "dots" }, { backdrop: "grid" }, { hold: 2 }, { startDelay: 1 }, { speed: 1.5 }, { theme: "ink" }, { aspect: "1:1" }] as Partial<Options>[])
          expect(changes(patch), JSON.stringify(patch)).toBe(true);
        // a fixed length changes it too (two tries, in case one happens to be the natural length)
        expect(changes({ length: 9 }) || changes({ length: 17.5 })).toBe(true);
      });

      it(`${s.name} with ${name}: colours and sizes follow what is switched off`, () => {
        const base: Options = { ...DEFAULT_OPTIONS, style: s.id, tool: "none", titles: false, layers: { ...DEFAULT_OPTIONS.layers, labels: false, guides: false, outline: false } };
        const use = controlsInUse(p, base);
        const pic = picture(p, base);
        const changes = (patch: Partial<Options>) => picture(p, { ...base, ...patch }) !== pic;
        const said: Record<string, boolean> = {}, real: Record<string, boolean> = {};
        for (const k of COLOURS) {
          said[k] = use.colors[k];
          real[k] = changes({ colors: { [k]: "#12ab34" } });
        }
        said.lines = use.lines;
        real.lines = changes({ lineWeight: 2 });
        said.text = use.text;
        real.text = changes({ textSize: 1.5 });
        said.toolSize = use.toolGlyph;
        real.toolSize = changes({ toolSize: 2 });
        expect(said).toEqual(real);
        expect(use.toolGlyph).toBe(false);
      });
    }

  it("gives the same answer when asked twice, and a new one for another style", () => {
    const p = PROJECTS[0][1];
    const a = controlsInUse(p, { ...DEFAULT_OPTIONS, style: "continuous" });
    expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "continuous" })).toEqual(a);
    expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "construct" })).not.toEqual(a);
  });

  it("answers for Construction when a two-version style has no second version, like the studio does", () => {
    const p = PROJECTS[0][1];
    expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "glide" })).toEqual(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "construct" }));
  });

  it("does not change the options it is given", () => {
    const p = PROJECTS[2][1];
    for (const s of stylesFor(p)) {
      const o: Options = { ...DEFAULT_OPTIONS, style: s.id, focus: "grid" };
      const before = JSON.stringify(o);
      controlsInUse(p, o);
      buildScene(p, o);
      expect(JSON.stringify(o)).toBe(before);
    }
  });
});

describe("controlsInUse with a crew of three", () => {
  for (const [name, p] of PROJECTS)
    for (const s of stylesFor(p)) {
      it(`${s.name} with ${name}`, () => {
        const base: Options = { ...DEFAULT_OPTIONS, style: s.id, cursors: 3 };
        const use = controlsInUse(p, base);
        const pic = picture(p, base);
        const changes = (patch: Partial<Options>) => picture(p, { ...base, ...patch }) !== pic;
        const said: Record<string, boolean> = {}, real: Record<string, boolean> = {};
        const check = (control: string, inUse: boolean, changed: boolean) => {
          said[control] = inUse;
          real[control] = changed;
        };
        for (const k of LAYERS) check(`Show ${k}`, use.layers[k], changes({ layers: { ...base.layers, [k]: false } }));
        check("Cursors", use.cursors, changes({ cursors: 1 }) || changes({ cursors: 2 }));
        for (const k of COLOURS) check(`Colour ${k}`, use.colors[k], changes({ colors: { [k]: "#12ab34" } }));
        check("Text size", use.text, changes({ textSize: 1.5 }));
        check("Tool size", use.toolGlyph, changes({ toolSize: 2 }));
        expect(said).toEqual(real);
        // with no tool, the count of tools has nothing to change
        expect(controlsInUse(p, { ...base, tool: "none" }).cursors).toBe(false);
        expect(picture(p, { ...base, tool: "none" })).toBe(picture(p, { ...base, tool: "none", cursors: 1 }));
      });
    }
});

// ---------- several cursors ----------

describe("several cursors", () => {
  /** What each item (tools aside) shows at time `t`. */
  const stateAt = (sc: ReturnType<typeof buildScene>, t: number) =>
    Object.fromEntries(
      sc.items
        .filter((it) => it.layer !== "tool")
        .map((it) => {
          const r = it as Record<string, unknown>;
          const v = (k: string) => (Array.isArray(r[k]) ? +evalNum(r[k] as never, t, 1).toFixed(4) : null);
          return [it.id, [v("opacity"), v("draw"), v("fillOpacity"), v("scale")]];
        }),
    );

  for (const [name, p] of PROJECTS)
    for (const s of stylesFor(p)) {
      it(`${s.name} with ${name}: every part drawn once, same end, shorter, tools apart`, () => {
        const o: Options = { ...DEFAULT_OPTIONS, style: s.id };
        const one = buildScene(p, o);
        const splits = controlsInUse(p, o).cursors;
        for (const cursors of [2, 3] as const) {
          const sc = buildScene(p, { ...o, cursors });
          // the exported file builds cleanly with any number of tools
          expect(exportAnimatedSvg(sc, 1000, undefined, { prefix: "t" })).not.toMatch(/NaN|undefined|Infinity|\0/);
          if (!splits) {
            expect(sceneSignature(sc)).toBe(sceneSignature(one));
            continue;
          }
          // the same things are drawn, each exactly once
          const ids = sc.items.filter((it) => it.layer !== "tool").map((it) => it.id);
          expect(new Set(ids).size).toBe(ids.length);
          expect(new Set(ids)).toEqual(new Set(one.items.filter((it) => it.layer !== "tool").map((it) => it.id)));
          for (const it of sc.items) if (it.layer === "outline" && it.type === "path" && it.draw) expect(evalNum(it.draw, sc.duration, 0)).toBe(1);
          // the last frame is the one a single tool ends on
          expect(stateAt(sc, sc.duration)).toEqual(stateAt(one, one.duration));
          // work shared is work done sooner (Built from shapes already morphs every part at once: its extra tools only catch more parts)
          if (s.id !== "shapes") expect(sc.duration).toBeLessThan(one.duration);
          else expect(sc.duration).toBeCloseTo(one.duration, 6);
          // more than one tool, each in its own colour, none resting on another
          const tools = sc.items.filter((it) => it.type === "tool" && it.kind !== "tip");
          expect(tools.length).toBeGreaterThan(1);
          expect(tools.length).toBeLessThanOrEqual(cursors);
          const colours = tools.map((it) => it.type === "tool" && it.crew?.color);
          expect(new Set(colours).size).toBe(tools.length);
          expect(tools.map((it) => it.type === "tool" && it.crew?.name)).toEqual(["A", "B", "C"].slice(0, tools.length));
          const rests = tools.map((it) => evalPt(it.type === "tool" ? it.pos : [], 0, { x: 0, y: 0 }));
          // the largest glyph is about 25 units at 1.15 x 2.5, in px of a 1000px-wide frame
          const glyph = (25 * 1.15 * RANGES.toolSize.max * sc.frame.w) / 1000;
          for (let i = 0; i < rests.length; i++)
            for (let j = i + 1; j < rests.length; j++) expect(Math.hypot(rests[i].x - rests[j].x, rests[i].y - rests[j].y)).toBeGreaterThan(glyph);
          // Length, the wait and the hold keep their meaning
          expect(buildScene(p, { ...o, cursors, length: 9 }).duration).toBeCloseTo(9, 6);
          expect(buildScene(p, { ...o, cursors, hold: 2, startDelay: 1 }).duration).toBeCloseTo(sc.duration + 3, 6);
          // skipping a step shortens it as much as it does with one tool (some last steps are too short to cut)
          for (const step of sc.chapters) {
            const cut = buildScene(p, { ...o, cursors, skip: [step.id] }).duration < sc.duration;
            const cutOne = one.chapters.some((c) => c.id === step.id) && buildScene(p, { ...o, skip: [step.id] }).duration < one.duration;
            if (cutOne) expect(cut, step.label).toBe(true);
          }
        }
      });
    }

  it("splits the drawing in Construction, Reveal, Circle geometry and Letter by letter, and never in Single line", () => {
    const nova = PROJECTS[2][1];
    for (const style of ["construct", "afterlook", "golden", "letters", "custom"] as const) expect(controlsInUse(nova, { ...DEFAULT_OPTIONS, style }).cursors, style).toBe(true);
    for (const [, p] of PROJECTS) {
      expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "continuous" }).cursors).toBe(false);
      expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "minor" }).cursors).toBe(false);
    }
    for (const style of ["glide", "hyper"] as const) expect(controlsInUse(PROJECTS[3][1], { ...DEFAULT_OPTIONS, style }).cursors).toBe(false);
  });

  it("hides the name tags with the Labels layer, and gives each tool a colour of its own on every theme", () => {
    const p = PROJECTS[2][1];
    const tags = (o: Partial<Options>) => buildScene(p, { ...DEFAULT_OPTIONS, cursors: 3, ...o }).items.flatMap((it) => (it.type === "tool" && it.crew?.name ? [it.crew.name] : []));
    expect(tags({})).toEqual(["A", "B", "C"]);
    expect(tags({ layers: { ...DEFAULT_OPTIONS.layers, labels: false } })).toEqual([]);
    for (const theme of Object.keys(THEMES) as Options["theme"][]) {
      const cs = buildScene(p, { ...DEFAULT_OPTIONS, cursors: 3, theme }).items.flatMap((it) => (it.type === "tool" && it.crew ? [it.crew.color.toLowerCase()] : []));
      expect(new Set(cs).size, theme).toBe(3);
      expect(cs[0]).toBe(THEMES[theme].palette.accent.toLowerCase());
    }
  });

  it("loads old saved settings with one cursor, and keeps a saved count", () => {
    expect(mergeOptions({ tool: "pen" }).cursors).toBe(1);
    expect(mergeOptions({ cursors: 3 }).cursors).toBe(3);
    expect(mergeOptions({ cursors: 7 }).cursors).toBe(1);
    expect(mergeOptions({ cursors: "2" }).cursors).toBe(1);
  });
});

// ---------- what the owner reported ----------

describe("the settings that used to do nothing", () => {
  it("shows the chosen tool, pen or cursor, in every style that has one", () => {
    let withTool = 0;
    for (const [, p] of PROJECTS)
      for (const s of stylesFor(p))
        for (const tool of ["pen", "cursor"] as const) {
          const tools = buildScene(p, { ...DEFAULT_OPTIONS, style: s.id, tool }).items.filter((it) => it.layer === "tool");
          for (const it of tools) expect(it.type === "tool" && it.kind, `${s.name}`).toBe(tool);
          withTool += tools.length;
          expect(buildScene(p, { ...DEFAULT_OPTIONS, style: s.id, tool: "none" }).items.some((it) => it.layer === "tool")).toBe(false);
        }
    expect(withTool).toBeGreaterThan(20);
    // the styles that drag shapes used to force a cursor
    for (const style of ["shapes", "minor", "custom"] as const)
      expect(buildScene(PROJECTS[0][1], { ...DEFAULT_OPTIONS, style, tool: "pen" }).items.find((it) => it.type === "tool")).toMatchObject({ kind: "pen" });
    expect(buildScene(PROJECTS[1][1], { ...DEFAULT_OPTIONS, style: "minor", tool: "pen" }).items.find((it) => it.type === "tool")).toMatchObject({ kind: "pen" });
  });

  it("adds detail at every step from Minimal to Balanced to Everything where a style draws construction", () => {
    for (const [name, p] of PROJECTS)
      for (const style of ["construct", "afterlook", "golden"] as const) {
        const count = (density: Density) => buildScene(p, { ...DEFAULT_OPTIONS, style, density }).items.length;
        expect(count("balanced"), `${style} with ${name}: balanced`).toBeGreaterThan(count("minimal"));
        expect(count("dense"), `${style} with ${name}: dense`).toBeGreaterThan(count("balanced"));
        // nothing a lower level shows is lost at a higher one
        const ids = (density: Density) => new Set(buildScene(p, { ...DEFAULT_OPTIONS, style, density }).items.map((it) => it.id));
        const dense = ids("dense");
        for (const id of ids("balanced")) expect(dense.has(id), `${style}: ${id}`).toBe(true);
      }
    // Letter by letter: stem widths from Balanced up, letter widths at Everything
    const p = PROJECTS[2][1];
    const letters = (density: Density) => buildScene(p, { ...DEFAULT_OPTIONS, style: "letters", density }).items.length;
    expect(letters("dense")).toBeGreaterThan(letters("balanced"));
    expect(letters("balanced")).toBeGreaterThanOrEqual(letters("minimal"));
    expect(controlsInUse(p, { ...DEFAULT_OPTIONS, style: "letters" }).detail).toBe(true);
  });

  it("has step titles in Single line and Quick cuts, and camera cuts that can be switched off", () => {
    const titles = (p: Project, o: Partial<Options>) => buildScene(p, { ...DEFAULT_OPTIONS, ...o }).items.filter((it) => it.layer === "titles").length;
    expect(titles(PROJECTS[0][1], { style: "continuous" })).toBeGreaterThan(0);
    expect(titles(PROJECTS[0][1], { style: "continuous", titles: false })).toBe(0);
    expect(titles(PROJECTS[1][1], { style: "hyper" })).toBeGreaterThan(0);
    expect(titles(PROJECTS[1][1], { style: "hyper", titles: false })).toBe(0);
    for (const [, p] of PROJECTS)
      for (const s of stylesFor(p)) {
        expect(titles(p, { style: s.id }), s.name).toBeGreaterThan(0);
        // step titles are their own switch: hiding labels leaves them alone
        expect(titles(p, { style: s.id, layers: { ...DEFAULT_OPTIONS.layers, labels: false } })).toBe(titles(p, { style: s.id }));
      }
    const zooms = (camera: boolean) => new Set(buildScene(PROJECTS[1][1], { ...DEFAULT_OPTIONS, style: "hyper", camera }).camera.zoom.map((k) => k.v)).size;
    expect(zooms(true)).toBeGreaterThan(1);
    expect(zooms(false)).toBe(1);
    expect(controlsInUse(PROJECTS[0][1], { ...DEFAULT_OPTIONS, style: "golden" }).camera).toBe(true);
  });

  it("ignores an Emphasis left over from another style", () => {
    for (const [, p] of PROJECTS)
      for (const s of stylesFor(p).filter((x) => !x.focus)) {
        const auto = sceneSignature(buildScene(p, { ...DEFAULT_OPTIONS, style: s.id }));
        for (const focus of FOCUSES) expect(sceneSignature(buildScene(p, { ...DEFAULT_OPTIONS, style: s.id, focus })), `${s.name} ${focus}`).toBe(auto);
      }
  });
});

// ---------- timing ----------

describe("timing", () => {
  for (const [name, p] of PROJECTS.slice(0, 2))
    for (const s of stylesFor(p)) {
      it(`${s.name} with ${name}: Length, Pace, the wait and the hold all retime it`, () => {
        const o: Options = { ...DEFAULT_OPTIONS, style: s.id };
        const natural = buildScene(p, o);
        // Length
        for (const length of [3, 12.5, 40]) {
          const sc = buildScene(p, { ...o, length });
          expect(sc.duration).toBeCloseTo(length, 6);
          const lastKey = Math.max(...sc.items.flatMap((it) => (it.opacity ?? []).map((k) => k.t)));
          expect(lastKey).toBeLessThanOrEqual(length + 1e-6);
          expect(sc.chapters.map((c) => c.t / length)).toEqual(natural.chapters.map((c) => expect.closeTo(c.t / natural.duration, 6)));
        }
        // Pace: slower is longer, faster is shorter
        const at = (speed: number) => buildScene(p, { ...o, speed }).duration;
        expect(at(0.5)).toBeGreaterThan(natural.duration * 1.3);
        expect(at(2)).toBeLessThan(natural.duration * 0.8);

        // the wait and the hold are added around the animation, for a fitted and for a fixed length
        for (const length of [null, 8]) {
          const plain = buildScene(p, { ...o, length });
          const sc = buildScene(p, { ...o, length, startDelay: 1.5, hold: 2 });
          expect(sc.duration).toBeCloseTo(plain.duration + 3.5, 6);
          expect(sc.chapters.map((c) => c.t)).toEqual(plain.chapters.map((c) => expect.closeTo(c.t + 1.5, 6)));
          expect(sc.items.length).toBe(plain.items.length);
          sc.items.forEach((it, i) => {
            const was = plain.items[i];
            // during the wait: the scene as it is at its very start
            expect(evalNum(it.opacity, 0.7, 1)).toBeCloseTo(evalNum(was.opacity, 0, 1), 6);
            // mid-way: the same frame, 1.5 s later
            expect(evalNum(it.opacity, plain.duration / 2 + 1.5, 1)).toBeCloseTo(evalNum(was.opacity, plain.duration / 2, 1), 6);
            // during the hold: exactly the last frame of the animation
            for (const t of [sc.duration - 2, sc.duration - 1, sc.duration]) {
              expect(evalNum(it.opacity, t, 1)).toBeCloseTo(evalNum(was.opacity, plain.duration, 1), 6);
              if (it.type === "tool" && was.type === "tool") expect(evalPt(it.pos, t, { x: 0, y: 0 })).toEqual(evalPt(was.pos, plain.duration, { x: 0, y: 0 }));
              if (it.type === "path" && was.type === "path") expect(evalNum(it.fillOpacity, t, 1)).toBeCloseTo(evalNum(was.fillOpacity, plain.duration, 1), 6);
            }
          });
          for (const key of ["x", "y", "zoom"] as const) expect(evalNum(sc.camera[key], sc.duration, 0)).toBeCloseTo(evalNum(plain.camera[key], plain.duration, 0), 6);
        }
      });
    }
});

// ---------- saved settings ----------

describe("mergeOptions", () => {
  it("loads settings saved before the new ones existed", () => {
    const old = { style: "golden", theme: "ink", aspect: "1:1", length: 12, speed: 1.5, loop: false, density: "dense", focus: "auto", layers: { guides: false }, tool: "cursor", camera: false, titles: false, margin: 0.3, pairAlign: "fit", colors: { accent: "#ff0000", fill: "" } };
    const o = mergeOptions(old);
    expect(o).toMatchObject({ style: "golden", theme: "ink", aspect: "1:1", length: 12, speed: 1.5, loop: false, density: "dense", tool: "cursor", camera: false, titles: false, margin: 0.3, pairAlign: "fit" });
    expect(o.layers).toEqual({ ...DEFAULT_OPTIONS.layers, guides: false });
    expect(o.colors).toEqual({ accent: "#ff0000" });
    expect(o).toMatchObject({ lineWeight: 1, textSize: 1, toolSize: 1, hold: 0, startDelay: 0, backdrop: "none" });
    expect(Object.keys(o).sort()).toEqual(Object.keys(DEFAULT_OPTIONS).sort());
  });

  it("keeps new settings, and a round trip through storage changes nothing", () => {
    const o: Options = { ...DEFAULT_OPTIONS, lineWeight: 2.2, textSize: 1.4, toolSize: 0.6, hold: 3.5, startDelay: 0.75, backdrop: "grid", colors: { guide: "#112233", label: "#445566" } };
    expect(mergeOptions(JSON.parse(JSON.stringify(o)))).toEqual(o);
    expect(mergeOptions(JSON.parse(JSON.stringify(DEFAULT_OPTIONS)))).toEqual(DEFAULT_OPTIONS);
  });

  it("falls back to the defaults for anything broken, and keeps numbers in range", () => {
    for (const junk of [null, undefined, 3, "x", [], { style: "nope", theme: "nope", layers: 4, colors: "red", backdrop: "stripes", tool: 1, density: null, lineWeight: "2", hold: NaN }])
      expect(mergeOptions(junk)).toEqual(DEFAULT_OPTIONS);
    const o = mergeOptions({ lineWeight: 99, textSize: 0, toolSize: -4, hold: 60, startDelay: 9, margin: 5, speed: 0, length: 500, colors: { nonsense: "#fff", bg: 7 } });
    expect(o).toMatchObject({ lineWeight: RANGES.lineWeight.max, textSize: RANGES.textSize.min, toolSize: RANGES.toolSize.min, hold: RANGES.hold.max, startDelay: RANGES.startDelay.max, margin: RANGES.margin.max, speed: RANGES.speed.min, length: RANGES.length.max });
    expect(o.colors).toEqual({});
  });

  it("has every default inside its range", () => {
    for (const k of Object.keys(RANGES) as (keyof typeof RANGES)[]) {
      const v = DEFAULT_OPTIONS[k];
      if (v === null) continue;
      expect(v).toBeGreaterThanOrEqual(RANGES[k].min);
      expect(v).toBeLessThanOrEqual(RANGES[k].max);
    }
  });
});

// ---------- sizes, the backdrop and colours reach both renderers ----------

/** A stand-in canvas that records every stroke width, font and scale it is given. */
function recorder() {
  const log = { lineWidths: [] as number[], fonts: [] as string[], scales: [] as number[], fills: [] as string[], strokes: [] as string[], arcs: 0 };
  const state: Record<string, unknown> = {};
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return () => ({ width: 10 });
      if (prop === "createRadialGradient") return () => ({ addColorStop() {} });
      if (prop === "scale") return (x: number) => log.scales.push(x);
      if (prop === "arc") return () => log.arcs++;
      if (prop === "stroke") return () => (log.lineWidths.push(target.lineWidth as number), log.strokes.push(String(target.strokeStyle)));
      if (prop === "fill" || prop === "fillRect") return () => log.fills.push(String(target.fillStyle));
      if (prop === "fillText") return () => (log.fonts.push(String(target.font)), log.fills.push(String(target.fillStyle)));
      return () => {};
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, log };
}

function drawn(p: Project, o: Options, transparent = false) {
  class P2D { moveTo() {} lineTo() {} closePath() {} }
  (globalThis as { Path2D?: unknown }).Path2D ??= P2D;
  const scene = buildScene(p, o);
  const { g, log } = recorder();
  for (let i = 0; i <= 40; i++) renderFrame(g, scene, (scene.duration * i) / 40, 1000, 1000 * (scene.frame.h / scene.frame.w), { transparent });
  return log;
}

const fontPx = (fonts: string[]) => fonts.map((f) => +/([\d.]+)px/.exec(f)![1]);
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

describe("line weight, text size, tool size and the backdrop", () => {
  const p = PROJECTS[2][1];
  const base: Options = { ...DEFAULT_OPTIONS, style: "construct", density: "dense", camera: false };

  it("scale what the canvas draws", () => {
    const plain = drawn(p, base);
    const heavy = drawn(p, { ...base, lineWeight: 2 });
    expect(heavy.lineWidths.length).toBe(plain.lineWidths.length);
    // the pen and cursor glyphs keep their own outline (1.3 and 1.4); every other line doubles
    const glyphLine = (w: number) => w === 1.3 || w === 1.4;
    heavy.lineWidths.forEach((w, i) => expect(w).toBeCloseTo(plain.lineWidths[i] * (glyphLine(w) && w === plain.lineWidths[i] ? 1 : 2), 6));
    expect(heavy.lineWidths.filter((w, i) => w !== plain.lineWidths[i]).length).toBeGreaterThan(plain.lineWidths.length / 2);
    const big = drawn(p, { ...base, textSize: 1.5 });
    expect(plain.fonts.length).toBeGreaterThan(0);
    fontPx(big.fonts).forEach((s, i) => expect(s).toBeCloseTo(fontPx(plain.fonts)[i] * 1.5, 6));
    const tool = drawn(p, { ...base, toolSize: 2 });
    expect(plain.scales.length).toBeGreaterThan(0);
    tool.scales.forEach((s, i) => expect(s).toBeCloseTo(plain.scales[i] * 2, 6));
    // each multiplier touches only its own thing
    expect(big.lineWidths).toEqual(plain.lineWidths);
    expect(tool.lineWidths).toEqual(plain.lineWidths);
    expect(heavy.fonts).toEqual(plain.fonts);
  });

  it("scale the animated SVG by the same amounts as the canvas", () => {
    const widths = (svg: string) => [...svg.matchAll(/stroke-width="([\d.]+)"/g)].map((m) => +m[1]);
    const sizes = (svg: string) => [...svg.matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]);
    const plain = picture(p, base), heavy = picture(p, { ...base, lineWeight: 2 }), big = picture(p, { ...base, textSize: 1.5 }), tool = picture(p, { ...base, toolSize: 2 });
    expect(widths(plain).length).toBeGreaterThan(10);
    // the glyph of the tool keeps its own line; everything else doubles (values are rounded to 2 decimals in the file)
    const lines = (svg: string) => widths(svg.replace(/<g transform="scale\([^>]*>.*?<\/g>/g, ""));
    expect(sum(lines(heavy)) / sum(lines(plain))).toBeCloseTo(2, 1);
    expect(sizes(big).length).toBe(sizes(plain).length);
    expect(sum(sizes(big)) / sum(sizes(plain))).toBeCloseTo(1.5, 2);
    const scale = (svg: string) => +/<g transform="scale\(([\d.]+)\)/.exec(svg)![1];
    expect(scale(tool) / scale(plain)).toBeCloseTo(2, 1);
    // canvas and SVG agree on a line's width: SVG widths are in logo units, the canvas in pixels
    const scene = buildScene(p, { ...base, lineWeight: 2 });
    const unitsToPx = 1000 / scene.frame.w;
    const canvasMax = Math.max(...drawn(p, { ...base, lineWeight: 2 }).lineWidths);
    expect(Math.max(...lines(heavy)) * unitsToPx).toBeCloseTo(canvasMax, 0);
  });

  it("draw a backdrop on canvas and in the SVG, and leave it out of transparent exports", () => {
    for (const backdrop of ["dots", "grid"] as const) {
      const o: Options = { ...base, backdrop };
      const scene = buildScene(p, o);
      expect(scene.look?.backdrop).toMatchObject({ kind: backdrop, color: THEMES.paper.palette.guide });
      const svg = exportAnimatedSvg(scene, 1000, undefined, { prefix: "t" });
      expect(svg).toMatch(/<pattern id="tbd" patternUnits="userSpaceOnUse"/);
      expect(svg).toContain('fill="url(#tbd)"');
      expect(svg).not.toMatch(/NaN|undefined|Infinity|\0/);
      expect(exportAnimatedSvg(scene, 1000, undefined, { prefix: "t", transparent: true })).not.toContain("<pattern");
      const plain = drawn(p, base), withIt = drawn(p, o), clear = drawn(p, o, true);
      const marks = (l: typeof plain) => (backdrop === "dots" ? l.arcs : l.strokes.length);
      expect(marks(withIt)).toBeGreaterThan(marks(plain));
      expect(marks(clear)).toBe(marks(plain));
    }
    expect(buildScene(p, base).look).toBeUndefined();
    expect(picture(p, base)).not.toContain("<pattern");
  });

  it("follow the theme: a custom Guides colour colours the backdrop too", () => {
    expect(buildScene(p, { ...base, backdrop: "dots", colors: { guide: "#abcdef" } }).look?.backdrop?.color).toBe("#abcdef");
  });
});

describe("the four new colours", () => {
  const p = PROJECTS[0][1];
  it("reach the canvas and the SVG", () => {
    const o: Options = { ...DEFAULT_OPTIONS, style: "construct", density: "dense", colors: { guide: "#a1a1a1", circle: "#b2b2b2", outline: "#c3c3c3", label: "#d4d4d4" } };
    const log = drawn(p, o);
    const svg = picture(p, o);
    for (const c of ["#a1a1a1", "#b2b2b2", "#c3c3c3"]) {
      expect(log.strokes).toContain(c);
      expect(svg).toContain(`stroke="${c}"`);
    }
    expect(log.fills).toContain("#d4d4d4");
    expect(svg).toContain('fill="#d4d4d4"');
  });
});
