# Cohortex Code Review

A pull request review writer for Claude Code, packaged as an installable plugin with the `design-forks-and-bets` skill it loads.

The agent already exists in the [cohortex](https://github.com/dfinson/cohortex) repository as a plain `.agent.md` file. This plugin is an additional way to get them, not a replacement. The file stays copyable by hand and stay usable in GitHub Copilot CLI.

## What ships here

| Agent | Invoked as | What it produces |
| --- | --- | --- |
| the-nitcracker | `cohortex-code-review:the-nitcracker` | One writeup of a pull request: a narrative explaining the change, ready-to-post comments anchored to diff lines, and appendices for design forks and implicit bets. |

The `design-forks-and-bets` skill holds the rules for design forks and implicit bets. The agent loads it, so it ships with it.

the-nitcracker presents a review; it does not find. The findings, forks and bets come from Sparring Partner, which this plugin does not carry. With Sparring Partner installed (through `npx cohortex` or by hand), the-nitcracker uses its review of the same revision or runs it first. Without Sparring Partner, the-nitcracker still writes the narrative and states that no review ran, so no findings, forks or bets appear.

## The three channels

The review sorts output by kind of statement rather than severity:

- **Defects** are mechanically verifiable breakage, anchored inline to an added line. This is the only channel that renders judgment.
- **Design forks** are choices the diff leaves open. Each names at least two options, the axis they differ on and **what would settle it**.
- **Implicit bets** are resolved choices that are expensive to reverse. Each states the tradeoff and **a concrete question the reviewer must answer**.

Forks and bets state the tradeoff without judging it. The agent definition holds the full rules and templates.

## Install

```bash
claude plugin marketplace add dfinson/cohortex
claude plugin install cohortex-code-review@cohortex
```

Or from inside Claude Code:

```text
/plugin marketplace add dfinson/cohortex
/plugin install cohortex-code-review@cohortex
```

To try it without installing:

```bash
claude --plugin-dir ./plugins/cohortex-code-review
```

Once enabled, the agent appears in the `@`-mention typeahead under its scoped name.

## Install without the plugin

The plugin is a convenience. The agent is still just a markdown file:

```bash
cp agents/code-review/the-nitcracker.agent.md ~/.claude/agents/
```

The same files work in GitHub Copilot CLI under `~/.copilot/agents/`. `npx cohortex` installs agents for both tools with their supporting skills and runtime.

## A note on the install status display

On Claude Code 2.1.220, `claude plugin list` can report `Status: disabled` immediately after install, and `claude plugin enable` reports success without changing that line. The plugin is enabled: `enabledPlugins` in your settings carries it as `true`, and the agent is available to a session. Verify with `claude plugin details cohortex-code-review@cohortex`, which prints the component inventory, or simply ask a session which subagents it has.

## What this plugin does not ship

Other skills the agent uses when available, such as `review-comment-writing`, have written fallbacks in the agent text. Sparring Partner and the other Cohortex agents and skills stay installable through `npx cohortex` or by hand.

For the full review, use `npx cohortex --agents the-nitcracker,sparring-partner`. It installs both review agents, every bundled Cohortex skill and the complete supporting runtime. See [agents and skills](https://dfinson.github.io/cohortex/agents-and-skills/).

## What the agent does at runtime

Worth knowing before you install, since the agent drives your tools:

- It runs `git` and `gh` commands to read the diff, PR metadata, and CI status. It never fetches or switches branches to read the diff.
- It reads files in your workspace around the changed lines, not only the diff fragment.
- It makes outbound web requests. It treats contextual research as mandatory and researches domain references for the narrative.
- When Sparring Partner is installed, it starts Sparring Partner as a subagent to review the change.
- the-nitcracker writes its review to `$COPILOT_ARTIFACTS_DIR` when that variable is set, and otherwise to the system temp directory.

This plugin ships no hooks, no MCP servers, no LSP servers, and no executable code. It is two markdown files and a manifest. It collects no telemetry and makes no network calls of its own; the requests above are ones the agent asks your Claude Code session to make, and you see them as normal tool calls.

## Example output

The unedited output of the-nitcracker on [ollama/ollama#17485](https://github.com/ollama/ollama/pull/17485) is in the repository's [`examples/`](https://github.com/dfinson/cohortex/tree/main/examples) directory, including one reachability conclusion that is known to be wrong.

The agent definition contains the exact output format, including the templates for the design fork and implicit bet blocks, in [the-nitcracker](agents/the-nitcracker.md).

## Relationship to the source files

`agents/the-nitcracker.md` is a byte-for-byte copy of `agents/code-review/the-nitcracker.agent.md` in the repository root, renamed only because Claude Code derives an agent's name from its filename, so a `.agent.md` suffix would produce an agent named `the-nitcracker.agent`.

`skills/design-forks-and-bets/SKILL.md` is a byte-for-byte copy of `skills/design-forks-and-bets/SKILL.md` in the repository root.

To check for drift after the source agent or the skill changes:

```bash
git diff --no-index agents/code-review/the-nitcracker.agent.md \
  plugins/cohortex-code-review/agents/the-nitcracker.md

git diff --no-index skills/design-forks-and-bets/SKILL.md \
  plugins/cohortex-code-review/skills/design-forks-and-bets/SKILL.md
```

Both must report no differences. Anything else means the copies drifted and need regenerating.

## License

Apache 2.0, same as the repository. See the [LICENSE](../../LICENSE) at the repository root.
