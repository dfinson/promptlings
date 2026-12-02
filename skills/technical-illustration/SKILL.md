---
name: technical-illustration
description: Render representative design stills before production and source-backed explanatory figures for specifications, PR descriptions and review comments. Reuse existing visual components without starting a full video or interactive-presentation workflow.
---

# Technical Illustration

Make a proposal judgeable or a mechanism understandable through a picture.
The calling workflow owns the argument, evidence, approval and publication.
This skill supplies the visual, not another director or an execution framework.
Em dashes are banned from all output.

## Establish what the reader needs to see

Identify the question, audience, destination, supported content and selected
visual direction. Reuse the caller's existing record and unchanged assets.
Distinguish these uses:

- **Design approval:** a proposed screen or content frame exposes the concept,
  palette, typography, layout and realistic information density before full
  production. It is not a capture of implemented behavior.
- **Explanation:** a comparison, state diagram or sequence makes a
  source-supported relationship visible.
- **Observed behavior:** a real capture shows what actually happened at the
  recorded revision. An authored imitation cannot replace it.

Every figure explains itself: a first-time reader understands it from its
title, labels and line words alone, without the surrounding text, and each
step control is named by what it shows, never by position. A figure that
fails is redesigned, never dropped and never patched with a legend or an
explanatory caption. Remove only figures that decorate or repeat prose.

Choose the form from the content's shape: share of a whole as a donut,
comparison as bars, before and after side by side, a trend as a line, steps
or states as a Mermaid sequence or state diagram or a stepper, flow or
allocation as a sankey, history as a timeline and branching as a gitgraph.
Animate only when motion carries order, cause or change over time; a figure
whose final frame says everything is drawn still. The shared spec-site
template the host's environment memory records provides Mermaid code blocks
and donut, bars and line shortcodes. Fix a site figure or component in that
shared template first, then rebuild each site from it.

When a change alters how parts fit together, draw it in up to three views,
each titled with what it shows: where it lands in the stack (layers), what
calls what (dependency edges) and how a run proceeds (a sequence with
lifelines, alternate branches as an "if / otherwise" fragment). Draw only the
views the change needs, and label each changed part added, changed or
removed in words on the drawing, never by colour alone. A dependency view
draws every edge the diff adds or removes, a removed edge included, marks an
unchanged edge as unchanged, and its `desc` states the same delta as the
drawing. Labels never touch a box, line or
arrowhead at delivery size. Put a part's change words on its box and keep an
edge label to a few words, so the drawing fits a phone frame. A small change gets
one view, and only when it crosses a component boundary. Each view carries an
SVG `title` and `desc`, and at 320 CSS px no view widens the page or shrinks
its labels: it reflows or stacks, or, when a genuinely two-dimensional
diagram cannot, it stays inside its own frame and offers a full-size view. A
chain or column of boxes is not two-dimensional: it stacks, and the template's
Mermaid blocks redraw a left-to-right flowchart top-down at phone width. A
flowchart keeps at most two parts side by side in any row so that redraw
fits; group or split a view that needs more. Draw a
view with the template's Mermaid blocks when they can express it, which also
gives the full-size link, rather than hand-drawn SVG or a page-specific
shortcode.
Only the sequence view moves: it steps through the run,
then offers a replay. Specifications and PR descriptions use this standard.

For specification sites, follow the caller's presentation contract: map figure
colors to the site's contrast-checked tokens so they stay legible in light and
dark, and split or step-reveal a dense mechanism rather than adding nodes.
Keep one screen and its explanation together, with consequential questions
beside it. Present screen sequences through the caller's screen journey
component.

## Compose the useful view

When available, load `frontend-design` for a consequential visual direction.
It is not a mandatory dependency of this shared skill: selective installations
may not include it. Otherwise use the caller's established design system and
the composition/inspection guidance here and in [rendering](references/rendering.md).
Ground palette, typography and layout in the subject, identify the focal
evidence, keep a consistent visual vocabulary, and inspect realistic content
at delivery size. Do not invent a house palette or install a missing skill
automatically. Preserve a caller's stricter required-tool contract.
An accepted direction remains authoritative until its inputs change.

Choose realistic subject content. Show a representative mechanism or screen,
not only a title card, palette swatch or generic mood board. Expose materially
different layouts and states with additional views where needed. Neither one
image per scene nor a fixed image quota is required.

Use the [rendering guidance](references/rendering.md) for the selected route.
Prefer established components for controls and document chrome. Reuse the
caller's composition, assets and styling when available. Choose a simple
diagram when it answers the question, and composed stills when visual treatment
is itself the decision. Build only the selected views before approval.
Do not construct working mini-apps, a full timeline, narration or video merely
to obtain them.

Keep related objects recognizable across views. Put labels on what they name,
use comparable scales for comparisons, and make the consequential difference
visible. One enormous diagram full of small text is not an alternative to a
wall of prose.

For current/proposed UI, before/after evidence, annotations or reveal controls,
read [comparisons](references/comparisons.md). Reuse actual screens/components
when their context makes the change easier to judge. Keep Current untouched
and put change annotations on Proposed only.

## Render, inspect and return

Render the actual image or vector output and inspect it at the destination's
viewing size. Check its meaning against the source as well as legibility,
hierarchy, clipping, label accuracy and focal point. Full-size inspection must
remain possible when the destination reduces a diagram.

Return the inspected visual, its title and text alternative, editable
source and the design/source revision information needed to reproduce it.
Place the visual beside the passage or decision it explains. Keep the claim,
important qualifications and requested action in readable text too. Complex
figures need an accessible account of the relationships or values they convey.

Authored markers explain a visual; they are not reviewer-created feedback.
For every specification site, give each screen a stable identity and a
commentable caption or supported screen discussion. Preserve the caller's
reviewed-version mapping. Do not claim text annotations support image regions.

Retain provenance in the caller's record. Use specific captions such as
"Proposed queue view" when that distinction changes what the reader can infer.
Do not add generic production-origin badges or use a disclaimer to excuse
unsupported content. Exclude sensitive data before rendering or upload.

For approval samples, bind the script or storyline and visual revisions in
the existing approval record. Feedback is not approval. A material visual
change returns for review before dependent production, while unchanged valid
work is retained. A still establishes appearance, not motion quality, runtime
correctness or final acceptance.

Use the destination's authorized attachment path. For PRs, preserve authentic
behavior captures and verify uploaded links. If uploading is unavailable,
return the files with their intended placement, not placeholders or local
paths presented as published assets.

Keep production source, dependencies, captures and renders in the host's
authorized external artifact location, outside the repository and installed
skills. Preserve licenses and retention policy. Record actual costs or elapsed
times only when measured. Fewer rendered frames do not establish end-to-end
authoring speed.

## Failure boundary

A missing required renderer or source is a specific blocker. Follow the
caller's established toolchain recovery procedure. Do not repair global tools,
switch to a paid service, fabricate a screenshot or start a full media job
as an automatic fallback.

Omit a figure only when the text alone fully answers the reader's question,
never because the figure failed to explain itself. A required approval preview or essential
explanation remains blocked until supplied or its scope is explicitly changed.
Retain unfinished sources as drafts and hold the approval request when
required rendering or visual inspection failed. Do not present an approval
request alongside an admission that its required picture was never inspected.
