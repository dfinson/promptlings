# Contributing

Keep each agent's purpose, output, and approval boundaries explicit. Put shared
methods in skills. Give maintainer helpers a focused, subagent-facing role.

When editing instructions, preserve required behavior while removing repetition.
Resolve contradictions and state what happens when evidence or a required host
capability is missing. Change an agent's responsibility or authority only when
that is the intended change. All `.agent.md` files must explicitly ban em dashes.

## Administrator releases

Repository administrators publish npm releases. Ordinary contributions go through
pull requests. After merging product changes into `main`, an administrator selects
**Actions > Publish > Run workflow** on **main**, or runs:

```shell
gh workflow run publish.yml --ref main
```

The default release type is `alpha`. Choose `beta`, `patch`, `minor` or `major`
in the workflow, or pass `-f release_type=minor`. Every release type is published
as `latest` through npm trusted publishing with provenance, after the stamped
package passes on Windows, macOS and Linux. After a publication failure, rerun
the workflow with its existing tag. After a verification failure, rerun failed
jobs. The downloaded tarball stays in the `cohortex-release-<RUN_ID>` workflow
artifact for 14 days.

[The release script](../.github/scripts/release.sh) owns permission checks,
version selection, tag reservation, publication and registry verification. The
manual workflow authorizes publication.

## Documentation

The GitHub Pages site builds from the three Markdown pages in `docs/` using
GitHub's supported Jekyll builder and the shared layout and stylesheet.
Default-branch pushes build and deploy independently of npm releases. Deployment
depends on a successful build, so a failed build leaves the previous site served.
The contributor guide remains repository Markdown and is excluded from the site.

## Checks

Run the mechanical checker from the repository root:

```bash
python skills/artifact-inspection/scripts/check_artifacts.py --root .
```

To check a change set instead:

```bash
python skills/artifact-inspection/scripts/check_artifacts.py --root . --base origin/main
```

The optional base selects the committed diff plus staged, unstaged, and
untracked agent/skill changes. Checks cover required single-line metadata,
skill directory naming, agent em dash bans, and local inline Markdown links.
CI also runs Markdown lint.

Semantic inspection assesses instruction coherence and intended host behavior.
For changed instruction contracts, request semantic inspection through the
[artifact-inspection skill](../skills/artifact-inspection/SKILL.md),
providing the original requirements and baseline.

For review-agent changes, run the relevant [review regression cases](../tests/review-regressions.md)
and assess actual output against the expected behavior. Check that proposed
review comments follow [review-comment-writing](../skills/review-comment-writing/SKILL.md)
and that PR text follows [pr-description-writing](../skills/pr-description-writing/SKILL.md).
Keep the Claude plugin
copies synchronized using its [documented adaptations](../plugins/cohortex-code-review/README.md#relationship-to-the-source-files).

For memory-contract changes, use the [memory fidelity cases](../tests/memory-regressions.md).
Check both routine capture and full Memory Manager behavior. Source coverage,
standalone claim fidelity, repeated summaries, and actual backend retrieval are
separate results from static contract and publication checks.
Also check that quoted evidence is retained while attachments and generated files
are indexed without their payloads, regardless of size, with honest temporary or
missing availability under the existing artifact policy.

For intent-alignment changes, run the
[alignment regression cases](../tests/intent-alignment-regressions.md) to check
scope reconciliation, evidence limits, and snapshot freshness.

For specification-writing changes, use the
[specification regression cases](../tests/specification-regressions.md).
Check actual coordinator delegation as well as Spec Master's output. Assess
requirement preservation and reader comprehension separately, and retain an
explicit delivery-planning case to preserve execution safeguards during
readability changes. Assess human readability through the actual output.

For evaluation-instruction changes, use the bounded
[evaluation regression cases](../tests/evaluation-regressions.md). Keep expected
answers out of target inputs, record the actual loaded revisions, and separate
routing and judgment checks from native delegation or E2E acceptance.

## Design provenance

The reasoning and inspection prompts are original
Cohortex text. Design influences include [HVE Core](https://github.com/microsoft/hve-core)
and the existing Cohortex review agents. HVE's report-specific workflows and
framework-specific contracts remain with their source project.

The instruction-maintenance criteria adapt the
[HVE Builder requirements](https://github.com/microsoft/hve-core/blob/c0726875613fed25bcd7d6d42cc720b96bfe1dda/.github/skills/hve-core/hve-builder/references/requirements-catalog.md)
as original Cohortex instructions. Code review uses two Cohortex agents:
Sparring Partner finds and the-nitcracker presents. Sparring Partner
consolidates the built-in rubber-duck role with plan critique and conversational
challenge using original Cohortex instructions.

Sparring Partner's review map and risk-led method routing build on its existing
methods. Its understand-first and coverage-audit stages are informed by
[RevEngine's reviewer and second-look prompts](https://github.com/laude-institute/rev-engine/blob/b7d795c0eab5de6d6f4c3064bee5a23c1ac1c5e5/src/prompts.ts).
Its candidate decision ledger and dismissal audit are informed by
[block/review's coordinator](https://github.com/block/review/blob/main/review/prompts/coordinator.md)
and [judge](https://github.com/block/review/blob/main/review/prompts/judge.md).
Both projects use Apache-2.0. These are design influences on original
instructions, implemented within one review and the existing scratch boundary.
