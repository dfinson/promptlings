# Contributing

Keep each agent's purpose, output, and approval boundaries explicit. Put shared
methods in skills. A maintainer helper can be subagent-facing without becoming
another everyday persona.

When editing instructions, preserve required behavior while removing repetition.
Resolve contradictions and state what happens when evidence or a required host
capability is missing. Change an agent's responsibility or authority only when
that is the intended change. All `.agent.md` files must explicitly ban em dashes.

## Administrator releases

Repository administrators publish npm releases. Ordinary contributions go through
pull requests. Each release job checks the current administrator permission of
both the original actor and the actor starting a rerun before doing release work.
Permission lookup failures stop the job.

After merging product changes into `main`, an administrator selects
**Actions > Publish > Run workflow** on **main**, or runs:

```shell
gh workflow run publish.yml --ref main
```

The default release type is `alpha`. Choose `beta`, `patch`, `minor` or `major`
in the workflow, or pass `-f release_type=minor`. The workflow computes and
stamps its version in its temporary checkout. It requires a manual run from
main and uses npm trusted publishing with provenance.

The source manifest is the development baseline. The npm `latest` tag identifies
the installed release. Version selection considers the source baseline, release
tags and published npm versions. Prerelease increments advance the selected
channel. Returning to an earlier channel advances the patch so precedence
increases. Stable increments follow npm SemVer, including finalizing a
prerelease. Every release type is published as `latest`.

The workflow tests the stamped package on Windows, macOS and Linux, reserves an
annotated version tag on the selected commit and publishes that exact package.
Preparation and reservation both check source freshness against main. If main
advances before reservation, start a new run from main.

Release runs stay serialized through registry verification. The queue retains up
to 100 waiting runs. An active release continues when another is dispatched.
The workflow token writes release tags rather than commits to main.

A rerun or another dispatch for the same commit and release type reuses its
reservation. A reserved release can resume after main advances if its source
remains on main and a newer release has not superseded it. Published archives
must match the reserved package bytes. After a publication failure, rerun the
workflow with its existing tag.

Registry verification checks `latest`, downloads the exact package and checks
archive integrity. It retries registry metadata up to 30 times, ten seconds
apart. Each request has a 30-second timeout and up to three transport retries
within 120 seconds. Rerun failed jobs after a verification failure. The downloaded
tarball and metadata remain in the `cohortex-release-<RUN_ID>` workflow artifact
for 14 days. The tarball also supports installation when direct npm access is
unavailable, with dependencies resolved through the configured registry.

[The release script](../.github/scripts/release.sh) owns version selection,
reservation, publication and verification. Tag pushes alone do not publish.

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

The checker does not assess whether instructions make sense or whether a host
will follow them. For changed instruction contracts, request semantic inspection
through [Artifact Inspector](../agents/maintenance/artifact-inspector.agent.md)
or the [artifact-inspection skill](../skills/artifact-inspection/SKILL.md),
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
explicit delivery-planning case so readability changes do not erase execution
safeguards. Static contract assertions do not establish human readability.

For evaluation-instruction changes, use the bounded
[evaluation regression cases](../tests/evaluation-regressions.md). Keep expected
answers out of target inputs, record the actual loaded revisions, and separate
routing and judgment checks from native delegation or E2E acceptance.

## Design provenance

The reasoning and inspection prompts are original
Cohortex text. Design influences include [HVE Core](https://github.com/microsoft/hve-core)
and the existing Cohortex review agents. HVE's report-specific workflows and
framework-specific contracts are not imported.

The instruction-maintenance criteria adapt the
[HVE Builder requirements](https://github.com/microsoft/hve-core/blob/c0726875613fed25bcd7d6d42cc720b96bfe1dda/.github/skills/hve-core/hve-builder/references/requirements-catalog.md)
without adding an HVE dependency. Code review uses two Cohortex agents:
Sparring Partner finds and the-nitcracker presents. Sparring Partner
consolidates the built-in rubber-duck role with plan critique and conversational
challenge, without copying the built-in agent's unavailable source prompt.

Sparring Partner's review map and risk-led method routing build on its existing
methods. Its understand-first and coverage-audit stages are informed by
[RevEngine's reviewer and second-look prompts](https://github.com/laude-institute/rev-engine/blob/b7d795c0eab5de6d6f4c3064bee5a23c1ac1c5e5/src/prompts.ts).
Its candidate decision ledger and dismissal audit are informed by
[block/review's coordinator](https://github.com/block/review/blob/main/review/prompts/coordinator.md)
and [judge](https://github.com/block/review/blob/main/review/prompts/judge.md).
Both projects use Apache-2.0. These are design influences on original
instructions, implemented within one review and the existing scratch boundary.
