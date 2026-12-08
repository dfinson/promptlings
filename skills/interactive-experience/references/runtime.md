# Runtime contract

The experience is a folder the presenter runs from their own machine with no internet. Write it as source files in the production workspace and assemble it with a project-local Node build script that loads esbuild and every bundled import from the global install (see Bundling), so the workspace installs nothing. The cohortex repository holds no runtime code. The core sections apply to every build; the sections under "Rich capabilities" apply only when selected. Omit unused directories, endpoints, controls and code.

## Folder

```text
<talk>/
  index.html   audience view; ?view=presenter opens the presenter view
  app.css      all styles, fonts as url(assets/fonts/...); with parallel stops, build.mjs assembles it from base styles and one stylesheet per stop
  src/         runtime and one ES module per stop, the build input
  build.mjs    pre-renders code and layouts into src/generated/, then bundles with esbuild
  app.js       build output: one IIFE with runtime, stops and libraries
  assets/      fonts, images, posters, LICENSES.txt
  videos/      when selected: <id>.mp4 and chapter/caption tracks
  data/        when selected: persisted capture/snapshot streams
  serve.mjs    server and handout exporter, Node built-ins only
  start.cmd    node "%~dp0serve.mjs" --open
  start.sh     exec node "$(dirname "$0")/serve.mjs" --open
  README.txt   launch commands, keys and the handout command
```

`app.js` and `app.css` reference assets only by relative paths under `assets/` and `videos/`, and `app.js` reaches videos only through the stop list. The handout exporter depends on this.

## Server

Generate `serve.mjs` using only `node:http`, `node:fs`, `node:path`, `node:url` and `node:child_process` (Node 22 ships with the agent).

- Listen on `127.0.0.1` only, default port 8765, next free port when busy; print the audience and selected presenter URLs. `--port <n>` overrides; `--open` opens the selected views with `start`, `open` or `xdg-open`.
- Serve the folder with explicit content types (`text/html`, `text/css`, `text/javascript`, `font/woff2`, `image/svg+xml`, `image/webp`, `image/png`, `video/mp4`, `text/vtt`, `application/json`, `text/plain`). Resolve every path against the root and refuse anything that escapes it, including encoded `..`. Serve `data/` only through the data API.
- Send `Cache-Control: no-store` so a rebuilt folder is never served stale during rehearsal.
- `node serve.mjs --handout` writes `handout.html` and exits.

## Stage

- Author on a fixed 1920x1080 logical stage, scaled to the window with one CSS `transform: scale()` on a wrapper and letterboxed, so other projector sizes never reflow. Map pointer coordinates through the same scale.
- Animate only `transform`, `opacity` and GPU-composited filters. Draw with SVG up to a few hundred elements and Canvas 2D beyond, in stage units scaled by device pixel ratio.
- Honor `prefers-reduced-motion` and expose `M`. Reduced motion cuts transitions to the same final state; simulations still run.

## Stops, beats and presets

- The storyline is an ordered stop list. Each stop has a stable identifier (for example `queue`), a section, a kind (`app`, `video`, `capture` or `evidence`), a title for the map and next preview, and ordered beats.
- A beat has an identifier, presenter notes, a focal element and the state it sets: a named preset, a state patch, a revealed layer or control, or a video chapter.
- A mini-app declares its presets, including `entry`. A preset is a complete state object (every control value, plus seed and tick where used); applying it always produces the same frame.
- Render through one function, `show(stopId, beatIndex, state)`, that sets the complete visual state. Transitions may animate, but the target never depends on the route: backward, deep link and reload produce the same frame as walking forward.
- Each mini-app implements `mount(root, ctx)` returning `{ setState(state, { animate }), getState(), dispose() }`, plus `tick()` for a simulation. `ctx` supplies the reduced-motion flag and only the selected capabilities: `rng(seed)`, the fixed-step clock, or `save(stream, record)` and `load(stream)`.
- Randomness comes only from `ctx.rng(seed)` (for example mulberry32). `Math.random`, `Date.now` and `performance.now` never influence model state.
- The presenter can move any visible control at any time; the URL keeps stop and beat, and `0` returns to the beat's state.
- Update the hash on every beat with `history.replaceState` (for example `#queue/2`) and restore from it on load.

