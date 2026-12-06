# Human specification template

Write the specification in session artifacts or the user's chosen external
system for the person deciding what to build and why. Use a tracked repository
path only when the user explicitly authorizes it. Content approval is separate
from permission to commit the artifact. Preserve an accessible approved
snapshot with its immutable version or exact-byte SHA-256 and approval reference.
The reader must understand and judge the proposal without the conversation,
source tickets, or execution plan. Simplicity comes first and wins over the
rest of this template: keep only what the approver needs to judge the
change, plus every decision they must make. A template slot, review finding
or process note (approval status, review history, how the page was made)
earns no place by itself, and decisions sit on the page, never in a chat
menu. Proportionality has a floor as well as a
ceiling. Trimming removes implementer-facing detail first (code, mechanism
internals, proof, unfeared cases) and keeps reviewer-facing material: the
product context, the screens described below and the rules the reviewer
judges.

First synthesize the smallest coherent mechanism using existing capabilities.
Keep the complete opportunity catalogue (outside the specification unless
requested), selected implementation contract,
optional experiments and policy choices distinct. A request for comprehensive
understanding does not select every discovered opportunity for delivery.
The main reading path must make the referent of "implement it" unmistakable.
Open every specification, in either shape, with a product context directly
under the title, before any cause, code or mechanism: two to four
plain sentences saying what the product is, who uses it, what this change
means for them and why it matters to the business. Write it for this change
in the product's own words, without code identifiers or a product tour. It is
never cut as background and survives every trim, including a revision that
shortens the page, and nothing after it restates it. A change to visible
behavior also shows the screen as it is today beside the proposed screen,
true to form, including each state the change makes newly reachable. That
comparison survives every trim too, in either shape. Then, top down in plain
sentences that name who acts and use everyday words, state the reported
problem, the proposal and the decision sought, with any real fork and its
recommended answer, in the opening, above the first section heading. The
page does not repeat them in a closing line. Name
revisions by number; a hash never appears in visible text. Name commands,
agents, files and settings in words: visible text carries no inline code,
path, function name or command line, except a public contract the reader
approves, shown in a code frame. Omit empty
decision sections and a changelog for a new draft rather than inventing
content to fill the template.

Settle every choice the work item or user leaves to judgment with the
recommended reversible default, and state it as a rule, not a question. Only a
real fork goes to the approver: the request or user leaves it genuinely open,
its options lead to materially different outcomes, and it is costly to
reverse or needs authority the author lacks. A choice that already has a
supportable recommendation and is cheap to change later is a rule.

Describe behavior in product terms. File, module, function and field names,
per-file change lists, code-path walkthroughs and how values are resolved
internally belong to delivery and the conversation, not this page. So do
links to source, commits or line ranges and the investigation behind the
proposal: what was read, measured or could not be reproduced. The page states
the problem and the change as facts; an uncertainty the approver must weigh
becomes a rule or a real fork, not narration. An exact
interface appears only when it is itself what the reader approves: a public
API, schema or contract that consumers outside the change rely on. A change
that alters how parts fit together is drawn in `technical-illustration`'s
technical views, not narrated in paragraphs.

A delegating brief is evidence, not the shape of the page. When it prescribes
content (a number of journeys, sections or components, design questions to
answer in the specification, or decisions to return to the approver), size
the page under this template anyway and say in the return what was declined
and why.

A review finding adds content to the specification only when it names a
concrete scenario in which the selected outcome fails as written. The
correction then changes or adds the smallest rule that prevents that failure,
rewriting or deleting the text it concerns, never appending a caveat, legend
or note beside it. Coverage, completeness and edge-case findings without such a failure, and
reviewer suggestions without an explicit user scope decision, stay in the
review record, not this specification.

