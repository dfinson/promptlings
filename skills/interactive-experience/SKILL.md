---
name: interactive-experience
description: 'Build a served, offline, visually interactive experience that a human presents live: a guided storyline of working mini-app stops, with optional workshop data capture and video stops, presenter controls, deterministic presets, an offline handout and automated stage-readiness checks. Use for live talks, workshops, demos and reviews delivered from a browser.'
---

# Interactive Experience

Design rules, runtime contract and verification for a live-presented interactive experience. The story and approval belong to the `interactive-presentation` agent, the spoken side to `presenter-script`, recorded clips to the `technical-demo` agent.

The experience is a guided storyline of working mini-apps: small models of the subject the presenter drives on stage. Optional capture stops record what the room decides; optional video stops play a recorded demo. Every stop arrives with a question and leaves with an answer, and the same stops ship afterwards as a handout. The audience watches a projector or a compressed screen share, cannot rewind and reads very little while someone talks.

## Select capabilities

Always build storyline navigation, complete state and reset, accessible controls, fallback and offline delivery. Enable video, simulation clocks, persistent workshop data, snapshots and two-window sync only when the selected stops or delivery mode need them. Preserve explicit requirements, and mark an unselected capability's checks not applicable with its scope basis, never as passed.

## Design rules

1. **One concept per stop, built as a working model.** The stop computes what it shows from a state object. A picture of the behavior is an evidence stop, not a mini-app.
2. **Open on a loaded default.** Every stop enters on a named preset that already shows something interesting.
3. **One variable at a time.** Expose only the control the current beat is about; reveal others in later beats.
4. **Linked representations, one state.** Every view of the same thing renders from the same state and updates together.
5. **Manipulate the object itself.** Drag the node, the request or the threshold line rather than a slider labeled with its name, where physically sensible.
6. **Build complexity across stops.** Start from the simplest working case and add one mechanism per stop, reusing the previous model and visual vocabulary. Introduce the cast before the dense stop.
7. **Constrain the space.** Clamp ranges, snap to meaningful values and disable controls that lead nowhere.
8. **Every exploration answers a question.** The script states the question before the presenter touches a control and the answer after. Pick what the stop optimizes for (cognitive load, engagement or recall) before choosing controls.
9. **Predict before reveal.** Where the result is guessable, ask the room first, then run the model.
10. **Isolate once the point lands.** Lock the camera, dim settled parts and reset clutter before the next concept.
11. **Point at what matters.** One focal element per beat, the same element the script names.
12. **Motion explains change, or it does not run.** Animate processes, flows and state transitions under the presenter's control. Idle and decorative motion is off.
13. **Return home.** Long sessions get a home stop that the storyline map and the `H` key return to.
14. **Change state every five to eight minutes.** Alternate exploration, prediction, video and capture.
15. **Never project what the presenter will say.** On-screen text is a short assertion headline, labels and real artifacts.
16. **Legible from the back row and through Teams.** Meet the projection rules in [visual directions](references/visual-directions.md#projection-rules).

Keep one scenario and acceptance target while exposing a consequential choice; show the resulting path, its reason and, when supported, a case that favors another approach. Never rig the model toward a preferred answer or substitute gamification for a meaningful interaction. The opening orients; the close synthesizes what the stops built.

## Choose stops

Pick each stop's archetype from the [mini-app catalog](references/mini-apps.md) and record why it beats a static view, its question, entry preset, other presets, beats and the landing values the script uses. Replace anything that needs a live runtime or network with a model or a replay of real captured output, with a recorded fallback for every live run. A stop that reveals nothing a still cannot becomes an evidence stop or is cut. Video stops follow [when to use video](references/mini-apps.md#when-to-use-video); clips come from the `technical-demo` agent, never another recorder.

For product UI or before/after stops, follow technical-illustration's [comparison guidance](../technical-illustration/references/comparisons.md): Actual Current stays unannotated, Proposed may carry functional change annotations, claims stay readable without a popover, and paired recordings use a deliberate moving reveal.

## Visual system

Commit to one direction from [visual directions](references/visual-directions.md) before building functional stops. Use `technical-illustration` for representative static designs with realistic content, name one signature device, and carry palette, typography, spacing, stroke, control sizes, easing and durations into one `:root` token block. Build each model before its view. Take control, feedback, rendering, motion and code values from [craft](references/craft.md).

Load `frontend-design` and `hyperframes` (`assets/frame-presets/*/FRAME.md`, `references/look.md`) for design knowledge only: the experience never runs on HyperFrames, and fonts come from the toolkit. The cohortex installer installs both regardless of opt-out flags; when one is absent, stop and tell the user to rerun the cohortex installer. Spend spectacle on the signature device and the one or two stops the story turns on. Present terminals in the style `cue-synced-demo` describes unless the direction specifies its own frame.

## Build

Follow the [runtime contract](references/runtime.md): its core sections apply to every build; read its rich-capability sections only for rich experiences (video, simulation, persistence, snapshots or two-window sync).

Build only from the toolkit the cohortex installer installs globally (runtime's toolkit table, under `npm root --global`). Write ES modules in `src/` and bundle them into `app.js` with the toolkit's esbuild. Copy Fontsource WOFF2 fonts into the folder, pre-render highlighting and diagram layouts at build time, and ship every bundled license notice. Never load from a CDN or remote origin. When a toolkit package is absent, stop and tell the user to rerun the cohortex installer.

### Parallel production

Use parallel writer and checker agents only when 5 or more stops remain after approval; below 5, or when stops share too much code to separate, build and check serially. The orchestrator first builds the shared foundation (runtime, stop contract, content source, base styles, `build.mjs`).

- **Writers** get their stops' approved brief, the stop contract, tokens and evidence sources. They edit only their own stop modules and stylesheets, never a shared file, and never run the full build. They report files, beats, presets, keys, deviations and unverified facts; the orchestrator verifies those facts and merges the rest. An unverified fact does not reach the screen.
- **Checkers** each take a slice of stops in their own `playwright-cli -s=<checker>` session against one `serve.mjs`, fix only their own stops and report shared-file problems.
- **The orchestrator** runs every rebuild one at a time and announces its start and end; checkers load no pages in between. It owns the cross-stop checks (server, routes, presenter view), then handout and offline checks after every checker finishes, then a final build.

## Keep evidence honest

Every number, output, log line and screenshot comes from a real run or source at a recorded revision. A model says so on screen, states what it simplifies and uses measured parameters where the talk makes quantitative claims. Illustrative data is labelled on screen. A terminal replay plays real output in its real order, with a visible marker where waits are compressed. Never fabricate output. Never put names or personal data on screen or in captured data unless the user asks.

## Verify and review

Start `serve.mjs` on a free port and drive it with the `playwright-cli` skill. Run every applicable check:

- **Server:** `GET /` 200, `HEAD` without body, traversal refused; with video, valid ranges 206 and unsatisfiable or `bytes=-0` 416; with persistence, `POST` appends, `GET` returns it, a restart keeps it.
- **Storyline and determinism:** every beat forward, backward and by deep link matches; each preset and `0` restore their deep-link state after controls move; simulation presets produce identical frames on repeat.
- **Comparisons:** matched subject, state and scale; slow drag both ways, re-grab, cancel, reset, keyboard, popover focus, narrow layouts.
- **Video and capture:** chapter keys land within 0.5 s, captions render, clips end on their last frame; a submitted record survives reload.
- **Legibility:** inspect every beat yourself at 1920x1080 and spot-check the densest at 1280x720; fail on overflow, text below the size floor and controls under 48px.
- **Errors and network:** fail on any console or page error or non-local request.
- **Accessibility:** inject the toolkit's `axe-core/axe.min.js` with `page.addScriptTag({ path })` via `run-code` and fail on any violation; reduced motion renders final states; every control is keyboard reachable.
- **Presenter view:** notes, presets and next beat agree with the audience; two-window sync works both ways.
- **Handout:** open from `file://` with `page.context().setOffline(true)`; every stop renders its entry preset, controls work, captured data and license notices appear.

Then critique the screenshots side by side against the tokens, the projection rules and the generic-tells table in [visual directions](references/visual-directions.md). Review in one issue-driven pass with no scored rounds: fix blocking defects and recheck only what changed. Mechanical checks do not replace looking at every stop or the presenter's rehearsal.
