---
browser_title: Installation
permalink: /installation/
description: Install, update and repair Cohortex with one command.
---

# Install Cohortex

Use Node.js 22.20 or later and run:

```shell
npx cohortex
```

The installer prints its plan and asks for approval. It installs agents, bundled skills, supporting tools and Basic Memory. Restart your terminal and assistant when it finishes.

## Supported systems

- Windows uses WinGet.
- macOS uses Homebrew.
- Ubuntu 24.04+ and Debian 12+ on x86_64 use APT.

Run as your normal user. Approve elevation when your package manager requests it for native packages. In PowerShell, use `npx.cmd cohortex` when your execution policy restricts the `npx.ps1` wrapper.

The installer uses each assistant's native global agent, skill and rule locations. Agents appear in its agent picker after restart. [Choose a first task.]({{ '/agents-and-skills/' | relative_url }})

## Preview and approve

Preview before downloads or writes:

```shell
npx cohortex --dry-run
```

For an approved unattended installation:

```shell
npx cohortex --yes
```

Interactive confirmation defaults to leaving your system unchanged. Unattended execution requires explicit approval with `--yes`.

## Select agents

Install the agents you use:

```shell
npx cohortex --agents sparring-partner,the-nitcracker
```

Agent selection controls which agent instructions are refreshed. Every selection includes the complete supporting tools, bundled skills and Basic Memory. Existing unrelated agent definitions and rule registrations are preserved.

Foreman's selection includes its dashboard and CodeBurn. Interactive Presentation's selection includes the prerequisites for its complete experience.

## Command reference

```text
Usage: npx cohortex [options]

Install agents, supporting tools, skills and Basic Memory.

Options:
  --agents NAME,NAME   Select agents (default: all)
  --list              List available agents
  --yes, -y           Approve the printed plan
  --dry-run           Print the plan and exit before downloads or writes
  --help, -h          Show help
  --version, -v       Show version

Storage and ports:
  --memory-backend sqlite|postgres
  --memory-port PORT
  --memory-proxy-port PORT
  --memory-postgres-port PORT
```

`--help`, `--version` and `--list` finish before installation. Unsupported inputs fail before your system changes and point to the supported installer.

## Basic Memory

Cohortex installs the shared queue proxy and registers that proxy with supported assistants after readiness succeeds. The backend remains upstream-only.

An existing installation keeps its backend. A fresh installation uses SQLite. The backend listens on loopback port 8000 and the proxy uses the following port. Choose distinct service ports from 1 through 65535 when overriding them:

```shell
npx cohortex --memory-port 8100 --memory-proxy-port 8101
```

Choose PostgreSQL explicitly when required:

```shell
npx cohortex --memory-backend postgres --memory-postgres-port 5433
```

PostgreSQL requires Docker. Its host port defaults to 5433 and must differ from the backend and proxy ports. Port 5432 is reserved to protect an existing local database.

The installer preserves current memory projects, credentials, accepted queue work and installed components. Existing storage identifiers remain attached to their data.

## Verify and recover memory work

Ask Memory Manager to retrieve or preserve a small piece of project context through the installed `basic-memory` MCP registration.

A mutation returns queued acceptance and an operation ID. Use `memory_queue_status` to inspect that operation. Treat it as saved after a completed, non-error result or `resolved_applied`, then read the exact target through MCP.

Keep the operation ID while work is pending. The proxy owns retries and durable reconciliation. Inspect an uncertain result before submitting dependent work. Replay of an accepted request can duplicate a mutation.

Use the installed Memory Manager and [memory-capture guidance](https://github.com/dfinson/cohortex/tree/main/skills/cohortex-memory-capture) for project routing, readback and unresolved-write handling.

## Update or repair

Run the same command again:

```shell
npx cohortex
```

Review the plan and approve it. Cohortex refreshes the selected instructions and repairs supporting installation while preserving current data and unrelated registrations. Restart your terminal and assistant afterward.

For checkout maintenance, follow the repository's [publishing procedure](https://github.com/dfinson/cohortex/blob/main/.github/skills/rulesync-publishing/SKILL.md). [Contributing and administrator release procedures](https://github.com/dfinson/cohortex/blob/main/docs/contributing.md) stay in the repository.
