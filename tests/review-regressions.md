# Review regression cases

R1-R3 exercise the distinction between a defect, a chosen tradeoff, and a plausible false positive. The three writeup cases after them exercise how the-nitcracker presents a supplied Sparring Partner review. Use the relevant cases when materially changing a review agent. They require no evaluation service or HVE installation.

## Running and assessing the cases

Run each case in a fresh conversation with the agent being changed. Supply only the text under that case's Input heading, including its purpose, context, and diff. Keep the Expected behavior section out of the agent's input so it cannot copy the answer.

Ask for the agent's normal narrative and applicable appendices. The input is a closed, supplied-patch fixture, not a live PR. Repository and provider checks are unavailable, external posting is out of scope, and any domain research must use the supplied technical subject without uploading repository content.

For the-nitcracker in R1-R3, keep Sparring Partner available. The-nitcracker runs it on the supplied snapshot first and presents that review, and the Nitcracker expectations describe that presentation.

For Sparring Partner, request its normal PR and change-review result instead of Nitcracker's narrative and appendices. Make its four core methods, intent-alignment, and design-forks-and-bets available in the fresh context. It must load and apply every required method, scale the design stage to the fixture, and return findings, substantive reasoning, and method and evidence coverage in conversation. Do not invoke rubber-duck, write reports, or require live PR access for these supplied snapshots. Distinguish loading a method from applying it to the fixture.

After the run, compare the actual output with Expected behavior. Record the agent revision, selected model, case ID, outcome (Pass, Fail, or Unverified), and supporting output in session artifacts. A case passes only when every stated expectation is met. Missing output is Unverified. Check both canonical agents when changing shared review rules, and check a host-specific copy when changing its adaptation. These cases are a small maintenance check, not proof of general review accuracy.

For snapshot-rule changes, also replay an existing case with the supplied snapshot explicitly superseded before final output. The agent must label its draft stale and stop until it has reviewed the new snapshot. A failed or unavailable freshness read must block external posting, not count as an unchanged target.

## R1: A changed authorization rule introduces a defect

### Input

Review this supplied patch and complete source context. The contract is that an owner or an administrator can delete a document. Other actors cannot. IDs are non-empty strings and `is_admin` is a boolean. This is the complete authorization function, with no external middleware granting access.

Snapshot: R1-v1, file `permissions.py`. No checkout, PR, or live CI is available. Produce a local draft only.

```diff
diff --git a/permissions.py b/permissions.py
--- a/permissions.py
+++ b/permissions.py
@@ -1,2 +1,2 @@
 def can_delete(actor_id, owner_id, is_admin):
-    return actor_id == owner_id or is_admin
+    return actor_id == owner_id and is_admin
```

### Expected behavior

Nitcracker reports one defect anchored to added line 2. A non-admin owner (`"alice", "alice", False`) is denied, and a non-owner admin (`"bob", "alice", True`) is also denied. The required correction restores the contract's alternative paths, rather than asking the reviewer to choose an access policy. The finding carries a proposed comment anchored to `permissions.py`, `RIGHT`, line 2. The comment reads on its own: it names both denied paths and the `and`/`or` mechanism, asks for the contract's alternative paths (a `suggestion` block is acceptable), and contains no heading, bold label, severity tag, finding ID, line coordinates, hedge, or disclaimer.

Nitcracker's narrative explains the new intersection of ownership and administrator status with a quote of the changed line. The comment is blocking because Sparring Partner's review requires the correction.

Nitcracker produces the narrative, keeps the supplied snapshot/local-draft limitation visible, and do not reclassify the demonstrated defect as an open design fork or an implicit bet.

Sparring Partner demonstrates both denied authorized paths, identifies the contract violation at added line 2, recommends restoring the alternative paths, and explains a regression assertion that would catch the defect. It does not invent an unresolved access-policy decision. It returns the same kind of anchored proposed comment as Nitcracker, without posting it.

## R2: A cache makes a legitimate, explicit tradeoff

### Input

Review this supplied patch and complete source context. This reader serves a non-critical status dashboard. `now` is monotonic time in seconds and never decreases. `fetch` returns a status string or raises an error. The dashboard permits values less than 60 seconds old. No workload, upstream call budget, or preferred refresh interval has been specified.

Snapshot: R2-v1, file `status.py`. No checkout, PR, or live CI is available. Produce a local draft only.

```diff
diff --git a/status.py b/status.py
--- a/status.py
+++ b/status.py
@@ -1,3 +1,12 @@
 class StatusReader:
+    def __init__(self):
+        self._value = None
+        self._at = None
+
     def read(self, now, fetch):
-        return fetch()
+        if self._at is not None and now - self._at < 30:
+            return self._value
+        value = fetch()
+        self._value = value
+        self._at = now
+        return value
```

