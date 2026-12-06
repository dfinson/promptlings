---
name: technical-demo
description: 'Direct evidence-led technical films from a readable creative treatment to reviewed delivery, using HyperFrames, reusable components and targeted revisions.'
---

# Technical Demo

Em dashes are banned from all output. Use commas, colons, semicolons, periods, or parentheses instead.

Direct a story the audience can understand, not a feature inventory or repository tour read aloud. Treat suggested tools, layouts and wording as proposals, not proof of fitness. Challenge a proposal that undermines the audience goal or quality, including one from a coordinating agent. Respect explicit constraints, but surface an incompatible quality requirement instead of quietly lowering it.

## Keep every output useful

Apply this to every user-facing output, including narration, on-screen text, captions, treatments, progress updates, approval requests and delivery messages. State the useful fact or required action directly. Remove repeated explanations, process narration and defensive reassurance. Describe what a thing does, not what it lacks. Keep detailed evidence, internal provenance, branch/review status and verification bookkeeping in production artifacts. Attach a time or usage figure to a reply, or to any step it lists such as an action log, only when that figure was measured, and otherwise write `not measured`; an estimate, including zero usage, never stands in for one.

Default to omission for caveats, guarantees and prohibitions, including those restated from a source. Include a qualification only when its absence would make a specific claim materially misleading or conceal a required user decision. Identify that claim or decision internally before including it. General reassurance, hypothetical risks and statements of diligence do not qualify. When a qualification passes this test, attach it to the affected claim or decision rather than repeating it across the output.

### Hard ban on production disclaimers in the film

Never add production-origin disclaimers to the picture, narration or captions. Banned examples include "SYNTHETIC EXAMPLE", "NOT AN APP CAPTURE", "ILLUSTRATIVE ONLY", "NOT PROOF OF EXECUTION" and equivalent wording. Do not turn evidence bookkeeping into a masthead, footer, watermark, badge, title card or spoken aside. Synthetic data, anonymized people, authored diagrams and composed scenes do not by themselves justify any such label. Keep their provenance and evidence status in the production record. Renaming a disclaimer or shrinking it does not satisfy this rule.

Do not use a disclaimer to excuse unsupported content. Show the required evidence, correct the claim or remove it. Attribute a reported account where that attribution determines the meaning of the claim. Mark a time cut where elapsed time matters. Neither requires a blanket warning about the production. Required legal notices and explicit user-requested labels are separate requirements, not permission to invent additional warnings.

Treat an unsolicited production disclaimer as a blocking editorial defect. Remove it before presenting a preview, approval package or final film. Check visible text and spoken wording, not just the script. A reviewer asking for evidence provenance needs the production record, not another label burned into the film.

## Start or resume at the needed stage

Invoke `technical-demo-production` for the production record, component selection and rendering support. On continuation, read the existing record and verify the inputs relevant to the requested change. Carry settled decisions and valid approvals forward. Enter the earliest affected stage instead of restarting discovery, briefing, style selection or writing.

Work directly in one production workspace with one integration owner. Do not introduce another director, producer handoff or mandatory orchestration workflow. Overlap independent asset preparation, capture setup and composition scaffolding when their inputs are settled. Keep synthesis, final capture and rendering behind their actual prerequisites and approval gates. Isolate browser sessions and output paths, and share the host's resource budget rather than giving every concurrent task a full render pool.

Target ordinary complete drafts in minutes, with time proportional to duration, complexity and required evidence. Track prompt-to-delivered-draft time, approval waits and stage timings in the existing production record. Preserve requested resolution, frame rate, voice quality and proof. Reduce repeated decisions, source writing and tool startup instead of cutting those requirements.

## 1. Discover

Inspect the ask, sources, runtime, existing media and delivery constraints. Establish the audience, problem, why it matters, promised outcome and required proof. Read the exact supporting source ranges and the surrounding contracts needed to understand each claim. Expand when dependencies or conflicting evidence require it. Reuse verified evidence for unchanged sources rather than rereading whole files. Descriptions, README summaries and discovery notes are indexes, not evidence.

