---
name: technical-demo-production
description: 'Production support for the Technical Demo agent: production notes, HyperFrames component and library reuse, dependency-aware overlap, render ownership and encoded-output verification. Use when realizing or revising a demo, not as another creative director.'
---

# Technical Demo Production

The director owns the story, treatment, approvals and delivery. This skill supplies execution support, not another workflow or review owner. Use the upstream tools directly, with task-specific commands or ad hoc production code in the authorized external workspace. Read [the Remotion route](references/remotion.md) only when the user explicitly selects Remotion.

## Keep production notes

Keep one short production note beside the shot list, not a competing brief or tracker: the creative brief's decisions with their sources and references when the [creative direction wizard](references/creative-wizard.md) ran, the accepted decisions and the user's approval words, source locators and revisions, selected voice and settings, libraries with their versions and licenses, measured asset durations, working commands, and the final artifact path. Retrieve it at continuation instead of rediscovering. Reopen a decision only when its inputs change or evidence disproves it, and resume at the affected stage. Accepted decisions survive later edits.

## Compose before coding

On the HyperFrames route, take the look from the director's `look.md` and the brief's chosen items (`catalog.mjs reference <id>` for each), search the registry (`npx hyperframes catalog`) before writing a scene, then follow the `hyperframes` skill's composition contract. Reuse one versioned render setup across films instead of rebuilding it per video. When no registry block or runtime adapter provides the behavior, read [the library reference](references/libraries.md) and use a listed library at its pinned revision, with its license and notices, in the production workspace. Write a new block only when the approved visual behavior is still missing, and check every library shot with that reference's frame-equality check before accepting it.

Reuse the approved stills' source as the starting point for the matching scenes. A simulated terminal or chat is illustration, not proof of execution.

## Make the soundtrack

Follow the brief's audio decisions. Use the installed `media-use` skill to source or generate music and sound effects and to mix placed audio: keep narration forward, duck music beneath the voice, and fade music in and out. A supplied track arrives measured; plan the runtime against its length and cut to its phrases only when the brief chose that rhythm. A music or voice service that needs a paid account or sign-in is used only when the user chose it. Record each audio asset's source and license in the notes; music and effects must be permissively licensed or supplied by the user.

## Overlap only independent work

After treatment and inputs are settled, asset preparation, capture setup and composition scaffolding can overlap. Approved synthesis can overlap independent capture preparation. Final cue scheduling depends on measured audio and actual recorded events. Final rendering depends on the approved inputs and complete timeline.

Use separate output locations and browser sessions for independent operations. Avoid simultaneous writers to a composition or shared capture session. Budget CPU, memory and browser workers across the host. A synchronous tool need not block unrelated preparation, but parallelism does not waive approvals or justify more directors.

## Render and verify

After the director's script-and-still approval, build one complete previewable composition containing the recorded media, authored scenes and actual soundtrack. Use HyperFrames preview or Studio for moving review before encoding. Later selected native stills support that review without adding another exhaustive approval phase. Do not build an overlay-image export and per-frame FFmpeg compositing loop for ordinary footage, crops, highlights or transitions. Final media assembly, unchanged-audio muxing and the loudness master pass below remain valid FFmpeg uses.

Follow the `hyperframes` skill's `references/review.md`: run `npx hyperframes check --json` and resolve its craft warnings, review `snapshot --review` sheets, render with the HyperFrames CLI, then run `npx hyperframes audio <rendered file> --json` on the output and resolve what it reports. Ducking and silence pull the film below its tracks' level, so normalizing each track does not set the film's loudness. Measure the encoded file. When integrated loudness is more than 1 LU from the target or true peak is above it, master the rendered audio in two passes, measure then apply, as the `media-use` skill's `references/operations.md` "Publish loudness" describes, with the delivery target (I=-16 and TP=-1.5 by default). Mux the result back with the video stream copied, not re-encoded, into a new versioned file, measure that file again and record the measured and applied values in the production notes. Accept the mix at about -16 LUFS integrated with true peak at or below -1 dBTP unless the brief's delivery says otherwise.

Render each cut to a new versioned filename, such as `demo-v3.mp4`. Never render over a file a player or another process may hold open: on Windows, an open player locks the file and the final rename fails after every frame is encoded. Stream progress live and never pipe render output through truncation, which hides a stall until the command exits. Treat 120 seconds without advancement as a starting stall threshold. Record failures instead of silently retrying an entire film.

Use the execution host's process ownership and cancellation facilities. Establish ownership before starting native work, and retain it if the rendering worker exits unexpectedly. Scope any termination to this production's actual processes, never executable names or unrelated sessions. Release owned processes on success, failure and interruption, and verify that native work and listening ports have stopped. A partial output is not a completed film.

Verify the encoded file's native dimensions, frame count, fps, duration and expected audio, then decode the entire output. For unchanged narration, compare the decoded audio rather than assuming a mux preserved it. The measured bundled FFmpeg lacked the default `wrapped_avframe` null-output encoder: explicitly selecting a supported encoder such as `libx264` allows a full decode check. These are checks of the actual production artifact, not a requirement to add a test suite.

Batch the native-resolution review frames and transition frames needed to answer specific visual questions. Contact-sheet thumbnails may help navigation but do not replace native-size inspection or moving review. Use the playable composition to review a moving section with its actual audio across the relevant capture/authored joins before the full render, not only isolated scene entrances. Keep this within the director's existing review, not another gate. Check that the focal evidence remains identifiable through each handoff and that motion communicates its relationship rather than merely changing the layout.

At native size, check highlight bounds after crop, scale and translation: borders must clear the intended text and exclude the following heading or unrelated content. Verify framing keeps an actionable control visible when it is used. Inspect source-derived crops for unrelated names, stale labels and burned-in overlays. Check readable excerpts against their exact source and ensure they do not obscure the operation. Correct only the affected composition or framing, note the observed defect and corrected output, then rerun the affected interval and joins. Apply the director's issue-driven revision policy instead of fixed-count critique rounds.

## Keep results and scope intact

Keep captures, dependencies, benchmarks and media in the authorized external artifact location, never in the repository or installed skill. Preserve unchanged source, recordings and approved audio. Save full tool output once, inspect targeted results, and rerun only for changed inputs or a specific failed check. Record prompt-to-draft timing separately from renderer timing and approval waits. A fast render is not a measured end-to-end draft.
