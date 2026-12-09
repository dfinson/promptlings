# Proven libraries for shots the registry lacks

Read this reference when a shot needs a visual behavior before writing its
animation code. It lists the proven, permissively licensed libraries to build
on, so a film rests on tested code rather than motion the agent invents.

## Look up in this order

1. A HyperFrames registry block (`npx hyperframes catalog`), a runtime
   adapter from the installed `hyperframes-animation` skill, or an OpenMotion
   component the creative brief chose (`catalog.mjs reference <id>`, use
   `adapt-code`, Apache-2.0). Chosen OpenMotion design documents, templates
   and creative skills are reading guidance, like the sources under Reading
   only.
2. A library listed below, loaded in the film workspace at its pinned revision.
3. A new block written for the demonstrated gap, only when neither fits.

A shot a registry block covers still uses the block. A shot a listed library
covers uses that library: hand-written animation code for it does not pass
acceptance, even when it is original. Cohortex adds no
package for any entry: a film loads only the libraries it uses, pinned, in its
own production workspace outside the Cohortex repository.

## Runtime adapters

HyperFrames' adapters drive these runtimes from the composition clock. They
are documented in the installed `hyperframes-animation` skill's
`adapters/*.md`.

- GSAP: the default runtime. It is existing toolchain under GSAP's own
  no-charge license, not an SPDX open source license.
- Three.js (MIT), Lottie (MIT), Anime.js (MIT) and TypeGPU (MIT).
- CSS keyframes and the Web Animations API, which are browser features.

## Libraries

### pixelfx for pixel-art effects

- Use: any pixel-art effect, such as fire, smoke, sparks, explosions or
  weather. Its effects live in `src/fx/<category>/<effect>.js` (for example
  `src/fx/fire/campfire.js`) and are listed in `docs/CATALOG.md`; check them
  before writing one.
- Upstream: <https://github.com/patch-gg/pixelfx>, commit
  `5294518ce7c72e48b6100a744596e0acf57f2826` (version 0.3.1, no tags). It is
  not published on npm: in the film workspace run
  `npm install github:patch-gg/pixelfx#5294518ce7c72e48b6100a744596e0acf57f2826`.
- Draw: import `createFrame`, `clearFrame`, `createFx` and `composite` from
  `pixelfx/src/core/index.js` and the effect module, create the effect with a
  fixed seed, call `update` with the composition time and `draw` into a frame,
  then `composite` it into a HyperFrames Canvas layer's image data.
- License: MIT. Carry `Copyright (c) 2026 Patch` and
  `Copyright (c) 2026 Hugo Duprez` with the permission text in the film's
  third-party notices whenever the film loads or copies its code.
- Notices: `NOTICE.md` records that `src/core/sim.js` adapts Sprite Fusion's
  pixel art effects (MIT, Hugo Duprez) and `src/core/act.js` adapts Hollow
  Crown (MIT, rehan-remade). Carry those notices with the adapted files.
- Excluded: `gallery/fonts/PatchPixel-Regular.woff2`, which is all rights
  reserved.
- Dependencies: none at runtime.
- Determinism: seed every random choice and derive each frame from
  composition time, never from a timer or the previous frame.

### Rapier JS for physics

- Use: a scene whose explanation needs physics, through the Three.js adapter:
  load Rapier inside the adapter's scene, not as a standalone loop.
- Upstream: npm `@dimforge/rapier3d-compat` 0.21.0, source
  <https://github.com/dimforge/rapier> under `bindings/typescript`.
- License: Apache-2.0. Keep its `LICENSE` and state any changes.
- Dependencies: none. The compat build embeds its WebAssembly.
- Determinism: step the world at a fixed rate and derive each frame by
  stepping from a fixed initial state to the composition time.
- Preferred over React Three Rapier (`@react-three/rapier` 2.2.0, MIT by its
  repository), which needs React, pins compat 0.19.2 and declares no license
  in its npm metadata.

## Reading only

These sources inform original HyperFrames code. Do not copy their text or
code into a film unless the entry says so.

- ShotCraft shot recipes:
  <https://github.com/Vincentwei1021/video-shotcraft> at commit
  `c358f0c84e17d731fd4b16a96b4389675c8dc4bd`, 124 cards under
  `references/shots/<category>/<card>.md`, Apache-2.0. Its Remotion code,
  Mixkit audio and sponsor logos are excluded.
- Opuscar guides: <https://github.com/lemomo-ai/lemo-opuscar> at commit
  `439b98af08b04400f8fd8a8dd19cd773c0c96532` (v2.0.0). Its guides are
  CC-BY-NC-4.0 with an extra permission for individual film projects, so read
  them, do not redistribute them. Its qualifying code is MIT
  (`Copyright (c) 2026 Lemomo (LemoLab)`): at most one narrowly scoped MIT
  code file may be used, only when it beats what HyperFrames already offers,
  with its notice.

## License rule

Every entry, and anything a film copies from one, must be MIT, BSD, ISC or
Apache-2.0 through every transitive, native and bundled part. Record each in
the production notes with its upstream address, revision, path, SPDX license
and notices. GPL, LGPL, MPL, noncommercial, source-available and
unknown-license material stays out of this reference. That excludes Remotion
components, which need their own runtime and terms (the existing Remotion route
is unchanged), Manim, librosa and Blender MCP, which carry GPL or LGPL code,
and ShotCraft's audio bundles.

The existing toolchain already includes GSAP under its no-charge license,
FFmpeg under GPL-3.0-or-later and libvips (through sharp, an optional
dependency of HyperFrames) under LGPL-3.0-or-later. Report these and any others
found. Moving off them is a separate decision.

## Accept a library shot

Before a library shot is accepted, capture the same frame three ways: by
seeking straight to it, by playing through to it and by rendering again.
Hash the three images. They must match.
