# Adaptive review authoring

Use these procedures when building an authorized external Hugo/Starlight review
site from the stored template. This directory supplies authoring guidance and
the authentic tutorial GIF and still, not an executable overlay. Copying these
resources alone does not implement resizing, on-demand help or comment
placement. Adapt the existing template clients in the authorized site workspace,
using its existing build and review server. Keep executable production code
there, not in this repository or disguised as Markdown or another resource.

Record the working site's source, build, feedback store and acceptance evidence
in the session record and project memory. Rebuild older sites deliberately;
never alter another running site or install a shared-template change silently.

## Set the reading scale and local alignment

Center a fluid canvas capped at 90rem, with at least 1rem outside padding.
Align the title, prose and components to its shared edges. Bound prose near
68 characters, not the entire canvas. Use 1.25rem prose, 1.125rem explanatory
cards, at least 1rem secondary labels and 1.6 body line height. At the normal
16px root these are 20px, 18px and 16px; retain relative units for reader
preferences and do not shrink those roles on phones. Product frames keep
their authentic typography.

Put each passage's Comment control and stored-note count beside its own first
line, not at the canvas's far edge. The working layout reserves 4rem for that
local rail and positions its control about 12px beyond the passage. Below
32rem of local available width, move it below the passage in reading order.
Measure available space before subtracting the rail allowance so the layout
does not oscillate around the threshold. Reposition after section resizing,
font loading, drawers, tabs and other visibility changes. Hidden passages
have no stranded controls. Figure controls stay with their captions.

## Preserve relative section resizing

Allow adjacent explanatory sections to resize by dragging their divider or
using its arrow keys. Use a 20rem readable minimum per section by default;
arrows adjust 10px, or 40px with Shift. Transfer width only between the two
adjacent sections and keep logical reading order. Give each group a stable,
descriptive identity and accessible divider labels and width bounds.

Remember relative proportions per existing browser-local review identity,
normalized page and section group. A revision alone does not reset them.
Clamp remembered widths to the available space without erasing the wider-screen
preference. When minimums no longer fit, stack and hide dividers; restore
proportions when space returns. Ignore collapsed zero-width grid tracks.
Reset widths clears only that group's preference. Malformed or unavailable
storage must not prevent usable layout, reading or commenting.

## Keep commenting help hidden until requested

Use `static/review-help/commenting-tutorial.gif` and its matching still as local
resources, not a CDN dependency. Keep the tutorial and How to comment panel
hidden on every page load, including first visits, returning visits and new
revisions. Do not automatically open help from missing or stored visit state.
The quiet Commenting help control explicitly opens the compact single-play
GIF above the title. Close hides it and returns focus to that control.
Replay restarts it. Keep all controls keyboard accessible, and leave passage
Comment controls available while help is hidden. No seen-state storage is
needed to decide whether help opens.

Reduced motion starts with the still until explicit replay. Failed animation
falls back to the still. Print, assistive technology and static reading retain
equivalent instructions: use Comment beside a passage or select text and
choose Annotate, reply in the thread, and use Anything we missed for general
discussion. State that feedback is not approval. Keep the overview reachable
without a repeating instruction section. Storage failure must not prevent
reading or commenting or cause help to open automatically.

## Check the real site with existing tools

Keep the existing annotation backend, note targets, author identity, feedback
store, Share flow and nested threads. Use the single Reply control at the
thread bottom. Read counts from persisted root notes, excluding replies and
resolved notes. Open the existing composer and focus it after the drawer is
visible; do not introduce a replacement review panel.

Retain light/dark appearance, visible focus, touch access, static and print
reading, and theme access on phones. Use ordinary contents links above the
reading area on narrow screens, never a menu or right-hand contents list.
Small changes have no contents list.

Use existing browser and shell tools, not new repository scripts or tests.
Check 2560px, intermediate widths, 320px and native 200% browser zoom for
document overflow, readable type and nearby controls. Exercise drag, arrows,
reset, reload, leaving and returning, and narrow-to-wide restoration. Exercise
first visit, returning visit, reload and a new revision with help hidden.
Exercise explicit help opening, close and focus return, replay, reduced motion
and blocked storage.
Create a real note and reply, reload and verify persistence and unchanged
identity through the existing API or store. Keep the actual working source,
build identities and uninterrupted journey evidence outside Git.
