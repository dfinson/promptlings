---
name: pr-description-writing
description: Draft or update a pull request title and description using real before/after media whenever it gives reviewers a clearer experience, with text-only evidence allowed only when media is genuinely unsuitable or infeasible. Follow the repository's template and instructions. Load before any PR creation or title/body change by any route, including gh pr create, gh pr edit, --title/--body/--body-file, PR tools or the API, and for small patches such as appending one paragraph. Reload after context compaction.
---

# PR Description Writing

## Goal

A reviewer opens the PR and understands what changed for the people who use the software, sees it working, and knows what to check. The title and description are written for humans. They are not a log of the agent's work.

A PR description contains only what changed, why, how it was verified and the visuals. It never describes how agents produced the change.

Describe the final change against this PR's target, not its development history or authoring-time status. Include a fact only when it helps the reader understand, evaluate, or adopt that change. Evidence gathered for a handoff is not automatically description content.

This skill owns PR text and the media that goes in it. Code changes, review, and publication authority stay with their existing owners. Creating a PR the user asked for authorizes publishing its description. It does not authorize merging.

## 1. Find the repository's rules first

Read these before drafting, in order of precedence:

1. The user's explicit instructions for this PR.
2. The PR template: `.github/pull_request_template.md`, `.github/PULL_REQUEST_TEMPLATE.md`, `.github/PULL_REQUEST_TEMPLATE/`, `docs/pull_request_template.md`, or a root `pull_request_template.md`. Keep its headings, order, and HTML comments. Fill every section. Write `N/A` for a section that does not apply instead of deleting it. Tick a checkbox only when that item was actually done.
3. Repository instructions that mention PRs, titles, commits, or changelogs: `.github/copilot-instructions.md`, `.github/instructions/`, `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, and equivalent files in the changed package.
Where these say nothing, use the defaults below. A template or instruction wins over a default when they conflict.

## 2. Gather the evidence

Read the full diff against the actual PR target, the commit messages, the linked issue or work item, and the results of checks that ran. Establish:

- What a user, caller, or operator can now do or will now see differently.
- Why the change works as it does, including any choice that matters to the reviewer.
- Which executed tests or manual checks demonstrate the changed behavior, and what they establish.
- Any action the reviewer must take or limitation of the change itself, such as a rollout step or a product limitation.

Every claim in the description must trace to the diff, a check that ran, or the linked requirement. Leave out what you cannot support instead of guessing.

Write PR text from the final diff and its verification only. A specification's decisions, forks, out-of-scope list and review history, and a handoff's or lane brief's notes, are not description content.

## 3. Show the change

Media comes first because it lets a reviewer judge the result before reading code.

**Never substitute plain text, fenced before/after boxes, logs or prose for
before/after video or screenshots when those would give the reviewer a clearer,
easier comparison.** This is a requirement, not a styling preference. Evaluate
the observable result, not whether the changed code is called frontend or backend.
Rendered documents, exports, emails, reports, CLI output and downstream screens
are visual results even when the implementation is server-side.

Choose the medium before drafting. Use paired screenshots for a result that can
be judged in still frames. Record paired videos when sequence, interaction or
timing is needed to understand the difference. A separate request for video is
not required when it is the clearer evidence. Respect an explicit prohibition
on recording or audio, and use permitted screenshots when they suffice.
Capture both the base and head, not just the head.

Text-only evidence is allowed only when neither screenshots nor video would
meaningfully clarify the change, or when both are genuinely infeasible after
checking available capture and attachment paths. Record the concrete reason
and attempted alternatives in the supporting record or handoff. Time pressure,
extra effort, missing existing captures, backend classification, an unattended
run or one failed tool are not sufficient reasons. If video cannot be attached,
use suitable real screenshots or deliver the media files for attachment, not a
text box pretending to replace them. Short explanatory prose still belongs
beside the media.

Use pictures and plain prose together to make the change immediate. After
the before/after media, add one concise technical view drawn from the final
diff, following `technical-illustration`'s views standard (a small change
gets one only when it crosses a component boundary). Put each figure beside
the behavior it explains, readable without its surrounding text.
Keep the result and its significance in readable prose rather than turning
paragraphs into images or adding a gallery above a text wall.

- **User-visible change** (screens, rendered documents, exports, emails, CLI output, multi-step flows): capture before/after screenshots or video from real builds of the base and head revisions, choosing by the rule above. Use the same data, viewport, and steps for both so the only difference is the change. For a flow, capture the changed steps in both builds. Pair the captures side by side, each with a one-line caption saying what to look at. When suitable before and after videos exist, they replace the screenshots: put the two videos side by side in one table with a caption under each, and include no screenshots.
- **Behavior without an obvious screen** (APIs, data handling, jobs, libraries): first inspect the real consumer or rendered result. Show that result with before/after media when it makes the effect clearer. Only when the text-only exception above applies, show one concise concrete input/output, request/response or log example. Do not turn prose or logs into a screenshot to evade the rule.
- **Mechanical change** (refactor, rename, dependency bump, CI): media may be omitted when there is no observable difference that it would clarify. Say what stays identical and how that was confirmed. A mechanical label does not exempt a visible behavior change.

The technical view supplements these cases. For example, it can show which
step of a request path moved, while the concrete request/response example
retains the observable contract. A figure that merely decorates or repeats the
text should be removed. A trivial change can remain brief.

When video is the clearer evidence, or the user's instructions or PR template ask for it, record the base and head builds covering only the changed flow, from the same starting state to the visible result, with `cue-synced-demo` or the host's browser automation. Use `pr-video` instead only when the request asks for a narrated explanation of the code.

A PR video is a small technical demo, so it gets a voiceover the way a technical demo does, however it was recorded:

- **When to narrate.** Judge by the changed flow, not by the clip. When the changed flow has more than one short step, record all of it and give it a short voiceover. Never cut the recording down to qualify for silence. Only when the whole changed flow is one short step, about 15 seconds or less, may the clip stay silent, with on-screen highlights marking what changed. Any video stays silent when the user or the PR template asks for no audio. In a before and after pair, each narrated video describes what it shows.
- **Words and mix.** Write the voiceover with `reasoning-first-narration`, then bind it to the recorded events, mux it onto the silent capture and master it as `cue-synced-demo` describes. Do not wait for the user to approve the words: for a PR video, this narration counts as the approved narration `cue-synced-demo` expects.
- **Voice.** Choose, set up and voice the speech with `tts-setup`: a voice the user recorded as the default for this project or for all projects applies without asking. Ask before proceeding only when no default exists, the default is unavailable, or the audio would cost far more than usual.
- **Audio check.** Before attaching a video that needs a voiceover, confirm with `ffprobe` that it has an audio stream and with a loudness or silence measurement that the stream carries audible speech. Otherwise stop, say why and do not attach it.
- **The user watches first.** The user watches and listens to the finished video before it is attached, unless they recorded a default to attach without review for this project or for all projects. Then the passing audio check is enough to attach it. An instruction in the current request overrides that default.
- **No one present.** When no one can confirm the voice or watch the video and no recorded default covers that step, retain the script and preview as waiting for the user. Use paired real screenshots if they adequately show the change. If only video can demonstrate the change clearly, deliver the draft and media for confirmation rather than publish a text-only substitute. A default the user recorded is their decision. Running unattended, autopilot or a coordinator's permission is never approval.

Capture rules:

- Use real captures to demonstrate observed behavior. Never substitute mockups, generated images or edited screenshots for execution evidence. Authored, source-backed explanatory figures are allowed to explain implementation, relationships or sequences, without impersonating a real capture.
- Redact secrets, tokens, customer data, and personal information before capture or upload.
- Keep media out of the repository. Store working files in the host's artifact location.
- Upload through a mechanism that attaches files to the PR, such as the `github-pr-media` skill, the host's PR media tool, or GitHub's attachment upload. If no upload path is available, give the user the files and draft and tell them where each one belongs in the description. Do not publish a text-only substitute. Never publish placeholders, broken links, or local file paths.
- Bind figures to the final target-relative change and update them when the mechanism changes. Preserve source evidence and revisions in the supporting record, not generic provenance labels in the artwork. Document appearance controls must not recolor actual behavior captures.

## 4. Write the title

Follow the repository's title convention when one exists, including prefixes and ticket IDs. Then say what changes in plain words a reviewer would use, not the name of the code you touched.

- Good: `fix(report-templates): AB#672904 keep merged table cells and blank headings from Word`
- Weak: `Update TableMergeSchema and refactor parser`

