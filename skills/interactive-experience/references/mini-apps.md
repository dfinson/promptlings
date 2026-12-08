# Mini-app catalog

A stop earns the mini-app form when manipulating a working model shows something a still cannot. Pick the archetype from the concept, not from what is easy to build.

## Archetypes

| Archetype | Use when | Presets and beats |
| --- | --- | --- |
| Parameter explorer | One quantity drives the outcome across linked views | Typical value, then threshold, then extreme |
| Simulation sandbox | Behavior emerges over time (queue, cache, retry storm, consensus) | Seeded healthy, stressed and failing; play, pause, step |
| Request tracer | One request or event moves through components | One beat per hop; a preset injects the failure |
| Failure injector | The point is what breaks and how the system responds | Kill a node, add latency, drop messages, same seed |
| Strategy race | Two approaches handle the same seeded input | One preset per workload; shared seed and clock |
| Algorithm stepper | State changes step by step | Beats at decisive steps; `J` and `L` single-step |
| Before and after | A change, refactor or PR; one key flips code and behavior | `1` before, `2` after, one shared state |
| Code-to-behavior link | A config or code variant changes the output | Variants as presets from a list; no free typing |
| Sweep grid | The range across many settings matters | Small multiples computed at build time; click to open |
| Trace scrubber | Real captured logs, traces or metrics explain it | Scrub with chapter marks at the needed events |
| System map | A home view to zoom out of and back into | Each deep dive opens from and returns to its node |
| Predict then run | The room can guess the result | Capture the call, run to the reveal, compare |
| Room-tuned run | The room chooses parameters | Capture beat feeds the run; fallback preset if silent |
| Live run with fallback | The audience must see the real system run | `R` cuts to the recorded fallback |
| Video stop | The step cannot run live (see [when to use video](#when-to-use-video)) | Chapters as beats; cut back to a mini-app |
| Evidence stop | One real artifact makes the point | Stepped reveal, one layer per beat |

Comparison stops keep the same scenario and explicit assumptions. A strategy race holds input and success criteria constant while showing a real choice's consequences; before/after views match subject, data and scale. A toggle that changes only decoration is not a working model.

## When to use video

Video is optional; most experiences have none. Propose a clip only when one of these holds:

- The live step depends on a network, cloud service, hardware or environment the venue cannot guarantee.
- The evidence is in the physical world (a device, a lab, a site).
- The point is proof that a real run happened.
- An authentic voice carries it: a customer, user or expert in their own words.
- A slow process needs compressing.
- The exact sequence must be identical every time.

Never use a clip on a stop where the room enters data or where responding to the room is the point, or for anything a still or mini-app shows as well. For a live run that might fail, the clip is the recorded fallback behind `R`, not a replacement.

- **Length:** 15 to 45 seconds for proof or a stand-in demo, up to about 90 seconds for a testimonial. Split anything longer into stops with live talk between.
- **Audio:** `muted` by default with the presenter narrating live. `narrated` only for an authentic voice, captions on and presenter silent. `ambient` only when the sound is evidence. UI-only clips are always muted.
- **In use:** the presenter says why it is recorded and what it answers, seeks only to chapter marks, restates the takeaway and bridges back to a live stop. If a clip will not play, show its poster and chapter stills with a one-line outcome.

## Building a good mini-app

- **Model first, drawing second.** Write state and update, check them against real measurements where the talk quantifies, then draw from state.
- **One new mechanism per stop;** split anything bigger.
- **Visible state:** the numbers that matter beside the drawing, at the size floor.
- **Narratable tick rate** with pause and step for time-based models; static comparisons need no transport.
- **Recoverable:** `0` returns any reachable state to the beat's state, and no control breaks rendering.
- **Honest:** state on screen what the model simplifies.

## Failure modes

- **Decoration:** reveals nothing a still could. Make it an evidence stop.
- **Sandbox without a question:** script the question, moves and landing preset.
- **Control clutter:** show one control group at most, only while in use; `E` hides the panel.
- **Ambient motion:** pause the simulation when the script moves on.
- **Latency:** precompute sweeps and long runs at build time.
- **Nondeterminism:** seed everything and drive time from ticks.
- **Hover dependence:** large hit areas and a key path for every manipulable element.
