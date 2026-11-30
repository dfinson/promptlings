# Human specification template

Write the specification in session artifacts or the user's chosen external
system for the person deciding what to build and why. Use a tracked repository
path only when the user explicitly authorizes it. Content approval is separate
from permission to commit the artifact. Preserve an accessible approved
snapshot with its immutable version or exact-byte SHA-256 and approval reference.
The reader must understand and judge the proposal without the conversation,
source tickets, or execution plan. Scale detail to consequential behavior and
decisions, not a universal page limit.

First synthesize the smallest coherent mechanism using existing capabilities.
Keep the complete opportunity catalogue (outside the specification unless
requested), selected implementation contract,
optional experiments and policy choices distinct. A request for comprehensive
understanding does not select every discovered opportunity for delivery.
The main reading path must make the referent of "implement it" unmistakable.
Open every specification, in either shape, with a product context directly
under the one-line header, before any cause, code or mechanism: two to four
plain sentences saying what the product is, who uses it, what this change
means for them and why it matters to the business. Write it for this change
in the product's own words, without code identifiers or a product tour. It is
never cut as background, and nothing after it restates it. Then state the
reported problem and expected behavior, before design detail. Reviewer
suggestions do not become requirements without evidence that the selected
outcome needs them or an explicit user scope decision. Keep optional review advice in the review
record, not this specification. Omit empty decision sections and a changelog
for a new draft rather than inventing content to fill the template.

