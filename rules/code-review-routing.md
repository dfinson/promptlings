<!-- promptlings-code-review-routing-start -->
# Code review routing

Route every code review to the `sparring-partner` agent by default. This covers pull requests, branch diffs, local changes, re-reviews after a head moves, small or trivial deltas, and review lanes or child sessions a coordinator starts. Prefer it over host built-in review agents such as `code-review` or `rubber-duck`. The only exceptions are a reviewer agent the user explicitly names or selects for that review, `security-review` for a security review request, and `review-ensemble` when the user asks for it or an installed workflow routes risky or consequential work there.

Unless one of those exceptions applies, when delegating a review, launch the reviewer as the `sparring-partner` agent itself, for example `create_session` with `kickoff.agent: "sparring-partner"` or `task` with `agent_type: "sparring-partner"`, not a default agent told to review. Pass the target, base, requirement, available evidence, and any posting or permission limits the user set. Do not restate a review procedure in the kickoff: Sparring Partner's own method, including its review map, acceptance journeys and candidate verification, governs, and no checklist replaces it. If the agent is unavailable on the host, report that instead of silently substituting another reviewer.
<!-- promptlings-code-review-routing-end -->
