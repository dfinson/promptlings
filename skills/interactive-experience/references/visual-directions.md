# Visual directions

An experience looks like a set of instruments built for one subject, not slides and not a SaaS dashboard. Polished explainers share four traits whatever their palette:

1. **The model is the largest thing on screen.** Text is subordinate to it.
2. **Labels sit on the part they name,** not in a legend.
3. **Controls are few, literal and on the model.** A slider is for a parameter with no natural handle.
4. **Chrome recedes once the model runs.**

Every experience commits to one fully specified direction (palette, type, controls, live elements, motion and one signature device) before any stop is built, chosen from the subject and the room, never from the model's default taste.

## Choose a direction

1. **Ground it in the subject.** List three things the subject is made of and one feeling the audience should leave with, then follow `frontend-design`'s brainstorm, explore and critique loop.
2. **Read the room.** Bright room or weak projector: light directions. Dark hall: dark works. Teams share: no hairlines, gradients, blur or dense textures.
3. **Make it visible.** Render a representative static stop with `technical-illustration` from the catalog or a `hyperframes` frame preset, with realistic labels, controls and density, plus static states where an interaction changes the view. Moving behavior is reviewed after the build.
4. **Name the signature device.** One recurring structural idea (a shared entity color code, a blueprint grid, an instrument bezel, a margin timeline). Spend spectacle there and nowhere else. Carry the direction into one `:root` token block.

## Catalog

Palettes are OKLCH in the order field, surface, ink, signal; ok, warn, fail. Fonts are SIL OFL 1.1 and ship with the toolkit in [runtime](runtime.md). Check contrast and color-vision simulation before locking one.

| # | Direction | Palette | Type | Treatment | Fits / fails |
| --- | --- | --- | --- | --- | --- |
| 1 | Precision diagram | `0.97 0.002 90`, `0.99 0 0`, `0.38 0.01 270`, blue `0.47 0.19 258`, rust `0.62 0.17 35`; `0.62 0.15 150`, `0.75 0.17 85`, `0.58 0.21 25` | IBM Plex Sans, Inter | Handles on the object, no border; parts color-coded once; plausible easing, visible pause | Mechanisms, physics / live ops |
| 2 | Blueprint | `0.24 0.04 250`, `0.28 0.04 250`, `0.95 0.01 250`, amber `0.80 0.13 85`, cyan `0.76 0.10 190`; `0.76 0.15 150`, `0.82 0.15 85`, `0.62 0.22 25` | Space Grotesk, IBM Plex Mono | Dimension-line sliders, 4% grid at 24px+; dashed guides; plotter motion, no overshoot | Architecture, tracing, protocols / narrative |
| 3 | Lab instrument | `0.19 0.01 260`, `0.23 0.015 260`, `0.92 0.01 150`, green `0.85 0.20 145`, amber `0.78 0.17 60`; `0.85 0.20 145`, `0.82 0.17 70`, `0.64 0.23 25` | JetBrains Mono, IBM Plex Sans | Knobs, rocker toggles, dark bezel; phosphor-decay traces | Latency, signals, failure injection / warm topics |
| 4 | Ops console | `0.19 0 0`, `0.23 0 0`, `0.93 0 0`, green `0.80 0.18 150`, cyan `0.76 0.14 230`; `0.80 0.18 150`, `0.82 0.16 85`, `0.66 0.21 25` | Mono only, two weights | `[ run ]` commands, one status bar; streaming rows, tick-based motion | Incidents, SRE / beginners |
| 5 | Graphics desk | `0.985 0.003 90`, `0.97 0.005 90`, `0.25 0.01 60`, red `0.55 0.18 25`, blue `0.50 0.12 250`; `0.55 0.15 150`, `0.70 0.16 80`, `0.50 0.20 25` | Fraunces, Newsreader or Inter | Text triggers, small scrubbers, wide margins; draw-in marks, leader-line annotations | Benchmarks, sweeps over data / internals |
| 6 | Notebook sketch | `0.96 0.01 95`, `0.99 0.01 95`, `0.30 0.02 50`, red `0.55 0.16 25`, blue `0.50 0.14 250`; `0.55 0.15 150`, `0.70 0.16 85`, `0.50 0.20 25` | Caveat, IBM Plex Sans | Seeded Rough.js controls at full size; loose timing | Workshops, onboarding / audits, security |
| 7 | Hardware panel | `0.93 0.01 95`, `0.97 0.005 95`, `0.20 0 0`, orange `0.75 0.20 55`, graphite `0.30 0 0`; `0.70 0.18 140`, `0.80 0.17 85`, `0.60 0.22 25` | Space Grotesk caps, JetBrains Mono | Notched knobs, printed labels, real enclosure; LED meters, detent overshoot | Parameter explorers / dense text |
| 8 | Museum exhibit | `0.20 0.01 260`, `0.95 0.005 90`, `0.25 0.01 60`, brass `0.60 0.14 50`, blue `0.55 0.12 220`; `0.60 0.15 150`, `0.75 0.16 80`, `0.55 0.20 25` | Fraunces, IBM Plex Sans | Cream placard holds assertion and controls; one lit specimen, one thing moves | One showcase mechanism / sweeps |
| 9 | Grid lab | `0.98 0.005 250`, `0.995 0 0`, `0.30 0.02 260`, blue `0.55 0.15 260`, coral `0.70 0.16 20`; `0.60 0.15 150`, `0.75 0.16 85`, `0.58 0.20 25` | Space Grotesk, Inter | Controls inside the chart, flat 2px tiles; lockstep updates on one easing | Sweeps, before and after, ML / one hero object |
| 10 | Riso print | `0.96 0.01 95`, `0.99 0.01 85`, `0.25 0.02 30`, red `0.65 0.22 25`, blue `0.60 0.15 230`; `0.65 0.18 145`, `0.78 0.17 85`, `0.55 0.22 25` | Fraunces or Instrument Serif, Newsreader | Die-cut shapes, 2px offset duotone, no blur; slide, flip, stack | Playful concepts / enterprise ops |
| 11 | Product console | `0.99 0 0` or `0.20 0.01 260`, `0.97 0.003 260` or `0.24 0.01 260`, `0.20 0.01 260` or `0.93 0.005 260`, accent `0.52 0.22 280`, blue `0.60 0.14 220`; `0.62 0.15 150`, `0.75 0.15 85`, `0.60 0.21 25` | Inter, IBM Plex Mono | Real product controls, focus rings, one accent; crisp 2px shapes, 120 to 180ms ease-out | Config explorers, code-to-behavior / museum topics |
| 12 | Notebook cells | `0.985 0.002 250`, `0.95 0.005 250`, `0.30 0.01 260`, blue `0.55 0.17 250`, orange `0.65 0.17 25`; `0.60 0.15 150`, `0.75 0.16 85`, `0.58 0.21 25` | IBM Plex Sans, JetBrains Mono | Near-native inputs in a cell, source disclosure; instant recompute | Parameter tables / narrative |

