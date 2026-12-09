# Creative direction wizard

The installer places the wizard and its library index in
`~/.cohortex/creative-wizard/`. The library joins a pinned OpenMotion revision
(templates, creative skills, design systems, brand kits and components) with
HyperFrames and Cohortex techniques. Each item keeps its source identifier,
version, license and how it may be used. Items whose license is unknown or not
permissive are left out: a component keeps its own SPDX license (for example
`Apache-2.0 AND MIT`) and is offered only when every part is permissive, so
components carrying OFL-1.1 font files are excluded. At the pinned revision
upstream ships 287 templates; the specification's count of 286 was one short.
The page never calls a model or the network.

## Search the library

`node ~/.cohortex/creative-wizard/catalog.mjs <command>` prints JSON.

- `status`: whether the library is installed, its revision and counts. When
  it is missing, every command returns `{"available": false, "reason": ...}`;
  use the prose comparison instead.
- `search [terms] --stage <stage> [--kind <kind>] [--limit n] [--offset n]`:
  compact matches for one stage (`story`, `visual`, `evidence`, `motion`,
  `audio`, `delivery`). Use it to pick launch options.
- `reference <id>`: the chosen item's guidance and implementation reference.
  Fetch this only for items in the brief.
- `openmotion_list_templates`, `openmotion_list_skills`,
  `openmotion_get_template <motion-id>`, `openmotion_get_skill <skill-id>`:
  OpenMotion's four catalog calls under their upstream names, read from the
  local index with no editing backend.

An item's `use` says what it may do in a film: `follow-design-document`
(read its guidance or motion document and write original HyperFrames code),
`adapt-code` (reuse the component's source with its license) or
`apply-palette-type` (a brand kit gives palette and type only).

## Launch

Write `<film>.launch.json` in the film's workspace:

```json
{
  "contract": "cohortex.creative-wizard.launch/1",
  "film": "dry-run-plan",
  "context": {
    "intent": "...", "subject": "...", "audience": "...", "scope": "...",
    "objectives": ["..."], "evidence": ["..."], "constraints": ["..."],
    "preferences": [
      { "stage": "audio", "field": "voice", "value": "...", "source": "remembered", "from": "..." },
      { "stage": "visual", "field": "identity", "value": "...", "source": "subject", "from": "..." },
      { "stage": "audio", "field": "music", "source": "unavailable" }
    ]
  },
  "stages": {
    "story": { "status": "open", "options": [{ "id": "...", "reason": "...", "recommended": true }] },
    "delivery": { "status": "settled", "value": "90 seconds, 16:9, laptop", "source": "request" }
  },
  "previous": "dry-run-plan.brief.json"
}
```

- A preference's `source` is `remembered`, `subject`, `request` or
  `unavailable`. Record `unavailable` when the store could not be read; the
  wizard says so and leaves that choice open. Never substitute a default.
- A `subject` identity preference adds a "Derived from the subject" option to
  Visual direction. It is offered, never preselected.
- A choice stage takes at most four options, each from that stage. Audio
  (voice, narration, music, rhythm, sound, mix) and delivery (duration,
  format, viewing) are fields the page always shows; options for them are
  optional.
- `previous` names the earlier brief when reopening one stage; mark every
  other stage `settled` and the brief keeps their earlier decisions unchanged.

Start `node ~/.cohortex/creative-wizard/server.mjs --launch <file>` in the
background. It prints one JSON line per event and never opens a browser:

- `{"event":"ready","url":"http://127.0.0.1:<port>/?token=..."}`: open this in
  the host's in-app browser when there is one, otherwise give the user the
  link. The token is required; other hosts and origins are refused.
- `{"event":"complete","brief":"<path>","summary":[...]}`, then exit 0.
- `{"event":"closed"}` when stopped, or `{"event":"error","error":"..."}`
  with exit 2 for a bad launch or a missing library.

Every change is saved beside the launch file, so a reload or restart with the
same launch file resumes where the user left off.

## Use the brief

`<film>.brief.json` (`cohortex.creative-brief/1`) carries the intent, scope,
audience, objectives, constraints, evidence, preferences with their sources,
one decision per stage, the references of chosen items and a readable
`summary`. Each decision's `source` is `user`, `delegated`, `remembered`,
`request` or `subject`; `recommended: true` marks an option the agent
suggested, which stays the user's choice when picked. `custom` is the user's
own words. A `delegated` decision is yours to make and record.

Show the summary lines in the conversation, then add the brief's decisions,
sources and references to the production notes. They are settled decisions:
later revisions keep them unless that stage is reopened.

A supplied music track arrives with `measured` length, integrated loudness and
true peak. Use its length when planning runtime and cuts.