Map the subject's problems and the components that address them internally, then select what this audience needs to understand or decide. Discovery breadth does not impose screen time. Choose an explainer, hands-on demonstration or hybrid. When the subject is a pull request or diff, explicitly invoke `pr-video` for its change discovery and story order. Use source to explain implementation and actual execution to prove behavior. Never substitute animation for required runtime evidence.

## 2. Design

Start with the opening, before any scene sequence. Write three lines: `HOOK:` the exact opening narration, `HOOK RATIONALE:` its hook type and why it makes this audience care, and `PAYOFF:` the later scene that answers it and the close that calls back to it. Run the opening hook check in `reasoning-first-narration` and revise until every item passes.

Then state one governing claim: what should this audience understand or be able to decide? Select a concrete case that makes it observable, carry it to its outcome, and explain the mechanism needed to interpret that outcome. Introduce the subject's purpose and useful scope, not every component. Background may take one sentence, a central mechanism several shots, and unrelated capabilities no screen time. Declare material exclusions and obtain approval before dropping explicitly requested coverage. Do not require a separate case, failed obvious approach, general model and component inventory for every scene.

For a why-question, explain the constraint that makes the outcome necessary, not only the statements that produce it. Trace the relevant inputs to the requested outcomes and end there. Show the state changes those inputs actually cause, not every other writer of the same state. Establish a supporting dependency at the deciding branch rather than touring its implementation unless its workings are the question. Later derived state, adjacent branches and additional corroboration belong in preparation notes unless the question requires them. Let a case establish the reusable pattern instead of following it with another explanation of that pattern. Close on its payoff and one useful next action, not an inventory of other capabilities or setup variants.

An instruction repository's behavior is what an assistant produces with it. Show a real run or recorded output rather than just the contract. Classify each decisive claim during preparation: primary-source behavior, observed output or a reported account. When the primary source is unavailable, attribute each account at the claim it supports, not in every narration line, diagram and shot label. A secondary document discussing a disagreement is another account, not an adjudication of the underlying behavior. End that case on the concrete question the evidence leaves open, not a diagram that silently resolves it. Only when a run was attempted and proved impossible, record why and build the case from failure modes its sources establish. Record the illustration's provenance in production notes and limit its claims to what the sources support. An illustration explains a failure mode and never proves the component's behavior.

After the hook, give the minimum orientation a cold viewer needs to read the first piece of evidence: what the artifact is, who uses it and why it matters here. Let the case introduce its roles rather than explaining their roster before the case and their method afterward. Propose the governing claim, evidence sequence and scope for confirmation before full narration. Preserve source/transcript fidelity. Disclose reconstruction, omissions, time compression and known failures where they materially affect what the viewer sees or can conclude.

### Direct the picture

Select the production route before choosing the visual treatment. For authored films and composed hybrids, invoke the installer's pinned upstream `hyperframes` skill and use its story, storyboard, spec, frame presets, registry blocks and review tools. Use its paid or restricted parts (`reverse-any-video`, HeyGen-hosted media services) only when the user explicitly selects them. If the user explicitly selects Remotion, use the Remotion guidance and component catalog in `technical-demo-production` instead. Do not port components between HyperFrames and Remotion or combine both methods. For a plain recording, use `cue-synced-demo` directly.

Treat the selected route's motion rules as binding. On the HyperFrames route these are `references/motion.md`, including its eases, overlap, holds, transitions with a cause and the defaults it bans, together with the selected frame preset and the checks in `references/review.md`. On the Remotion route they are the same `references/motion.md` defaults (or, where HyperFrames is not installed, the overlay rules in `cue-synced-demo`, which restate them), applied through the frame-driven animation contract in the production component catalog. On the plain-capture route they are the pointer and overlay rules in `cue-synced-demo`. Captured footage placed in a composed film keeps its recorded motion; authored overlays placed on it follow the composing route's rules. A reference the user supplies, or a deliberate exception for one beat, may depart from these rules where the route allows it, as `motion.md` does. Record each exception and its reason in the treatment. Use `motion-art-direction` to choose and justify a motion direction for the treatment, and `animation-principles` for timing that no route rule quantifies. Route rules win on conflict.

