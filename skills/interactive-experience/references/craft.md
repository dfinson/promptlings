# Craft

Concrete defaults for mini-apps a presenter drives live in a room and through a screen share. Use them inside the chosen [visual direction](visual-directions.md) instead of inventing numbers.

## Controls

- **Style native controls, enlarged.** Range inputs, buttons, selects and checkboxes keep keyboard stepping, focus rings and touch handling. Track at least 12px tall, thumb at least 28px, the whole track draggable. Never draw custom widgets that lose arrow keys and screen readers.
- **Scrubbable numbers:** a value in a sentence or readout, underlined with `cursor: ew-resize`, that changes the model as it is dragged.
- **Pointer Events with capture.** Call `setPointerCapture(e.pointerId)` on `pointerdown`, release on `pointerup` and `pointercancel`, and map coordinates through the stage scale.
- **Constraints live in the model.** Compose small transforms (clamp, axis lock, snap, anchor offset) so every handle uses one vocabulary.
- **Hit areas and targets.** Thin lines and small dots get an invisible hit region of at least 48px; never place two targets closer than one target's width. Controls are at least 48px, the primary control the largest, the next control near the last.
- **Redundant affordance.** Cursor change plus a visible outline or glow on hover and focus; color alone disappears in compression.
- **Keyboard equivalents for every control.** Presenter keys never fire while a text field has focus.
- **Exercise the real gesture:** slow continuous movement both ways, release, re-grab, cancellation and reset. Prevent native image dragging or selection from stealing reveal-slider input.

## Feedback

- **Budget:** respond within 100ms (handler work under 50ms), under 10ms of JavaScript per animation frame. Precompute anything heavier off the drag path.
- **Continuous feedback during the drag,** across every linked view. Never move a target while the pointer converges on it.
- **Ghost trails** behind moving objects and a faint copy of the previous curve after a parameter change. On predict-then-run stops, draw the prediction as a ghost, then let the real result replace it.
- **Encode state on an orthogonal channel:** brief highlight for arrivals, hollow for failed or timed out, a shrinking clock face for remaining work.
- **Over one second, show progress;** over ten, show how far along.
- **Overview, then zoom and filter, then details on demand.**

## Running systems

Transport and clocks apply only to time-based stops.

- **One global pause** stops everything with state kept. **A fixed transport strip** (play, pause, step, speed 0.25x to 4x, reset) sits in the same place on every stop.
- **Build one mechanism at a time in the same frame,** reusing the previous stop's geometry and colors.
- **Semantic color, capped:** one hue per recurring entity, identical in model, code and labels; at most three or four live hues, a fifth state uses shape or motion. Reveal labels and colors in the beat that needs them.
- **One focal point per beat;** everything else holds still or dims.
- **Place content where reading begins.** Fix accidental empty regions through composition, not decorative filler.
- **Borders by intent:** draw them when edges matter, omit them when nodes matter.

## Rendering

| Scene | Renderer |
| --- | --- |
| Up to a few hundred elements, crisp labels, per-element hit testing | Inline SVG |
| Hundreds to a few thousand moving items | Canvas 2D with an SVG layer for labels and handles |
| Beyond a few thousand | WebGL, only when the point needs that density |

- **Scale Canvas** to stage size times `devicePixelRatio`, call `ctx.scale(devicePixelRatio, devicePixelRatio)` and redo it when the ratio changes.
- **Fixed timestep** from an accumulator, clamping elapsed time per frame (for example to 250ms).
- **Seeded randomness** so a preset and its reset reproduce the same run everywhere.
- **Rehearse with a Teams share running;** 10ms of script per frame is the ceiling.
- **Lay out in stage units** on the fixed 1920x1080 stage.

## Motion

- **Animate the change, not the arrival:** positions first, then form, then labels.
- **Two speeds.** Presenter-caused changes are immediate; system-made changes animate over one to two seconds with `cubic-bezier(0.2, 0, 0, 1)`, the model's own physics, or steps and a small overshoot for quantized instruments.
- **Interruptible:** a new key or drag jumps any transition to its end state.
- **Global pause and the `M` reduced-motion toggle** ship on stage, independent of the OS setting. Reduced motion cuts transitions to their final state; simulations keep running.
- **No idle motion:** nothing loops, floats or shimmers while the model is unchanged; avoid sustained rotation, parallax and full-stage zooms.

## Presenting

- **Presenter and explore modes.** Presenter mode shows only the current beat's controls at stage size; the handout's explore mode shows every control, denser.
- **Arm controls per stop:** they ignore input until the stop is entered, and unrevealed controls stay disabled.
- **Reset to preset** with `0` or one visible button.
- **Readouts the script names** render at 28px or more in tabular figures beside their control, never as tooltips.
- **Visible pointer for Teams:** a cursor ring and click ripple at 2px or more stroke.

## Capture

- **One large, keyboard-operable field at a time,** prefilled when the room usually picks a default.
- **Echo within one second,** marked as the latest entry, and aggregate live with a brief highlight.
- **Explicit empty state** that says what will appear and how to add it.

## Type, color and diagrams

- Derive sizes from a modular ratio (1.25 dense, 1.333 sparse) on a 32px body. Display at 80px and above takes about -0.02em tracking, all-caps labels +0.04 to +0.08em. Use `font-optical-sizing: auto` and `font-variant-numeric: tabular-nums` on changing numbers. Reading lines stay under about 60 characters. Pairings come from the direction and `hyperframes` `references/look.md`.
- Build each hue as a role-labeled scale in the [Radix Colors](https://www.radix-ui.com/colors/docs/overview/usage) convention, define it in OKLCH inside sRGB, and derive states with relative color syntax such as `oklch(from var(--signal) calc(l + 0.08) c h)`.
- Diagrams: one C4 level each, fixed fill per element type, one stroke token for boxes and one for connectors, orthogonal connectors with rounded turns and knocked-out midpoint labels, nodes sized to their labels, larger graphs laid out at build time. Focus by dimming the rest (`opacity: 0.25; filter: saturate(0.3)`) and thickening the focal stroke. One icon set with a text label beside every icon.

## Code

- At most about 15 lines on screen at 28px or larger; cut the snippet rather than shrink it.
- Pre-highlight at build time with a high-contrast theme matched to the direction; recolor comments that fail 4.5:1.
- Link code to the model: highlight the executing line while the model runs, and let a click on a model element highlight its code.
- Step with line focus: dim inactive lines and advance the active range per beat.