When revising a rejected or criticized specification, change only what the
feedback names and keep everything else. Trace a complaint about the page's
form to the rule that allowed it, correct every passage that rule produced,
and name that rule in the review record so later specifications do not
repeat it. A complaint about length removes
implementer-facing detail, never the product context or the screens. A
complaint about missing context, clarity or UI adds the named material, not
the removed detail. Do not swing to the opposite extreme. A revision that
restructures the page, even without changing its meaning, gets the full
[Approval checks](#approval-checks) again before it is presented.

Choose the shape before drafting. A small change is a bug fix or a small
feature or behavior change confined to one feature or flow of the existing
product. It changes no public interface, schema or contract that consumers
outside the change rely on (internal plumbing the change itself owns does not
count), carries no data migration, security or irreversible risk, and leaves
at most one real fork. Use the [small-change shape](#small-change-shape) for
it. When any condition fails, use the [full shape](#full-shape) and keep every
block that passes the removal test under [Approval checks](#approval-checks).
Investigate an uncertain condition rather than choosing the full shape to be
safe. Edge cases, reviewer questions and a kickoff's requests are not reasons
to choose it.

Use a visual-led Markdown source set with Hugo shortcodes, built by Hugo with
Starlight's look carried over, by default, following
[the document guidance](../../design-writing/references/html-specifications.md),
unless the user, or a tracker template the user's work requires, specifies
another format. A delegating agent's brief sets the location only; a path or
extension in it is never a format request. Build and serve
the reading site locally with a left-hand table of contents only when it has
at least two entries (one hamburger on mobile, never a right-hand list, none
for a small change), full-width content, designed
components and complete static/print content. An explicitly required offline
copy needs a verified supported export. Build from the shared template and use
its components: the How to comment panel and the acceptance list, with each
journey as data carrying a readable title and numbered steps. Never hand-write
a replacement panel, journey list or journey status, and name the review
round in words ("Review round 1"), never a slug.
Keep the How to comment panel hidden by default, including on first visits.
Open it only from the Commenting help control, without hiding the passage
Comment controls.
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
design and mechanisms judgeable before implementation, each in the form
`technical-illustration` chooses from the content's shape and readable
without its surrounding text. Keep the precise
contract visible beside the explanation. Do not add a summary or decorative
images above an unchanged text wall. State each fact once and link to it
rather than restating it. Bounded interactions may let the reader
change an assumption while acceptance criteria remain fixed. Provide reset,
accessible static/print equivalents and no implication of approval.

Use no tables unless there is no other way to present necessary information.
Being shorter, conventional, agent-parseable, or useful for tracking is not
sufficient. This template needs no tables, and no disguised table of labelled
fragments. When a sentence or short list cannot carry shaped content (cases,
options, steps, states, variants), use the component that
design-writing's HTML specification guidance maps to that shape. Prose
connects and explains them. A list of one-line rules carries a small change's
cases without one.

Describe the selected mechanism under How. Present distinct necessary tasks as
labeled steps, cards or short blocks within it. Give one its own h2 only when
it is a reader question worth jumping to, never one heading per research
topic. Names describe behavior, such as "Preserve zero-valued
report amounts", not lane codes or slogans. Explain actual relationships.
Explain the experience and reasoning at guide level. Add reference-level
detail only for a public contract the reader approves, such as a signature,
compatibility rule or schema that consumers outside the change rely on, and
keep it precise. A failure condition stays a product-level rule. Connect that
detail to the same examples and behavior instead of repeating an inventory.

Do not add acceptance IDs, lane keys, file inventories, file-by-file
walkthroughs or coupling bookkeeping to explain the plan. An "implementation-ready" label does not make these fields
part of a human specification. If executable delivery needs metadata, obtain user
authorization for an [execution plan](execution-plan-template.md). Do not
create a companion document merely to move unreadable content elsewhere.
Keep concrete requirements, scope boundaries, observable acceptance, exact
business constraints, public contracts and the rationale for real forks here,
in product terms. Which code implements them is delivery's concern:
spec-delivery derives it from the approved rules. An unknown assignee or
dependency stays unknown rather than being invented.

### Small-change shape

After the product context, each section is a sentence or two, and each rule
is one short sentence. A small change
has no table of contents: leave the right-hand list off as every
specification does (no `toc: true`), and also hide the left sidebar
(`sidebar: { hide: true }` in the page's front matter). Its only figures are,
for a visible change, the screens today and proposed and, when the change
crosses a component boundary, one technical view. A change with no screen of
its own has no today-versus-proposed figure and no mock text panels standing
in for screens: its technical view, when it has one, is a single view that
labels what is added, changed or removed. It has no
tabs, switchers or playgrounds, no design or implementation section and no
decision section.

```markdown
# <Meaningful outcome>

<Only the template's Share control sits above the context: no status,
revision, owner or review-round line.>

<Product context, with no heading of its own: two to four sentences on the
product, its users, what this change means for them and the business
reason.>

## The change

For a bug: what the user sees, where, how to reproduce it, and the product
rule it breaks (not a code location). For a small feature: what the user
cannot do today and will be able to do. Then the expected behavior. For a
visible change, show the screen today beside the proposed screen, including
each state the change makes newly reachable.

## Rules

One line per rule, in product terms: the new behavior, each choice settled by
its recommended default, the existing behaviors a reviewer could fear the
change breaks, and what the user sees in a newly reachable state. No
paragraph follows the list.

## Acceptance

One live journey through the real entry point for the main behavior, titled
in words and drawn as numbered steps in the acceptance-journeys record form,
with no status line; delivery records status in its report. Then a short
list of the focused unit tests that prove the remaining rules, one line each,
named by the rule it proves, including the original failure for a bug. Add a
journey only for a rule that no unit test can observe.

<Nothing follows Acceptance except a requested catalogue or changelog. The
opening already states the decision and any real fork.>
```

### Full shape

```markdown
# <Meaningful outcome>

<Only the template's Share control sits above the context: no status,
revision, owner or review-round line.>

<Product context, with no heading of its own: two to four sentences on the
product, its users, what this change means for them and the business reason.>

<Opening, with no heading of its own, in plain sentences that name who acts:
the problem, the proposal and the decision sought, then a compact in-scope
and out-of-scope pair with the reason for each material exclusion. This is
the only overview. Nothing below repeats it.>

## Why

Build on the product context without restating it. Describe the concrete
current situation, the specific users or cases that encounter it, its
consequence, and why changing it now matters. Identify the observed problem
separately from broader optimization opportunities. Ticket links can support
this explanation but cannot replace it.

## What

Show the intended experience and scope as a screen journey or simulated
terminal the reader steps through, with each changed screen today beside its
proposed version. Add a scenario switcher only when several
interacting cases change the outcome and one-line rules cannot carry them.
State what changes and the preserved behavior a reviewer needs in order to
trust it, retaining exact business values and constraints. Do not enumerate
unchanged cases nobody would expect to change. When the change makes a state
newly reachable, show what the user sees there. State the bounded
implementation being recommended and why it
is sufficient. Distinguish observed failures from proposals.

## Decisions

Only real forks, as defined above, appear here, before the detailed work, as
decision cards beside the behavior they affect. Each option is its own card,
and selecting it shows its concrete consequence in the shared frame. Explain
the supported recommendation, alternatives that matter, and what depends on
the answer.
Keep recommendations distinct from agreements.
A choice settled by its recommended default is a rule in What or How, not a
decision. Omit this section when there is no real fork.

## How

Explain the overall mechanism, why it addresses the problem and how the named
tasks work together, drawn in `technical-illustration`'s technical views when
the change alters how parts fit together. Keep the level of
detail sufficient to judge feasibility and consequential tradeoffs. Describe
only established prerequisites.
Reuse current functionality before introducing new abstractions or services.
One coherent change normally stays in one reviewable patch. Describe a delivery
split only when its independent outcome, risk or dependency justifies it.

For each selected mechanism or necessary task, as a labeled step or card:
start with current behavior, the concrete proposed change, why it addresses the
problem and what the user will experience. State settled choices as rules and
keep only a real fork conditional on its decision.
State what it changes and preserves, which genuine prerequisites or decisions
it depends on, and its independently verifiable completion conditions, in
product terms rather than files, functions or fields.

Where a task changes a public contract, add that contract in the same block:
the interface, exact rules and failure behavior, through the preceding
examples. State one independently assessable behavior at a time, with its
trigger and outcome, as a visible one-sentence requirement. Use a switcher or
playground only for interacting cases that one-line rules cannot carry.
Preserve existing scenarios and constraints when revising. This is a precise
behavioral contract, not a command list, file walkthrough or implementation
recipe.

## Acceptance

Acceptance is the end-to-end journeys alone, each in the acceptance-journeys
record form (entry point, tool, environment and cost, steps, expected result,
failure cases and evidence), titled in words, drawn as numbered illustrated
steps and with no status line; delivery records status in its report. Do not
repeat the page's rules as
acceptance cards or codes. Size the set by that skill's rule: one journey per
changed user-facing flow, with failure and edge rules proven by focused unit
tests unless only the live path can observe them. Keep planned checks
distinct from results, and do not let acceptance silently require a new
coordination, metrics or evidence framework outside the selected change.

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
revision number.
Do not invent amendment history for a new draft.
```

## Approval checks

The human specification owns selected behavior, scope, rationale, observable
acceptance and real forks. A writing or revision request produces this
artifact, not an unsolicited execution brief.

Assess coverage and comprehension separately. Then assess proportionality
with a removal test: remove any block, sentence or component whose removal
would neither change the reviewer's decision, nor make the proposal harder to
understand and judge, nor leave a requirement, constraint or acceptance
condition of the selected outcome unstated. Repeating a stated fact does not
aid understanding. Investigation evidence, implementation detail, edge cases
no reviewer would fear, a list of unaffected cases, an unrequested catalogue
and a recap usually fail it, as does a paragraph that introduces a list or
section or qualifies it afterwards. The product context always passes: without it a
reader outside the code cannot judge why the change matters. For a visible
change, the screens today and proposed always pass too: without them the
reader cannot see what changes. There is no word
limit in either direction: a large multi-component change keeps every block
that passes. Size is still a symptom. A small-change page that runs past its
rules and acceptance, or a full page whose length tracks the template rather
than the change, almost always carries implementation detail, padded cases or
settled choices posed as decisions. Remove them rather than changing shape.
A page too thin for the reviewer to judge the change fails as surely as a
padded one: restore the reviewer-facing material it lacks, not the removed
detail.
Show a left-hand table of contents only with at least two entries (none for
a small change), few headings and meaningful section and
question names. Each fact appears once. Beyond the product context, supply
the background this audience needs without repeating its product knowledge.
Introduce relevant context before actions and use connected complete
sentences that name who acts, not fragments or a legend for internal labels. Question answers
belong in their own UI, with options and consequences beside the affected
behavior. Annotating text, exploring a scenario and picking an option do not
establish approval; only the owner's approval in chat or with the page's
Approve button does.

Trace each selected requirement,
constraint and preserved case to the proposal, and each proposed change back to
its purpose or justified support work. Check cross-requirement interactions,
not only individual acceptance statements.

Read the guide-level explanation without commands, path inventories or links.
The reader must be able to explain the problem, bounded proposal, reason,
consequential constraints, rules, acceptance and any real fork. Reference-level
detail must clarify a public contract, not introduce an undisclosed behavior
or choice. Revise when decisions are buried, a settled choice is posed as a
decision, files, functions or fields appear outside a public contract,
paragraphs mix independently assessable rules, a paragraph enumerates more
cases, options, steps, states or variants than a single sentence holds and
neither one-line rules nor an interaction carries them, a figure needs its
surrounding text, a legend or a caption to be understood, a change to how
parts fit together is narrated instead of drawn, a visible change lacks
the screen today beside the proposed one, a product frame differs from the real product, or
repeated qualifications hide the point.
An executive summary above an unchanged dense body does not pass. Neither a
coverage checklist nor fewer words proves comprehension. Restructure without
dropping requirements. Keep a real fork open rather than guessing it, and
settle every other choice by its recommended default.

If the human authorizes an execution plan to start delivery, it owns exact
operational metadata and maps every criterion and task back to this explanation.
Resolve contradictions and approve the identified versions of both artifacts
before the affected lanes start, without requiring a product Git commit.
Use the [execution-plan rules](execution-plan-template.md#execution-plan-rules)
for criteria, write sets, dependency checks, and gates. A readability edit cannot
silently change required behavior or widen an operational contract.