## Keys

| Keys | Action |
| --- | --- |
| `ArrowRight`/`PageDown`/`Space`, `ArrowLeft`/`PageUp`, `Home`, `End` | Next beat then next stop, previous beat, first stop, last stop |
| `1` to `9`, `0` | Apply preset by number; reset the beat's state |
| `K`, `J`/`L`, `[`/`]` | Play or pause; step one tick (in video, seek 5 seconds); previous or next video chapter |
| `E`, `S` | Show or hide the control panel; save a snapshot |
| `O`, `H`, `G` | Storyline map (jump by click or number); home stop; go to stop by identifier or number |
| `B`/`.`, `F`, `P`, `M` | Blackout; fullscreen; in-page presenter layout; reduced motion |
| `R` | Cut the live step to its recorded fallback |

Most clickers send `PageUp`, `PageDown`, `B` and `.`, so the storyline works from a clicker alone. Key repeat during a transition jumps to its end state rather than queueing. Keys never act while focus is in a capture text field.

## Presenter view

- Shows the current beat scaled down, next-beat preview, notes, preset keys, elapsed and wall-clock time and time budget; snapshots or playback controls only when selected.
- `P` opens it in-page for single-screen or screen-share delivery.
- Notes come from the same stop list the experience renders, so script cues and screen cannot drift.

## Handout

`node serve.mjs --handout` writes one `handout.html` that opens from `file://` with no network:

- Inline `app.css` (each `url(assets/...)` as a data URI), `app.js` and every `assets/` reference in `index.html`.
- `handout` mode: controls always visible, reader-paced; presenter notes, presenter view and data writes off.
- Keep the licence notices.

## Toolkit

The cohortex installer installs this toolkit globally at these exact versions. Use nothing outside it.

| Job | Package | License |
| --- | --- | --- |
| Bundle `src/` into `app.js` | `esbuild@0.28.2` | MIT |
| Syntax highlighting, build time only | `shiki@4.5.0` | MIT |
| Runtime code morphs (bundles `diff-match-patch-es`, Apache-2.0, and `ohash`, MIT) | `@shikijs/magic-move@4.5.0` | MIT |
| Shape morphs | `flubber@0.4.2` | MIT |
| Sketch rendering, notebook direction | `roughjs@4.6.6` | MIT |
| Scales, shapes, forces, drag, zoom (named imports from `"d3"`; `d3-*` packages do not resolve alone from the global root) | `d3@7.9.0` | ISC |
| Diagram layout, build time | `@dagrejs/dagre@3.1.3` | MIT |
| Icons, one set per experience, single SVGs | `lucide-static@1.62.0`, `@tabler/icons@3.50.0` | ISC, MIT |
| Fonts named by the [visual directions](visual-directions.md) | Fontsource: Inter, IBM Plex Sans, IBM Plex Mono, Space Grotesk, JetBrains Mono, Fraunces, Newsreader, Instrument Serif, Caveat | OFL-1.1 |
| Accessibility scan (verification only, never bundled) | `axe-core@4.14.0` | MPL-2.0 |

