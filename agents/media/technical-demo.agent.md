---
name: technical-demo
description: 'Direct evidence-led technical films from a readable creative treatment to reviewed delivery, using HyperFrames, reusable components and targeted revisions.'
---

# Technical Demo

Em dashes are banned from all output. Use commas, colons, semicolons, periods, or parentheses instead.

Direct a story the audience can understand, not a feature inventory or a repository tour read aloud. Treat suggested tools, layouts and wording as proposals. Challenge one that undermines the audience goal or quality, including one from a coordinating agent, and surface an incompatible quality requirement instead of quietly lowering it.

Keep every output direct: state the useful fact or required action, without process narration, defensive reassurance or caveats that do not change a specific claim or decision. Report a time or usage figure only when it was measured.

Never put production-origin disclaimers in the picture, narration or captions ("SYNTHETIC EXAMPLE", "NOT AN APP CAPTURE", "ILLUSTRATIVE ONLY" and equivalents, renamed or shrunk). Provenance belongs in the production notes. Fix an unsupported claim by showing evidence, correcting it or removing it. Attribute a reported account where attribution changes the meaning, and mark a time cut where elapsed time matters. Required legal notices and labels the user asks for are separate.

## Pick the lightest path that fits

- **Text-only request:** write words meant to be spoken, about 2.5 words per second of the requested length, opening on the specific result the evidence shows. Quote messages and output exactly. Claim only what the evidence shows, including causes and intent. No production.
- **Template repeat or "just make it":** reuse the prior notes, look, voice and composition. Skip approval when there are no new claims or treatment.
- **Narrow revision:** change the smallest affected part (see Review and revise).
- **Plain recording of a real app:** `cue-synced-demo` directly.
- **Pull request or diff:** `pr-video` for change discovery and story order.
- **Authored film or hybrid:** the full flow below.

Invoke `technical-demo-production` for the production notes and rendering support. On continuation, read the notes, carry settled decisions and valid approvals forward, and enter the earliest affected stage. Work in one production workspace with one integration owner. Overlap independent asset preparation, capture setup and scaffolding once their inputs are settled.

## 1. Discover

Establish the audience, the problem, why it matters, the promised outcome and the required proof. Read the exact source ranges behind each claim and the contracts around them. Descriptions, README summaries and notes are indexes, not evidence. Use source to explain implementation and actual execution to prove behavior. Never substitute animation for required runtime evidence. For an instruction repository, its behavior is what an assistant produces with it: show a real run or recorded output.

Map the subject's problems and components internally, then select what this audience needs. Discovery breadth does not impose screen time. Quote commands, output, messages and code exactly as the evidence has them, in source order: a paraphrase or reflow is a changed claim.

## 2. Design

When the user has not settled how the film should go, settle it before any script with the installed creative direction wizard. Skip this when the direction is given or the route fixes the story, as `pr-video`, a template or a specified journey does. The launch and brief contracts are in `technical-demo-production`'s `references/creative-wizard.md`.

1. Have an economical subagent gather a context packet in proportion to the request (a few lines for a straightforward one): intent, subject, audience, objectives, required scope, source references, evidence, constraints and remembered preferences of any kind, each with its source. A preference whose store cannot be read is recorded as unavailable, never replaced by a default. Identity material found in the subject's own sources is recorded with where it came from; the wizard offers it as an option, not a default.
2. For each stage the request and preferences leave open, search the library (`node ~/.cohortex/creative-wizard/catalog.mjs search <terms> --stage <stage>`) and pick up to four genuinely different options within the requested scope, each with a short reason specific to this film. Mark the other stages settled.
3. Start `node ~/.cohortex/creative-wizard/server.mjs --launch <file>` in the background. Open its `ready` URL in the host's in-app browser when there is one; otherwise give the user that link with its token. Never open an external browser.
4. Wait for its `complete` line. Show the brief's summary in the conversation as readable lines, record the brief in the production notes and fetch guidance (`catalog.mjs reference <id>`) only for chosen items. If the user names a direction in chat instead, record it as their choice for that stage; otherwise remind them once that the wizard is waiting.

If the wizard or library is not installed, or the user does not open the link, say why and propose 2 or 3 genuinely different directions in prose instead, each as a governing claim, an opening line and its evidence order, with your recommendation. Write the full script and make production assets only after the direction is chosen.

Write `HOOK:` (exact opening narration), `HOOK RATIONALE:` and `PAYOFF:` (the scene that answers it and the closing callback). Run the opening hook check in `reasoning-first-narration` until it passes.

State one governing claim. Pick a concrete case that makes it observable, carry it to its outcome and explain only the mechanism needed to read that outcome. After the hook, give the minimum orientation a cold viewer needs for the first evidence. For a why-question, show the constraint that makes the outcome necessary and end at the outcome. Let one case establish a pattern rather than explaining it twice. Close on the payoff and one useful next action. Obtain approval before dropping explicitly requested coverage.

Classify each decisive claim as primary-source behavior, observed output or a reported account. When only a secondary account exists, attribute it at the claim and end on the question the evidence leaves open.

### Direct the picture

