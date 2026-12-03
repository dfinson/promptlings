# Promptlings Code Review

A pull request review writer for Claude Code, packaged as an installable plugin with the `design-forks-and-bets` skill it loads.

The agent already exists in the [promptlings](https://github.com/dfinson/promptlings) repository as a plain `.agent.md` file. This plugin is an additional way to get them, not a replacement. The file stays copyable by hand and stay usable in GitHub Copilot CLI.

## What ships here

| Agent | Invoked as | What it produces |
| --- | --- | --- |
| the-nitcracker | `promptlings-code-review:the-nitcracker` | One writeup of a pull request: a narrative explaining the change, ready-to-post comments anchored to diff lines, and appendices for design forks and implicit bets. |

The `design-forks-and-bets` skill holds the rules for design forks and implicit bets. The agent loads it, so it ships with it.

the-nitcracker presents a review; it does not find. The findings, forks and bets come from Sparring Partner, which this plugin does not carry. With Sparring Partner installed (through `npx promptlings` or by hand), the-nitcracker uses its review of the same revision or runs it first. Without Sparring Partner, the-nitcracker still writes the narrative and states that no review ran, so no findings, forks or bets appear.

## The three channels

Most review tools sort output by severity: blocker, major, minor, nit. This review sorts by what kind of statement it is, because the three kinds need different things from the reader.

**Defects** are mechanically verifiable. Something concretely breaks if the diff merges as-is. They go inline, anchored to a line the diff added inside a hunk; a finding with no valid anchor goes into the single top-level comment. A required correction becomes a blocking comment and any other finding a comment marked advisory. Pre-existing code is out of scope. This is the only channel where the review renders judgment.

**Design forks** are places the diff leaves a real choice open. The code is internally consistent and the right answer depends on context the agent does not have: roadmap, scale targets, team shape, prior decisions in unseen code. A fork must name at least two concrete options, state the axis on which they differ, and state **what would settle it**. The settling criterion is mandatory. Without it, a fork is just the model narrating its own uncertainty, and it gets dropped.

**Implicit bets** are choices the diff already resolved, consistently, where the resolution commits the codebase to something expensive to reverse. Only one option appears in the diff, so there is nothing to choose; there is something to agree with. A bet must state what the diff does, why it is defensible, what the road not taken would have cost, and **a concrete question the reviewer has to answer** before approving. The question is mandatory.

The review is forbidden from rendering judgment on forks and bets. It may not say a choice is reasonable, defensible, or good. It states the tradeoff and stops. The mandatory settling criterion and the mandatory question are what keep these two channels from collapsing back into "major" and "minor".

Sparring Partner drops findings that do not clear the bar, and the-nitcracker never adds, drops or reclassifies one; where it doubts a finding, it says so beside it. A review with zero defects still ships a full narrative, because the reader still needs to understand the diff.

## Install

```bash
claude plugin marketplace add dfinson/promptlings
claude plugin install promptlings-code-review@promptlings
```

Or from inside Claude Code:

```text
/plugin marketplace add dfinson/promptlings
/plugin install promptlings-code-review@promptlings
```

To try it without installing:

```bash
claude --plugin-dir ./plugins/promptlings-code-review
```

Once enabled, the agent appears in the `@`-mention typeahead under its scoped name.

## Install without the plugin

The plugin is a convenience. The agent is still just a markdown file:

```bash
cp agents/code-review/the-nitcracker.agent.md ~/.claude/agents/
```

The same files work in GitHub Copilot CLI under `~/.copilot/agents/`. `npx promptlings publish` handles both tools. Nothing here needs a runtime.

## A note on the install status display

On Claude Code 2.1.220, `claude plugin list` can report `Status: disabled` immediately after install, and `claude plugin enable` reports success without changing that line. The plugin is enabled: `enabledPlugins` in your settings carries it as `true`, and the agent is available to a session. Verify with `claude plugin details promptlings-code-review@promptlings`, which prints the component inventory, or simply ask a session which subagents it has.

## What this plugin does not ship

The promptlings repository contains ten agents and thirty-three skills. This plugin contains the-nitcracker and the `design-forks-and-bets` skill it loads. Other skills it uses when available, such as `review-comment-writing`, have written fallbacks in the agent text. Sparring Partner, Artifact Inspector, Memory Manager, Technical Demo, Interactive Presentation, Spec Master, Experiment Director, Foreman, Factory, and the skills stay installable through `npx promptlings` or by hand.

For the full review, use `npx promptlings publish --review`, which publishes the-nitcracker, Sparring Partner, and every bundled Promptlings skill. Review uses Sparring Partner and its review methods, not the host's built-in rubber-duck. This plugin alone does not supply Sparring Partner or its skills. See the [review instructions](../../README.md#code-review).

## What the agent does at runtime

Worth knowing before you install, since the agent drives your tools:

- It runs `git` and `gh` commands to read the diff, PR metadata, and CI status. It never fetches or switches branches to read the diff.
- It reads files in your workspace around the changed lines, not only the diff fragment.
- It makes outbound web requests. It treats contextual research as mandatory and researches domain references for the narrative.
- When Sparring Partner is installed, it starts Sparring Partner as a subagent to review the change.
- the-nitcracker writes its review to `$COPILOT_ARTIFACTS_DIR` when that variable is set, and otherwise to the system temp directory.

This plugin ships no hooks, no MCP servers, no LSP servers, and no executable code. It is two markdown files and a manifest. It collects no telemetry and makes no network calls of its own; the requests above are ones the agent asks your Claude Code session to make, and you see them as normal tool calls.

## Example outputs

the-nitcracker and the retired PR Walkthrough agent, whose writing rules now live in the-nitcracker, were run against [ollama/ollama#17485](https://github.com/ollama/ollama/pull/17485), and the unedited output is committed in the repository's [`examples/`](https://github.com/dfinson/promptlings/tree/main/examples) directory. The two outputs predate the merge and disagree with each other about whether a code path is reachable, and neither was edited to hide it, which is worth reading for what the review channels do and do not settle.

The agent definition also contains the exact output format, including the templates for the design fork and implicit bet blocks, in [the-nitcracker](agents/the-nitcracker.md).

## Relationship to the source files

`agents/the-nitcracker.md` is a byte-for-byte copy of `agents/code-review/the-nitcracker.agent.md` in the repository root, renamed only because Claude Code derives an agent's name from its filename, so a `.agent.md` suffix would produce an agent named `the-nitcracker.agent`.

`skills/design-forks-and-bets/SKILL.md` is a byte-for-byte copy of `skills/design-forks-and-bets/SKILL.md` in the repository root.

To check for drift after the source agent or the skill changes:

```bash
git diff --no-index agents/code-review/the-nitcracker.agent.md \
  plugins/promptlings-code-review/agents/the-nitcracker.md

git diff --no-index skills/design-forks-and-bets/SKILL.md \
  plugins/promptlings-code-review/skills/design-forks-and-bets/SKILL.md
```

Both must report no differences. Anything else means the copies drifted and need regenerating.

## Submission

See [SUBMISSION.md](SUBMISSION.md) for what a directory submission would require. Nothing has been submitted.

## License

Apache 2.0, same as the repository. See the [LICENSE](../../LICENSE) at the repository root.