Choose the shape before drafting. A bounded correction is a bug fix or small
behavior change with a known cause, confined to one component or flow, that
adds or changes no public interface, schema or contract that other components
or consumers rely on beyond correcting the reported behavior, leaves no consequential design
choice open and carries no data, migration or security risk. Use the
[bounded-correction shape](#bounded-correction-shape) for it. When any
condition fails, use the [full shape](#full-shape) and keep every block that
passes the removal test under [Approval checks](#approval-checks). Investigate
an uncertain condition rather than choosing the full shape to be safe.

Use a visual-led Markdown source set with Hugo shortcodes, built by Hugo with
Starlight's look carried over, by default, following
[the document guidance](../../design-writing/references/html-specifications.md),
unless the user, or a tracker template the user's work requires, specifies
another format. A delegating agent's brief sets the location only; a path or
extension in it is never a format request. Build and serve
the reading site locally with at most one high-level left-hand contents list
(one hamburger on mobile, never a right-hand list, none for a bounded
correction), full-width content, designed
components and complete static/print content. An explicitly required offline
copy needs a verified supported export.
The structure
below defines the content, not a requirement to deliver raw Markdown or to
give every part a heading.
Editable source and the generated reading copy are one proposal at the same
revision, not a companion execution plan. Preserve the exact reviewed version
in the approval record.

Every reading site is commentable through
[contextual review](collaborative-review.md), with sharing beyond the user's
machine as an option. Bind annotations, question answers
and discussions to the reviewed source version. Keep feedback beside its
passage or screen, provide a general discussion, and reconcile it with the
intent baseline before revising. The feedback set and reading copy are not
competing specifications. Record disposition and the resulting revision,
not just whether a thread was resolved.

Use representative views, comparisons and sequences to make consequential
design and mechanisms judgeable before implementation. Keep the precise
contract visible beside the explanation. Do not add a summary or decorative
images above an unchanged text wall. State each fact once and link to it
rather than restating it. Bounded interactions may let the reader
change an assumption while acceptance criteria remain fixed. Provide reset,
accessible static/print equivalents and no implication of approval.

Use no tables unless there is no other way to present necessary information.
Being shorter, conventional, agent-parseable, or useful for tracking is not
sufficient. This template needs no tables, and no disguised table of labelled
fragments. When a sentence or short list cannot carry shaped content (cases,
options, steps, states, variants), use the interactive component that
design-writing's HTML specification guidance maps to that shape. Prose
connects and explains them.

Describe the selected mechanism under How. Present distinct necessary tasks as
labeled steps, cards or short blocks within it. Give one its own h2 only when
it is a reader question worth jumping to, never one heading per research
topic. Names describe behavior, such as "Preserve zero-valued
report amounts", not lane codes or slogans. Explain actual relationships.
Explain the experience and reasoning at guide level, then add reference-level
detail where exact contracts matter. Both can live in this artifact. A required
signature, compatibility rule or failure condition must remain precise when it
affects the decision, even if it is technical. Connect that detail to the same
examples and behavior instead of repeating an inventory.

Do not add acceptance IDs, lane keys, file inventories, or coupling bookkeeping
to explain the plan. An "implementation-ready" label does not make these fields
part of a human specification. If executable delivery needs metadata, obtain user
authorization for an [execution plan](execution-plan-template.md). Do not
create a companion document merely to move unreadable content elsewhere.
Keep mechanism responsibilities, scope boundaries, genuine prerequisites, concrete requirements,
observable acceptance, essential interfaces, failure behavior, exact business
constraints, and decision rationale here. A narrative without those delivery
contracts is not a sufficient specification. An unknown assignee or dependency
stays unknown rather than being invented.

### Bounded-correction shape

Each section is a sentence or two unless a short list is clearer. A page this
short has no contents list: leave the right-hand list off as every
specification does (no `toc: true`), and also hide the left sidebar
(`sidebar: { hide: true }` in the page's front matter) instead of carrying the
list the full shape requires.

```markdown
# <Meaningful outcome>

<One-line header: status, version, owner, review round.>

<Product context, with no heading of its own: two to four sentences on the
product, its users, what this correction means for them and the business
reason.>

## Reported problem

What the user sees, where, and how to reproduce it.

## Expected behavior

The intended behavior, with the proposal animation playing it in true-to-form
product UI and holding its final frame.

## Cause

The responsible code location and the rule it breaks.

## Fix

The change, then "Nothing else changes." Name in one sentence only the
existing behaviors a reviewer could fear the fix breaks, linked to their
sources. When the fix makes a state newly reachable, say what the user sees
there.

## Acceptance

A short numbered list of observable outcomes, including the original
failure, and the check that proves each: an existing, rewritten or new focused
test, or a bounded runtime observation.

<Close in one line with the open decision or next action. Place a requested
catalogue, changelog or journey record after Acceptance, before this line.>
```

### Full shape

```markdown
# <Meaningful outcome>

<One-line header: status, version, owner, review round.>

<Product context, with no heading of its own: two to four sentences on the
product, its users, what this change means for them and the business reason.>

<Opening, with no heading of its own: the outcome in one sentence, an
animated key visual that plays the proposed change in true-to-form product UI
and holds its final frame, the selected change in three
steps or fewer, the decision sought, and a compact in-scope and out-of-scope
pair with the reason for each material exclusion. This is the only overview.
Nothing below repeats it.>

## Why

Build on the product context without restating it. Describe the concrete
current situation, the specific users or cases that encounter it, its
consequence, and why changing it now matters. Identify the observed problem
separately from broader optimization opportunities. Ticket links can support
this explanation but cannot replace it.

## What

Show the intended experience and scope as a screen journey or simulated
terminal the reader steps through, with a scenario switcher for the normal
journey and consequential failure cases.
State what changes and the preserved behavior a reviewer needs in order to
trust it, retaining exact business values and constraints. Do not enumerate
unchanged cases nobody would expect to change. When the change makes a state
newly reachable, show what the user sees there. State the bounded
implementation being recommended and why it
is sufficient. Distinguish observed failures from proposals.

## Decisions

Put choices that change the proposal before the detailed work, as decision
cards beside the behavior they affect. Each option is its own card, and
selecting it shows its concrete consequence in the shared frame. Explain the
supported recommendation, alternatives that matter, and what depends on the
answer.
Keep recommendations distinct from agreements.
A choice whose answer would not change the selected behavior is not a
decision. Omit this section when there are no consequential choices to explain.

## How

Explain the overall mechanism, why it addresses the problem and how the named
tasks work together, ideally through one stepped diagram. Keep the level of
detail sufficient to judge feasibility and consequential tradeoffs. Describe
only established prerequisites.
Reuse current functionality before introducing new abstractions or services.
One coherent change normally stays in one reviewable patch. Describe a delivery
split only when its independent outcome, risk or dependency justifies it.

For each selected mechanism or necessary task, as a labeled step or card:
start with current behavior, the concrete proposed change, why it addresses the
problem and what the user will experience. Keep unresolved choices conditional.
State what it changes and preserves, which genuine prerequisites or decisions
it depends on, and its independently verifiable completion conditions.
Distinguish logical data flow from an established implementation prerequisite.

Where a task needs contract detail, add it in the same block: essential
interfaces, exact rules, interactions and failure behavior through the
preceding examples. State one independently assessable behavior at
a time, with its trigger and outcome, as a visible one-sentence requirement
linked to the component that demonstrates it. Separate interacting cases into
a switcher or playground instead of packing them into a paragraph.
Preserve existing scenarios and constraints when revising. This is a precise behavioral/design contract, not a command list
or a line-by-line implementation recipe.

## Validation

Present observable success as an acceptance checklist linked both ways to the
requirements it proves, including the complete user journey when required,
and the important failure cases. Keep planned checks distinct from results.
Use existing evidence mechanisms where sufficient. Do not let acceptance
silently require a new coordination, metrics or evidence framework outside
the selected change. Do not claim that a planned check has run.
Write each required end-to-end journey in the acceptance-journeys record form
(entry point, tool, environment and cost, steps, expected result, failure
cases and evidence), with no status until it runs.

<Close in one line with the open decision or next action.>

## Other opportunities (only when the request asks for a catalogue)

Otherwise mention unselected opportunities, experiments and journeys in the
conversation, not here.
Retain the complete opportunity inventory as reference cards with concise
evidence and selection status. Distinguish unselected opportunities,
experiments and policy decisions.
These entries are not implementation obligations or an implied backlog.
Do not repeat full requirements, ownership and acceptance machinery for each.

## Changelog (only for post-approval changes)

Record post-approval changes with their dates, reasons, and prior approved
artifact version or content hash.
Do not invent amendment history for a new draft.
```

## Approval checks

The human specification owns selected behavior, scope, rationale, necessary
responsibilities and dependencies, observable acceptance, and human decisions.
A writing or revision request produces this artifact, not an
unsolicited execution brief.

Assess coverage and comprehension separately. Then assess proportionality
with a removal test: remove any block, sentence or component whose removal
would neither change the reviewer's decision, nor make the proposal harder to
understand and judge, nor leave a requirement, constraint, failure case or
acceptance condition unstated. Repeating a stated fact does not aid
understanding. Investigation
evidence, a list of unaffected cases, an unrequested catalogue and a recap
usually fail it. The product context always passes: without it a reader
outside the code cannot judge why the change matters. There is no word limit
in either direction: a large multi-component change keeps every block that
passes.
Use at most one high-level left-hand contents list (none for a bounded
correction), few headings and meaningful section and
question names. Each fact appears once. Beyond the product context, supply
the background this audience needs without repeating its product knowledge.
Introduce relevant context before actions and use connected complete
sentences, not fragments or a legend for internal labels. Question answers
belong in their own UI, with options and consequences beside the affected
behavior. Annotating text, exploring a scenario and picking an option do not
establish approval.

Trace each selected requirement,
constraint and preserved case to the proposal, and each proposed change back to
its purpose or justified support work. Check cross-requirement interactions,
not only individual acceptance statements.

Read the guide-level explanation without commands, path inventories or links.
The reader must be able to explain the problem, bounded proposal, reason, consequential
constraints, task responsibilities and prerequisites, acceptance and open
decisions. Reference-level detail must clarify that explanation, not introduce
an undisclosed behavior or choice. Revise when decisions are buried, paragraphs
mix independently assessable rules, a paragraph enumerates more cases,
options, steps, states or variants than a single sentence holds and an
interaction should carry them, the proposal
animation is missing or does not play the proposal, a product frame differs from the real product, or
repeated qualifications hide the point.
An executive summary above an unchanged dense body does not pass. Neither a
coverage checklist nor fewer words proves comprehension. Restructure without
dropping requirements, and retain unresolved intent rather than guessing it.

If the human authorizes an execution plan to start delivery, it owns exact
operational metadata and maps every criterion and task back to this explanation.
Resolve contradictions and approve the identified versions of both artifacts
before the affected lanes start, without requiring a product Git commit.
Use the [execution-plan rules](execution-plan-template.md#execution-plan-rules)
for criteria, write sets, dependency checks, and gates. A readability edit cannot
silently change required behavior or widen an operational contract.