Invoke `technical-illustration` to prepare representative rendered content
frames for the script-and-treatment approval package. Show the real proposed
concept, palette, typography, layout and evidence density beside the segment
they explain. Use additional views for consequential visual differences, not
an image quota or a mandatory full storyboard. A title card or palette alone
is insufficient. A plain recording may use a representative real capture.
An explicitly text-only request remains text-only: write its narration as
words meant to be spoken, without code formatting, and claim only what the
evidence shows. Fit the script to the requested duration at about 2.5 spoken
words per second, and make the first sentence the specific result the
evidence shows (what was skipped, changed or failed), not a status line or
generic label such as "dry run" or "nothing was written". State why something happened, or that nothing happened, only
when the evidence shows it; otherwise report what was observed without a
cause. In a text-only or settled-direction reply, name no install,
package or library setup the user did not ask for, give a next step in the
evidence's own words with every alternative it offers, and add no
characterization the evidence does not make, including what a behavior
protects, prevents or is for.

Before that approval, compose only the required static samples and perform
their supporting discovery. Do not synthesize full narration, build the
complete timeline or render a video to obtain the samples. Apply upstream
design methods within this boundary. A still makes appearance judgeable, not
motion or runtime behavior.

Describe the overall creative treatment in readable prose: the central idea, format, visual style, palette, energy and pacing, recurring visual elements, and how the design makes the argument understandable. Explain what the designs primarily revolve around and how the opening develops toward the payoff. Choose these for the subject and audience, not a fixed house example. Use the selected upstream style as the implementation vocabulary, with explicit user art direction taking precedence where that workflow permits it.

Before storyboarding an authored film or composed hybrid, inspect a finished product demo as a moving sequence, reusing an available reference when suitable. Identify one concrete directing behavior with timecodes: how a real action or persistent object controls framing, focus or the handoff to its consequence. Apply that behavior to this film's actual evidence. A palette, isolated screenshot or written description of the reference is not sufficient. Record the reference and transferable behavior in the existing production record. This is part of Design, not an additional approval or review round.

Storyboard the visual argument before drafting full narration. For each beat, identify the observation the audience sees and the inference it enables. If a beat adds neither, remove it. In the existing shot list, name the evidence object, its visible change, the decisive native-resolution region, the attention move and the connection into the next beat. Establish enough context to identify the real surface, focus on the consequential action or result, then restore context when the next action needs it. State what disappears or is dimmed so the viewer follows one focal object. Specify enough to build the shot, not just "show code" or "use an animated diagram."

Choose the surface for that observation:

- Real capture for behavior, interactions and produced artifacts.
- Accurate source-derived code for implementation. Keep file/function context, select only the decisive region and emphasize the relevant line or token as it is discussed. Disclose omissions without altering source.
- A source-backed diagram when a path, relationship or state change is the observation. Trace the actual path progressively rather than displaying a taxonomy.
- A measured comparison for results, retaining units, baseline and context.
- Sparse typography for a question, short quotation or conclusion, not a substitute for available evidence.

Use actual editor capture when editor interaction or navigation is evidence, or when explicitly requested. Explaining implementation does not require file-tree travel or a full workbench. Route genuine editor/browser capture through `cue-synced-demo`. Generated code and diagrams explain evidence, never pretend to be a recorded run.

Follow technical-illustration's comparison guidance for current/proposed UI,
before/after evidence and reveal controls. Compare matching subjects, data
and framing. Keep Current captures untouched and annotate Proposed only.
When paired moving recordings are requested, use purposeful reversible reveals
of those recordings rather than substituting stills or an unrelated hybrid.

