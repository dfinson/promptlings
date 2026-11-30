# Promptlings Code Review

Two pull request review agents for Claude Code, packaged as an installable plugin with the `design-forks-and-bets` skill they both load.

Both agents already exist in the [promptlings](https://github.com/dfinson/promptlings) repository as plain `.agent.md` files. This plugin is an additional way to get them, not a replacement. The files stay copyable by hand and stay usable in GitHub Copilot CLI.

## What ships here

| Agent | Invoked as | What it produces |
| --- | --- | --- |
| the-nitcracker | `promptlings-code-review:the-nitcracker` | A full review: inline defect comments anchored to diff lines, separate design fork and implicit bet sections, and a narrative walkthrough. |
| pr-walkthrough | `promptlings-code-review:pr-walkthrough` | Orientation only: a narrative map of the change, its architecture, and the judgment calls buried in it. No defect hunting. |

The `design-forks-and-bets` skill holds the shared rules for design forks and implicit bets. Both agents load it, so it ships with them.

Use pr-walkthrough when you want to understand a diff before reviewing it. Use the-nitcracker when you want the understanding plus the findings.

## The three channels

Most review tools sort output by severity: blocker, major, minor, nit. These agents sort by what kind of statement it is, because the three kinds need different things from the reader.

**Defects** are mechanically verifiable. Something concretely breaks if the diff merges as-is. They go inline, anchored to a specific line, and that line must be one the diff actually added or modified. Pre-existing code is out of scope. This is the only channel where the agent renders judgment.

**Design forks** are places the diff leaves a real choice open. The code is internally consistent and the right answer depends on context the agent does not have: roadmap, scale targets, team shape, prior decisions in unseen code. A fork must name at least two concrete options, state the axis on which they differ, and state **what would settle it**. The settling criterion is mandatory. Without it, a fork is just the model narrating its own uncertainty, and it gets dropped.

**Implicit bets** are choices the diff already resolved, cleanly, where the resolution commits the codebase to something expensive to reverse. Only one option appears in the diff, so there is nothing to choose; there is something to agree with. A bet must state what the diff does, why it is defensible, what the road not taken would have cost, and **a concrete question the reviewer has to answer** before approving. The question is mandatory.

The agent is explicitly forbidden from rendering judgment on forks and bets. It may not say a choice is reasonable, defensible, or good. It states the tradeoff and stops. The mandatory settling criterion and the mandatory question are what keep these two channels from collapsing back into "major" and "minor".

Both agents drop findings that do not clear the bar. A review with zero defects still ships a full narrative, because the reader still needs to understand the diff.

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

Once enabled, both agents appear in the `@`-mention typeahead under their scoped names.

## Install without the plugin

The plugin is a convenience. The agents are still just markdown files:

```bash
cp agents/code-review/the-nitcracker.agent.md ~/.claude/agents/
```

The same files work in GitHub Copilot CLI under `~/.copilot/agents/`. `npx promptlings publish` handles both tools. Nothing here needs a runtime.

## A note on the install status display

On Claude Code 2.1.220, `claude plugin list` can report `Status: disabled` immediately after install, and `claude plugin enable` reports success without changing that line. The plugin is enabled: `enabledPlugins` in your settings carries it as `true`, and both agents are available to a session. Verify with `claude plugin details promptlings-code-review@promptlings`, which prints the component inventory, or simply ask a session which subagents it has.

## What this plugin does not ship

The promptlings repository contains eleven agents and thirty-four skills. This plugin contains the two review agents and the `design-forks-and-bets` skill they load. Other skills they use when available, such as `review-comment-writing`, have written fallbacks in the agent text. Sparring Partner, Artifact Inspector, Memory Manager, Technical Demo, Interactive Presentation, Spec Master, Experiment Director, Foreman, Factory, and the skills stay installable through `npx promptlings` or by hand.

For `review-ensemble`, use `npx promptlings publish --review`, which publishes the-nitcracker, PR Walkthrough, Sparring Partner, and every bundled Promptlings skill. The default roster uses Sparring Partner and its review methods, not the host's built-in rubber-duck. This plugin alone does not supply that roster or its skills. See the [workflow instructions](../../README.md#review-ensemble).

## What the agents do at runtime

Worth knowing before you install, since these agents drive your tools:

- They run `git` and `gh` commands to read the diff, PR metadata, and CI status.
- They read files in your workspace around the changed lines, not only the diff fragment.
- They make outbound web requests. Both agents treat contextual research as mandatory: pr-walkthrough looks for a CVE, RFC, postmortem, or named pattern relevant to the change, and the-nitcracker researches domain references for the narrative.
- the-nitcracker writes its review to `$COPILOT_ARTIFACTS_DIR` when that variable is set, and otherwise to the system temp directory.
- pr-walkthrough is read-only in every mode. It returns its full walkthrough in conversation and never saves a report, creates tracking files, fetches, or updates Git refs. A supplied diff, commit range, or bounded working-tree target takes precedence over its default base. Without a supplied target it uses locally available refs, reporting missing evidence instead of fetching it.

This plugin ships no hooks, no MCP servers, no LSP servers, and no executable code. It is three markdown files and a manifest. It collects no telemetry and makes no network calls of its own; the requests above are ones the agent asks your Claude Code session to make, and you see them as normal tool calls.

## Example outputs

Both agents were run against [ollama/ollama#17485](https://github.com/ollama/ollama/pull/17485), and the unedited output is committed in the repository's [`examples/`](https://github.com/dfinson/promptlings/tree/main/examples) directory. The two outputs disagree with each other about whether a code path is reachable, and neither was edited to hide it, which is worth reading for what the review channels do and do not settle.

The agent definitions also contain the exact output formats, including the templates for the design fork and implicit bet blocks, in [the-nitcracker](agents/the-nitcracker.md) and [pr-walkthrough](agents/pr-walkthrough.md).

## Relationship to the source files

`agents/the-nitcracker.md` is a byte-for-byte copy of `agents/code-review/the-nitcracker.agent.md` in the repository root, renamed only because Claude Code derives an agent's name from its filename, so a `.agent.md` suffix would produce an agent named `the-nitcracker.agent`.

`agents/pr-walkthrough.md` is the same copy with exactly two changes: the frontmatter `name` becomes the slug `pr-walkthrough` instead of `PR Walkthrough`, and the Copilot input placeholder `${input:baseBranch:origin/main}` becomes plain prose, because Claude Code does not substitute it.

`skills/design-forks-and-bets/SKILL.md` is a byte-for-byte copy of `skills/design-forks-and-bets/SKILL.md` in the repository root.

To check for drift after the source agents or the skill change:

```bash
git diff --no-index agents/code-review/the-nitcracker.agent.md \
  plugins/promptlings-code-review/agents/the-nitcracker.md

git diff --no-index agents/code-review/pr-walkthrough.agent.md \
  plugins/promptlings-code-review/agents/pr-walkthrough.md

git diff --no-index skills/design-forks-and-bets/SKILL.md \
  plugins/promptlings-code-review/skills/design-forks-and-bets/SKILL.md
```

The first and third must report no differences. The second must report exactly the two lines described above. Anything else means the copies drifted and need regenerating.

## Submission

See [SUBMISSION.md](SUBMISSION.md) for what a directory submission would require. Nothing has been submitted.

## License

Apache 2.0, same as the repository. See the [LICENSE](../../LICENSE) at the repository root.
