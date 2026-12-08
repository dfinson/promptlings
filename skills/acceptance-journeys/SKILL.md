---
name: acceptance-journeys
description: Choose, run and report end-to-end acceptance journeys designed to break a change, using category-partition data design, state transitions and a role by action access matrix, through real entry points with Playwright, a shell, HTTP requests or another available tool. Use when writing specification acceptance (its risky paths), delivering against it, or reviewing a change.
---

# Acceptance journeys

A journey drives the running system from a real entry point to an observable result. Its purpose is to find the defects that reading code and unit tests miss. Unit tests, mocks and static inspection never count as a journey.

**Choose to break the change.** From the diff, the investigation and the acceptance criteria, list the two or three most likely defects in the changed behavior. For each, pick the shortest path that would expose it across every layer it touches (UI, API, database, model, file output). Do not write a journey that only shows a page loads or a happy path works unless that path is itself the risk. A small change gets one journey: its riskiest path. Docs-only and no-observable-difference changes get one line saying so.

**Derive the data with a design table before seeding.** Use the category-partition method on the changed behavior:

1. List its parameters (inputs, fields, flags) and its environment conditions (existing records and their states, prior runs, configuration, role, locale, time). Environment conditions are where fixture-only journeys go blind, so list them explicitly.
2. Split each into equivalence partitions: groups of values the code should treat the same way. Read the diff's branches, guards, enums, nullable columns and migrations to find them. Include invalid or error partitions, empty or absent values, and legacy rows written before the change.
3. For any ordered partition (counts, sizes, dates, amounts, lengths, versions), add two-value boundaries: each edge and its nearest neighbor outside it.
4. Where the outcome depends on a combination of conditions, write the decision table and cover every rule (column) the change adds or alters.
5. Combine choices so every choice appears at least once and every pair of choices from factors the change makes interact appears at least once. Drop contradictory combinations as constraints. Test error choices once each, not in combination.

Pack the resulting rows into as few journeys as possible: one run can seed several records that differ only in the partitioned value and assert on each. One default fixture user or record never satisfies this rule. Creating or adjusting seed data is setup work, not a reason to skip.

**Model the state the change touches and cover its transitions.** Identify the entity's states and the events that move it (create, save, edit, submit, approve, retry, regenerate, cancel, delete, reload, a background job). Cover every transition the change adds or alters, at least one event that should be rejected in its current state, and the two-step sequences that re-enter changed state: act then repeat, save then edit, generate then regenerate, fail then retry, act then the downstream step that consumes the result.

**Cover the actors with an access matrix.** When the change touches data or actions that differ by user, build the role by action matrix for the changed actions. Run each changed action as its intended role, as a second user of the same role against the first user's data (horizontal), as a lower-privileged role (vertical), and unauthenticated where the route is reachable. Where several users share the same record, run the second user's view after the first user's change.

A journey set that leaves a partition, boundary, transition or matrix cell uncovered must list it under Not covered with the reason.

**Before running,** confirm the role, seed data and build revision. Each journey asserts that the changed code actually ran. A failure before that assertion is `not run: harness`, not a result. Fix the harness and rerun.

**Drive the real entry point** with a tool that reaches it: Playwright for browser UI, a shell running the real command in an isolated location for a CLI, installer or build, real HTTP requests for a service API, an isolated home and the actual host for agents, skills and prompts, and the installed remote job skills (such as `remote-container-jobs`) for remote or cloud execution.

**Record** the design table once per review (categories and partitions, boundaries, decision rules, transitions, access matrix, Not covered), then each journey as: Predicted defect; Rows covered from the design table; Path (entry point, layers crossed, observable result); Result (passed, failed, not run with reason); Evidence (revision, artifact path).

**Run** within your authorization, against the bound revision, in isolated state. Tear down everything you create. Confirm a failure against the source before calling it a defect. A journey that did not run is never reported as passed.

**Report** per journey: whether it hit its predicted defect, found something else, or found nothing.

The techniques above follow published black-box test design; see [references/sources.md](references/sources.md).

Em dashes are banned from all output. Use commas, colons, semicolons, periods or parentheses instead.
