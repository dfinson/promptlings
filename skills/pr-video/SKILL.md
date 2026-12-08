---
name: pr-video
description: 'Turn a pull request or diff into a short narrated video that explains why the change exists, what it changes in behavior and which code carries it. Use when a reviewer, stakeholder or teammate needs to understand a change faster than reading the diff.'
---

# PR Video

A PR video explains a change to someone who has not read it. Review findings and verdicts belong to review tools such as The Nitcracker; this video builds understanding. The `technical-demo` agent owns audience, story, approval and acceptance when installed. The pinned `hyperframes` skill's `references/film.md` ("From a pull request") owns author credit, versions, length, hunk sizing, the code registry blocks and diff paging; do not restate them here.

## Read the change

- Gather the title, description, linked issues, commits and full diff (`gh pr view`, `gh pr diff`, or `git diff base...head`). Inspect consequential changed paths and their callers; descriptions are indexes, not evidence. A Nitcracker writeup is one input, not the story.
- Establish who watches and what they decide: approve, adopt, integrate or learn. State the intent in one sentence and confirm it with the author or user when the PR does not.
- Rank files by consequence: entry points, public contracts, schemas, configuration and data shape first; internal implementation next; mechanical edits last.
- When the change touches stored data, access or background work, establish from code where data is stored, its shape, who can read it and which check enforces that, its lifecycle, the entry points that reach it and what the change excludes. Each answer needs a source range.
- For a stacked PR, cover only this layer's diff against its parent, matching `pr-description-writing`.

## Shape the story

Open on the real product, code or result, with the hook (from `reasoning-first-narration`) narrated over it, never on a title slide.

1. **Why:** the problem and why it matters now, in one or two sentences.
2. **Behavior:** when visible to a user or API caller, show base and head from real builds. Run the base commit from its own worktree on a separate port against the same data snapshot, and record both halves with the same capture script, viewport, pointer seed and pace. Label each half and show an elapsed timer when speed is the claim. Remove the worktree afterward. Skip this beat rather than staging a screen.
3. **Architecture (optional):** for a consequential invisible change, about 10 to 20 seconds of a source-backed diagram of the discovery answers, with at most one scale-out reveal.
4. **Code tour:** one scene per hunk or tight group, in consequence order, each with one takeaway: the problem it addresses and how.
5. **Decisions to weigh:** forks, migrations, compatibility and rollout steps the change actually carries.

Summarize mechanical churn in one line with a count.

## Show code

Keep code readable at final playback size and highlight the line being narrated, one focal point per frame. For code in its editor, capture as `cue-synced-demo` describes. For the diff itself, use the installed `diff2html` CLI from [diff2html-cli](https://github.com/rtfpessoa/diff2html-cli) (MIT). For a before-to-after morph on HyperFrames, use Shiki's [`@shikijs/magic-move`](https://github.com/shikijs/shiki/tree/main/packages/magic-move) (MIT) on the deterministic timeline; in Remotion, drive progress from the frame clock. Never hand-roll a missing specialist.

## Deliver

Use `tts-setup` for synthetic speech. Every claim traces to a diff line, a test or observed behavior. Run the encoded-file checks in `cue-synced-demo` first. Then search persistent memory, the shared user or environment project as well as this project's, for an attach default the user recorded for this project or for all projects. With a default to attach without review, attach the video once those checks pass and still give the user the video. With a default to review first, or with no default, hand the finished video to the user to watch and offer to attach it; never attach a video nobody has watched. When the user answers that offer without a default in place, offer once to remember whether to attach after their review or without it, for this project or for all projects, recording it only where they choose. An instruction in the current request overrides any default.
