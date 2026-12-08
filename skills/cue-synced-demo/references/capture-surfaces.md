# Editor, Demo Time and document capture

Read this when a take records desktop VS Code, uses Demo Time, needs VS Code Web stills or shows a produced document. Browser capture, the pointer rules, event logging and assembly stay in `SKILL.md`.

## Code walkthroughs in VS Code

Use this route when the director selected real editor interaction as evidence or the user requested it. Explaining implementation with source-derived excerpts belongs to the director's composition route and does not require workbench capture.

Retain enough Explorer, tab and editor context to make the demonstrated navigation understandable. A visible pointer travels at human speed to each thing before it is used: expand folders, click the file, move to the region, hover or go to a definition, then highlight the discussed block in place. Narrate meaningful navigation, and omit routine travel that does not support the takeaway. Keep the relevant code legible at delivery size. A source excerpt or still may support explanation, but never substitute for editor actions the approved story promises to demonstrate.

- **Launch:** start desktop VS Code with Playwright's Electron support (`_electron.launch`) on the VS Code executable, with the workspace folder, a fresh `--user-data-dir` per take so view state does not carry over, and a fixed window size equal to the delivery resolution. Keep extensions enabled, because `--disable-extensions` raises a notification. Dismiss notifications and wait for a visible Explorer row before the take starts, not for a fixed delay. `playwright` is installed locally in the production workspace.
- **Pointer and real input:** drive the workbench with Playwright mouse and keyboard input, using integer coordinates because Electron rejects fractional CDP mouse positions. Playwright recordings draw no pointer, and libraries such as `ghost-cursor-playwright` neither render one nor work against Electron. Inject a small DOM pointer overlay into the workbench that follows the mouse events, move it as described in `SKILL.md` "Move the pointer like a hand", and probe one visible move before the take. This overlay is the minimal project-local glue the walkthrough needs.
- **Pace:** never show code scrolling for more than two or three seconds. For short distances, scroll briskly with a human wheel rhythm. For long distances, move the pointer to the scrollbar or minimap and click or drag to jump near the target, or click the symbol in the Outline view or breadcrumbs, then finish with a short scroll. Keep silent navigation under about 1.5 seconds; narrate the move itself when it takes longer.
- **Editor actions:** use the `demotime-code-demo` skill from [Demo Time](https://github.com/estruyf/vscode-demo-time) (Apache-2.0) for what clicks cannot express well, such as patching a file from base to head or a precise highlight, and its `executeVSCodeCommand` action for commands such as `revealInExplorer` or `editor.action.revealDefinition`. Read-only acts that only navigate and highlight are valid.
- **Recording:** by default record the Playwright-driven window and log events against the driver clock. Desktop VS Code cannot run headless, so keep the fixed-size window unobstructed for the whole take.
- **Narration binding:** a cue that describes where the viewer is going binds to the start of the visible navigation toward it, so speech accompanies the movement; a cue about specific lines binds to when they have rendered, scrolled into place and are highlighted.

## Demo Time video export

`npx @demotime/video export` hides the workbench chrome and draws no pointer, so it does not suit walkthroughs. Use it only for editor-only clips that intentionally omit the Explorer: pass settings as a file path, set the capture size, mux narration afterward because the export is silent, and delete the temporary workspace copy it keeps. The `start` event in `demo-events.jsonl` is the clock origin and each `sceneStart` is a scene event; map them to the narrated event names.

## VS Code stills and Web workbench states

Invoke the `vscode-playwright` skill from [microsoft/hve-core](https://github.com/microsoft/hve-core) (MIT). It drives VS Code Web through `serve-web` with Playwright, applies theme, zoom and layout, and verifies readable editor text.

## Produced documents

Convert office files to PDF with LibreOffice headless, or with Word where it is installed for the closest Word layout. Then render the PDF pages to images with Poppler `pdftoppm`, or display them in the browser with pdf.js. Show the real pages as held frames or composed overlays, narrating only what is visible.