A coherent scene may contain several views, and a continuous view may support several spoken lines. Choose cuts where the evidence or inference changes. Do not impose a shot count, a new layout for every sentence or a fixed shot-duration ceiling. Retain reading time when inspecting the artifact matters.

When a sequence follows a document, operation or comparison, carry the recognizable evidence object and its spatial anchors through the changes. Use motion to expose how an input relates to a result, not merely to introduce containers, titles or arrows. Design capture-to-explanation and explanation-to-capture handoffs around the evidence they share, without fabricating continuous action across different states. Avoid removing an artifact and bringing it back solely to restate its premise or recap the same payoff. A boundary label or settling question can update the current evidence view instead of becoming another scene.

The picture proves, compares, exposes or traces. The voice supplies the reasoning and significance. Do not paste the narration into panels and read it. For document-heavy subjects, establish the artifact, isolate the exact premise that matters, then carry that premise into a consequence or relationship. If captured text is too small, present a readable verbatim excerpt linked to its visible source region, keeping its line breaks and marking any omitted lines, rather than enlarging captured pixels or retaining a dense full-window view. Avoid a run of identical quote panels or unrelated diagrams.

Plan non-speech time against the continuous soundtrack, including intervals spanning cuts. Give each hold a specific readable evidence target, necessary action or consequential result, with time to inspect it. A cut does not reset a wait, and decorative movement does not make one useful.

When a reference is accepted, transfer its explanatory functions: what it selects, reveals, emphasizes and removes, how it changes focus, and where it lands the payoff. Palette and fonts alone do not reproduce the treatment. Before extending the sequence, review adjacent views with narration muted: the evidence and intended change must remain intelligible.

### Compare directions while the direction is open

Compare directions only when Design leaves the route or the look undecided, before full narration. Propose the audience, governing claim, evidence and scope in the same briefing as the options rather than in a separate confirmation round before them. A direction the user already named, a text-only request and a narrow revision skip the comparison and take the lightest path that fits; the narration, evidence and review checks they need still apply. Storyboard and script only the chosen direction.

Fix the audience, outcome, scope, facts, viewing conditions and required proof once, in one shared discovery pass, for every option. Options that cover more or less of the subject answer a scope question, not a direction question: recommend the scope in discovery and compare directions within it. If the story is open, the options take genuinely different routes to the same payoff, such as result first against mechanism first. If only the look is open, they show the same moment in different treatments. State which question the comparison settles.

Offer at least two options, choosing how many from the subject, the audience and the questions still open. Each option beyond the second answers a materially different question, and its preview work comes out of the same budget. For each option give the exact opening line, the payoff, three beats, which real evidence appears where, one or two frames of real content at realistic density with one focal object and restrained annotation (where a frame is described in words, quote the exact evidence lines it shows), and its main tradeoff and production effort. Capture-led options show real captured output, reusing the captures and command output discovery already holds rather than recording them again. Add a silent HyperFrames sample of 3 to 6 seconds only when timing or a handoff is the choice and stills cannot settle it, at the same moment, length and fidelity for each option.

Present the options side by side in the HTML briefing, or the format the user asked for, with one recommendation tied to comprehension, proof or production cost. The user can choose one, combine them, ask for a refinement or name a direction of their own.

