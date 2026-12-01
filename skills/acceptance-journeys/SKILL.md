---
name: acceptance-journeys
description: Derive, gate, run and report end-to-end acceptance journeys that exercise a change through its real entry points with Playwright, a shell, HTTP requests or another available tool. Use when writing specification acceptance, delivering against it, or reviewing a change, so end-to-end validation follows a written list instead of reviewer recall.
---

# Acceptance journeys

## Goal

Make end-to-end validation mechanical. Every change that alters observable behavior gets a written list of journeys, each driving the real system from a real entry point to an observable result. Whoever runs the list catches defects that reading the code missed. Specification authors plan the journeys, delivery runs them, and reviewers derive, gate and run them independently.

Only an executed journey with captured evidence verifies its behavior. Unit tests, integration tests, mocks, stubs, recorded fixtures and static inspection never satisfy an end-to-end criterion. A planned or skipped journey stays unverified.

## Derive the journeys

Start from the strongest available statement of intent: approved specification acceptance, the user's request, the PR description and commit claims, and the changed user-visible, CLI, API, installation and integration surfaces. A journey is one path through the running system that demonstrates one requirement or claim.

Include one normal journey for each changed user-facing flow, not one per rule or edge case. Prove failure and edge rules (invalid input, missing permissions, repeated actions, conflicts) with focused unit tests of the product, and add a failure journey only when the rule is observable solely through the running system, such as an interrupted run or an upgrade or migration of persisted data. A small change, one feature or flow as the specification template defines it, normally needs exactly one live journey plus unit tests. Add a regression journey for adjacent behavior only when the change plausibly breaks it and no unit test can show it. Do not invent acceptance criteria beyond the evidenced intent, and do not set a journey count to look thorough. Reviewers may derive journeys from claims and changed surfaces even when a specification lists none.

When no journey applies, such as a documentation-only change or an internal refactor with no observable difference, record that in one line with the reason.

## Journey record

Record each journey with these fields. Keep them short and concrete enough that another agent could run the journey without asking.

- **Title**: what the journey proves, in plain words, such as "Install into a fresh home folder".
- **Demonstrates**: the requirement, acceptance criterion or claim it checks, and whether it is required end-to-end acceptance.
- **Entry point**: the real surface a user or caller reaches: a URL, command, API endpoint, installer or host invocation.
- **Tool**: what drives it (see below).
- **Environment**: preconditions, data, accounts and services, plus expected time, cost and any cloud resources it creates.
- **Steps**: the ordered actions.
- **Expected result**: what is observed when it works, stated so a mismatch is unambiguous.
- **Failure cases**: the failure journeys covered and their expected handling.
- **Evidence**: what to capture.
- **Status**: filled in only after the gate and any run.

## Choose the tool

Drive the real entry point with the tool that reaches it:

- Browser UI: Playwright, through an installed Playwright skill or CLI, or the host's browser surface. Assert on rendered content and behavior, and capture screenshots or traces.
- CLI, installer or build: a shell running the real command from the bound revision in an isolated location, such as a temporary home or fresh directory. Capture the command, exit code and relevant output.
- HTTP or service API: real requests against the running service. Capture the status, the headers that matter and the body.
- Agents, skills and prompts: install into an isolated home and invoke them through the actual host.
- Remote or cloud execution: the installed remote job skills, such as `remote-container-jobs`.

Use tools that are already available. Install dependencies or download tools only within the caller's authorization. When the needed tool or environment is missing, record exactly what is missing.

## Consent and preference gate

Journeys are expensive, so decide whether to run them before running any. Apply these checks in order:

1. **Tooling.** If the required tool or environment is unavailable and cannot be prepared within authorization, mark the journey `not run: tooling unavailable` with the missing piece.
2. **Current request.** An explicit instruction in the current conversation to run or skip journeys decides. An approved specification whose acceptance requires an end-to-end journey, together with delivery authorization, counts as an explicit request to run that journey. It does not authorize billable cloud resources the specification did not name.
3. **Recorded preference.** Otherwise search Basic Memory for a recorded preference about running end-to-end acceptance journeys: the shared environment project for user preferences and the current repository's project. Respect the recorded scope and treat it as dated context. If it says journeys are preferred, run them. If it says they are declined, list them and mark them `not run: declined by recorded preference`.
4. **No record.** Ask the user once in plain prose before running, stating the number of journeys, the tools, the expected time and cost, and any cloud resources. Never present a menu or option form. Continue other work while waiting. Record the answer with its scope through `promptlings-memory-capture`, passing the explicit project ID: an answer for all work goes in the shared environment project, where step 3 looks for user preferences, and an answer for this repository goes in its project. If Basic Memory or `promptlings-memory-capture` is unavailable or not installed, say the preference was not saved and continue.

The gate decides whether journeys run, not whether they count. Declining a required end-to-end criterion leaves it unverified, never passed.

## Run

- Run against the system built from the bound revision, not an earlier build or a mocked substitute.
- Use isolated state: temporary directories, throwaway accounts and test data. Never touch user data, shared environments or production without separate authorization.
- Capture the evidence the record names, plus the revision tested. Store large artifacts where the host's artifact policy says, outside the source tree.
- Stop a journey at its first failed step and record the step, the expected result and the observed result. Later steps did not execute.
- Rerun affected journeys after a repair.
- Tear down everything a journey creates. Wrap cloud or remote resources in try and finally, so teardown runs on success, failure, timeout and cancellation, and confirm with the provider's list command that they are gone. Stop local processes the journey started.

## Statuses

- `passed`: executed against the bound revision, expected result observed, evidence captured.
- `failed`: executed, with the failing step, the expected result and the observed result.
- `incomplete`: stopped before its last step for a reason other than a failed assertion. Later steps are unverified.
- `not run`: with the reason: tooling unavailable, declined by the user, declined by recorded preference, awaiting the user's answer, or not authorized.

Only `passed` counts as verified. Report planned journeys as planned, never as results.

## Use by role

- **Specification authors** write the journeys as the specification's whole acceptance section, sized by the rule above: each titled in words and drawn as numbered illustrated steps that carry this record's fields, marked when it is required end-to-end acceptance, with status left empty. A delegating brief's journey count does not override that sizing.
- **Delivery** runs the required journeys at final integration on the tested revision, repeats them after repairs and reports each status with its evidence.
- **Reviewers** list the journeys the change needs in their review map, apply the gate, run what it allows within their review boundary and report every journey's status. A failed journey is a defect candidate: confirm it against the bound revision and source, ruling out environmental causes such as a stale build or missing service, before reporting it as a defect. A journey that did not run is a coverage gap, not a pass.

Em dashes are banned from all output. Use commas, colons, semicolons, periods or parentheses instead.
