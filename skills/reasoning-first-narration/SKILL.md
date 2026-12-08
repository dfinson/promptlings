---
name: reasoning-first-narration
description: Write or revise natural spoken explanations for technical demos, walkthroughs, presentations, and complex topics. Preserve the source's reasoning, evidence, meaning, and attribution. Supports human delivery, teleprompters, and TTS.
---

# Reasoning-First Narration

## Goal and shared foundation

Produce conversational narration that develops an explanation instead of announcing conclusions, from supplied material, an approved storyboard, verified research or directly observable evidence. Do not imitate a named person's mannerisms without a supplied voice profile.

Before drafting or revising, invoke `reasoning-first-writing` through the host's skill mechanism (or read its `SKILL.md` through its documented discovery location) and apply its evidence, meaning, attribution, reasoning and language rules. If it cannot be loaded, report the missing dependency and stop; do not install it or substitute another editor.

This skill adds spoken delivery and visual truth. Within source accuracy, substance, attribution and scope, prioritize first-listen comprehension and narrative flow over brevity or a feature inventory. When required coverage cannot fit the requested duration, return that tradeoff to the director instead of silently dropping scope or racing through it. The target is a knowledgeable engineer naturally walking colleagues through what they see; accurate short sentences can still sound like compressed release notes.

## Opening hook

When narration opens a demo, walkthrough, video or talk, its first spoken lines must be a hook: a few sentences that make this audience care by opening a gap the piece later closes. Without an explicit hook, technical narration drifts into a definition, an agenda or a feature list.

Hook types to choose from, with the condition under which each fails:

| Type | Fails when |
| --- | --- |
| Concrete case: a real user, input or failure carried to its outcome | The case is generic or unrelated to the main argument |
| End result first: the finished output before any mechanism | It opens on setup, installation or a file listing |
| Stakes: what the problem costs this audience | The cost is abstract |
| Surprising result: a supported outcome the viewer would not predict | The piece never explains it |
| Answerable question the piece answers | It is vague or rhetorical |
| Before and after | It needs background the viewer lacks |

The hook passes only when every item holds:

1. It names a specific user, case, result or problem rather than a product category.
2. It fits within the first two spoken sentences, about 35 words.
3. It opens a gap (a question, stakes or an unexplained result) rather than summarizing the piece.
4. The sources support every claim in it. Overpromising fails.
5. A named later scene pays it off, and the close calls back to it.
6. It uses none of the failing openings below.

Failing openings: a definition of the subject ("X is a..."), a greeting or self-introduction, an agenda or "in this video", a runtime promise, a repository or folder tour, a list of features or components, and background scene-setting before the stakes.

These examples show variety. They are illustrative only; never reuse their wording.

- Case: "One pull request changed how four layers talk to each other. The reviewer had ten minutes to understand all four."
- Result: "Everything in this video, from script to voice, came from a pull request the agent had never seen."
- Question: "Why does a one-line configuration change need three reviewers?"

## Gates

### G1. Inputs, scope and mode

- For an edit, keep effective wording unless the request or a failed rule calls for revision. Request missing factual material instead of inventing it.
- Select one delivery mode: explicit TTS, then explicit teleprompter, then explicit human live or recorded; otherwise human recorded.
- Keep the audience's established knowledge level; explain terms only when teaching is requested or comprehension depends on it.

### G2. Visual and argument fidelity

- Preserve the source's meaningful argument sequence, constraints, uncertainty, ownership, and technical distinctions under the foundation's rules.
- Describe an action, visual, state change, or result as shown only when the source or storyboard confirms viewers will see it. Describe other supported information as background.
- Never narrate an unsupplied click, navigation step, or mouse movement. Storyboard intent is not proof that capture succeeded. Do not turn planned footage or unexecuted tests into observed results.
- Use ordinary spoken language and exact domain terms. Do not add jokes, filler words, artificial hesitations, manufactured doubts, or a personality performance.

### G3. Spoken text

- Orient before each unfamiliar detail: what the listener is looking at, why it matters, then mechanism and consequence. Name the visible object rather than an ambiguous "this".
- One consequential thought at a time, in natural sentences with contractions and varied length. Split overloaded utterances at real idea boundaries without losing the causal link. Word counts do not prove comprehensibility.
- State the situation before the action it prompts: the need, then the action, then its effect. Explain what a feature does on its own before its options.
- Introduce every name and term before relying on it (people, firms, products, features, screen regions such as "the side list", placeholder conventions) with a short spoken introduction or by showing it while named. Do not assume the listener read the storyboard or heard an earlier scene.
- Connect each change to why it matters and to the next visible step, reusing the same terms for the same objects; avoid chains of isolated feature announcements. Distinguish baseline behavior from the new contribution.
- Give a new idea and its on-screen evidence time to land; coordinate inspection holds with the production owner instead of filling every pause.
- Remove unnecessary repetition and section recaps; keep a useful hook payoff.
- Exclude, case-insensitive: "let's dive in", "without further ado", "it is important to note", "we will now proceed", "this functionality enables", "game-changing", "seamless", "in summary". Replace filler with precise information, not a synonym.
- Do not insert a scripted "Not X, not Y, but Z" sequence; keep supported contrasts.

### G4. Delivery

- **TTS and teleprompter:** spoken words only. No bracketed cues, fake hesitations, SSML or engine controls unless the user specifies the engine and its syntax.
- **Human live or recording:** use `[beat]`, `[pause]` or `[hold for screen]` only when the user or storyboard requests them.
- Pronunciation, synthesis, timing, capture, captions and audio review stay with the production owner. When it requests separate caption and spoken fields, apply spoken-only rules to the spoken field. Never feed editing notes to TTS.

### G5. Release

Recheck the foundation, hook, visual and argument sequence, spoken text and delivery. Then run one whole-script first-listen pass at spoken pace against the screen sequence:

- Can a listener new to the work identify the object, follow what changes, understand the consequence and connect each section to the story without rereading?
- Has every action line been preceded by the situation that prompts it?
- Was every name, term, placeholder or screen region introduced at or before first use?
- Do setup and transitions hold?

If accurate prose still reads like compressed release notes, rewrite the affected passage now. This is script review, not another approval stage or permission for early full synthesis; produced speech must still be listened to with its visuals by the production owner. Remove or qualify unsupported claims; if no usable explanation remains, return the specific missing evidence. Return the complete narration without a preface unless requested; a missing dependency or evidence gap is a status response, not script.

## Example

Unconnected: "The adviser wants the introduction to read better, so he asks the assistant to improve it."

Connected, only when supported: "If the adviser isn't happy with how a section reads, he can ask the assistant to improve it. On its own, Improve rewrites the section in place. He can also give it an instruction, such as making it shorter."

Keep a source's natural voice when no change is needed ("I kept implementing while the earlier part was still under review") rather than recasting it as "implementation proceeded in parallel with the review process".
