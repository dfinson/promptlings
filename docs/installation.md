# Installation

## Choose what to install

Run `npx cohortex` as shown in the [README](../README.md#install). Node.js
22.20 or later is the only prerequisite. The default installation includes all
ten agents, bundled Cohortex skills, and the supporting toolchain.

| Command | Effect |
| --- | --- |
| `npx cohortex` | Same as `install`: tools, then agents and skills, then Basic Memory |
| `npx cohortex publish` | Agents and bundled skills only. Needs nothing beyond Node.js |
| `npx cohortex memory` | Basic Memory, its skills, MCP registration, and login startup |
| `npx cohortex tools` | System packages, applications, and external skills |

Agent selection and component selection are separate: `--review` selects three
agents but `install` still installs the default tools.

The installer prints its plan and asks for approval. Add `--yes` for an
approved noninteractive run. Help, listing, and dry-run perform no downloads
or writes.

### Releasing to npm

Merge product changes into `main`, then select **Actions > Publish > Run workflow**
with branch **main**, or run `gh workflow run publish.yml --ref main`.
The default release type is `alpha`. Select `beta`, `patch`, `minor` or `major`
in the form, or pass `-f release_type=minor` to the command.
No explicit version, local publish command, version-bump commit, or follow-up merge
is needed. The workflow rejects other branches and tags before running tests
or granting the publishing job write permissions. Pushing a tag does not trigger
publication.

The Git tag records the released version and points to the exact selected main
commit. [The Bash release script](../.github/scripts/release.sh) uses npm's pinned
SemVer library to select a version above every existing release tag, npm version,
and the source manifest's baseline. Invalid versions and release types fail.
It stamps that version into `package.json` and `npm-shrinkwrap.json` only in its
temporary checkout. The source manifest identifies the development baseline,
not the latest published version. npm's `latest` tag identifies the installed release.

| Current highest version | Selected type | Next version |
| --- | --- | --- |
| `0.1.0-alpha.5` | `alpha` (default) | `0.1.0-alpha.6` |
| `0.1.0-alpha.5` | `beta` | `0.1.0-beta.0` |
| `0.1.0-beta.2` | `beta` | `0.1.0-beta.3` |
| `0.1.0-beta.2` | `alpha` | `0.1.1-alpha.0` |
| `0.1.0` | `alpha` | `0.1.1-alpha.0` |
| `0.1.0` | `patch` | `0.1.1` |
| `0.1.0` | `minor` | `0.2.0` |
| `0.1.0` | `major` | `1.0.0` |

Stable increments follow npm's SemVer rules, including finalizing an existing
prerelease: `minor` from `0.1.0-beta.2` produces `0.1.0`.
Returning to an earlier prerelease channel advances the patch first so version
precedence always increases. Every release type is published as `latest`.

The workflow installs Python 3.12 and the pinned FastMCP test dependency on
Windows, macOS and Linux before testing the stamped package. It then reserves
its version tag, and publishes with provenance and `--tag latest` through npm
trusted publishing. New reservations require the selected SHA to equal the
current main tip, checked during preparation and again before reserving the tag.
If main advances before reservation, start a new run from main. The pipeline
does not silently switch to source that the test jobs did not check.

Release runs are serialized through verification and never cancel an active
publication. `queue: max` retains up to 100 pending runs instead of replacing the
waiting run when another is dispatched. GitHub cancels further runs when that
queue is full. A queued run still has to pass the source-freshness check.
The token writes tags, not commits to protected main.

A rerun or another dispatch for the same commit and release type reuses its
reserved version. The annotated tag records the selected release type.
An existing reservation can resume after main advances, while its source remains
on main and no newer version has superseded it.
If npm already has it, CI compares archive integrity and skips publishing only
when the bytes match. It refuses conflicting packages and releases superseded
by a newer reserved or published version. A failed publish leaves its tag
reserved for recovery. Rerun that workflow rather than deleting or moving the tag.

Registry verification is a separate job. It retries stale metadata and transient
read failures up to 30 times, ten seconds apart. Each metadata fetch has a
30-second request timeout and at most three transport retries within 120 seconds.
Rerun failed jobs after a verification failure without publishing again.
Verification reads back `latest`, downloads the exact package from npm, checks
its archive hashes, and retains the tarball plus registry/package metadata in
a `cohortex-release-<RUN_ID>` workflow artifact for 14 days. That downloaded
tarball supports local installation when direct npm access is unavailable.
Dependencies still use the configured registry.

### Supported systems

| System | Package manager |
| --- | --- |
| Windows | WinGet, supplied by Microsoft's [App Installer](https://aka.ms/getwinget) |
| macOS | Homebrew, installed through its official installer if missing |
| Ubuntu 24.04+ or Debian 12+, x86_64 | APT |

Run the installer as your normal user. Native package installation can request
elevation, and global npm applications use `sudo` only when the global npm
prefix is not writable. The Linux browser recipe installs Google's Chrome
package and its system libraries through APT, so that recipe requires x86_64.
Linux also uses Astral's uv installer.

In Windows PowerShell, invoke npm tools through their `.cmd` entrypoints, such
as `npx.cmd`, `playwright-cli.cmd`, `hyperframes.cmd`, and `codeburn.cmd`, when script
execution is restricted.

### Default components

| Component | What the installer provides |
| --- | --- |
| Python, uv, Git, and GitHub CLI | Native packages, requiring Python 3.11+ |
| Basic Memory | Pinned uv tool with SQLite by default, opt-in dedicated Postgres, MCP-only memory skills, shared queue proxy, MCP registration, and user-login startup |
| Playwright | Global npm application, published skill, and Chrome browser |
| HyperFrames | Global npm application, published skills, rendering browser, FFmpeg, and FFprobe |
| Technical Demo | Pinned upstream motion-art-direction and animation-principles skills (HyperFrames skills come from the HyperFrames row) and Markdown production/writing/capture guidance. A reusable user-local runtime for the opt-in Remotion route includes Remotion 4.0.539 (CLI, Player, bundler, renderer and media), React, TypeScript and matching Chrome Headless Shell |
| Demo capture | VS Code when missing, pinned Demo Time extension and skills, vscode-playwright skill, document-rendering tools, and diff2html CLI |
| CodeBurn | When Foreman and its dashboard are selected: pinned global npm application that the dashboard's Spend view reads for token cost |
| Interactive Presentation | When the agent is selected: Playwright CLI with its browser and skill, the frontend-design and HyperFrames skills, and the pinned experience toolkit (esbuild, Shiki, Magic Move, Flubber, Rough.js, D3, dagre, Lucide, Tabler Icons, Fontsource fonts and axe-core) as global npm packages. These install regardless of opt-outs. Under `npx cohortex publish`, the default selection leaves the agent out, and naming it with `--agents` fails |

Document rendering uses Microsoft Word or LibreOffice. LibreOffice is installed
only when neither is found. On Windows, its program directory is added to the
user PATH. Poppler supplies PDF rendering.

Python applications use standard uv tool locations. Node applications use the
configured global npm location. Application versions and upstream skill
revisions are pinned in [`lib/pins.js`](../lib/pins.js). The publishers are
pinned package dependencies.

### Installer options

| Option | Effect |
| --- | --- |
| `--all` | Select all ten agents, the default |
| `--review` | Select the two review agents: the-nitcracker and Sparring Partner |
| `--agents a,b` | Select agents by name |
| `--no-system-packages` | Use existing Python, Git, gh, FFmpeg, and uv, but still install selected applications and skills |
| `--no-memory` | Skip Basic Memory, its skills, MCP, startup, and read-side instruction |
| `--no-startup` | Rejected when installing memory: client-launched servers bypass the shared queue. Use `--no-memory` to omit the service |
| `--memory-port 8123` | Use a different Basic Memory backend port |
| `--memory-proxy-port 8124` | Use a different client-facing proxy port (default: backend port + 1) |
| `--memory-backend postgres` | Opt into a dedicated pgvector Postgres container and reindex Markdown; `sqlite` explicitly selects SQLite. Without this option, preserve the existing backend or default to SQLite |
| `--memory-postgres-port 5433` | Dedicated Postgres loopback port, only with `--memory-backend postgres`. Port 5432 and the memory service ports are rejected |
| `--no-playwright` | Skip Playwright CLI, its browser, and skill. Linux Chrome is still required by HyperFrames |
| `--no-hyperframes` | Skip HyperFrames, media binaries, and skills |
| `--no-demo` | Skip VS Code, Demo Time, vscode-playwright, motion-art-direction, animation-principles, the Remotion runtime and Headless Shell, LibreOffice, Poppler, and diff2html |
| `--no-skills` | Skip external published skills, not bundled Cohortex skills |
| `--no-readside` | Skip the global memory read-side rule |
| `--no-dashboard` | Skip Foreman's dashboard, its lane tools MCP server, and its settings file |
| `--no-codeburn` | Skip CodeBurn. The dashboard's Spend view then shows how to install it |
| `--list` | List agent names and exit |
| `--dry-run` | Print the plan without downloading or writing |
| `--yes`, `-y` | Approve the printed installation plan without a prompt |
| `--version`, `--help` | Show the version or usage |

Bundled skills are published with any agent selection, including their scripts
and references. New agents and skills in the package are discovered
automatically. The memory capture companion is included when Memory Manager
is selected and memory is enabled. Sparring Partner's four core review methods
(`technical-investigation`, `design-analysis`, `test-analysis`, and
`evidence-verification`) are included, along with `static-signals` and the shared
`design-forks-and-bets` skill that Sparring Partner and Nitcracker
load. The shared `acceptance-journeys` skill, which Spec Master, `spec-delivery`
and Sparring Partner load for end-to-end journeys, is also included. Review does
not require the host's built-in rubber-duck. The shared `intent-alignment` skill is also
included; Sparring Partner applies it in every review. Installing the skill does not
add another reviewer.

Technical Demo uses HyperFrames by default and Remotion only when explicitly
selected. HyperFrames skills are fetched unless `--no-hyperframes` or `--no-skills` is given; Interactive Presentation installs them regardless.
`install` and `tools` fetch the other external demo skills from the revisions pinned in
[`lib/pins.js`](../lib/pins.js), including
[motion-art-direction and animation-principles](https://github.com/iart-ai/motion-design-skills)
for motion direction, timing and review vocabulary. `--no-demo` or `--no-skills` skips them. `publish` supplies only our agent and
[production support](../skills/technical-demo-production/SKILL.md), so it assumes
the upstream toolchain is already installed. No upstream skill checkout is bundled in
this package.

With demo tools enabled, installation also prepares the opt-in Remotion runtime at
`~/.cohortex/runtimes/remotion-4.0.539` under the user's home directory on every
OS. Exact package pins live in [`lib/pins.js`](../lib/pins.js).
Matching packages and the browser cache are reused on subsequent installs.
Remotion's own CLI prepares Headless Shell with `browser ensure`. `--no-demo`
skips both packages and browser, while `--no-skills` only skips upstream skills.
CUDA and GPU drivers are never installed.

The producing agent uses upstream CLI/configuration or public APIs from its external
workspace. The production skill explains explicit package/browser resolution,
version matching, measured rendering defaults, reuse, cancellation and output
inspection. It does not ship a custom renderer, job format or process supervisor.
Additional project dependencies, captures, bundles and generated media stay outside
the managed runtime, repository and installed skills. Runtime and asset licenses
remain separate.

The bundled [technical-illustration](../skills/technical-illustration/SKILL.md)
skill reuses available diagram, browser and selected media tooling for early
design stills and explanatory figures. Publication distributes its instructions
and references automatically, not another renderer or service.
Its `frontend-design` guidance is optional for selective Spec Master or
Technical Demo installs: bundled composition guidance and an existing design
system remain available. Interactive Presentation retains its stricter
installer-managed design-tool requirements.

Specifications and media approval briefings use the
[document guidance](../skills/design-writing/references/html-specifications.md).
Specifications default to a Hugo-built reading site with Starlight's look and deliberately
designed components, full-width content and a left-hand table of contents only when it has two or more entries (one hamburger on mobile, no right-hand list). Other proposals and media briefings retain self-contained HTML. Selected libraries
are version-pinned in the producing agent's authorized external workspace,
not added as global installer dependencies. Readers need no package installation.
An explicit offline copy needs a verified supported export.

Every specification site is commentable through the
[review contract](../skills/spec-delivery/references/collaborative-review.md):
reviewer attribution, a durable feedback store at a recorded path and
contextual incorporation into the spec. Sharing through an access-controlled
dev tunnel is optional. The installer distributes this
Markdown guidance, not a review server, tunnel CLI, app registration or custom
exporter. The producing agent reuses available tooling and supported integrations
and reports a missing required capability instead of silently substituting
browser-local notes or static mock controls.
Existing managed-toolchain failure procedures still apply.

Experiment Director and its `ab-testing` routing and `comparative-evaluation`
method skills are discovered through the same publication path. To select only
that agent, use `npx cohortex publish --agents experiment-director --no-readside`.
This publishes instructions, including the method's protocol template and
research references, plus `reasoning-first-writing` for proposals and results
explanations by the director and caller.
Selective agent installs still publish bundled skills, so a caller using
`ab-testing` must check that Experiment Director is actually available before
delegating.

Foreman launches implementation lanes as Factory sessions, which delegate to
Spec Master and Sparring Partner, and saves through Memory Manager, so install
Factory, Spec Master, Sparring Partner and Memory Manager with memory enabled
alongside it. With
`--agents foreman` alone, Foreman returns kickoff prompts for lanes whose
agents are missing and reports that nothing was saved. Its review lanes,
including consequential ones, run Sparring Partner.

Start Factory the same way, as the session's agent (for example
`copilot --agent factory`), or let Foreman launch it. A running session cannot
switch to Factory. Factory carries the same subagent-blocking settings as
Foreman, and on hosts without them its instructions tell it to stop when
invoked as a subagent, because the user approves its specification in its own
session.

Start Foreman by selecting it as the session's agent, for example
`copilot --agent foreman`. It is not meant to run as a subagent or child
agent. Copilot hosts block subagent use through `disable-model-invocation`,
and OpenCode, MiMo Code and Kilo publish it as a primary agent. Firebender,
Vibe and xum publish it as a non-delegable agent. Other hosts have no such
switch, so Foreman's instructions tell it to refuse when another agent invokes
it.

When Foreman is selected, `install` and `publish` also install its dashboard
unless `--no-dashboard` is given. The dashboard is a localhost cockpit that
shows, for every repository Foreman briefs, your change requests and the
reviews waiting on you, the tracker board for the current iteration,
deployments, lanes with their running observations and previews, services,
worktrees and events. The dashboard server owns the state updates: while the
page is open, its collector reads GitHub change requests, merges and
deployments, and Azure DevOps or GitHub Issues work items, through the `gh` and
`az` sign-ins you already have, each on its own interval, and caches the
results under `~/.cohortex/foreman/cache/`. It joins them with the lanes
recorded from lane tools reports, the status file Foreman keeps and each lane's
session history.
Foreman only sets up the connections: it detects the code host from the git
remote, imports an existing Team PRs dashboard configuration when one is
present, writes a profile per repository under
`~/.cohortex/foreman/profiles/`, checks each sign-in and repairs a failed
one when you choose Set up connections on the page. The profile holds no
credentials. For a code host or tracker the server does not read, Foreman
reads it with the tool your session has connected and writes the records into
the status file. Foreman's poll also observes each changed lane: what changed,
the evidence for it, and, when the profile names a preview command, a loopback
preview with screenshots under `~/.cohortex/foreman/screenshots/`.
The installer copies:

- The page and its server to `~/.cohortex/foreman-dashboard/`, with the
  installed version in `version.json`. The page is a React app built with
  [shadcn/ui](https://ui.shadcn.com) components. Its source is in
  `dashboard/web/` in this repository, and only the prebuilt files under
  `dashboard/public/` ship, so it needs no package installation or network
  connection. Each install replaces the folder's contents, so files an older
  version left behind are removed. The server, its collector and the
  GitHub and Azure DevOps readers need only Node.js and the `gh` or `az` CLI
  for the sources they read.
- The lane tools, `lane-tools.mjs` in the same folder, a local stdio MCP
  server that the installer registers as `foreman-lane-tools` through add-mcp
  in Copilot CLI and Claude Code when they are detected, the harnesses Foreman
  starts lanes in (the Copilot app reads Copilot CLI's MCP settings). Other
  harnesses, such as VS Code or Claude Desktop, are left untouched. Lanes use it to report phases, decisions they
  need and completion, and to wait for your decisions; Foreman uses it to read
  lane state and wait for the page's requests. Each wait returns within 40
  seconds, below the harnesses' default tool time limits, and the caller waits
  again. It talks only to the dashboard on this PC and keeps reports on disk
  under `~/.cohortex/foreman/spool/` while the dashboard is down.
- `~/.cohortex/foreman/settings.json` with `{"pollMinutes": 5}`, only when
  that file does not exist. `pollMinutes` (1 to 120) sets how often Foreman
  refreshes the status file while lanes are active or the page is open. The
  server reads the sources it covers on its own schedule while the page is
  open, and Refresh reads them at once (at most every 20 seconds).

The page's actions (Review, Fix, Merge when ready, Verify, Move to Accepting,
Write my update and the lane actions) are recorded by the dashboard server and
reach the Foreman session or the lane through their lane tools wait; the page
itself changes nothing else. Foreman never approves or merges directly:
Merge when ready turns on the code host's automatic merge, Verify runs
acceptance journeys without moving the work item, Move to Accepting needs a
separate confirmation in the session, and the daily update is a draft that is
never sent.

Foreman starts the server at the end of its briefing when nothing answers at
its recorded address (`http://127.0.0.1:4747` by default) and reports the
page's address. That address carries a key the server creates each time it
starts and records only in `~/.cohortex/foreman/dashboard.json`. The server
keeps `~/.cohortex/foreman/` readable only by you, so other users on the
machine cannot read the page or send requests through it. Open the address
once and the browser remembers the key until the server restarts; after a
restart, open the address from Foreman's next briefing. `--no-dashboard` leaves
existing copies in place; delete `~/.cohortex/foreman-dashboard/` and the
`foreman-lane-tools` entry in each harness's MCP settings to remove them.

Opt-outs skip installation. They do not uninstall tools, stop existing services,
or remove earlier registrations. Failed commands stop installation, and earlier
successful package installations remain available for retry.

### Install from source

`npx cohortex` resolves through your configured npm registry, including
corporate mirrors of the public registry. When the package is not yet available
there, run it directly from GitHub. Both source routes need Git, and behind a
proxy both Git (`http.proxy`) and npm (`proxy`, `https-proxy`) must be set:

```bash
npx github:dfinson/cohortex
```

Or from a clone, which also works for local changes:

```bash
git clone https://github.com/dfinson/cohortex
cd cohortex
npm install
node bin/cohortex.js
```

The published package ships `npm-shrinkwrap.json`, so `npx cohortex` installs
the exact dependency versions that CI tested. A source install uses the same
lockfile through `npm install`.

Both forms take the same commands and options.

### Upgrading from Promptlings

Cohortex was published as `promptlings` up to 0.1.0-alpha.14. The package still
installs a `promptlings` command that runs the Cohortex installer. Running
`npx cohortex` over an earlier install retires what it left behind:

- `publish` removes rule files and `promptlings-memory-capture` skill copies
  that carry a Promptlings managed name and marker. It also stops the running
  Promptlings dashboard after its `/health` endpoint confirms the recorded
  instance.
- The first Foreman publish copies `~/.promptlings/foreman` to
  `~/.cohortex/foreman` when the new folder does not exist yet.
- `memory` stops and unregisters the Promptlings login service (Windows
  scheduled task, launchd agent or systemd unit). After the service releases
  its lock, it copies the write journal to `~/.cohortex/memory` so accepted
  writes that were not delivered yet are kept.

`~/.promptlings` stays in place as a backup. Delete it after the new install
works. Restart running agent sessions and Foreman lanes so they load the
renamed rules, skills and dashboard.

If the old dashboard does not exit within five seconds of being stopped, the
installer stops before copying its state. Close it and rerun the installer.

The installer does not touch Claude Code plugins. If you added the code review
plugin from the old `promptlings` marketplace, replace it in Claude Code:

```text
/plugin uninstall promptlings-code-review@promptlings
/plugin marketplace remove promptlings
/plugin marketplace add dfinson/cohortex
/plugin install cohortex-code-review@cohortex
```

## Where files go

| Content | Publisher | Targets |
| --- | --- | --- |
| Agents | [`rulesync`](https://github.com/dyoshikawa/rulesync) subagents | Every harness with global subagent support |
| Bundled skills | `rulesync` skills | Every harness with global skill support |
| External skills | [`skills`](https://github.com/vercel-labs/skills) | Every harness it supports |
| Memory read-side rule | `rulesync` rules | Harnesses with dedicated global rule files |
| PR description rule | `rulesync` rules | Harnesses with dedicated global rule files |
| Code review routing rule | `rulesync` rules | Harnesses with dedicated global rule files |
| Basic Memory MCP | [`add-mcp`](https://github.com/neon-solutions/add-mcp) | Detected harnesses |

Agent and skill publication includes harnesses that are not installed, so
unused harness directories can appear in your home directory. Paths follow
each publisher's defaults. `add-mcp` does not honor `CLAUDE_CONFIG_DIR`.
Stdio-only clients such as Claude Desktop connect through
[`mcp-remote`](https://github.com/geelen/mcp-remote).

The PR description rule ships with the bundled `pr-description-writing` skill,
so every `install` and `publish` includes it, independent of memory options.
It requires agents to load that skill before creating a pull request or changing
its title or description by any route, including one-paragraph patches, and to
reload it after context compaction. Hosts can list a skill by name only or drop
its full text after compaction, so a skill trigger alone does not reliably
activate it. **This applies to future sessions across repositories.** The rule
lives in a dedicated `cohortex-pr-description-writing` file per supported
harness, such as
`~/.copilot/instructions/cohortex-pr-description-writing.instructions.md` or
`~/.claude/rules/cohortex-pr-description-writing.md`, and each publish
rewrites it. Copilot's copy uses `applyTo: '**/*'`, which Copilot treats as
always on. Claude Code's copy has no `paths` frontmatter, because Claude Code
loads a path-scoped rule only after reading a matching file, and a PR edit can
happen without one. Its source is [`rules/pr-description-writing.md`](../rules/pr-description-writing.md).

The rule also enforces real before/after screenshots or video whenever they
give reviewers a clearer comparison. Plain-text evidence is allowed only when
neither medium would clarify the change or both are genuinely infeasible after
checking capture and attachment alternatives, with the concrete reason recorded.
This includes rendered results of backend changes. Video does not need a separate
request when sequence, interaction or timing makes it the clearer evidence.

The code review routing rule ships whenever `sparring-partner` is among the
selected agents, independent of memory options. It routes every code review to
Sparring Partner by default, including re-reviews and review lanes a
coordinator delegates, unless the user names or selects another reviewer or asks
for a security review. Risky or consequential work goes to Sparring Partner too.
A delegating coordinator must
launch the reviewer as the `sparring-partner` agent rather than restating a
review checklist in its kickoff. It lives in
`~/.copilot/instructions/cohortex-code-review-routing.instructions.md`,
`~/.claude/rules/cohortex-code-review-routing.md` and the matching file for
other supported harnesses, with the same always-on Copilot scope and unscoped
Claude Code copy as the PR description rule. Its source is
[`rules/code-review-routing.md`](../rules/code-review-routing.md).

## Basic Memory setup

Basic Memory 0.24.1 uses its unchanged SQLite backend on `127.0.0.1:8000`.
All MCP clients register the Cohortex-managed `basic-memory` server at
`http://127.0.0.1:8001/mcp`, the shared queue proxy, rather than the backend
port. The installer does not register the backend port directly with supported
client harnesses. The backend remains the proxy's upstream dependency.
FastMCP 4.1.3 owns protocol forwarding, tool
discovery, typed results, sessions and HTTP/SSE transport. It is explicitly
pinned in Basic Memory's existing uv environment, without patching Basic Memory.
The installer copies `memory-proxy.py` and the Node service supervisor to
`~/.cohortex/memory/`, outside disposable npm download paths. The existing
service starts the supervisor, which owns one FastMCP gateway child and one
Basic Memory child. The gateway binds before the backend starts. Readiness
requires discovering the backend's tools through the gateway, not merely
receiving the gateway's initialization response. Maintenance waits for both
listeners to stop before replacing the environment or changing worker settings.
No second database backend
or additional OS service is installed.

Windows uses a limited, current-user Scheduled Task, macOS a LaunchAgent, and
Linux a systemd user service. Windows retains its `pythonw.exe` task wrapper,
which starts Node without a console. Node starts the gateway using the installed
uv environment's Python and starts Basic Memory with windowless child creation.
The other platforms start Node directly.
Linux startup
requires an active systemd user session. The installer checks the MCP
initialization response before reporting success.

### Agent access and write serialization

Agents and skills must use only the Cohortex-managed `basic-memory` MCP
registration, which routes through the shared queue proxy. Do not select another
Basic Memory MCP registration or connect directly to the backend. Running
`basic-memory` or `bm`, starting another MCP server, opening `memory.db`, or
accessing Basic Memory note files directly is prohibited. A proxy failure is a
blocker, not permission to switch servers or fall back to the CLI. Installer
installation and maintenance commands are exempt. The generated read-side
rule, Memory Manager, Foreman, bundled capture skill and adapted upstream
memory skills carry this contract.

Before registering clients, the installer probes the proxy's MCP tool list and
requires the proxy-specific `memory_queue_status` tool alongside Basic Memory's
read and write tools. A Basic Memory endpoint that lacks the queue tool is
rejected rather than treated as the client-facing proxy.

The installer also adapts the pinned upstream memory skills and their installed
Copilot/Claude copies. CLI-only doctor, literary-analysis and OKF recipes become
MCP workflows with explicit unsupported-maintenance boundaries. Import, orphan
and cloud-login CLI fallbacks are removed. Changed local skill copies stop
installation for reconciliation rather than being silently overwritten.
Full-body replacements require the exact pinned-source or recognized-adaptation
hash, or byte-identical current generated output after line-ending normalization.
Recognized prior contracts upgrade on reinstall. Modified replacement bodies
are still refused, including when all installed copies share the same customization.
Ownership metadata uses the publisher's `XDG_STATE_HOME` location when set,
including outside the home directory. Modified skill files remain home-scoped.

The proxy derives its classification from 0.24.1's MCP tool definitions.
`write_note`, `edit_note`, `move_note`, `delete_note`,
`create_memory_project` and `delete_project` share one FIFO queue across all
sessions and projects. Unknown tools also serialize. Declared read-only tools
pass through concurrently. This policy is custom middleware, not built-in
FastMCP serialization. Mutation calls return after durable journal admission,
before backend discovery, note lookup or dispatch. A worker independent of
frontend requests owns delivery. Session deletion and client cancellation do not
cancel accepted work or wait for its delivery. Cancellation of an active worker
records an unknown outcome before its lane is released.

FastMCP terminates frontend Streamable HTTP sessions and creates a fresh
legacy-protocol upstream session per request. Frontend session IDs remain stable
for each connected client, but are not the backend's session IDs. Read-call progress
notifications and typed read results are forwarded semantically, not as
byte-identical HTTP/SSE messages. Mutation results instead use the queue's
advertised output schema: `accepted=true`, `applied=false`, `state=queued`
and `operation_id`. Native backend results are stored in the journal for
`memory_queue_status`, not returned as admission results. The framework's in-memory event store owns
frontend event IDs and resumption. Tool results are decoded in full; progress
and events remain streamed. A narrow upstream transport adapter disables the
SDK's default 1 MiB SSE-event cap so valid large notes are not rejected inside
the gateway. SSE parsing remains SDK-owned; downstream clients retain their
own response limits. Request bodies are limited to 64 MiB before
dispatch. Host and Origin checks are framework-owned. Both endpoints bind only
to IPv4 loopback. Do not register
the backend or launch another server when connecting additional clients.
Stdio-only clients use the pinned `mcp-remote` bridge to the same proxy.

Accepted undispatched requests have no waiting expiry or default count limit.
The journal must persist the full request before an acknowledgment is returned.
An explicitly configured capacity can refuse admission, and persistence failures
are reported rather than returning false acceptance. Delivery and recovery wait
for the mutation lane without consuming an admission capacity or waiting deadline.
Transient discovery, note/project lookup, partially materialized preflight state,
and definite safe lock refusals stay queued with their original operation ID and
arguments. The worker records `last_error`, `next_attempt` and `attempts`, then
retries delivery. Backend discovery failures, such as a backend that is still
indexing after a restart, retry after 1, 2 and 4 seconds, then every 5 seconds,
so queued work resumes within about 5 seconds of the backend accepting
connections. Note and project lookup failures and partially materialized
preflight state back off after 1, 2, 4, 8 and 16 seconds, then every 30
seconds. The step is based on the operation's total deferral count, so work
that has already waited starts at the longer interval. Lock refusals and
barrier conflicts retry after 30 seconds.
Queued work never expires and is never replayed with an unknown outcome.
Permanent validation or tool-not-found errors are durable rejections, not
silently retried.
A dispatched write has a ten-minute response budget, well above Basic Memory's
ten-second SQLite lock timeout. The upstream transport allows another minute
so it does not expire before the proxy. Transport failure or a
server-side HTTP or protocol failure can leave its commit outcome unknown.
The proxy reads the accepted note back to reconcile it automatically.
The same protection applies to MCP error results reporting
`EDIT_OUTCOME_UNKNOWN` or the default `Edit Outcome Unknown` heading. Middleware
inspects decoded typed results, not a custom streaming JSON parser. Confirmed
revision conflicts containing those words in a title or detail remain refusals,
not unknown outcomes.
For resolvable `write_note` and `edit_note` requests, the proxy reserves the
`promptlings_operation_id` frontmatter field and merges its receipt into
caller metadata. Full JSON MCP readback must contain that exact receipt and a
SHA-256 matching the accepted content before an uncertain write is marked
`resolved_applied`. This proves accepted note content, not completion of
Markdown materialization, indexing or vector synchronization. Basic Memory
0.24.1's MCP edit path accepts content transactionally before materialization.
A stale file or mismatched content/checksum is not proof of failure.

Existing-note edits and guarded explicit overwrites reuse the original accepted
checksum on retries. For `write_note`, the proxy adds a checksum only when an
exact path read resolves an unchanged lowercase slug filename. Other titles
retain caller-supplied checksums, but fuzzy title matches never become path
preconditions. Those titles are not read before dispatch, because a missing
title falls through to Basic Memory's title and vector searches, which can
outlast the 30-second read limit and stall the queue. Explicit `overwrite=false` creates can retry a returned lock
refusal without replacing an existing note. They are not replayed after lost
or uncertain responses: a delayed creator could otherwise recreate a note
after a later deletion. Definite returned lock refusals on safe writes are
deferred to the durable queue for a retry after 30 seconds, with the original
receipt and revision guard. At most two retries of uncertain guarded outcomes
use 30-second backoffs within the active response budget. A lost response can
leave the original worker running, so an unchanged read alone never proves
that worker failed. An unchanged accepted revision is not proof that a worker
whose response was lost has stopped.
Omitted overwrite preserves Basic Memory's configured behavior and is not
assumed safe for automatic replay. Missing-note edits and unresolved targets
remain manual when readback cannot prove acceptance.

Known target barriers use project UUID and canonical note path, including
aliases resolved through MCP. Unrelated notes continue through the serialized
mutation lane. Unknown tools or unresolved identities retain a conservative
broader barrier rather than risking duplicate edits. This includes title-derived
write targets whose filenames cannot be established exactly. receipts are checked
at recovery and every five seconds while uncertainty
remains. A target known only by title is read back at most once every five
minutes, so slow title searches cannot monopolize the mutation lane. That
interval is held in memory, so a proxy restart reads each such target once
during recovery before the interval applies again. Implicit project-bearing edit identifiers keep Basic Memory's native
routing and ambiguity checks instead of being pinned to a guessed default
project. Use an explicit project UUID to make those targets reconcilable.
Admission remains available despite these delivery barriers. Deferred queued
work conservatively holds later requests in the same project, or all projects
if its project identity is unresolved. Other explicit projects can proceed.
This preserves FIFO dependencies without guessing canonical identities.
Client disconnection does not cancel accepted queued or active work.

The gateway uses a separate SQLite write journal at
`~/.cohortex/memory/write-queue.sqlite3`, not Basic Memory's database.
SQLite WAL mode and `synchronous=FULL` durably record admission, dispatch and
the complete decoded result. An OS-held lock prevents two gateway processes
from owning the same journal. The managed installer preserves this file
across reinstalls. The gateway's `--journal-path` selects a separate location
for isolated deployments and crash tests.

On restart, definitely undispatched requests resume in their recorded FIFO
order, retaining any scheduled retry. They do not expire at the former
300-second waiting deadline. Historical terminal records are not automatically
replayed. Any recorded dispatch without a
completed outcome becomes uncertain. Recovery first reads back its persisted
receipt, then may retry only its persisted guarded arguments within the original
dispatch response deadline. Ambiguous targets retain their delivery barrier.
The dispatch deadline starts when delivery begins, not at admission.
Completed results persist in the journal, so their outcomes can be retrieved
without executing the write again.

`memory_queue_status` lists pending writes and the 50 most recent records,
including completed writes. Use its `next_before_sequence` cursor to page
older records. Passing an `operation_id` returns the saved request, result
and reconciliation evidence. Pending records include retry timing and the last
delivery error. List results contain bounded target summaries:
strings stop at 256 characters, non-scalar targets become placeholders and
`target._truncated=true` marks either case. Exact arguments remain available
through operation-ID lookup. Each mutation result carries its ID in MCP
metadata as `memory_queue_operation_id`. Admission is not a verified save. Before a
dependent write or required note readback, observe `completed` with a non-error
stored result or `resolved_applied`, then read the exact target through MCP.
Do not resubmit accepted queued work. If the admission response and ID were lost,
find the exact request through the status history and inspect its stored
arguments before retrying. Do not assume identical requests came from the
same caller.

When automatic reconciliation cannot settle an operation, only with explicit
user approval, stop the previous backend worker through
the managed service and read the exact target through MCP. Then call
`memory_queue_resolve` with the uncertain operation ID, `outcome=applied` or
`outcome=not_applied`, the readback evidence and `backend_restarted=true`.
Manual resolution records the finding and releases the remaining barrier. It
does not dispatch a replay. A manually verified `not_applied` outcome permits
a separately requested new write.

The journal contains full requests and results and is retained without
automatic pruning. Keep it private with the user's managed runtime.
Storage failures return an explicit journal error and block new mutations.
The frontend event store and MCP sessions remain process-local. After a crash,
clients establish new sessions and retrieve durable outcomes through the
status tool. Basic Memory and the gateway journal do not share a transaction,
so durable queueing does not provide automatic crash-safe exactly-once
execution of uncertain writes.

The installer disables Basic Memory's automatic updates to preserve its pin.
It preserves project configuration and routing while setting the measured
materialization worker count. Worker measurements and live acceptance are
described below.
Configuration resolution follows Basic Memory 0.24.1: `BASIC_MEMORY_CONFIG_DIR`,
then `XDG_CONFIG_HOME/basic-memory`, then `~/.basic-memory`. Relative environment
paths resolve against the installer's working directory, with no tilde or
embedded-variable expansion. Managed startup records the absolute selected
directory so login or restart cannot select a different configuration.

### Initial Node-proxy SQLite concurrency measurements

Initial Node-proxy acceptance on Windows on 2026-11-23 used Basic Memory 0.24.1
and the existing SQLite database, before the FastMCP replacement. Each round opened ten independent MCP
sessions, submitted ten `write_note` calls together, then submitted ten
`edit_note` appends together against one seeded note. No agent CLI processes
were used. Reads used MCP tools throughout. Two throwaway projects were
removed through `delete_project`, with registration and directory absence
verified afterward.

The first trial measured delayed search probes. The repeated trial started
polling immediately after each write acknowledgment for a unique body-only
token using `search_notes` with `search_type=text`, checking the exact returned
title. Search lag includes polling and HTTP latency, not vector-index completion.
Logs were observed for another 150 seconds after each round's edits.

| Route | Workers | Tool lock errors | Pool timeouts | Background SQLite lock exceptions, first / repeat | Edits retained exactly once, first / repeat |
| --- | --- | --- | --- | --- | --- |
| Direct, port 8000 | 4 | 0 / 0 | 0 / 0 | 0 / 0 | 6 / 8 of 10 |
| Proxy, port 8001 | 1 | 0 / 0 | 0 / 0 | 1 / 0 | 10 / 10 of 10 |
| Proxy, port 8001 | 2 | 0 / 0 | 0 / 0 | 0 / 0 | 10 / 10 of 10 |
| Proxy, port 8001 | 4 | 0 / 0 | 0 / 0 | 0 / 0 | 10 / 10 of 10 |

Direct concurrent edits returned four explicit concurrent-modification refusals
in the first trial and two in the repeat. Proxy rounds returned zero tool errors,
and all markers appeared exactly once in both `read_note` and the materialized
file read through `read_content`. The one-worker first-trial failure was one
SQLAlchemy SQLite lock exception from an internal `search_vector_chunks`
update, represented by two log lines. The competing lock holder was not
identified.

**The installer sets `materialization_workers=2`.** This is the lowest tested
value with zero observed lock errors in both trials. Its repeated-trial
acknowledgment-to-text-search lag averaged 331.1 ms, with a 294 ms median and
an 84-949 ms range. Four workers averaged 416.4 ms, with a 290 ms median and
a 171-1099 ms range. One worker averaged 233.6 ms in the repeat, but its
earlier lock failure disqualifies it. These sub-second two-worker text-search
lags are acceptable for the measured workload.

Per-note acknowledgment-to-search lag in the repeated trial, in milliseconds:

| Note index | Direct, 4 workers | Proxy, 1 worker | Proxy, 2 workers | Proxy, 4 workers |
| --- | --- | --- | --- | --- |
| 0 | 15052 | 255 | 304 | 201 |
| 1 | 11844 | 448 | 151 | 318 |
| 2 | 6426 | 451 | 284 | 171 |
| 3 | 9317 | 136 | 445 | 1099 |
| 4 | 5663 | 214 | 278 | 243 |
| 5 | 3386 | 188 | 949 | 405 |
| 6 | 5850 | 140 | 306 | 243 |
| 7 | 3569 | 178 | 195 | 363 |
| 8 | 4302 | 242 | 315 | 262 |
| 9 | 8130 | 84 | 84 | 859 |

Submission-to-search time includes queue waiting and the complete tool response,
not just materialization lag. Per-note totals in milliseconds:

| Note index | Direct, 4 workers | Proxy, 1 worker | Proxy, 2 workers | Proxy, 4 workers |
| --- | --- | --- | --- | --- |
| 0 | 28851 | 5601 | 5233 | 5214 |
| 1 | 36674 | 12804 | 10973 | 11760 |
| 2 | 36962 | 18871 | 19118 | 19389 |
| 3 | 26904 | 24735 | 27578 | 30151 |
| 4 | 37033 | 31051 | 34799 | 40371 |
| 5 | 37081 | 37374 | 42793 | 53828 |
| 6 | 36655 | 42975 | 54372 | 63604 |
| 7 | 32800 | 48061 | 64526 | 71855 |
| 8 | 36878 | 54888 | 75490 | 81710 |
| 9 | 32715 | 62322 | 82171 | 89756 |

The first trial's search probes started after the complete write batch.
Its reported timings are upper bounds and are not used as materialization-lag
measurements. Raw reports are `memory-concurrency-batch-probes.json` and
`memory-concurrency.json` in
`C:\agent-artifacts\61a53cc9-af32-4920-82c5-7444c0bfb615\`.
That artifact location expires after 14 days. The tables above retain the
decision evidence in this repository.

To repeat acceptance against the shared installed server, pause other memory
writers and use an external artifact directory:

```powershell
$env:COHORTEX_MEMORY_ACCEPTANCE_DIR = 'C:\agent-artifacts\<session-id>'
node --test tests\memory-concurrency.test.js
```

This opt-in test restarts the shared service, tries workers 1, 2 and 4, removes
its throwaway project and restores the installer-selected worker count.
It does not open SQLite or operate on note files directly.
For a transport-only regression with the existing worker choice, set
`COHORTEX_MEMORY_ACCEPTANCE_WORKERS=2`. It still compares ten concurrent
direct writes/edits at four workers against ten gateway writes/edits at two
workers. Reports include the FastMCP pin so historical Node-proxy measurements
remain distinguishable.

Initial Node-proxy post-reinstallation acceptance on this host, before the
FastMCP replacement:

| Item | Status | Evidence |
| --- | --- | --- |
| MCP-only agent access | Verified | No actionable CLI invocations in shipped or installed memory instructions. The installed managed block, Memory Manager, Foreman and capture skill contain the ban |
| Shared write proxy | Verified | Ten-session stress rounds, zero proxy tool errors, every edit present exactly once in accepted and materialized content, both throwaway projects removed |
| Worker choice | Verified | Workers 1, 2 and 4 measured. Two workers were the lowest consistently lock-free choice across both trials |
| Reinstalled clients | Verified | Scheduled task Running, one listener per selected port, both Copilot registrations retained at the proxy URL. Fresh SDK clients initialized, discovered 27 tools, performed scoped search/read and closed sessions. Both native App MCP namespaces read successfully after disable/re-enable |
| Actual Unix service startup | Unverified | Startup definitions are covered by focused checks, but this acceptance host runs Windows |

### FastMCP replacement acceptance

Real installed-server acceptance on this Windows host on 2026-11-23 used
Basic Memory 0.24.1 and FastMCP 4.1.3. Each route received ten concurrent
`write_note` calls and ten concurrent appends to one seeded note, followed by
accepted-revision and materialized-file reads through MCP. Background logs
were observed for 150 seconds after the edits.

| Route | Workers | Tool lock errors | Tool pool timeouts | SQLite lock exceptions in logs | Pool-timeout log lines | Edits retained exactly once |
| --- | --- | --- | --- | --- | --- | --- |
| Direct, port 8000 | 4 | 3 | 6 | 7 | 13 | 1 of 10 |
| FastMCP gateway, port 8001 | 2 | 0 | 0 | 0 | 0 | 10 of 10 |

Log-line counts can include several reports of one exception. The direct
route returned nine uncertain edit outcomes. The gateway returned zero tool
errors, with every marker present exactly once in both readbacks and all ten
new notes searchable. Its acknowledgment-to-text-search lag averaged 619.6 ms,
with a 230-1598 ms range. Per-note lags were 368, 294, 491, 411, 1598, 1366,
589, 426, 423 and 230 ms. Submission-to-write-response times ranged from
11577 to 121386 ms, including queue waiting.

The first replacement run had zero gateway lock or pool errors, but a
120-second queue deadline refused one edit before dispatch. Its readbacks
retained nine markers, with no duplicates. The final 300-second deadline
passed the repeated workload without refusals. Both throwaway projects were
removed through MCP, and two workers were restored after each run.
The worker choice retains the earlier 1/2/4 measurements above. The
replacement run revalidated two workers, rather than remeasuring all three.

| Acceptance item | Status | Evidence |
| --- | --- | --- |
| MCP-only agent access | Verified | Shipped memory contracts retain the CLI/database/note-file ban. Installed Copilot managed instruction block and Claude managed blocks contain it |
| Shared write gateway | Verified | Real ten-client write/edit round, zero tool or background lock/pool errors, exact accepted and materialized edits, throwaway project removed |
| Worker choice | Verified | Earlier 1/2/4 measurements selected two workers. Replacement two-worker text-search lag averaged 619.6 ms with zero observed locks |
| Reinstalled clients | Verified | Scheduled task Running, one loopback listener per port, installed runtime hashes match source, SQLite/worker/pin settings verified. Both Copilot aliases retain port 8001. Fresh SDK discovers 27 tools, searches, reads and closes its session. Both native App MCP namespaces read successfully |
| Actual Unix service startup | Unverified | Definitions and installer behavior have focused coverage. This real acceptance host runs Windows |

Reports are `fastmcp-acceptance/memory-concurrency.json` (initial deadline)
and `fastmcp-acceptance-300s/memory-concurrency.json` (final deadline) beneath
the external artifact directory above, with the same 14-day expiry.

### Durable queue crash acceptance

Historical acceptance of the earlier manual-reconciliation gateway on this
Windows host on 2026-11-23 used
Basic Memory 0.24.1, FastMCP 4.1.3 and two materialization workers.
It killed the isolated gateway process tree at two confirmed commit boundaries,
using the real installed backend and a separate durable journal.

| Boundary or behavior | Status | Evidence |
| --- | --- | --- |
| Backend committed, gateway had not received the result | Verified | The dispatched append became `unknown` after restart. Three admitted appends remained queued with their original IDs and deadlines |
| Persistent uncertain-outcome barrier | Verified | Mutations were refused after restart, while MCP reads remained available. The uncertain append appeared exactly once and was never replayed |
| Definitely undispatched FIFO recovery | Verified | After stopping the previous backend and explicitly reconciling its accepted append, all three queued appends executed in admission order, exactly once |
| Completed result persisted, caller response withheld | Verified | After another gateway crash, default status history discovered the operation without the caller's lost ID. ID lookup returned identical saved arguments and result without replay |
| Accepted and materialized content | Verified | All five applied markers appeared exactly once in both MCP readbacks. The refused marker was absent |
| Temporary resources | Verified | The throwaway project and directory were removed. The unchanged two-worker managed service was restored |
| Actual Unix process crash/restart | Unverified | This acceptance used Windows. Platform-independent journal and recovery fixtures provide separate coverage |

The tested gateway SHA256 was
`f0634922e7377aada45fa2ffeec7548307986d9d178b125b243f07e3b34c1a14`.
The report is
`durable-crash-acceptance\a79183d1-29d9-43e8-a7f3-bc9c7c93b8b6\memory-crash.json`
beneath the external artifact directory above, with the same 14-day expiry.

The following legacy Windows acceptance exercises manual fallback and changes
the managed service. It is not evidence for automatic receipt reconciliation.
Run it only with explicit authorization, pause other memory writers and select an
already installed, isolated Python containing the pinned FastMCP dependency:

```powershell
$env:COHORTEX_MEMORY_CRASH_DIR = 'C:\agent-artifacts\<session-id>\crash'
$env:COHORTEX_MEMORY_PYTHON = 'C:\path\to\isolated\Scripts\python.exe'
node --test tests\memory-crash.test.js
```

The test stops only captured gateway processes with matching creation times,
restarts the managed backend for reconciliation, and removes its throwaway
project through MCP. It never opens Basic Memory's database or note files.

### Installed durable gateway comparison

The same reviewed gateway was reinstalled and tested with ten concurrent
`write_note` calls followed by ten concurrent appends, with 150 seconds of
background-log observation after each route.

| Route | Workers | Tool lock errors | Tool pool timeouts | Other tool refusals | SQLite lock exceptions in logs | Edits retained exactly once |
| --- | --- | --- | --- | --- | --- | --- |
| Direct, port 8000 | 4 | 1 | 1 | 2 concurrent-modification refusals | 2 | 6 of 10 |
| Durable gateway, port 8001 | 2 | 0 | 0 | 0 | 0 | 10 of 10 |

Accepted and materialized gateway revisions agreed, all ten notes became
searchable, and the gateway logged zero pool timeouts. Gateway
acknowledgment-to-text-search lag averaged 561.3 ms, with a 375-824 ms range.
Per-note lags were 457, 660, 601, 591, 537, 824, 375, 435, 628 and 505 ms.
The throwaway project and directory were removed and two workers restored.
This revalidated the earlier worker choice, not another 1/2/4 comparison.

Another actual installer run retained all 23 durable operation records,
verified through MCP status before and after reinstall. Fresh SDK sessions
discovered 29 tools, searched, read and closed successfully. Both native
Copilot MCP aliases read successfully afterward. The managed task was Running
with one loopback listener per port, the installed gateway matched the tested
source hash, and SQLite, both pins and the two-worker configuration were
unchanged. Installed Copilot and Claude managed rules, Memory Manager and
capture instructions contain the MCP-only and explicit-reconciliation rules.

Reports are `durable-installed-concurrency\memory-concurrency.json` and
`durable-installed-concurrency\reinstall-verification.json` beneath the
external artifact directory above, with the same 14-day expiry.

### Service scheduling

The startup definitions use scheduling appropriate for a service answering
interactive requests:

| System | Scheduling policy |
| --- | --- |
| Windows | Task Scheduler priority `4`, which starts the process with Normal CPU, memory, and I/O priorities rather than the background default of `7` |
| macOS | launchd `ProcessType=Interactive`, avoiding the CPU and I/O throttling applied when the type is omitted |
| Linux | systemd `Nice=0`, `CPUSchedulingPolicy=other`, `IOSchedulingClass=best-effort`, and `IOSchedulingPriority=4`, explicitly selecting normal CPU and I/O scheduling |

On Windows, background CPU, memory, and I/O priorities caused reproducible MCP
discovery stalls under paging pressure. Priority `5` restores Normal CPU priority
but still lowers memory priority, so the task uses `4`. macOS has a separate
default-throttling mechanism. `Adaptive` is unsuitable for this HTTP service because its activity
boost depends on XPC transactions. Linux already defaults to normal scheduling.
Its explicit settings preserve that policy.

See the platform references for [Windows task priority][task-priority],
[launchd process types][launchd-process-type], and
[systemd execution scheduling][systemd-scheduling].

For an existing installation, rerun the installer with your usual selections to
regenerate and restart its managed startup service. The new scheduling takes
effect when the service starts, not when this repository is updated. This keeps
clients on the shared proxy. Client-launched Basic Memory stdio mode
is no longer supported because separate servers bypass its queue.

The Windows task retains `IgnoreNew` instance handling and an unlimited execution
time. Native task-launch failure retries are configured for three attempts,
one minute apart. A nonzero process exit does not reliably trigger those retries:
on the tested Windows host, the scheduler recorded the exit code but did not
restart the action.

The existing windowless action therefore waits for each managed service exit and retries
a failed server up to three times, one minute apart. A successful exit stops
immediately. After four total attempts it logs budget exhaustion and exits with
the final failure code. This is a finite child-exit loop, not a watchdog or
health-polling service. The task remains Running during a retry wait.
The native and child budgets are separate: if Windows restarts the action,
that invocation receives its own four-attempt child budget. Neither is unlimited.

The former `conhost --headless` action returned success when its child failed,
preventing Task Scheduler from detecting that exit code. The windowless action
appends timestamped startup and exit records, retry decisions, stdout, and stderr to
`%USERPROFILE%\.basic-memory\mcp.log`. Basic Memory also retains its own
`basic-memory-<pid>.log` files. An externally terminated wrapper cannot write a
final exit record. Inspect the task's Last Run Result for that case.

Once a release includes this repair, run
`npx cohortex@latest memory --no-skills --yes` to apply it to an existing
installation. From a source checkout with dependencies installed, use
`node .\bin\cohortex.js memory --no-skills --yes` on Windows.
Include your usual `--memory-port` and `--memory-proxy-port` if different. Both use the same stop, install,
replace-task, start, and MCP readiness sequence. The stop step captures the
managed environment's process trees before stopping the task, then terminates
those captured processes without opening command windows. It replaces the fixed
`Cohortex Basic Memory` task rather than adding a second task and leaves
project data intact. Updating the package or repository alone does not update
the registered task. No separate updater is required.

For recovery, start the existing task with
`Start-ScheduledTask -TaskName 'Cohortex Basic Memory'` instead of launching
a detached server. Check server health with a fresh MCP initialization request.
If that succeeds while an assistant retains an initialization error, reconnect
that client. Multiple MCP registrations pointing at the endpoint do not by
themselves establish a server failure or require removal.

### Windows lifecycle acceptance

The focused Windows wrapper test requires `pythonw.exe` rather than silently
skipping. CI supplies Python 3.12. To exercise the installed Basic Memory
environment locally, set `COHORTEX_TEST_PYTHONW` to its
`Scripts\pythonw.exe` and run:

```powershell
node --test --test-name-pattern='Windows|memory installs' tests\installer.test.js
```

For real scheduled-task acceptance, also set
`COHORTEX_MEMORY_ACCEPTANCE_DIR` to an absolute disposable artifact directory
outside the repository, then run:

```powershell
node --test tests\windows-memory-lifecycle.test.js
```

This opt-in test takes several minutes. It uses an isolated interpreter,
configuration, project directory, task name, and loopback port. Installed packages
are reused read-only. It checks real MCP initialization, stop-and-replace,
child termination and recovery, the real one-minute retry delays, finite
exhaustion, and zero console handles in launcher and server processes.
It preserves the shared task, listener and configuration, and removes its
temporary task, processes and data in its finalizer. It never runs the shared
installer or upgrades packages.

[task-priority]: https://learn.microsoft.com/en-us/windows/win32/taskschd/tasksettings-priority
[launchd-process-type]: https://keith.github.io/xcode-man-pages/launchd.plist.5.html#ProcessType
[systemd-scheduling]: https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html#Scheduling

`add-mcp` replaces only the `basic-memory` entry in detected harness
configurations with the proxy URL. It does not remove other duplicate server
entries. An unrelated listener on either selected port stops installation.
Use `--memory-port` and `--memory-proxy-port` to choose distinct ports.
Existing Copilot registrations targeting the same loopback backend endpoint
receive the proxy URL without removing or merging duplicate registrations.

With Memory Manager selected and memory enabled, the installer also publishes a
read-side rule that tells future sessions to retrieve relevant context and save
decisions and outcomes. **This applies to future sessions across repositories.**
Use `--no-readside` to omit it, including with the `publish` command.

The rule lives in a dedicated `cohortex-memory` file per supported harness,
such as `~/.copilot/instructions/cohortex-memory.instructions.md` or
`~/.claude/rules/cohortex-memory.md`. A memory reinstall refreshes existing
managed blocks, including legacy blocks in `copilot-instructions.md` and
`CLAUDE.md`, preserving text outside their markers. Unmanaged instructions
are not rewritten.

The installer does not create repository/domain projects or routing mappings.
Ask Memory Manager to set up routing after installation. It matches repositories
by canonical remote identity across branches and worktrees. New projects, stable
storage locations, and global configuration changes require approval. Keep
approved routing in your user or repository instructions, outside generated
rule files, with explicit project IDs and an approved host key.

Session capture needs the relevant conversation or an accessible source.
Automatic end-of-session capture requires a supported, configured, verified
host hook.

Captures retain the available, authorized, non-sensitive conversation and quoted
evidence in Basic Memory source records. Selective checkpoints and topical notes
link to stable source ranges, preserving conditions, exceptions, correction history,
and evidence status. Source records are verified before their derived notes are
published, so a later failure leaves the evidence available for retry. Incremental
saves reuse verified ranges. Missing or compacted content and redactions are recorded
explicitly. This does not authorize copying unrelated files or private instructions.
Attachments and generated files are indexed by purpose, location, and availability,
regardless of size, rather than embedding their payloads in memory notes. This also
applies to text files and files opened by a tool. Excerpts quoted in conversation
remain conversational evidence. Captures reuse existing artifact storage and expiry
policy, identify temporary or missing locations, and distinguish reported availability
from checked availability. An index entry does not mean a file's payload was retained.
If important material needs longer retention, the agent surfaces that need without
moving files or changing retention policy.
On recall, consequential claims are checked against the relevant retained source
and its qualifications rather than treating a search snippet as the complete rule.

Provider accounts, secrets, licensed assets, and narration voice choices remain
separate production inputs.

## Opt-in Postgres memory storage

SQLite remains the default. To provision a separate Postgres backend, first
install and start Docker, then run:

```sh
npx cohortex memory --memory-backend postgres --yes
```

The installer uses the `pgvector/pgvector:pg17` image tag, a persistent named
volume, and loopback port `5433`. Use `--memory-postgres-port 6543` to select
another dedicated port. Port `5432` is forbidden: the installer never adopts
the Nexus Postgres service or any unrelated database. Container and volume
names are derived from the resolved Basic Memory config directory. Reuse
requires matching ownership labels, the configured image tag, loopback port mapping,
the persistent volume, and saved credentials. A mismatch fails without deleting
or replacing resources. The container uses `unless-stopped` restart policy,
but Docker must be running for memory to work.

A generated password is retained in `promptlings-postgres.json` alongside Basic
Memory's `config.json`. Both files contain credentials: protect them and do not
commit or paste them into logs. The installer restricts credential files to the
current user (POSIX mode `0600` or a Windows user-only ACL). Passwords are passed
to Docker through the child environment, not printed command arguments or the
installation plan. Docker administrators can still inspect container credentials.
Basic Memory v0.24.1 logs the full database URL, including its password, at INFO.
Treat backend logs as secret-bearing too; restrict access and do not commit or
share them without redacting credentials.
Back up these files together with the volume and Markdown;
do not remove the credential file while keeping the container or volume.

The explicit choice sets `database_backend` to `postgres`, `database_url` to
`postgresql+asyncpg://user:pass@127.0.0.1:PORT/basic_memory`, and
`semantic_vector_index` to `pgvector`. Basic Memory 0.24.1 includes its Postgres
drivers in the base package; there is no Postgres extra to install.
Its migrations create `pg_trgm` and database initialization creates vector storage.
After database readiness and authentication checks, the installer runs
`basic-memory reindex --full --project <name>` once for each configured local
Markdown project, including legacy string entries and cloud projects with a
`local_sync_path`. Cloud-only projects without `local_sync_path` are excluded.
Each reindex invocation first reconciles `config.json` into the selected database,
creating missing local project records before looking up the named project.
Existing SQLite registrations are not required, and no separate project-add
command is needed. With no local projects, it runs `basic-memory reindex --full`
to initialize the fresh database. If reconciliation fails and a named project
remains unregistered, its rebuild fails explicitly rather than allowing a global
rebuild to succeed on zero registered projects. Rebuilds finish before starting
the MCP service or registering clients. A failed rebuild stops installation without deleting the
database, volume, credentials, or Markdown. This is a rebuild from Markdown,
not a transfer of SQLite-only metadata or identifiers. The old SQLite files
remain untouched. Back up existing memory before switching.

Without `--memory-backend`, reinstallation preserves an existing non-SQLite
backend and URL; it does not provision or take ownership of that database.
Use `--memory-backend sqlite` to explicitly select SQLite and clear the stored
database URL. Database or semantic-index environment overrides must be removed
before an explicit backend choice, since they would override the installer
configuration. Rerunning the Postgres option uses the same credentials and
resources, and repeats the full rebuild. Switching an existing dedicated
container to another port is not automated.

Installer-owned CLI use is limited to setup and maintenance. Agents must
continue using the Cohortex-managed Basic Memory MCP proxy, never the CLI.

## Manual installation

Copy an agent's `.agent.md` file to your assistant's agent directory:

| Tool | User-wide | Repository-local |
| --- | --- | --- |
| GitHub Copilot CLI | `~/.copilot/agents/` | `.github/agents/` |
| Claude Code | `~/.claude/agents/` | `.claude/agents/` |

Copy required companion skills as complete directories, including scripts and
references:

| Tool | User-wide | Repository-local |
| --- | --- | --- |
| GitHub Copilot CLI | `~/.copilot/skills/<skill>/` | `.github/skills/<skill>/` |
| Claude Code | `~/.claude/skills/<skill>/` | `.claude/skills/<skill>/` |

Each directory contains `SKILL.md`. The agent definitions identify their
companions. Both `design-writing` and `reasoning-first-narration` also require
`reasoning-first-writing`. Restart your assistant after copying.

For A/B testing, copy `experiment-director.agent.md` and the complete
`ab-testing`, `comparative-evaluation` and `reasoning-first-writing` skill
directories. Include the evaluation method's `references` directory.
The routing skill needs the host's registered
director identity and a separate subagent or child-session capability to
delegate. Manual installation alone does not establish native activation or
end-to-end evaluation behavior.

## Claude Code plugin

The plugin contains only the two review agents:

```text
/plugin marketplace add dfinson/cohortex
/plugin install cohortex-code-review
```

Use `npx cohortex` or manual installation for the other agents and
skills, including Sparring Partner, which supplies the-nitcracker's findings, forks and
bets. See the [plugin guide](../plugins/cohortex-code-review/README.md)
for scoped agent names and runtime behavior.