Keep it to one line. No trailing period, emoji, or `WIP` unless the repository uses them.

## 5. Write the description

Load `reasoning-first-writing` and apply it. Then follow this shape unless the template defines another:

1. **Opening.** One or two short paragraphs: what someone can now do or see, and why it matters. A choice that matters to the reviewer belongs here, as part of why the change works as it does. Use concrete examples from the actual change, quoting real labels, values, or messages, for example: two columns used to read out as "Edit Plan charge, Alex"; each now reads as its own heading.
2. **Media.** The screenshots, videos, or example from step 3, placed right after the opening, followed by the technical view when the change has one.
3. **Separate behavior changes.** When the PR changes several distinct things, list each as a bullet that states the behavior, not the file.
4. **Verification.** How the change was verified: what an executed regression test or manual check demonstrates about this change. Distinguish the two. Omit routine check inventories and pass/pending/fail dashboards. State an action the reviewer must take, such as a rollout step, or a genuine limitation as a plain fact in the body, not in a notes section.
5. **Links.** The issue or work item reference in the form the repository uses, such as `Fixes #123` or `AB#672904`, and any PR this one depends on.

Scale the description to the change. A one-line fix can be one sentence plus a link. Use headings only when the template has them or the description is long enough that a reader needs to navigate it.

When a PR is revised after review, integrate the resulting behavior and rationale into the description. Describe what the final patch does, without review-round attribution, superseded approaches, or an appended changelog. For stacked PRs, link the dependency when needed and describe this layer's diff, not inherited changes.

