# Architecture views and specification-site figures

Read this when a change alters how parts fit together, or when the figure is published on a specification site.

## Three views of an architectural change

When a change alters how parts fit together, draw it in up to three views, each titled with what it shows: where it lands in the stack (layers), what calls what (dependency edges) and how a run proceeds (a sequence with lifelines, alternate branches as an "if / otherwise" fragment). Specifications and PR descriptions use this standard.

- Draw only the views the change needs. A small change gets one view, and only when it crosses a component boundary.
- Label each changed part added, changed or removed in words on the drawing, never by colour alone. Put a part's change words on its box and keep an edge label to a few words, so the drawing fits a phone frame.
- A dependency view draws every edge the diff adds or removes, a removed edge included, marks an unchanged edge as unchanged, and its `desc` states the same delta as the drawing.
- Labels never touch a box, line or arrowhead at delivery size.
- Each view carries an SVG `title` and `desc`. At 320 CSS px no view widens the page or shrinks its labels: it reflows or stacks, or, when a genuinely two-dimensional diagram cannot, it stays inside its own frame and offers a full-size view. A chain or column of boxes is not two-dimensional: it stacks, and the template's Mermaid blocks redraw a left-to-right flowchart top-down at phone width. A flowchart keeps at most two parts side by side in any row so that redraw fits; group or split a view that needs more.
- Draw a view with the template's Mermaid blocks when they can express it, which also gives the full-size link, rather than hand-drawn SVG or a page-specific shortcode.
- Only the sequence view moves: it steps through the run, then offers a replay.

## Specification sites

The shared spec-site template the host's environment memory records provides Mermaid code blocks and donut, bars and line shortcodes. Fix a site figure or component in that shared template first, then rebuild each site from it.

Follow the caller's presentation contract: map figure colors to the site's contrast-checked tokens so they stay legible in light and dark, and split or step-reveal a dense mechanism rather than adding nodes. Keep one screen and its explanation together, with consequential questions beside it. Present screen sequences through the caller's screen journey component.

Give each screen a stable identity and a commentable caption or supported screen discussion. Preserve the caller's reviewed-version mapping. Do not claim text annotations support image regions.