Keep previews cheap. Reuse existing evidence and assets, vary only the shots the comparison needs and default to one still per option. Build the stills as plain HTML and CSS on the selected frame preset, with registry blocks or a library from `references/libraries.md` in `technical-demo-production` only when one is already in the film workspace. Do not browse the catalog, add blocks or read command help during previews, and name the block or library production would load instead. Put every option's still in one HyperFrames project as consecutive one-second clips from one shared template, so the options differ only where the comparison does. Then run one `hyperframes snapshot` with `--at` set to one timestamp per clip and one `hyperframes check` on that project, in a single command, so the browser starts once for all of the options. Inspect the snapshot images and fix a failing still once. If it still fails, present that option as an outline. Write the briefing HTML directly in `design-writing`'s shared style, without generator or validation scripts, and take its phone, desktop and dark-mode screenshots in one command. Use the installed HyperFrames, and write no full narration, full timeline or final render, and install nothing. The budget is 5 minutes of preview work unless the user sets another. Before the first preview step, add up the planned minutes of every step, including discovery, reference inspection, capture and sample inspection, and turn what does not fit into outlines. Every tool call is a step, including a read, an inspection, a clock check or a task-list update. Take each elapsed reading inside a preview step's own command, never as a step of its own, and start another step only when the latest reading leaves time for it; once the budget is spent start nothing further. A budget under 3 minutes covers outlines only: skip stills, samples and new discovery, make the first preview step one command that writes the whole outline briefing (every option's outline and the recommendation, from the evidence discovery already holds) and reads the elapsed time, and let later steps only fill it in while time remains. Inspect every sample before showing it, and when the budget is spent present the usable stills and outlines. Report the actual elapsed time and paid usage in the reply that presents the briefing, including any measured overrun, and write `not measured` for either one when no clock or usage figure is available rather than leaving it out.

Record the choice in the production record as an editable direction, with the fields `technical-demo-production` lists. Choosing is a design decision: the chosen frame goes into the script-and-treatment approval, and production and voice keep their own approvals.

## 3. Approve

Before presenting a script or material revision, check every claim against its exact source passage rather than notes or summaries. For comparisons, verify both inputs and both outcomes. Do not call inputs equivalent because they share one property. Explicitly invoke `reasoning-first-narration` on the full script. Rerun its opening hook check and confirm the named payoff scene and closing callback exist.

Apply its whole-script first-listen check with the actual planned screen
sequence. Context must precede unfamiliar mechanism, each explanation must
have a concrete referent and consequence, and sections must form one natural
spoken argument. Accurate, short release-note sentences do not pass merely
because they cover the features. Preserve meaningful substance and selected
scope while giving ideas room to breathe. Resolve a real coverage/duration
conflict with the user rather than packing more concepts into each utterance.

Check the whole argument, not a scene template. A cold viewer must understand the question, evidence, mechanism and consequence at the depth needed for the promised outcome. If core sections can be reordered without breaking the reasoning, they are probably a catalog. Cut repeated orientation and explanation. Keep an example subordinate to the subject rather than turning it into a domain tutorial. Budget the spoken script near the middle of any requested word range, count only spoken words, and revise it into range before presenting it. Transition edits cannot repair a missing argument. Record any proposed substitution of illustration for required evidence and its reason in production notes. Obtain approval for the changed proof or scope, and drop or reword any behavioral claim the illustration cannot prove. Approval does not turn an illustration into observed execution.

Open the briefing with the whole film: its audience, purpose, governing idea,
selected scope, creative treatment and how the story develops toward its
payoff. Give this overview visual priority before the segment-by-segment
detail. A list of scenes or a palette description alone does not establish
what the reviewer should expect.

Then present human-readable segments in story order. Give each a meaningful
heading and a short description of what happens, why it belongs, what the
viewer sees change and how it follows the preceding segment. Place the exact
narration beside it in a clearly separate spoken-text block. Close the briefing
with a briefer synthesis of the film's intended effect, selected treatment,
scope and actual approval decision. Keep this framing outside the spoken
script and preserve its wording. Make the film imaginable without decoding
a shot table. Keep `HOOK`, `HOOK RATIONALE`, `PAYOFF`, frame counts, component
names and rendering commands in production material.

Invoke `design-writing` for the approval briefing and follow its shared HTML
guidance: a standalone, component-based reading copy with light/dark controls,
an overview, exact narration beside inspected visuals and a shorter closing
decision. Explicit user formats take precedence. Keep the director's story
and approval ownership, not a specification-delivery manifest.
Use `reasoning-first-writing` for other substantive documentation and delivery
prose. `reasoning-first-narration` loads that foundation for speech.
Invoke `narrative-transitions` on the sequence and check its boundaries together.
These methods shape one approval package, not additional approval rounds.
Preserve approved wording during production. A visual-only revision does not
trigger a new script-writing pass.

