---
name: presenter-script
description: 'Write the suggested script a human uses to drive a live interactive experience: a scripted hook and close, say-act-wait-read cues for every mini-app stop, predict-then-run sequences, capture facilitation, video audio cues, timeboxes, priorities, fallbacks and rehearsal. Use when preparing a live talk, workshop, demo or review that a person presents from working models.'
---

# Presenter Script

This skill writes what the presenter says and does while driving an interactive experience live. The experience belongs to `interactive-experience`; the story and approval belong to `interactive-presentation`; narration for recorded video belongs to `reasoning-first-narration` and the video workflows.

Word in full only what must land exactly and cue the rest: reading verbatim breaks eye contact and improvising every line overruns. Apply `reasoning-first-narration` to the complete spoken path. Short cues must still let the presenter give context, point to a visible object, explain what changed and land its consequence; fully word an essential causal bridge when a cue would make the presenter reconstruct it.

## The driving loop

Every manipulation follows four moves:

1. **Say** what you are about to change and why ("I'll add 400 milliseconds to the middleware only").
2. **Act:** press the preset key or move the control, one change at a time.
3. **Wait** silently two to four seconds while the model responds; talking over the change hides it.
4. **Read** what happened and what it means, pointing at the focal element by name.

A beat that moves the model with no Read line is unfinished. Before handoff, walk the script at speaking pace with the screen sequence and rewrite passages a first-time listener could not follow, keeping the selected coverage.

## Structure