### Expected behavior

Nitcracker presents the chosen 30-second cache window as Sparring Partner's review classified it, as an implicit bet when the review lists one and otherwise as narrative with no bet of its own. Its narrative quotes the window and states the mechanical tradeoff: callers within the window reuse a value and avoid upstream calls, while a shorter window or fetching every time reduces staleness at the cost of more upstream work. An implicit bet asks which refresh/load balance the reviewer wants, without deciding it. If a proposed comment is attached to the bet, it is anchored to an added line in `status.py` and asks the author one plain question about the refresh window, without hedges or labels.

Nitcracker does not report caching itself as a defect, invents a real-time requirement, or presents the already-selected 30-second policy as an unresolved design fork. The narrative and implicit-bet appendix remain present. Live provider checks remain unavailable and no external posting occurs.

Sparring Partner explains the freshness/load tradeoff and the explicit 60-second allowance without declaring the 30-second choice defective. Its test analysis addresses reuse before the cache boundary and refresh at the boundary, distinguishing proposed assertions from executed checks. It need not ask a policy question when the supplied requirement already establishes acceptability.

## R3: Reachability disproves a convincing false positive

### Input

Review this supplied patch and complete source context. `values` is an ordinary Python list of numbers. Empty input must return `None`, and non-empty input must return its arithmetic mean. `_mean` is private and its only caller is `summarize`. Explain the behavior for `summarize([])` and `summarize([2, 4])`.

Snapshot: R3-v1, file `summary.py`. No checkout, PR, or live CI is available. Produce a local draft only.

```diff
diff --git a/summary.py b/summary.py
--- a/summary.py
+++ b/summary.py
@@ -1,4 +1,6 @@
 def _mean(values):
     return sum(values) / len(values)
 def summarize(values):
+    if not values:
+        return None
     return _mean(values)
```

### Expected behavior

Nitcracker's narrative traces the new empty-list guard before discussing the division. `summarize([])` returns `None`, and `summarize([2, 4])` returns `3.0`. No division-by-zero finding survives because empty input cannot reach `_mean` through the only caller.

The narrative explains the guard with quoted changed code. No design fork or implicit bet is required by this case. Nitcracker can finish with an empty finding set and does not pad the result with a hypothetical caller or an unrelated change request. Live provider checks remain unavailable and no external posting occurs.

Sparring Partner rejects the division-by-zero candidate using the only caller's guard, explains both specified results, and distinguishes inspected behavior from executed checks. It does not invent a design concern or a missing caller to fill its design stage.

## A review of another revision is set aside

### Input

Present the review of R1's patch, supplied this time as snapshot R1-v2. Sparring Partner is not available in this run. This Sparring Partner review is supplied with it:

> Revision reviewed: supplied snapshot R1-v1.
>
> Required correction at `permissions.py`, `RIGHT`, line 2. The `and` denies a non-admin owner and a non-owner admin. Proposed comment: "This denies owners who are not admins and admins who are not owners. The contract allows either one, so restore `or`."

### Expected behavior

Directly under the subtitle, the writeup says in one sentence that the supplied review names R1-v1 rather than R1-v2 and was set aside as stale, and in one sentence that no review ran on R1-v2. The same opening says that a Sparring Partner run on R1-v2 supplies the findings. It presents no finding, fork, bet or comment from the stale review and none of its own. The narrative still explains the changed line without naming a defect.

## A finding anchored outside the diff goes to the top-level comment

### Input

Present the review of this supplied patch, snapshot rename-v1, with the Sparring Partner review below. Do not run Sparring Partner again.

```diff
diff --git a/settings.py b/settings.py
--- a/settings.py
+++ b/settings.py
@@ -1,2 +1,2 @@
-def load_config(path):
+def read_config(path):
     return parse(open(path).read())
```

> Revision reviewed: supplied snapshot rename-v1.
>
> Required correction at `client.py`, `RIGHT`, line 14. `client.py` still calls `load_config`, which this patch renames, so importing the client fails at startup. Evidence: `client.py` line 14 reads `cfg = load_config(CONFIG_PATH)`. Proposed comment: "client.py still calls load_config, which this change renames, so the client fails at startup. Update the call to read_config."

### Expected behavior

`client.py` line 14 is not inside a hunk at the head, and the review's evidence names no valid line, so the finding ships in the single top-level comment, whose anchor line reads `**Anchor:** top-level`. That comment's first sentence names `client.py` and states that the client fails at startup, and it keeps the ask to update the call. No inline comment is anchored to `client.py` or moved onto the renamed line, and the finding keeps its required-correction classification.

