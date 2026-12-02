# Visual specifications and intent briefings

Use this reference for human-facing proposals, specifications and demo or
presentation approval packages. The active
method still owns their behavior, approval and delivery. Only the user's
explicit destination or requested format, or a tracker template the user's
work requires, takes precedence over the defaults below. A delegating agent's
brief sets the location only: a file path or extension in it is never a
format request.

## One proposal, two representations

Keep one authoritative editable source set and its figure sources. Generate a
reading copy from those inputs, binding it to their revision
or exact-byte hashes in the approval record. Visible text names a revision by
number, never by hash. Regenerate after changes rather than independently
editing two proposals. Approval identifies the version actually reviewed.
The reading copy is not a second plan or an execution manifest.

Specifications default to a Markdown source set with Hugo shortcodes, built as
a static site by Hugo and served locally. Hugo is pinned per site through the
npm `hugo-extended` package. Starlight's look (header, sidebar, tabs, asides,
code frames, fonts and widths) is carried over as Hugo templates, CSS and fonts
under Starlight's MIT license, with no Hugo theme underneath. Reuse the stored
Hugo spec-site template at the durable location the host's environment memory
records. It provides Mermaid code blocks and donut, bars and line shortcodes.
Use the [adaptive review authoring guidance](../assets/adaptive-review/README.md)
for the reading scale, local comment placement, section widths and first-visit
tutorial. It supplies procedures and static tutorial resources, not a copy-only
runtime correction. Make necessary production changes through the existing
template clients in the authorized external site workspace, and record its
working source, build and acceptance evidence. Keep reusable procedures here,
not executable payloads. Rebuild older sites deliberately; never change another
running site or reinstall the external template silently.
When none exists, derive one once: take the plain CSS from the pinned
`@astrojs/starlight` package's `dist/style`, take the compiled component CSS
and markup fragments from a one-time build of a minimal Starlight page, keep
Starlight's license notice, then record the template's location in environment
memory. Interactive components are Hugo shortcodes plus plain JavaScript
bundled with Hugo's `js.Build`. Use bundled assets and installed,
version-pinned libraries, not runtime CDNs. Static HTTP serving is not a
feedback backend and root-relative site paths do not imply that the output
opens through `file://`.

Only the user-level overrides named at the top of this reference change these
defaults. Non-specification proposals and media
approval briefings retain their standalone HTML default: embed library styles, images/SVG and licensed fonts
or use a system-font stack. That file must open from disk without a server,
network connection or adjacent assets. An explicitly required offline spec
copy follows this same contract.

Preserve complete static and printable reading at the same source revision.
Core requirements, decisions, figures and all illustrated branches must remain
readable without interactive controls. Use a supported library export or
ordinary static pages rather than promising that a hidden player prints.
Verify an offline copy separately when offline delivery is required.

Keep working sources and evidence in session artifacts or the chosen external
system. Use the host's external artifact location for renders, production
dependencies and large outputs. Content approval does not authorize committing
these artifacts to product Git history.

## Design a lean reading path

People read many specifications a day. A spec exists to give a human the
context to judge a proposal quickly. Judge every heading, paragraph, figure
and component by whether it shortens that path.

- State each fact once, where the reader needs it. Link to it instead of
  restating it in an overview, a closing summary, a caption and a card.
  Repetition is a defect, not reinforcement. Leanness removes duplicates,
  bookkeeping and padding. It never removes a required constraint, real fork,
  feared failure case or acceptance condition.
