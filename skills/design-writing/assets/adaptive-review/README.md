# Adaptive review overlay

Apply this shared correction after copying the stored Hugo/Starlight review
template into a new site's external artifact directory. Copy this directory's
`assets`, `layouts` and `static` contents into the corresponding site directories,
replacing matching files, then use the template's existing build and review
server. Apply it again before deliberately rebuilding an older copy. Do not
alter an already-running site or an installed template as a side effect.

This is an overlay, not a second renderer or server. It retains the existing
annotation client, review client, backend, identity and feedback store.
It targets the shared template's `custom/head-end.html` hook, carried Starlight
classes and `initCommentRail({ blocks })` consumer. Keep the existing
`review-client` shortcode on the page and use `howto` for the tutorial.
The GIF and still are bundled authentic captures; no runtime CDN is needed.

The reading canvas centers at a maximum of 90rem, prose uses 1.25rem with
1.6 line height and a 68-character measure, explanatory cards use 1.125rem,
and secondary labels use at least 1rem. Captured product frames keep their
own typography. Comments follow each local reading measure and move below
the passage when there is too little space beside it.

Existing `.scope`, `.moves`, `.card-grid` and `.op-previews` groups gain
relative column resizing when adjacent sections fit. A custom grid can use
`data-resizable-sections`. Give groups descriptive IDs, preserve logical DOM
order, and do not apply this attribute inside authentic product frames.
Each section needs 20rem by default, configurable through `--section-min`.
Dividers support drag and arrow keys, with Shift for a larger step. Reset
widths clears only that group's saved preference. Narrow layouts stack
without dividers; wider layouts restore and clamp remembered proportions.

The single-play GIF appears above the title the first time that browser
identity visits the page, independent of revision. Commenting help reopens
it. Close and replay remain keyboard accessible. Reduced motion starts with
the still until replay is chosen; print and static reading include the still
and equivalent instructions. Preferences use the existing browser-local review
identity and normalized page path, never accounts or another service.
Unavailable storage leaves reading and commenting usable.

The contents list remains ordinary links on narrow screens. Keep `toc: false`
to omit the right-hand list, and `sidebar.hide: true` for small changes.
The overlay does not change Share, tutorial feedback semantics, review
storage or author identity. Comments remain feedback, not approval.