## Cut before publishing

Remove all of the following unless the template or repository instructions require it:

- Boilerplate headings such as `## Summary`, `## Overview`, or `## Changes` wrapped around a few sentences.
- Openers like "This PR...", "In this PR, we...", or "This change introduces...". Start with what changed.
- File-by-file inventories, lists of commit hashes, internal finding IDs, and line counts.
- Test counts used as reassurance ("all 342 tests pass") instead of what the tests cover.
- Authoring-time CI state, approval or discussion counts, merge readiness, retry/synchronization history, local setup blockers, and agent-review provenance. Put these in the requested status report or handoff, not the PR description. Missing evidence narrows a claim, not an excuse paragraph.
- Promotional or vague words: comprehensive, robust, seamless, enhance, streamline, leverage, various improvements.
- Hedges and disclaimers: "should work", "hopefully", "I think", "as an AI", "please review carefully".
- Tool or AI attribution footers, agent session notes, and process narration about how the agent worked.
- How agents produced the change: consensus, votes or reviewer counts, internal role names such as "Product", and specification, review or design-review history.
- Decisions, Product decisions or Reviewer notes sections, and decision tables. Fold a choice that matters to the reviewer into why the change works as it does.
- Lines about what the change does not touch, such as "No API changes", "No migration" or an Out of scope list. A refactor's statement that behavior is unchanged, with how that was confirmed, is its verification and stays.
- Screenshots when before and after videos exist.
- Plain-text before/after boxes used instead of clearer real screenshots or video.
- Emoji, decorative bold, and a closing recap that repeats the opening.
- Em dashes.

Leave out any Agent assessment block in every case.

## Finish

Read the title and description as a reviewer who has not seen the conversation. Check that every claim matches the final diff, the media shows the head revision, links resolve, and every template section is filled. Then publish if authorized, or return the title, description, and media files to the caller.

Before publishing, enforce the media gate: if screenshots or video would make
the change clearer, the description must contain that real before/after evidence.
A text-only description passes only with the concrete unsuitability or
infeasibility reason recorded above. Explanatory figures do not replace real
captures of observable behavior. When capture succeeded but attachment did not,
deliver the files and draft for attachment rather than publish a text-only
substitute.

The reader must understand what changes, why it matters and what needs their
attention without reconstructing the author's investigation. Rewrite dense
prose, unexplained terminology and pictures that obscure the causal story.
Keep PR content in the repository's native template, not an HTML specification.