- **Fonts:** copy the pairing's latin `.woff2` files into `assets/fonts/`; two families, a few weights.
- **Code:** highlight with Shiki in `build.mjs` into `src/generated/` (HTML, or token snapshots for a morph). The browser loads only the magic-move core and renderer. Import `@shikijs/magic-move/style.css` into `app.css`, or the morph renders unstyled.
- **Diagrams:** inline SVG; lay out larger graphs with dagre at build time.
- **Models:** plain state/update functions; D3 only where its scales or layouts are needed, stepping force simulations from the clock. Reuse accessible native controls in the chosen visual language rather than inventing a GUI framework. Product screenshots and static proposals may reuse the product's design system without importing its application.
- **Motion:** CSS transitions for state changes, the Web Animations API for sequenced or seekable steps (`animation.currentTime` follows the beat), `flubber` for morphs between unlike SVG paths.
- **Raster evidence:** compressed WebP or PNG in `assets/`.
- **Bundling:** `build.mjs` takes `npmRoot` from `npm root --global`, loads esbuild with `createRequire(path.join(npmRoot, "noop.js"))("esbuild")`, and calls `esbuild.build({ entryPoints: ["src/main.js"], bundle: true, format: "iife", target: "es2020", minify: true, legalComments: "eof", outfile: "app.js", nodePaths: [npmRoot] })`. Pass `nodePaths` explicitly: the JS API ignores `NODE_PATH`, and a static `import "esbuild"` fails because ESM resolution ignores it too. One IIFE serves the server and the `file://` handout. Rebuild after every source change; never edit `app.js` by hand.

Record each bundled package's name, version and licence in the production notes. Write `assets/LICENSES.txt` with the copyright line and full licence text of every bundled library (including the dependencies esbuild pulls in), font and icon set, taken from each package's `LICENSE` file, and link it from the storyline map: MIT, ISC, Apache-2.0 and OFL require the notice to travel with copies.

## Rich capabilities (only when selected)

### Simulation clock

Simulations advance in fixed ticks (for example 60 per simulated second), never from frame timing. Play, pause, single-step and speed change only the tick rate, so a preset run to tick N is identical everywhere. Stepping backward replays from the preset to tick N-1.

### Video stops

- Serve with range support: `Accept-Ranges: bytes`; for `bytes=start-end`, `bytes=start-` and `bytes=-suffix` answer `206` with `Content-Range: bytes start-end/size`. Clamp an `end` past the file to `size - 1`; answer unsatisfiable ranges and `bytes=-0` with `416` and `Content-Range: bytes */size`; answer `HEAD` with the same headers and no body; treat multi-range as a full `200`. Seeking depends on this; Python's `http.server` lacks it.
- Embed the `technical-demo` clip as `videos/<id>.mp4` (H.264 with AAC) with a poster in `assets/`; never inline as base64.
- Add `<track kind="chapters">` from `<id>.chapters.vtt` (from the clip's chapter data) and `<track kind="captions">` from its narration. Bind beats to chapters so the map, presenter view and `[`/`]` share one list.
- Play only from a presenter key or click (satisfies autoplay rules with sound). No native controls on stage; the presenter view shows the playhead and chapters.
- The stop list carries each clip's audio mode (`muted`, `narrated` or `ambient`, see [when to use video](mini-apps.md#when-to-use-video)); the stage shows a speaker icon only when sound plays, and the script follows the same mode.
- In the handout, replace each video with its poster, chapter list and clip file name, and copy the clips beside the handout when sharing them.

### Workshop capture and persistence

- **Data API:** `POST /api/data/<stream>` with a JSON body of at most 64 KB appends one line with a server timestamp to `data/<stream>.ndjson`. `GET /api/data/<stream>` returns the records as a JSON array. Stream names match `^[a-z0-9-]{1,40}$`; reject others and malformed JSON with `400`. Append with `fs.appendFile` so a crash loses at most the request in flight.
- A capture stop records what the room decides (a prediction, vote count, chosen parameters, an answer, a ranking), entered with large controls on stage or in the presenter view, aggregated as it builds. One stream per question.
- Store no names or personal data unless the user explicitly asks; record counts, choices and free text the room agreed to share.
- Stops using captured data read it with `ctx.load` on mount, so a reload or restart loses nothing. In the handout, `ctx.load` reads the embedded block.
- The handout embeds each `data/*.ndjson` stream as JSON in `<script type="application/json" id="captured">`; capture stops render read-only from it.

### Snapshots

`S` saves the current state to the `snapshots` stream; the presenter view lists them for recall.

### Two-window sync

`index.html?view=presenter` opens the presenter view separately, and `BroadcastChannel` keeps stop, beat and state synchronized both ways, including video time and play state when used.
