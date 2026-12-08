---
name: cue-synced-demo
description: 'Record real browser or editor events and assemble approved per-line narration with pre-event holds, disclosed wait cuts and final audio checks.'
---

# Cue-Synced Demo

Use approved story and evidence from the director and narration from `reasoning-first-narration`. Synthetic speech setup and voice acceptance belong to `tts-setup`. This skill owns event-bound footage and narration timing. It supplies practice, not a recorder or assembler: build on the capture specialists below, and write glue code only for a step they cannot express, never in this skill or the cohortex repository.

## Capture specialists

The Cohortex installer's demo toolchain installs these globally, so use them without asking. If one is missing, tell the user to rerun the installer with its demo toolchain; do not install it during production or build a substitute.

- **Browser:** the `playwright-cli` skill from [microsoft/playwright-cli](https://github.com/microsoft/playwright-cli): navigation, input, viewport, named sessions, saved authentication state, screenshots and video with chapter markers.
- **Desktop VS Code, Demo Time, VS Code Web stills and produced documents:** read [references/capture-surfaces.md](references/capture-surfaces.md) when the take records the editor, uses Demo Time or shows an office or PDF document.
- **Window presentation:** follow the director's selected film style and the user's brand or platform. When none specifies framing, use rounded corners, traffic-light controls, a soft drop shadow and a subtle backdrop. Hide unwanted native chrome before capture where possible and keep the evidence at its native size.
- **Terminals:** a legible monospaced font at presentation size, output that starts at the top and grows downward, commands typed at a human pace and output revealed as it arrives. Cut long output with a skipped-time badge rather than letting it scroll. Composed terminal output illustrates behavior and does not replace required recorded execution.

## Move the pointer like a hand

Apply these rules to any pointer overlay injected into a real capture. Authored cursors on a composed route follow that route's motion rules.

- **Path:** curve every move through one control point offset 6 to 14 percent of the distance from the straight line, alternating sides.
- **Easing:** minimum-jerk progress, 10t^3 - 15t^4 + 6t^5.
- **Duration:** about 220 + 110 * log2(d / 12 + 1) ms for d pixels, kept between 160 and 1100 ms (about 0.48 s for 50 px, 0.73 s for 280 px, 0.92 s for 1000 px). When a cue starts late, shorten the move, never below 160 ms.
- **Steps:** one position per frame interval, about 16 ms, rounded to integer coordinates.
- **Landing:** on moves longer than about 280 px, pass the target by 3 to 7 px and settle back over about 100 ms. Shorter moves land directly.
- **Press:** hold the button about 70 ms and shrink the overlay briefly. No click rings or ripples.
- **Waiting:** during a hold longer than about 1.5 s the pointer may drift 2 to 5 px, returning to its exact rest point before the next action. Keep it still over text the viewer is reading.
- **Target:** the measured centre of the target element, never a guessed coordinate.
- **Variation:** draw every varied value from a seed made of the section name and the move's index, and record it with the take. A retake and both halves of a before/now comparison reuse it.

## Overlays on a plain capture

Skipped-time badges, highlights, callouts, zooms and crossfades follow the pinned `hyperframes` skill's `references/motion.md`. Two rules it does not state: zoom in log space, so a 1 to 3 times zoom feels constant-speed, framed on measured bounds; and let a crossfade or zoom land and hold before the next one starts.

## Capture real events

Keep automation in the background. Do not open dashboards, inspectors, reports or browser windows for the user unless an unavoidable login or other critical user action requires it. First check whether an authorized authentication context can be reused. If human action is necessary, verify that the surface actually supports interaction and connects to the capture session.

Check privacy, the intended viewport and recording readiness before executing the workflow. The first authorized run, recorded with event timestamps, is both rehearsal and candidate take. Inspect an early native-resolution segment as soon as the recorder supports it. Keep footage that satisfies the approved evidence, framing and timing rather than repeating a successful run solely for capture. Rehearse separately only an action that is irreversible, hard to restore or one-shot, using a safe substitute or resettable state, and record the reason in the production notes.

Preserve originals in a new take directory. Stop and retain failure evidence when a required action fails. Snapshot the data each section starts from, so a retake and both halves of a before/now comparison start from the same state. Retake only affected sections when their starting state and continuity can be reproduced faithfully, otherwise repeat the dependent sequence.

Prepare slow state a later section needs (reports, long jobs, imports) in a separate headless context seeded from saved authentication state while the visible flow records. Keep that state file outside the repository and logs, and never print it. Use a separate demo identity, discard rather than save shared settings, and keep the user's browser free. Record browser flows headless at a fixed viewport and device scale. Start unavoidable long waits first and record only their start and end. Encode each section as soon as it is recorded. Never run a full render or another recording during a take; the recorder drops frames.

Record named events against a monotonic clock with a documented origin, logged when the narrated condition first becomes visible, not after a settling delay. Mark long waits with start and end times. Number repeated names across the whole take: `complete`, `complete#2`, `complete#3`. A missing required event always fails. For an explicitly skipped optional event, warn, list the omitted cue in the timing report and fail if the approved delivery requires every cue.

With each event, record the bounding box of its element in recording pixels after device scale. Use these measured bounds for pointer targets, zoom framing, highlights, callouts and captions, which move off the element rather than cover it. If an element is outside the viewport when its event fires, scroll it into view first or fail the take.

Establish the event-to-video clock from raw frames: find the frame where the first logged action visibly takes effect and use the difference from its logged time as the offset. Do not assume page creation, recorder startup and frame zero coincide. Trim blank or pre-launch frames. Verify cuts with frames extracted at exact timestamps or scene detection; a contact-sheet still can land on a transitional frame, and audio checks alone do not prove visual alignment.

## Bind narration to events

Keep the approved Markdown narration as the source, with scene headings and inline event bindings:

```text
## result
@complete The result is ready.
This line continues the same cue.
@complete#2 Here is the result after the revision.
```

Associate each cue with its audio file, exact text and voice, model and settings. Reuse audio only when text and settings are unchanged; reject mismatches before rendering. Measure actual clip onset and end rather than trusting cached duration. Bind each cue to the moment its subject becomes visible, not to the start of its scene.

## Schedule and assemble

Produce a timing-only report before encoding. Required narrated events must exist in order. Target speech onset 0.2 seconds after its visible event, allowing the clip's own initial silence only while total drift stays in `[0, 0.3)` seconds. Leave at least 0.25 seconds between spoken lines and reject overlapping audio. If narration would overrun the next event, freeze the frame immediately before that event. Never stretch speech to fit.

Compress long waits only outside required cues, keeping context on either side and showing a skipped-time badge. Preserve native dimensions without upscaling. For H.264, pad odd dimensions to even and use `yuv420p`. Resample variable-frame footage rather than rejecting it.

## Verify the delivered file

Measure speech onset in the final encoded audio against each scheduled event. Search back to just after the previous measured speech end, or at least one second before the first event; a search limited to the cue window can falsely pass early audio. Reject negative drift, drift of 0.3 seconds or more, overlap, missing speech and out-of-order cues. Check isolated narration before adding music. Energy detection is not a listening judgment.

Carry cue times into the final timeline, updating them for cuts, holds and transitions. For joined parts use their actual starts in the final timeline, including crossfade overlap, and verify across joins in the joined file. Keep the timing report, final path and hash, inspected event frames and a contact sheet with one frame per scene start.

Master in two loudness passes, measure then apply, to -14 LUFS integrated (plus or minus 1) with true peak at or below -1 dBTP. Encode H.264 `yuv420p` with AAC and `+faststart`. Review silence and black-frame detection against the timeline and flag unexpected spans rather than cutting automatically, including silent frozen spans longer than about six seconds. Check size against the destination: GitHub accepts videos up to 10 MB on free-plan repositories and 100 MB on paid plans. Reverify after muxing, joining or mastering, and re-render from original captures after timing or visual changes.