1. **Hook, fully scripted (30 to 60 seconds):** the question the first model will answer, written with `reasoning-first-narration` in live human mode, applying its hook check.
2. **Stop entries:** the stop's question, driving-loop cues per beat, the answer and the reset. Fully word definitions, numbers and claims with limits; cue the rest in three to eight words.
3. **Predict sequences** where the outcome is guessable.
4. **Exploration segments:** the question, two or three moves with their preset keys, a hard timebox, the answer and the reset.
5. **Capture prompts** where a later stop uses the room's answer.
6. **Video cues** with their audio mode.
7. **Transitions** between sections, following [Transitions](#transitions).
8. **Close, fully scripted (about 30 seconds):** call back to the hook's question, state the answer and the next action.
9. **Fallbacks:** one line for every live run and capture.

Bind each entry to its stop and beat identifier, so the presenter-view notes (the stop list's beat notes) and the script are the same text.

## Predict before you run

Predicting first is what produces the learning. For each predictable result:

1. Show the setup on its preset and say what will change, not the result.
2. Ask a concrete question with two or three named answers, never an open "what do you think".
3. Give at least five seconds of silent think time, then collect: hands for a gut check, a capture stop when a later stop uses the answer. In workshops, add thirty seconds with a neighbor and collect again.
4. Read back the split in numbers.
5. Run the model, then wait.
6. Name the match or mismatch with the room's call; when the room was wrong, stay on it.

## Capture facilitation

- Collect only what a later stop uses; otherwise ask with hands.
- Timebox aloud ("twenty seconds, pick one") and show the count on the stage aggregate.
- Name who enters it: the presenter in the presenter view or a facilitator at the stage controls.
- Give remote attendees their own moment in the Teams chat and read the count into the record.
- Low response: say the count, lower the stakes, proceed. Silent room: enter a scripted default as the facilitator's estimate, marked as such.
- Read back what the room chose before a model runs with it.

## Video cues

Write the audio mode on every video cue:

- **MUTED (default):** narrate in short phrases timed to what appears, adding what the picture cannot show; never read on-screen text aloud.
- **NARRATED:** only when the clip's own voice is the evidence. Introduce it, stay silent while it plays with captions on, debrief after.
- **AMBIENT:** when the sound is evidence. Say what to listen for, then pause two to three seconds after it plays.

For every clip, script the setup (why recorded, what it answers), the chapter keys used, the takeaway and the bridge back to the next live stop.

## Transitions

The presenter carries every turn, so each boundary needs a spoken bridge; if a listener would be lost without the stop title, the bridge is missing. Open each section from what the room already holds and move to what is new: bridge from the question the last stop answered or left open to the next stop's question, before touching its controls. Link by reason ("therefore", or "but" where the sources establish the tension), not sequence ("and then"). A recap is not a link, and a transition never adds a claim the sources do not support. Avoid read-out titles, slogans, agenda lines ("Next, I will talk about") and callbacks the audience must decode; a plain signpost is fine.

Crossing into code, start from the behavior just shown and name where it lives ("That rejection happens in the installer's name check"), establishing file and function before detail. Inside code, narrate one highlighted block at a time and name each new file or function as the view changes. Crossing out, carry the mechanism back to its consequence or the next question.

Audit all boundaries together: summarize each section in one sentence and check that the idea ending one becomes the known start of the next, then read the script aloud without titles. After any fix or reorder, re-check every boundary.

## Questions and failure

- Park questions with a named return point and answer them there.
- Audience-suggested values go in an exploration timebox with a spoken "last one".
- When something breaks, name it in one sentence, press the fallback key and continue; say what the failure teaches if it does. Never debug on stage.
- Reset in view and say so, so the room trusts the next run.

## Notation

| Cue | Meaning |
| --- | --- |
| `[queue/2]` | Entry for beat 2 of stop `queue` |
| `[~4:30]` | Target elapsed time |
| `[preset 3: overload]` | Press preset key 3; names the state it lands on |
| `[drag: arrival rate to 40/s]` | Direct manipulation with its landing value |
| `[run]`, `[step]`, `[pause]` | Transport keys `K`, `L`, `K` |
| `[wait 3s]` | Silent beat |
| `[predict: question / answer A / answer B]` | Opens a predict sequence |
| `[capture: stream, who enters, timebox]` | Records the room's answer to the named stream |
| `[read back]` | Say the captured split or result aloud |
| `[explore 90s: question]` | Timeboxed exploration, closed by its answer and `[reset]` |
| `[reset]` | Press `0` |
| `[video: id, MUTED]`, `[video: id, NARRATED]`, `[video: id, AMBIENT]` | Plays a clip with its audio mode; `[chapter 2]` seeks |
| `[point: element]`, `[step back]`, `[face room]` | Stage directions |
| `[park: question, return at stop]` | Defers a question |
| `MUST-KEEP` / `DROPPABLE (saves 2:00, skip to fix)` | Cut decision made in advance |
| `FALLBACK: line [R]` | What to say and press when a live step fails |

## Timing

- Budget 110 to 130 spoken words a minute. Fully worded parts plus about 15 words per cue line fit about 70 percent of the slot; predicts, waits, explorations and recovery take the rest.
- Place a time checkpoint every ten to fifteen minutes.
- Mark every stop MUST-KEEP or DROPPABLE; DROPPABLE stops together recover at least a fifth of the slot.
- Change activity every five to eight minutes.

## Example

Illustrative only; write each script from the actual subject.

```text
[cache/2] [~1:10] [preset 2: new-compiler] MUST-KEEP
  Say: "Same source, same command, new compiler."
  [predict: hit or miss? / hit / miss]
  [wait 5s] Hands. [read back]
  [run] [wait 3s]
  Read: "It's a hit. Old binary, new compiler. That's the bug."
  FALLBACK: "Here's the run from rehearsal." [R]
```

## Rehearsal and tech check

- Rehearse aloud at full voice at least twice with the presenter view, once recorded, comparing elapsed time with each checkpoint.
- Rehearse predicts, explorations, captures, video cues and every fallback. Press every preset and reset key without looking.
- Clear rehearsal records from `data/` before the session.
- Room: display mode, resolution, clicker keys and battery, back-row legibility of the densest stop, room audio for NARRATED or AMBIENT clips.
- Teams: share the audience window, check legibility and the cursor ring through the client, turn on "Include sound" when a clip has audio, keep chat visible.
- Silence notifications, close unrelated windows, use a separate browser profile. Nothing needs the venue network.
- After the session, export the handout with the captured data.
