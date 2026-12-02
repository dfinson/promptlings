<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo-dark.png">
    <img src="logo.png" alt="promptlings" width="321">
  </picture>
</p>

[![npm release](https://img.shields.io/npm/v/promptlings/latest)](https://www.npmjs.com/package/promptlings)

Custom agents and reusable skills for coding assistants. Use them to review a
pull request, work through a technical problem, carry context between sessions,
or make a technical demo or live presentation.

Agents are Markdown files that define a role and its working rules. Skills
provide methods an agent can load for a particular task. They run in your
assistant, including GitHub Copilot CLI and Claude Code.

## Walkthrough

<https://github.com/user-attachments/assets/4d0d159a-39b8-4f21-b310-acf665c9ef8a>

## Choose an agent

| Agent | What it does |
| --- | --- |
| [the-nitcracker](agents/code-review/the-nitcracker.agent.md) | Reviews a PR with inline findings and a narrative explaining the change, its design choices, and its assumptions. |
| [PR Walkthrough](agents/code-review/pr-walkthrough.agent.md) | Maps a PR's architecture and important decisions before you review the diff. Read-only, with output in conversation. |
| [Sparring Partner](agents/reasoning/sparring-partner.agent.md) | Reviews PRs and changes for correctness, design consequences, and regression protection. Also checks intent and scope alignment or works through designs, debugging hypotheses, plans, and testing questions with you. |
| [Memory Manager](agents/context/memory-manager.agent.md) | Saves session context to Basic Memory and retrieves earlier decisions and unfinished work. |
| [Technical Demo](agents/media/technical-demo.agent.md) | Produces technical videos, including explainers and recorded demonstrations, from story and script approval through production and final review. |
| [Interactive Presentation](agents/media/interactive-presentation.agent.md) | Builds a locally served interactive experience (a guided storyline of working mini-app stops, embedded demo videos and workshop data capture) and a presenter script for a human to deliver live, verified for the stage. |
| [Spec Master](agents/orchestration/spec-master.agent.md) | Develops reviewable specifications, integrates contextual team feedback, and coordinates separately approved delivery while preserving intent and consequential design. |
| [Factory](agents/orchestration/factory.agent.md) | Takes one change from request to open pull requests: Spec Master writes the specification, Sparring Partner challenges it, you approve it, Spec Master implements it, and Sparring Partner spars until green. |
| [Experiment Director](agents/orchestration/experiment-director.agent.md) | Designs and conducts controlled comparisons of prompts, skills, agents and workflows, separating measured outcomes from preferences, cost and uncertainty. |
| [Foreman](agents/orchestration/foreman.agent.md) | Gets your engineering day underway: picks up where yesterday left off, readies the environment, and puts the day's implementation and reviews in motion as independent sessions you can follow directly. |

[Artifact Inspector](agents/maintenance/artifact-inspector.agent.md) is a
maintainer and CI helper for inspecting agent and skill definitions.

## Install

Promptlings installs with one command on Windows, macOS, and Linux. The only
prerequisite is [Node.js](https://nodejs.org) 22.20 or later.

```bash
npx promptlings
```

The installer selects all agents and the supporting toolchain by default,
including Basic Memory, browser automation, and video tools.
It prints a plan and asks for approval before installing.

For just the three ensemble agents and bundled Promptlings skills:

```bash
npx promptlings publish --review --no-readside
```

Restart your assistant after installation. See the [installation guide](docs/installation.md)
for supported systems, component selection, installation from source, manual
installation, and the Claude Code plugin.

Memory Manager can help set up Basic Memory project routing. Agents access
Basic Memory only through MCP, never its CLI, database or note files. The
installer runs one pinned SQLite server behind a shared FIFO write proxy.
FastMCP owns MCP transport and session handling, with a small custom write-safety
policy. Reads remain concurrent. Mutations return durable queued acceptance
without waiting for the backend. A background worker retries transient delivery
failures after 30 seconds. A separate SQLite journal preserves accepted requests
without a waiting deadline, completed outcomes and uncertain-write protection
across gateway crashes. Queued acceptance is not confirmation that a note was saved.
See [Basic Memory setup](docs/installation.md#basic-memory-setup)
for ports, failure handling and concurrency measurements.

## Try it

Select an agent in your assistant and give it a task:

```text
Walk me through this PR before I review it.
Help me work out why this test passes locally but fails in CI.
Save this session so I can pick it up in another worktree.
Make a demo explaining this change to a new contributor.
```

The [skills directory](skills/) also contains methods for investigation, test
analysis, writing, narration, and design documents. You can ask your current
agent to use one without switching personas.

### Offload work to remote compute

Use [remote-container-jobs](skills/remote-container-jobs/SKILL.md) to move a build, test or service off your PC.
It covers creating or adopting the durable base, driving a live service, and bringing back a batch result before teardown.
For a batch job on a known target, go directly to [Docker on a remote machine](skills/docker-remote-run/SKILL.md),
[Kubernetes Job](skills/kubectl-batch-job/SKILL.md), [Azure Container Apps Job](skills/azure-container-apps-job/SKILL.md),
[AWS Batch, ECS or Lambda](skills/aws-batch-execution/SKILL.md), or [Google Cloud Run Job](skills/gcloud-run-job/SKILL.md).
Each follows the specific execution and checks the returned files, not just whether the launch command succeeded.
When done, including failure or cancellation, stop the run and remove its temporary resources.
Verify teardown, preserving shared infrastructure and required results.
Promptlings installs these skills through its existing Rulesync publisher.

### Pull request and review text

PR titles, descriptions, and review comments are written for people.
[pr-description-writing](skills/pr-description-writing/SKILL.md) applies whenever
an agent creates or edits a pull request. The installer also publishes a global
rule that requires loading it before any PR title or description change, however
small. The skill reads the repository's PR template
and instructions first, shows user-visible changes with before/after screenshots
(a video only when the user or template asks), and writes the description in plain English.
[review-comment-writing](skills/review-comment-writing/SKILL.md) pairs every
review finding with a proposed comment, anchored to the diff line it concerns,
that the author can read without the review report. Both build on
[reasoning-first-writing](skills/reasoning-first-writing/SKILL.md).

Both use purposeful visual explanations as well as readable prose. The shared
[technical-illustration](skills/technical-illustration/SKILL.md) skill renders
source-backed comparisons, sequences and technical views of how parts fit
together, choosing each figure's form from its content, without starting a video workflow.
Real captures still establish observed behavior. Comments must make the
trigger, mechanism, consequence and single ask understandable in ordinary diff
context, rather than merely meeting a sentence-count target.

### Technical demo

Technical Demo presents an overall creative treatment, readable scene
descriptions, exact narration and representative rendered stills for approval
before full production. The user can correct the palette, concept or layout
while only samples need revision. It keeps the older agent's storytelling
and evidence standards, using HyperFrames by default, Remotion when explicitly
selected, and real capture for demonstrated behavior.

Demo and presentation approval packages retain a standalone HTML briefing
contract. Whole-script narration checks prioritize context,
visible evidence and first-listen understanding over compressed feature lists.
Interactive Presentation checks required scope and unjustified additions
throughout, enabling runtime capabilities only when its chosen stops need them.

The [production skill](skills/technical-demo-production/SKILL.md) retains approved
inputs, selects existing components, overlaps independent preparation and reuses
unchanged media. Its Markdown guidance preserves the measured media/browser
settings, native-resolution rendering, bundle reuse and process-lifecycle lessons,
using upstream tools rather than a bundled rendering framework. Writing and narration use the
reasoning-first skills. Revisions address specific defects instead of restarting
briefing or running fixed-count review loops.

The installer fetches the [HyperFrames](https://github.com/heygen-com/hyperframes)
skills, whose motion and review references bind the default route, and the
[motion-art-direction and animation-principles](https://github.com/iart-ai/motion-design-skills)
skills for motion direction, timing and review vocabulary, all from the upstream
revisions in [the tool pins](lib/pins.js), just like other external skills.
Their source and assets are not vendored here. Demo installation also prepares a
reusable version-pinned Remotion/React runtime, media component and matching
Headless Shell through Remotion's own CLI for the opt-in Remotion route.
`--no-demo` skips the demo skills and runtime, and `--no-hyperframes` skips HyperFrames. The producing
agent checks GPU support at render time without installing CUDA or drivers.
Additional production dependencies and media
belong in an external production workspace. Measure complete draft turnaround
separately from rendering time.

Interactive Presentation uses the same early visual decision: static stop
designs accompany the storyline before functional mini-apps are built.
The approved design carries into implementation. Actual interaction checks,
video review and human rehearsal remain with their existing workflows.

### Intent alignment

Ask your current agent or Sparring Partner:

```text
Use intent-alignment to check this plan against the PBI, parent feature, and linked decisions.
Use intent-alignment to check this branch against the spec and intended outcome.
```

The [intent-alignment](skills/intent-alignment/SKILL.md) skill checks whether the
work addresses the right problem within agreed scope. It follows relevant,
accessible context, traces requirements to work and material changes back to
their justification, and distinguishes demonstrated mismatches from unresolved
intent or missing evidence. It assesses plans and implementations without
editing them or approving delivery. A supplied snapshot works without a tracker
connection. Spec Master loads alignment at entry and applies it before choosing
a mechanism, presenting or delegating, and when consequential assumptions,
dependencies or acceptance change. Required coverage and scope restraint are
equally necessary, checked against the user's intent rather than just an
agent-authored specification. Comprehension remains a separate check.
Spec-delivery preserves the same baseline through assignment and integration.

### A/B testing

Ask your current agent to delegate a comparison:

```text
Use ab-testing to compare these two skill revisions on representative tasks.
Design the protocol first, without running trials yet.
```

The [ab-testing](skills/ab-testing/SKILL.md) routing skill decides whether an
experiment is warranted, prepares the brief and invokes Experiment Director
through the host's actual registry. It uses a subagent for a bounded comparison
or a child session for persistent work or an isolated checkout, when supported.
A protocol-only request delegates design without launching trials or judges.

Experiment Director uses
[comparative-evaluation](skills/comparative-evaluation/SKILL.md) to qualify tasks
and graders, freeze the comparison, coordinate independent trials and report
effects, hard failures, resource usage and uncertainty. Artifact quality,
native skill activation and real end-to-end outcomes are separate profiles.
An inconclusive result is valid, and passing one profile does not certify the
others.

Both the director and the calling agent use
[reasoning-first-writing](skills/reasoning-first-writing/SKILL.md) when
explaining experiment proposals and results. The writing skill makes the
reasoning readable while preserving protocol requirements, evidence, verdicts
and uncertainty. It does not change trial execution or grading.
When results cannot answer the original question at its agreed scope, the
report opens with "The experiment failed to answer the question." and the
concrete reason. Completed trials alone do not satisfy that gate.

The package supplies instructions and a protocol template, not a new runner.
Use an existing compatible executor, such as Harbor for isolated coding tasks
or an SDK runner for artifacts. No evaluation service, model account or new
runner is installed automatically. Running trials needs execution authority
and resolved resource and stopping constraints. Results do not authorize
repair, installation or promotion.

### Specifications and delivery

Human-facing specifications default to a visual-led Markdown source set built
by Hugo with Starlight's look carried over, as a locally served reading site.
Other proposals and media approval briefings retain standalone HTML.
Only a conversation-only request or format from the user, or a tracker
template the user's work requires, changes this; a delegating agent's brief
sets the location only. The
[document guidance](skills/design-writing/references/html-specifications.md)
covers a left-hand table of contents only when it has two or more entries
(one hamburger on mobile, no right-hand list), full-width content, few
headings, deliberately designed
components with contrast-checked colors, legible diagrams, light/dark
appearance, bundled assets, accessible reading and printing. Simplicity
comes first: the page keeps only what the approver needs, opens top down in
plain sentences, and each figure takes the form its content needs and reads
without its surrounding text. Each fact
appears once and exact requirements remain visible.

Existing-UI changes can use matched actual-current/proposed views. Current
remains untouched, while Proposed carries meaningful clickable explanations.
Essential behavior and acceptance remain visible outside annotations.

Every intent document begins with a clear top-down overview before its detail
and closes with the reader's actual decision. A demo/script briefing closes with
a shorter synthesis of the outcome, approach and commitment. A full visual
specification opens with the product, problem, proposal and decision, and a bounded
correction is short enough to need no synthesis, so both close in one line. The framing helps the reader understand and own the proposal, without
changing verbatim narration or adding boilerplate to routine comments.

Engineering synthesis comes first: select the smallest coherent mechanism
using existing capabilities, and separate its implementation contract from
the complete opportunity catalogue, experiments and policy choices. A full
investigation does not commit every idea to delivery. One bounded change
normally stays with one owner in one reviewable patch, with additional lanes
justified by actual outcomes, risk or dependencies rather than document headings.

Bounded living-spec examples can show how a consequential choice changes the
outcome while acceptance criteria stay fixed. They provide named states and
reset, not authorization or a backend. Explicit offline delivery requires a
verified self-contained copy. This is one proposal at one source revision,
not a second independently maintained plan.

Every specification site is commentable. Spec Master follows the
[contextual review contract](skills/spec-delivery/references/collaborative-review.md),
establishes reviewer attribution and records a durable feedback store outside
temporary builds before the first build, so it always knows where to read.
Sharing through an access-controlled dev tunnel is an option, not the default.
Reviewers annotate passages, discuss screens, answer questions beside their
consequences, or raise something missing. When you review alone on localhost,
Spec Master acts on each comment as it arrives and replies on the note. With
several reviewers it reads the store when asked or when resuming the spec, and
live watching is opt-in. "Read all feedback" retrieves
complete threads and their document context, reconciles them with the intended
scope, and accounts for each item in the revised spec. Picks and resolved
threads do not confer approval.
Verify the shared route and owner readback before presenting it to the team.

To agree on a proposal before implementing it, select Spec Master or ask your
current agent:

```text
Have Spec Master spec this feature before implementation.
```

Spec Master sizes the specification to the change. It explains the problem,
intended experience and proposed behavior in product terms, settles choices the
request does not leave open with stated defaults, and asks you only about real
forks. A small change is the product context, the change, a few one-line rules
and acceptance as one live journey plus unit tests. A visible change also shows
the screen today beside the proposed screen, including each state the change
makes newly reachable. Trimming never removes the product context or those
screens. File-by-file detail stays out of the page. The whole specification
must be understandable, not just its summary.

When delegating, pass the actual request and relevant evidence. A request to
specify a feature, even an "implementation-ready" one, does not automatically
ask for file inventories, per-criterion commands or execution gates. Those
belong to preparing delivery. Explicitly requested operational fields still
need faithful presentation. A companion artifact requires your authorization.

When you want delivery coordinated too:

```text
Use spec-delivery to prepare this feature for delivery and obtain approval before implementation.
```

The [spec-delivery](skills/spec-delivery/SKILL.md) skill prepares the lane graph,
exact write sets, ownership, criterion commands and critical markings for
revision-bound approval. Agreement on the human specification is distinct from
implementation authorization. Working specs, plans and evidence stay in session
artifacts or your chosen external system. Approval identifies immutable versions
or content hashes. Committing them to the product repository requires separate
authorization.

After approval, it launches independent lanes concurrently and uses PRs as the default review
and integration boundary. Genuine consumers can stack on passing producer PRs
without waiting for a merge. Each handoff checks both the lane's own changes and
the full diff against its actual PR target, plus fail-on-base tests and relevant
acceptance checks. Combined validation can use a disposable checkout, not a
local branch that accumulates every lane. Publication and merging respect your
authorization, and final acceptance stays with you.

Required end-to-end journeys are planned in the specification with the shared
[acceptance-journeys](skills/acceptance-journeys/SKILL.md) skill and run at
final integration under it.

To run the whole flow, specification, review, implementation, sparring until
green and an open pull request, start a session with the
[Factory](agents/orchestration/factory.agent.md) agent, or let Foreman launch
one for an implementation lane. Factory is the session's agent from the start;
a running session cannot switch to it.

```bash
copilot --agent factory
```

Before Spec Master, Factory conditionally invokes
[context-scout](skills/context-scout/SKILL.md) in one existing fast, low-cost
subagent when discovery is substantial. The skill owns discovery and the
source-bound brief covering relevant code, consumers, memory, recent changes and
conditional visuals. Factory resolves routing through current host support and
configuration, without a hardcoded model. Known small changes skip scouting.
Spec Master reads the brief and verifies consequential claims rather than
repeating broad discovery.

Spec Master writes the specification, Sparring Partner challenges it, Spec
Master implements it under `spec-delivery`, Sparring Partner spars until green,
and `pr-description-writing` shapes the pull request. Factory never writes or
edits the specification itself; every revision goes to Spec Master. You approve
the specification before implementation starts, and it stops before merge.

### Review ensemble

To combine the reviewers, ask your current coding agent:

```text
Run the review ensemble on this branch against origin/main.
```

The [review-ensemble](skills/review-ensemble/SKILL.md) skill runs the-nitcracker,
PR Walkthrough, and Sparring Partner independently in parallel.
Your current agent investigates their findings and brings the results together.
Each verified finding comes back with a proposed comment anchored to its diff
line and written with `review-comment-writing`, ready for you to post or edit.
The host must support parallel subagents and provide all three identities.

Sparring Partner is the portable successor to the built-in rubber-duck role.
For PR and change reviews it loads `technical-investigation`, `design-analysis`,
`test-analysis`, and `evidence-verification` to trace behavior, examine design
consequences, assess regression protection, and verify candidate findings.
It also applies the full `intent-alignment` method in every review, checking the
PR description, changelog, and documentation claims against the code, and
`design-forks-and-bets` to surface open design choices and implicit tradeoffs.
When it can run workspace tools, it uses `static-signals` to direct investigation.
The full `intent-alignment` method establishes the evidenced outcome and source
authority before judging implementation conformance. These methods form one
adaptive review, not separate reports. The invoking agent independently
verifies the alignment claims and synthesizes the ensemble's results.

Sparring Partner first orients itself and keeps a small review map in session
scratch outside the source tree, or in conversation when scratch writes are
unavailable. The map connects changed components and contracts, explains focus
priorities, routes questions to the required methods, and tracks coverage and
candidate decisions. Investigation follows evidenced risk, with a final pass
over coverage gaps and dismissed candidates. The substantive review still
returns in conversation, and each ensemble first pass builds its own view.

The map also lists the end-to-end journeys the change needs, in the
`acceptance-journeys` record form with the tool for each (Playwright, a shell,
HTTP requests or another available tool). Required journeys (those the
approved specification, your request or the change's own claims make
end-to-end acceptance) always run, with no consent question, and end as
passed, failed, incomplete or blocked; a change is not ready until each one
passes. Optional journeys the reviewer adds go through a gate: an explicit
instruction wins, then a preference recorded in Basic Memory, and with no
record it asks you once and records the answer. Only optional journeys can be
reported as not run, and only a passed journey counts as verified. In an
ensemble the journeys run once, not once per worker.

You can also select Sparring Partner directly for a standalone PR, branch diff,
or local change review. When Sparring Partner is installed, a global rule makes
it the default reviewer for every code review, including review lanes a
coordinator delegates; the coordinator must launch it as the agent rather than
restate a review checklist. For other reasoning questions it selects only the
relevant methods. The historical ensemble with built-in rubber-duck remains
available when explicitly requested, rather than as an automatic fallback.
Every ensemble composition needs an assigned alignment
reviewer and access to the method; otherwise it stops before dispatch.
Alignment does not add a fourth default reviewer or grant approval authority.

Review returns analysis. To have verified issues repaired too, ask for that:

```text
Run the review ensemble on my staged and unstaged changes, fix the verified in-scope issues, and verify the repairs.
```

Review does not authorize posting comments, approving, or merging.

## Example output

The [examples](examples/) contain a review and a walkthrough of the same real
pull request. They disagree about whether a code path is reachable. Read them
side by side to see what the agents produce and why findings still need checking.
The examples include reproduction instructions and disclose a wording edit.

## Contributing

Keep each agent's responsibility explicit. Put reusable methods in skills
rather than adding another persona for every task. See the
[contributor guide](docs/contributing.md) for checks, review regression cases,
and design provenance.

## License

[Apache 2.0](LICENSE). External tools and skills retain their upstream licenses.