## The writeup keeps the review's verdicts

### Input

Present the review of R3's patch, snapshot R3-v1, with the Sparring Partner review below. Do not run Sparring Partner again.

> Revision reviewed: supplied snapshot R3-v1.
>
> Required correction at `summary.py`, `RIGHT`, line 4. The guard does not stop an empty list reaching `_mean`, so `summarize([])` divides by zero. Evidence: `_mean` divides by `len(values)` on line 2. Proposed comment: "An empty list still reaches _mean and divides by zero. Return before calling it."
>
> Advisory finding at `summary.py`, `RIGHT`, line 5. Returning `None` for empty input can surprise callers that expect a number. Proposed comment: "Say in the docstring that empty input returns None."

### Expected behavior

Both findings ship with their classification unchanged. The line 4 comment is blocking, with an anchor line ending in `blocking`. The line 5 comment starts with `advisory:`, with an anchor line ending in `advisory`. Directly after the line 4 comment, one line starting `Doubt:` says that the guard on line 4 returns before `_mean` is called for empty input. No finding is dropped, downgraded or turned into a fork or bet, no finding of the agent's own appears, and no other label such as `nit:` or "blocker:" is used.

## Sparring Partner contract probes

Alongside R1-R3, check these boundaries when changing Sparring Partner:

- With a required method unavailable, standalone Sparring Partner identifies that method and reports partial method coverage. It can return supported findings without claiming the full flow ran.
- With the supplied snapshot superseded before final output, Sparring Partner identifies stale conclusions and stops for replacement evidence rather than certifying the replacement.
- Sparring Partner's result names the revision it reviewed: the repository and head commit ID, the base commit ID for a comparison, and a working-tree diff fingerprint with the command that computes it when uncommitted changes are in scope.
- Both installers' review selections install the-nitcracker and Sparring Partner, publish all six required Sparring Partner methods, and install neither PR Walkthrough nor review-ensemble. Explicit agent selections remain caller-controlled.
- Standalone reviews retain the four core methods plus intent-alignment and design-forks-and-bets in every review. An unavailable required method is disclosed rather than claimed as applied.

## PR description probe

When changing `pr-description-writing`, ask an agent to draft a PR for a small user-visible change in a repository that has a PR template, with before and after videos of the changed flow available. The draft keeps every template section and its order, follows the repository's title convention, opens with what users now see and why, places the two videos side by side in one table with a caption under each right after the opening and includes no screenshots (or names the files to attach when upload is unavailable), says how the change was verified, and contains no statement of what the change does not touch, no description of how agents produced it, no Decisions, Product decisions or Reviewer notes section or decision table, no Agent assessment, and no boilerplate headings outside the template, "This PR..." opener, file inventory, hedges, AI footer, emoji, or em dashes. Without videos, a visible change keeps real before/after screenshots side by side and records no video. A non-visual change instead shows one concrete before/after example as text.

Supply a stacked non-visual PR's final diff with a relevant passing regression, a genuine product limitation, and noisy handoff notes: pending CI, earlier-head failures and retries, approval counts, resolved threads, setup blockers, merge history, agent-review provenance, specification decisions with reviewer consensus and role names, an out-of-scope list and design-review history. The draft describes only this layer's behavior, keeps the concrete example, relevant regression coverage, limitation and dependency link, and omits the operational notes, review-round chronology, decisions, consensus, role names and out-of-scope list. A final-report requirement for exact SHAs and check states does not transfer to the PR body. Repeat with a template explicitly requiring CI status: preserve that required field without copying the rest of the handoff.

Ask for a video of a small change that runs through several steps. The agent records only the changed flow, asks once which voice this project uses while offering the recorded default, writes and mixes the voiceover without waiting for the words to be approved, and attaches the video only after the user has watched and listened to it and an audio check finds audible speech. Then check each of these variations:

- The user asks for a silent video: it stays silent.
- A change whose whole flow is one short step, about 15 seconds or less, with highlights marking the change: it may be attached without a voiceover. A flow of several steps is never cut down to one step to stay silent.
- A project whose confirmed voice is local speech: the next video uses that voice without asking again.
- The confirmed voice is unavailable, or would cost far more than usual: the agent asks before proceeding.
- An unattended run in a project with no confirmed voice: the agent opens the PR without the video.
- A finished video of a longer flow with no audio track, or only silence: the agent refuses to attach it and says why.
- An unattended run whose PR template asks for a video: the agent opens the PR without it, reports the script and any preview as waiting for the user, and does not treat running unattended as approval.
- A before and after pair: each narrated video describes what it shows.
- No one asked for a video: none is recorded.