- Simplicity comes first and wins over every other rule here. Keep only what
  the approver needs to judge the change, plus every decision they must make.
  A template slot, review finding or process note earns no place by itself.
  Show before telling where a figure carries the point faster than a
  sentence, in the form `technical-illustration` chooses. A small change
  carries no component beyond, for a visible change, the screen today beside
  the proposed screen and, when it crosses a component boundary, one
  technical view, and a list of one-line rules is its right form. In a full
  specification, when a sentence or short list cannot carry shaped content
  (cases, options, flags, steps, states, variants, sorted items), use the
  component that carries it, as described under
  [Use the medium](#use-the-medium). Prose says what to notice and why it
  matters.
- Show a table of contents only when it has at least two entries: then it
  is one simple, high-level list of the sections on the left, never nested,
  becoming ordinary links above the reading area on narrow screens. Otherwise, and
  always for a small change, there is no table of contents and the left
  sidebar is hidden with `sidebar: { hide: true }` in the page's front
  matter. There is never a right-hand "On this page" list: the stored
  template shows it only when a page sets `toc: true` in front matter, and a
  specification never does.
- Center a fluid reading canvas capped at 90rem with at least 1rem outside
  padding. Align titles, prose and components to its shared edges. Keep prose
  near 68 characters, while figures and product frames can use the canvas.
  Use 1.25rem prose, 1.125rem explanatory cards and at least 1rem secondary
  labels with 1.6 body line height, without shrinking these roles on phones.
  Preserve authentic product-frame type. Adjacent sections resize relatively
  through dividers, arrow keys and Reset widths; they stack when
  their readable minimums no longer fit. Inspect at 2560px as well as 320px
  and at native 200% browser zoom.
- Use few headings. An h2 marks a reader question worth jumping to. Most
  content needs no h3, and h4 is never used to subdivide. An option, rule,
  screen or appendix entry does not get its own heading: use a card, a
  labeled step or a disclosure.
- Show no status, revision number, owner or review round on the page: not a
  header line, metadata block, badge row or color legend. The review record
  and the approval request carry them.

Every specification opens top down in plain sentences. Under the title
comes the product context spec-delivery's
[template](../../spec-delivery/references/spec-template.md) requires: two to
four plain sentences on the product, its users, what the change means for
them and the business reason, before any cause, code or mechanism. Then come
the problem, the proposal and the decision sought, each said once above the
first section heading, and in a
full specification a compact in-scope and out-of-scope pair. Sentences name
who acts and use everyday words. A small change, as spec-delivery's
[template](../../spec-delivery/references/spec-template.md#small-change-shape)
defines it, follows the product context with the change, then its one-line
rules and acceptance. In either shape, a change to visible behavior shows the
screen as it is today beside the proposed screen, including each state the
change makes newly reachable, and that comparison survives every trim along
with the product context. Avoid oversized hero banners, decorative card grids
and marketing copy.

The opening carries the decision and any real fork with its recommended
answer, so the page ends at acceptance and discussion with no closing line
or synthesis. A requested catalogue or changelog sits between acceptance and
the discussion.

Lead with the selected outcome and actual decision sought. Omit redundant
"not implemented or approved" disclaimers and internal investigation labels.
Engineering
synthesis comes before presentation: when the request asks for the complete
opportunity catalogue, preserve it as reference without making it the
implementation contract. Otherwise unselected opportunities belong in the
conversation, not the specification.
The main path explains the smallest sufficient mechanism, preserved behavior
and acceptance. Layout, figures and interactions do not justify larger scope.
Build substantial proposals
around visual explanations of the problem, mechanism, important states and
consequential choices. Invoke `technical-illustration` for these figures.
A proposed interface needs representative screens before implementation.
A change that alters how parts fit together is drawn in
`technical-illustration`'s technical views, not narrated in paragraphs.

Name every requirement, decision, question, option, scenario, step, tab,
card and section in words that say what it is, such as "Keep edited files"
or "Memory data opt-in". Coded or alphanumeric labels such as R1, D2, Q3,
AC-4, T1 or "Option A" are banned as titles, tab labels, chip text and
in-prose references, including ranges like "R1 to R10". People do not hold
codes in their heads. Refer to an item by its name and link to it. An
upstream tracker key such as a work item or issue number may appear as a
link beside the descriptive name, never instead of it. The ban also covers
what readers see in the address bar, hover text and data: element ids,
anchors, URL fragments, badges, counters and the keys that link items, so
use slugs such as `#keep-edited-files`, never `#req-R1` or a numbered
fragment such as `#step-3`. A visible ordinal in a sequence ("Step 3 of 5")
is fine beside the step's name. Codes rendered
through a data array still count. Check the built pages, not only the
sources, for any visible or linked code.
Structure must explain the content without a color legend.

Each section answers one reader question. Place its figure beside a short
explanation of what to notice and why it matters, followed by the exact
requirements or acceptance it clarifies. Keep comparable views at comparable
scales. Use several readable views, or one diagram revealed step by step,
instead of a crowded master diagram.

Restructure text walls rather than wrapping them in cards, shrinking fonts,
turning paragraphs into images or hiding the contract behind toggles.
Consequential constraints, rules, real forks and acceptance
remain visible. Secondary citations and supporting detail can be separate.
No word limit or image quota replaces the reader's task.

A visual should remove interpretation work by exposing a consequential
relationship. Do not attach one to every catalogue entry by formula or
repeat the complete explanation in both the figure and surrounding prose.
Keep optional experiments and policy alternatives clearly outside the
selected commitment until chosen.

For media briefings, show the overall film or live experience first, then
its selected segments with exact narration separated from explanatory prose
and inspected stills beside the relevant passage. End with the bounded
production decision. Reuse an existing script rather than silently rewriting
it while changing presentation. Do not turn the sprint inventory into a
feature-by-feature film or an execution manifest.

For changes to an existing UI or workflow, follow the shared
[comparison guidance](../../technical-illustration/references/comparisons.md):
actual Current remains unannotated, Proposed carries change explanations,
and visible actions/results connect to the exact contract. Use a different
visual form when no meaningful UI comparison exists. Essential scope and
acceptance stay visible outside popovers.

## Design the page deliberately

A spec is a product people use, not a word-processor document rendered to
HTML. Decide how the reader will absorb each part, then choose the element
that serves it.

Start from the stored Hugo spec-site template, its carried-over Starlight
components (asides through Markdown alerts, tabs, code frames) and its design
tokens. Write asides as alerts such as `> [!NOTE]`, `> [!TIP]`,
`> [!WARNING]` (Starlight's caution) or `> [!CAUTION]` (Starlight's danger);
Starlight's `:::note` syntax renders as literal text in Hugo. Add purpose-built shortcodes where those components do not present
the content well. Build them in the spec's external workspace, style them with
the site's design tokens and reuse them across pages. They are designed parts
of the page. Do not patch library output with ad hoc CSS overrides, rehype
fixes or scripts that hide defects. Purpose-built integration with a
documented library behavior, such as the annotation focus, Comment button and
note-count handling in spec-delivery's collaborative review, is not a patch.
Check the installed version's actual
exports and behavior before selecting an integration, and inspect real keyboard
behavior instead of treating a library's name as an accessibility guarantee.

Define a small token set for both appearances: page surface, raised surface,
text, muted text, accent, focus and one status set. Check the contrast of every
text and background pairing that appears, including diagram labels, inactive
controls, captions and callouts. Never ship default library or diagram colors
without checking them against the theme.

### Use the medium

Components serve a full specification whose content has a shape that
one-line rules cannot carry. A small change uses none beyond the screens and
the one technical view the lean reading path allows, and no
section, case or component is added because the site offers it. For each
section that needs one, choose the interaction that lets the reader get the
point in seconds, then write only the prose it cannot carry.
Choose components by the shape of the content, not by formula:

- **Screen journey** for an ordered experience: one screen at a time, framed,
  with its caption and consequential questions beside it. The reader advances
  by clicking the highlighted control on the screen, with arrow keys or through
  a thumbnail filmstrip. Show the position and allow zoom. Never auto-advance.
- **Image set** for unordered views: a manual gallery with captions, visible
  position, keyboard arrows, thumbnails and zoom (a purpose-built shortcode
  or a version-pinned library).
- **Scenario switcher** for cases whose outcomes one-line rules cannot carry: a segmented
  control or tabs that swap one shared frame between cases, each with a
  one-line outcome. Never a paragraph per case.
- **Playground** for options or flags that combine: a control per option
  drives a live result in the true-to-form frame, for example the command's
  actual output with those flags, and highlights the governing requirement.
- **Before/after toggle or drag slider** over the same frame.
- **Variant tabs** for per-platform, per-client or per-role differences over a
  shared frame, with the differences highlighted.
- **Stepped diagram or scrubbable timeline** for mechanisms and sequences:
  Next reveals one stage at a time and highlights what it changes and which
  requirements it enforces, with Previous, Reset and Show all. Each step
  control is named by what it shows, never by position.
- **Sorted or filterable list** for items classified by a rule: an animated
  sort into labeled groups, where each item reveals its reason on hover or
  focus.
- **State explorer** for a lifecycle whose rules matter: selectable states and
  transitions.
- **Decision cards** beside the affected behavior: one card per option, the
  recommendation marked and the consequence on each card. Selecting an option
  switches the shared frame to show that consequence. The answer control comes
  from [contextual review](../../spec-delivery/references/collaborative-review.md).
  Never paragraphs that name Option A, B and C.
- **Requirement rows:** one visible sentence each. Selecting a requirement
  highlights where it applies. Selecting an element shows the requirements
  that govern it.
- **Hover-or-focus detail and disclosures** for definitions, rationale,
  edge-case detail, citations and appendix entries, attached to what they
  qualify, instead of separate paragraphs or tables.

Every component has keyboard operation, visible focus, accessible names and a
reduced-motion mode. Print and no-JS rendering show every step, branch, screen,
state and option expanded.

Keep prose next to a component to two sentences on what to notice. A paragraph
over about four lines on screen, or one enumerating more cases, options,
steps, states or variants than a single sentence holds, is a defect to
convert. A narrative user journey becomes a screen journey.

Condensing never hides the contract. The one-sentence statement of every
requirement, real fork and acceptance item stays visible without
interaction. Interaction carries the examples, variants, rationale and detail
that explain them.

### Let each figure explain itself

Choose each figure's form from the content's shape and animate only when
motion carries order, cause or change over time, by `technical-illustration`'s
form rule. Every figure reads from its title, labels and line words alone;
one that does not is redesigned, not captioned or given a legend. A moving
figure:

- Builds with CSS, JavaScript or authored SVG from the same content as the
  rest of the spec, not a video unless the subject is video, and uses
  true-to-form product UI when it shows the product.
- Provides pause and play, which
  [WCAG pause, stop, hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)
  requires for motion over five seconds, plus replay and step controls named
  by what they show. Interaction stops any autoplay, and at most one figure
  on a page autoplays, once, holding its final frame.
- Under `prefers-reduced-motion`, starts paused on the final frame with its
  step controls. Print and no-JS show the final frame with the ordered step
  captions, each kept in the DOM so it takes comments.
- Never loops indefinitely, flashes more than three times per second or
  animates decoration.

### Make product UI true to form and well crafted

When a spec shows a product surface, the reader must recognize it as the
product. A generic or approximate mockup is a defect, not a simplification.
Faithful is not the same as plain: present every frame at its best, the way a
product page or release note would show it. A bare default rendering, such as
gray text on a black box, is as much a defect as an inaccurate one.

- **Web or desktop UI:** build frames from the product's own stylesheets,
  tokens, fonts, icons and component markup, or from real captures of the
  current build. Proposed screens extend those, not a lookalike.
- **CLI:** render a terminal that matches what the tool actually prints:
  real command names, flags, prompts, output layout, symbols, colors and
  spacing. Capture current output from the real tool, and derive proposed
  output from its existing formatters and messages. Animate typing and output
  at realistic speed. Style the terminal deliberately: a curated theme checked
  for contrast in both appearances, a coding font such as Cascadia Code or
  JetBrains Mono at a readable size, generous padding, refined window chrome
  with radius and shadow, and a prompt whose segments are visually distinct
  from the command and its output. Use the tool's own colors and emphasis.
  When the spec proposes new output, its colors and symbols are part of the
  proposal: design them for scanning (status words, counts, the fix line) and
  state the plain fallback for `NO_COLOR` and non-interactive output.
- **Hosted surfaces** (editor, chat client, IDE extension): match the host
  chrome that frames the change.
- Use real names, data shapes and realistic values, never placeholder text or
  "Item 1".
- Frame every product surface with the same care: realistic content density,
  hover, focus, selected and disabled states, and a frame that sits on the page
  with consistent radius, shadow and spacing. When the product has no designed
  look of its own, give it a deliberate one rather than a browser or library
  default.
- Before publishing, compare each frame with a capture at the same scale. Any
  difference other than the proposed change and its presentation polish is a
  defect.

The spec's design tokens style the page. The product's own styles style the
product frames inside it. The spec's own components (decision cards, stepped
diagrams, switchers, checklists, controls) meet the same bar: consistent
tokens, considered type scale and spacing, visible states and purposeful
motion, never unstyled defaults.

### Diagrams

Naive Mermaid is not acceptable: the default theme, automatic layout with
crossing edges, dozens of nodes, unlabeled arrows and low-contrast labels.
Invoke `technical-illustration` for consequential figures. Use the template's
Mermaid blocks and chart shortcodes whenever they can draw the figure, and
author SVG only for one they cannot draw. If Mermaid is used, map its theme to
the site tokens in both appearances, label edges with their meaning and keep
each view readable at delivery size. Split or step-reveal a diagram rather than
adding nodes. Inspect the rendered result, not the source. A diagram that needs
a color legend is redesigned.

For standalone briefings, daisyUI with Tailwind is a suitable low-runtime option: its documented
[theme controller](https://daisyui.com/components/theme-controller/) and
[radio comparisons](https://daisyui.com/components/tab/) work through CSS.
Its [native-details disclosures](https://daisyui.com/components/collapse/)
can keep supporting content available without an application framework.
Use actual components, not handwritten substitutes with borrowed class names.

Select and pin available versions for the production. Bundle the required
styles and assets, embedding them for a standalone copy and retaining licenses. Build dependencies stay
in the external workspace. Prefer an already suitable library over adding a
second competing component system. These instructions do not require a
maintained exporter, new app or repository-owned scripts.

## Apply researched layout principles

- Use descriptive, visually distinct headings and predictable grouping.
  [NN/g's heading-led scanning research](https://www.nngroup.com/articles/layer-cake-pattern-scanning/)
  supports a readable hierarchy, not a particular decorative theme.
- Provide stable in-page links. The left-hand contents list, when present,
  becomes ordinary links above the reading area on narrow screens, never a menu.
- Design the comment space into the page grid from the first layout, not
  after the content is built. Reserve a narrow comment rail on the right of
  the bounded prose column, present even when a page has
  no notes, so adding a comment never reflows or covers content. Each
  commentable block (paragraph, list item, caption, component state) aligns
  its affordance and its note marker, such as a count badge, to its own first
  line in that rail. The affordance is a designed control from the site's
  tokens, quiet at rest, clear on hover and focus, and reachable by keyboard
  and touch. It never sits inline with text, overlaps it or floats over a
  figure. Blocks with notes show their marker without hover, and the open
  thread appears in the drawer or beside the block without shifting the
  reading column. Threads nest, and a reply indents under the note it answers,
  flattening only past a readable depth. Use the single Reply control at the
  bottom of the thread, never a separate Reply control on each message.
  Wide figures and product frames keep a rail position at
  their caption. On narrow screens the rail collapses into an in-flow control
  under each block. A table whose rows carry comment controls stacks or wraps
  its cells on narrow screens rather than scrolling sideways, so no control
  ends up offscreen. When a rail element sets its own `display`, also add
  `[hidden]{display:none}` for it, because an author `display` rule overrides
  the browser's `hidden` style and leaves empty badges visible.
- [USWDS typography guidance](https://designsystem.digital.gov/components/typography/)
  recommends at least an effective 16px for body text, at least 1.5 line
  height for long passages and a good long-text target of 66 characters.
  Start around 18-20px and 60-70 characters, then inspect the chosen typeface.
  These starting values are not universal conformance thresholds.
- Use a bounded prose column within a responsive layout, as described in
  [GOV.UK's layout guidance](https://design-system.service.gov.uk/styles/layout/).
  Bound the prose, not the page: figures and interactive frames extend to the
  full content width. Keep captions and their images together.
- Use deliberate type roles, spacing, surfaces and semantic emphasis. Let
  them fit the subject rather than enforcing one house palette. Pair color
  with labels or shape. Avoid decorative card grids and oversized openings.
- Distinguish primary and secondary information using
  [progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/).
  Never hide conditions of approval behind collapsed panels. Distill's
  [t-SNE explanation](https://distill.pub/2016/misread-tsne/) is an example of
  reasoning through visual comparisons, not proof that every spec needs an
  interactive article.

## Support both appearances and accessible reading

Provide a visible Light/Dark control with an accessible name, keyboard
operation and clear selected state. Preserve reading position and content
when switching. Keep both appearances legible across text, links, focus
indicators, callouts and figures. Use a dark initial appearance for HTML
specifications unless the user explicitly requests otherwise. For other
briefings, a light initial appearance remains a reasonable default.
Cross-visit persistence is not required.

Preserve actual capture colors and accepted visual-design samples. Adapt
authored explanatory graphics through theme-aware source or paired assets.
Do not invert pixels indiscriminately. Print in a readable light palette
regardless of the current screen theme.

Use semantic headings, landmarks, meaningful links, a skip link and visible
keyboard focus. Meet [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html):
4.5:1 for ordinary text and 3:1 for qualifying large text. Check actual library
states, including inactive comparison controls.

Reading content must [reflow at 320 CSS pixels](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).
For diagrams that genuinely require two dimensions, provide bounded full-size
inspection and an accessible account instead of unreadably shrinking labels.
[Complex figures](https://www.w3.org/WAI/tutorials/images/complex/) need a short
identifying alternative plus accessible essential relationships or values.
Adjacent prose can supply that account without duplicating whole sections in
alt text.

Respect reduced motion. Printing must preserve requirements, figures,
explanations and all illustrated branches, with navigation chrome removed
and no clipped content.

## Make a rule explorable when that helps

Use small deterministic interactions, not a second full presentation. Keep
the same scenario and acceptance criteria while the reader changes a
consequential choice or assumption. Show the resulting state and its reason.
Expose a counterexample when another assumption favors a different option.
Do not rig a demonstration to guarantee the author's preferred conclusion.

Show a journey through the screen journey component, not tabs styled as one.
Provide named states, a clear reset and links to the relevant contract.
Keep the one-sentence statement of each requirement and acceptance item
visible outside interactive panels. A printable account must preserve all
branches. State model simplifications
where they affect the conclusion. Illustrative counters are not measured
time, cost or performance.

Apart from that one autoplaying figure, timed playback is finite and
reader-started, with automatic
state highlighting, pause and reset. Switching scenarios stops the prior run.
A static diagram is not timed playback. Verify the chosen component's
completion and reduced-motion reading rather than silently replacing a
requested player.

Scenario controls neither record human approval nor launch work. Every
specification site is commentable through
[contextual review](../../spec-delivery/references/collaborative-review.md).
Use its feedback backend, reviewer attribution and version-bound
incorporation contract. Do not treat illustrative screen markers as
reviewer-created annotations or option picks as approval.

## Check the actual reading copy

For a site, serve the exact build and inspect all pages through HTTP. For a
standalone or required offline copy, open it from a different directory with
networking disabled.
Check every embedded figure, internal link, keyboard control, theme and
required interaction. Inspect dense sections and representative figures at
desktop and narrow widths, including 320px, and inspect print output.
For an example, exercise every named branch and reset against its written
rule. Preserve usable static content when optional interaction is unavailable.

Check the page as a reader would. A table of contents appears only with at
least two entries, on the left, high-level and not nested, becoming ordinary
links on narrow screens, with no right-hand or "On this page" list
anywhere, and a small change has none. Content uses a centered fluid canvas,
capped at 90rem, with readable prose rather than unbounded lines.
No fact, requirement or rationale is stated twice, and no
hash appears in visible text. Each figure reads from its title, labels and
line words alone, with no legend and no step control named by position; a
moving figure moves only where motion carries order, cause or change over
time, pauses, replays, holds its final frame and starts paused under reduced
motion. Every specification opens top down in plain sentences: the product
context (product, users, what the change means for them, business reason),
then the problem, the proposal and the decision, without restatement. A
small change follows the product context with the change, then one-line
rules and acceptance, with no other component than the screens today and
proposed for a visible change and one technical view when it crosses a
component boundary. A visible change in
either shape shows each changed screen today beside its proposed version,
including newly reachable states. No paragraph
enumerates more cases, options, steps, states or variants than one sentence
holds. Every product frame
matches a real capture apart from the proposed
change. Each rendered diagram is legible with sufficient contrast in both
appearances. Every component works by keyboard and prints expanded. No
title, chip, badge, id, anchor or URL fragment on the built page carries a
coded label such as R1 or A10.
Commenting works on the served build, including component captions and
states. Every comment control and marker sits in the reserved rail, aligned
to its block, and none overlaps or crowds text at desktop or narrow widths.

Recheck hidden panels, theme-swapped figures and print content after any
library or theme change. A build, a library name or a previous successful
export is not evidence that the current reading copy preserves every branch.
Keep a prior source baseline when revising and compare required content,
decisions and source evidence semantically. Word counts or word-multiset
comparisons can flag loss, but cannot establish meaning or comprehension.

Check source-to-copy agreement and image evidence, not just styling. Ask
whether a reader can explain the outcome, mechanism, constraints, choices and
acceptance from the artifact itself. Mechanical checks do not establish human
understanding or approval.