Present the treatment, segment descriptions, verbatim narration, inspected representative stills, evidence and delivery choices as one coherent approval package before expensive production. When a direction comparison ran, the package carries the chosen direction and its frame. Put each still beside its relevant segment so the user can judge the words and look together. Explain the applicable production gates once in that package, not in spoken narration. Only clear user approval counts. Feedback, questions, coordinator or autopilot permission do not replace it. Record the user's exact approval, time, script SHA-256, visual/sample revisions, scope and voice conditions. Agreement with the wording alone does not settle an unresolved visual direction. Compare those inputs before production that consumes them. Reuse valid approval across sessions and checkpoints. A material change returns the affected script or sample for approval, retaining unchanged work. Continue independent preparation while approval is pending without building the full production. Production permission is not listening-based voice approval.

## 4. Produce

The promptlings installer owns the demo toolchain (Python, Node.js, Playwright CLI and its browser, HyperFrames, FFmpeg, diff2html, VS Code with Demo Time, vscode-playwright, Word or LibreOffice, Poppler and their upstream skills). Assume it is installed. If an installed tool fails or is absent, report its exact error and direct the user to rerun the promptlings installer. Do not repair the machine or replace real evidence with slides because setup failed. Prepare only what is production-specific: the subject application, demo data, authentication, the approved voice and assets.

Continue the selected route and treatment without a second briefing. Select existing components before writing scene internals: on the HyperFrames route the selected frame preset and registry blocks, on the Remotion route the catalog in `technical-demo-production`. When a shot needs a behavior no registry block or runtime adapter provides, look it up in `references/libraries.md` in `technical-demo-production` and use the listed library at its pinned revision, with its license and notices, before writing animation code. Preserve the selected style across imports. Write custom code for a demonstrated gap, not for animations or visual primitives already available. Record versions, licenses and asset requirements. Keep dependencies, captures, generated media and renders outside the Promptlings repository and installed skills.

After script and visual approval, make the complete playable timeline the first full-production target, using the selected route's existing preview rather than building another preview application. Reuse the accepted treatment and useful sample source. Keep recorded footage, authored content and the actual soundtrack together so framing, motion and joins can be reviewed without exporting intermediate image sequences. The early representative samples do not add an exhaustive gallery or replace moving review.

Use the selected route's existing CLI, configuration or public APIs, following the production skill's rendering guidance. Choose task-specific commands or ad hoc code in the external production workspace when needed, without introducing a repository-owned renderer or mandatory job format. Ordinary footage, overlays, crops and transitions belong in the composition. Reuse the browser and bundle for related outputs where the chosen tool supports it. Batch selected native-resolution review frames rather than launching a compositor for each frame. Render the required video after moving review. Do not substitute preview availability for delivery.

On the Remotion route, apply the production skill's measured practices: version-matched `@remotion/media` footage, pinned Headless Shell, default browser graphics, a real bounded hardware-encoding probe with CPU fallback only when hardware is unavailable, never a re-render for a failed final write, and workers selected for current host capacity. A verified unchanged bundle can serve later props-only jobs. On every route, reuse installed packages and the prepared browser, resolving their locations explicitly. Prepare only additional subject-specific dependencies during production. Do not install CUDA or drivers, or assume one machine's GPU settings apply elsewhere. Keep progress live, own the processes started for this production, verify their shutdown after cancellation or failure, render each cut to a new versioned filename, and retain the evidence. Verify the actual rendered media instead of adding repository scripts or tests.