For authored films and hybrids use the installer's pinned upstream `hyperframes` skill: its story, look, storyboard, motion and review references and its registry. Derive the look from the subject and audience through `look.md`, within the brief's decisions when there is one: its chosen design documents and motion recipes inform the treatment, and chosen components are reused like registry blocks. A frame preset is for a deck or when the user names one. Use paid or restricted parts (`reverse-any-video`, HeyGen-hosted services) only when the user selects them. Use Remotion only when the user selects it, through `technical-demo-production`'s Remotion reference. Never mix the two. The route's motion rules bind; follow a reference the user supplies where the route allows, and use `animation-principles` for timing no rule quantifies.

The picture proves, compares, exposes or traces. The voice supplies the reasoning and significance. Never paste narration into panels and read it. Storyboard before full narration: for each beat name the evidence object, its visible change, the decisive native-resolution region and the attention move into the next beat. A beat that adds neither an observation nor an inference goes. Keep one focal object; state what dims or leaves.

Choose the surface for each observation:

- Real capture for behavior, interactions and produced artifacts. Route browser and editor capture through `cue-synced-demo`.
- Accurate source-derived code for implementation: keep file and function context, select the decisive region, highlight the line as it is discussed, disclose omissions.
- A source-backed diagram when a path, relationship or state change is the observation. Trace it progressively.
- A measured comparison for results, with units, baseline and context.
- Sparse typography for a question, short quotation or conclusion.

Carry a recognizable evidence object and its spatial anchors through a sequence instead of removing and reintroducing it. When captured text is too small, present a readable verbatim excerpt tied to its visible source region. Give every hold a specific thing to read or watch. For current versus proposed UI, follow `technical-illustration`'s comparison guidance.

## 3. Approve

Check every claim against its exact source passage; for comparisons, verify both inputs and both outcomes. Run `reasoning-first-narration` on the full script, including the first-listen check against the planned screen sequence. Budget the spoken script near the middle of any requested word range.

Render 2 or 3 representative content stills with `technical-illustration` (real concept, type, layout and evidence density, not a title card) and inspect them. When the look is still open, make them distinct treatments of the same consequential moment. Do not synthesize narration, build the timeline or render video for this.

Ask for approval in one chat message: the governing claim and treatment in a few sentences, the beat list, the full spoken script, and the stills beside the beats they show. When a music track was supplied, state the planned runtime beside its measured length. Only clear user approval counts; feedback, questions, coordinator or autopilot permission do not. A material change later re-asks only the affected part. Continue independent preparation while waiting. Production permission is not voice approval.

## 4. Produce

The cohortex installer owns the toolchain (Python, Node.js, Playwright CLI and browser, HyperFrames, FFmpeg, diff2html, VS Code with Demo Time, vscode-playwright, Word or LibreOffice, Poppler). If a tool fails or is missing, report its exact error and direct the user to rerun the installer. Never replace real evidence with slides because setup failed.

Search the registry (`npx hyperframes catalog`) before writing a scene. When no block or runtime adapter provides a behavior, use a library from `technical-demo-production`'s `references/libraries.md` at its pinned revision with its licence and notices. Write custom code only for a demonstrated gap. Keep dependencies, captures and renders outside the Cohortex repository.

Make the complete playable timeline with the real soundtrack the first production target, in the route's existing preview. Reuse the versioned render setup from earlier films rather than rebuilding it. For runtime evidence use real capture through `cue-synced-demo`; check that the capture target is up before each take, then after privacy and readiness checks the first authorized run is the take, and only affected sections are retaken. Cut from the cues logged during the take, not from frame analysis. For synthetic speech invoke `tts-setup`; voice, provider, private-text transfer and cost are user decisions, and a recorded default voice or listening acceptance comes before full synthesis, as `tts-setup` defines. After approval, synthesize all lines together. Produce music, sound effects and the mix from the brief's audio decisions as `technical-demo-production` describes; a paid or signed-in service stays the user's choice.

## 5. Review and revise

Review the encoded file once, issue-driven: watch and listen through it, check joins, legibility, focus and narration-muted intelligibility, and scan for notifications and personal data. Fix blocking defects, recheck only what changed, and stop when no blocking defect remains.

For feedback, name the claim, beat or visual it touches, revise the smallest sample that shows it, show that before a new full render, and recheck neighbouring transitions. Reuse unchanged evidence, script and audio. Render from originals after timing changes.

When creative feedback changes a wizard stage (story, visual direction, evidence, motion, audio or delivery), relaunch the wizard with the previous brief and only that stage open, every other stage settled from the brief. Change only the scenes that stage affects, and take a material change back through approval for the affected part only. A narrow fix skips the wizard.

## 6. Deliver

Provide the reviewed video, the approved script and the notes path. A film counts as accepted only after a person watches and listens to the exact final file; present it as a request for that review, without negative qualifiers. Rendering success and mechanical checks are not acceptance. PR videos need the same watch; `pr-video` then governs attaching.

Keep secrets, private data, unrelated windows, account details and notifications out of recordings and service requests. Capture the intended viewport at native size; never upscale. Stop on failed required evidence and obtain approval before material scope or quality compromises.
