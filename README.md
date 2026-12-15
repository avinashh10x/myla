# Myla (Make Your Logo Animate)

Myla turns an SVG logo into a logo construction animation. You drop in a logo, the app measures its geometry (the circles behind the curves, the guide lines edges share, the angles of slanted cuts, type metrics for wordmarks) and animates how the logo was built. You then export the result as a video, a GIF, an animated SVG or a PNG.

The whole app runs in the browser. There is no backend, no database and no account.

## Features

- **SVG import.** Drop a file, choose one, or paste SVG code. Files up to 8 MB.
- **Automatic analysis.** Circle fitting, shared guide lines, angles, symmetry and, for lettering, baseline, x-height, cap height, stems and letter gaps.
- **10 animation styles.** Construction, Reveal & overlay, Circle geometry, Single line, Built from shapes, Fine-tuning, Letter by letter, Before → After, Quick cuts and Describe it.
- **Before and after.** Load two versions of a logo and animate the differences between them.
- **Guide editor.** Press `G` to move, hide or add guide lines and circles when the analysis gets one wrong.
- **Themes and framing.** Paper, Ink, Blueprint or the logo's own colours, in 16:9, 1:1, 9:16, 4:5 or the logo's own shape.
- **Export.** MP4 or WebM video (up to 3840 px on the long side), GIF (up to 1200 px), animated SVG, or a PNG still (up to 4800 px).
- **Optional AI planning.** In the "Describe it" style you can describe how the logo was built in plain words. An AI model turns that into a list of steps, and a geometry solver fits those steps to the real outline. You connect your own AI account for this. See [Bring your own AI](#bring-your-own-ai).

## Running it

You need Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server. |
| `npm run build` | Builds for production. |
| `npm start` | Serves the production build. |
| `npm test` | Runs the unit tests with Vitest. |
| `npm run typecheck` | Runs `tsc --noEmit`. |
| `npm run lint` | Runs ESLint. |

The project uses Next.js 16 with the App Router, React 19 with the React Compiler, and Tailwind CSS 4. This Next.js version differs from older ones in several places. Read the guides in `node_modules/next/dist/docs/` before you change framework code. `AGENTS.md` says the same for coding agents.

## Environment

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The public origin of the deployed site, for example `https://example.com`, with no trailing slash. Canonical URLs, social share images, `robots.txt`, `sitemap.xml` and the structured data all use it. |

Next.js reads this variable at build time, so set it before `npm run build` and rebuild after you change it. Without it the site falls back to `http://localhost:3000`. See `.env.example`.

No other configuration is needed. The app has no server-side secrets.

## Project layout

```
src/
  app/                  Routes, layout, metadata, icons, robots and sitemap
  components/
    studio/             The editor: drop zone, stage, timeline, inspector, style gallery, export dialog
    landing/            Static content below the drop zone on the home screen
    ui.tsx              Shared buttons, switches, sliders and other controls
  lib/
    engine/             Everything from SVG text to exported file (see below)
    ai.ts               Calls to the user's own AI provider
    faq.ts              FAQ text, also used for the FAQPage structured data
    samples.ts          The built-in sample logos
    site.ts             Site name, description and URL used for metadata
```

### The engine

`src/lib/engine` has no React in it. Data flows through it in this order: import, parts, analysis, stories, scene, render, export.

| Module | What it does |
| --- | --- |
| `import.ts` | Parses an SVG in the browser, resolves styles and transforms, and converts every shape into absolute path segments. It skips live text and embedded images, flattens gradients to one colour, and returns warnings that say what it left out. |
| `sanitize.ts` | Strips anything that could run script or load a remote resource from an SVG before the importer mounts it in the page. |
| `path.ts` | Geometry helpers: path data and transform parsing, converting rectangles, ellipses and polygons to paths, bounds, flattening curves, polygon area and point-in-polygon tests. |
| `parts.ts` | Scales the logo into a space where its longest side is 1000 units, then groups contours into parts (an outer shape plus its holes). It also lines up a before and after pair. |
| `analysis.ts` | Finds the construction: circles fitted to arcs, guide lines, angles, symmetry, golden-ratio relationships and type metrics. |
| `edits.ts` | The user's corrections to the analysis (hidden, moved and added guides), kept as plain data so undo is a snapshot. |
| `stories/` | One function per animation style. Each one turns a model and its analysis into timed scene items. `single.ts` holds the one-logo styles, `pair.ts` the before and after styles, `custom.ts` the "Describe it" style, and `common.ts` the pieces they share. |
| `recipe.ts` | The plan format for "Describe it": a starting shape (square, circle or triangle) and up to 6 moves per part (slant, rotate, stretch, cut, round, hole, add). It builds the AI prompt, validates the reply, and solves the real numbers so each plan lands on the logo's outline. It can also make a plan with no AI. |
| `morph.ts` | Shape morphing: resampling outlines to matching point counts, pairing and interpolating them, and scoring how well two shapes overlap. |
| `scene.ts` | The scene format: items on layers with keyframe tracks, easing curves and a camera. |
| `render.ts` | Draws a scene at a given time onto a 2D canvas. The live preview and the video, GIF and PNG exports all use it. |
| `export.ts` | Writes the files: PNG from a canvas, MP4 and WebM through WebCodecs and `mediabunny`, GIF through `gifenc`, and an animated SVG built from CSS keyframes plus SMIL for shape morphs. |
| `editor.ts` | Draws the static construction view for the guide editor and works out which guide or circle is under the pointer. |
| `options.ts` | The style list, themes, aspect ratios and default settings. |
| `index.ts` | The entry point the UI calls: `prepare`, `buildScene` and `planWithAi`. |

Tests sit next to the code as `*.test.ts`.

## Bring your own AI

AI is optional and only the "Describe it" style uses it. Every other style, and the automatic plan inside "Describe it", works without it.

A user connects one of three providers from the Describe panel:

- **OpenRouter.** Signs in through OpenRouter's OAuth flow (PKCE) in a pop-up window. The app then uses free models.
- **Google Gemini.** The user pastes an API key from Google AI Studio.
- **Puter.** The user signs in to a Puter account through Puter's own script, loaded from `js.puter.com` only when this provider is chosen.

What you should know about it:

- **Keys stay in the browser.** The OpenRouter and Gemini keys are stored in this browser's `localStorage` under keys that start with `lom:ai:`. The app has no server, so it cannot see or keep them. Disconnecting removes them.
- **Requests go straight from the browser to the provider.**
- **The SVG file is not sent.** The prompt contains a text description of the logo (how many parts it has, where each part sits on a 0 to 100 scale, how curved it is, where its holes are) and the idea the user typed.
- **The AI does not produce geometry.** It only picks a starting shape and a list of moves for each part. `recipe.ts` computes every number and scores the fit. If the first plan fits poorly, the app sends the per-part scores back once and asks for a closer plan.

## Privacy

Import, analysis, animation and export all happen on the user's device. The app also saves the current project (the SVG source and guide edits) in `localStorage` so a reload does not lose it. The only data that leaves the browser is the AI prompt described above, and only after the user connects a provider and asks for a plan.

## Browser support

- Use a current version of Chrome, Edge, Safari or Firefox.
- **Video export needs WebCodecs** (the `VideoEncoder` API). The export dialog asks the browser which sizes and formats it can encode and disables the ones it cannot. A browser may support MP4, WebM, both or neither, and 4K is the size most likely to be unavailable.
- GIF, animated SVG and PNG export need only a 2D canvas, so they work where video does not.
- The exported animated SVG uses CSS animations, plus SMIL for shape morphs. Browsers play it. Design tools and some image viewers show only a still frame.
- Pasting SVG code uses the standard paste event and needs no clipboard permission. The "Copy code" button in the export dialog does need clipboard access.

## Contributing

Issues and pull requests are welcome. Before you open a pull request, run `npm test`, `npm run typecheck` and `npm run lint`.

## License

The code is released under the [MIT License](LICENSE). You can use, change and host it, including commercially.

The Geist font files in `assets/` are © Vercel and licensed under the [SIL Open Font License 1.1](assets/OFL.txt).

The MIT License covers the code only. The **Myla name and logo** are not included. If you host your own copy, please give it a different name and logo so people don't confuse it with the original.

The sample logos come from [Simple Icons](https://simpleicons.org). Those brands are trademarks of their owners, and Myla is not affiliated with any of them.

## Support

Myla is free and stays free. If it saved you some time, you can [buy me a coffee](https://buymeacoffee.com/avinash10x) or say hi on X at [@avinash10x](https://x.com/avinash10x).