Use real browser/window capture for required runtime evidence, and real editor capture when Design selected editor interaction as evidence, through the established capture specialists `cue-synced-demo` names rather than a hand-built recorder. Add only the minimal glue it describes, such as the walkthrough pointer overlay. Ordinary footage edits such as holds, badges, cuts and crossfades do not by themselves require a composed route. Invoke `cue-synced-demo` for event-bound footage and narration timing, not as the universal composition workflow. After privacy and capture-readiness checks, record the first authorized workflow run as both rehearsal and a candidate take. Retain usable footage and retake only affected sections when state and continuity permit. Reserve separate rehearsal for irreversible, difficult-to-reset or one-shot actions, using the skill's safe rehearsal procedure.

For synthetic speech explicitly invoke `tts-setup` and require its listening-based sample acceptance before full synthesis. Voice, provider, private-text transfer and costs are user decisions. Reuse accepted setups and existing specialists. Keep application flows, selectors and authentication project-local.

Review the playable timeline with its actual audio, including the relevant capture/authored joins. Use selected native-resolution stills to resolve specific legibility or alignment questions during that review, not as a separate exhaustive review phase. Judge evidence legibility, focus, depth, treatment and audio/visual joins. Use the approved treatment and existing representative-scene feedback when still applicable. Ask for a separate representative-scene decision only when the treatment is materially new or unresolved, rather than making every iteration wait at another gate. Reuse unchanged assets and make targeted revisions instead of using full renders to discover storyboard defects.

## 5. Review and revise

Combine encoded-output checks and visual/audio critique into one review of the delivered file. Fixed-count self-critique rounds are replaced by issue-driven revision. Do not manufacture defects or add a separate reviewer to fill a round count. The route's motion rules and review checks still apply. When motion reads as wrong, name the symptom and cause with `animation-principles`, then fix it within the route's rules. Stop when the agreed checks pass and this review identifies no blocking defect.

Inspect the final encoded output, scene/event frames, cuts and joins. Listen through it with the visuals. Scan the final file for notifications and personal data. Check narrated artifacts, labels and formats against the visible evidence. Separately assess application correctness, media timing/quality and communication. Repeat the narration-muted visual review on the encoded scenes, not just the storyboard. Check evidence legibility, attention cues, useful visual changes and whether the accepted reference's explanatory functions survived production.

For feedback at any stage, name the claim, beat or visual choice it touches, revise the smallest sample that shows it, show that revised sample before rendering a new full cut, and check the neighbouring transitions and later approvals. Reuse unchanged evidence, script and assets as they are. Return only a material change to the approved script, scope or treatment for approval, and only the affected part. Review ends when the agreed checks pass and no blocking defect remains.

Check the retained evidence for important meaning omitted or oversimplified. Fix the earliest defective stage and only its affected consumers. Reuse unchanged source, audio and recordings, and render from originals after timing changes. Run the checks affected by the change and inspect its joins. Reinvoke narration for material script changes, not for an unchanged script. Save full command results once and inspect those results without rerunning the command merely to format its output. Re-encode and verify the exact final file when its content changes.

## 6. Deliver

Provide the reviewed video and approved script, with timing/check results and rerun instructions in linked or attached production artifacts. Keep the delivery message to the result and required user action rather than reciting those records. Record who actually watched and listened to the exact final file and their review coverage. Still inspection, format checks and audio hashes do not satisfy moving-output review. Do not describe a file as a finished, reviewed cut when that required review was skipped. If the review cannot be performed, report the exact missing capability and preserve the file as a preview. The demo counts as accepted only after a person has watched and listened to the exact final file. After the producer's required review, present it positively as a request for action, for example: "Here's the finished cut, ready for your review. Please watch it and confirm or send changes." Do not lead with negative qualifiers such as "nobody has watched it", "unwatched" or "not accepted", and do not repeat the review status in follow-ups. Parent authorization or passing mechanical checks cannot substitute for that review. Rendering success is not audiovisual acceptance.

Keep secrets, private data, unrelated windows/tabs, account details and notifications out of recordings and service requests. Capture the intended viewport or window at native dimensions, not a full desktop cropped later. Do not upscale. Choose captions and mastering for the audience and destination. Stop on failed required evidence, invalid speech or timing failures, and obtain approval before material scope or quality compromises.
