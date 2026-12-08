# Examples

Unedited output from [the-nitcracker](../agents/code-review/the-nitcracker.agent.md) reviewing
one pull request.

The review's reachability paragraph has one wording edit: its closing process label was replaced
with the conclusion and its consequence. Nothing else has been trimmed, reordered, or rewritten.
If a claim in the file is wrong, it is wrong in the committed file too. That is the point: a
curated sample tells you nothing about what the agent does on a Tuesday.

One known error stays visible. [`ollama-17485-review.md`](ollama-17485-review.md) concludes that an
empty done reason cannot reach the code path in question, on the premise that
`server/routes.go:2777` is the only assignment on the chat path. The cloud passthrough branch never
goes through that assignment, so the premise does not hold.

## What was reviewed

| Field | Value |
| --- | --- |
| Pull request | [ollama/ollama#17485](https://github.com/ollama/ollama/pull/17485), "openai: match openai's streaming wire format for chat completions" |
| Author | BruceMacD, an Ollama core maintainer |
| State | Merged |
| Size | 4 files, +846 / -103 |
| Reviewed at PR head | `cb5871d5` |
| Merge base | `a199313eb334d59486160fcfc3f8f2d30fc576be` |
| Date reviewed | August 2026 |

The agent had no prior knowledge of this repository. It was pointed at the pull request and
the checked-out source tree at the commits above.

## Reproducing this

Check out the pull request head and run the agent against the merge base:

```bash
gh repo clone ollama/ollama
cd ollama
gh pr checkout 17485
git checkout cb5871d5
```

Then invoke the-nitcracker with `a199313eb334d59486160fcfc3f8f2d30fc576be` as the comparison base.

Expect the output to differ from what is committed here. This is one run,
not a guarantee that another run will surface the same findings.