Glassmorphism, purple-to-blue gradient fields, neon glow and ambient particle fields are excluded unless the subject is that kind of chrome.

## Stop layout

- **The model takes 60 to 75 percent of the stage,** with docked controls. Split model and code only for code-to-behavior stops; side-by-side panels only for pixel comparison.
- **The assertion is a band:** one sentence, at most two lines, fixed top-left or bottom-left, no taller than 160px.
- **Controls dock to one edge for the whole experience;** the transport strip has its own fixed position.
- **Readouts sit beside the model** as tabular figures next to their control. No floating KPI cards.
- **Small multiples cap at 3x3 or 3x4.**
- **Safe margins:** at least 80px top and bottom, 120px at the sides.
- **Capture stops** show input and building aggregate together, with a written empty state.

## Projection rules

- **Type on the 1920x1080 stage:** assertion 48 to 56px, body 32px, labels and readouts 28px, nothing read below 24px. Weight 400 or more, 600 for back-row text, two weights per stop.
- **Contrast:** 4.5:1 for text and 3:1 for essential graphics as floors; aim for 7:1 on body and readouts. Dark fields stay at lightness 0.18 or above.
- **Strokes at least 2px.**
- **No gradient steeper than 10 percent lightness across a shape,** none behind text.
- **Textures and grids** under 6 percent opacity with spacing above 8px.
- **Palette limit:** one or two signal colors plus the three state colors at once; a fifth state uses shape or motion.
- **State colors differ in lightness by at least 0.12** and pair with a shape. Simulate protanopia, deuteranopia and tritanopia before locking.
- **Every moving pixel encodes something.**

## Generic tells and their replacements

| Tell | Replacement |
| --- | --- |
| Purple-to-blue gradient field | A flat catalog palette; gradients only as data encodings |
| Frosted glass panels | Opaque surfaces with a 2px rule or one hard offset shadow |
| Emoji as icons | One line icon set at the direction's stroke, or a literal control metaphor |
| Centered hero headline over the model | The assertion band |
| Three-column icon, title and blurb cards | Small multiples where every tile is a live model |
| Soft drop shadow on everything | Shadows only where the physical metaphor needs them |
| One accent on every interactive element | Signal color only on the thing being explained |
| One sans at one weight | A deliberate display and label or data pairing |
| Fake bevels and glows | Fully flat, or one consistent physical metaphor |
| Decorative looping background motion | Stillness |
| KPI tiles with a big number and sparkline | A readout strip beside its control |
| A custom slider that ignores the keyboard | A styled native range input, enlarged |
