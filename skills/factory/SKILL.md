---
name: factory
description: Run the delivery factory for a change, from specification through review, implementation and sparring until green, to an open pull request. Use when asked to take a change end to end with Spec Master and Sparring Partner. A thin composition of existing agents and skills; it adds no process of its own.
---

# Factory

## Goal

Take one change from request to an open pull request in five stages:
specify, review, implement, spar until green, then open the pull request.
Each stage delegates to the agent or skill that already owns it. This skill
only fixes the order, the hand-offs and the exit conditions. Where it and an
owning artifact disagree, the owning artifact wins.

Invoking this skill is a request to push the reviewed branches and open their
pull requests. It grants no approval, merge, release or install authority.
The user approves the specification, and merging stays with the user unless
they explicitly authorize it. Stop before merge.

If a required agent, skill or capability is unavailable, stop at that stage
and name what is missing. Do not substitute a weaker method or skip the stage.
When the required format is the specification reading site (the default),
building it and serving it locally are required capabilities. If a
coordinator or resource constraint forbids them (for example "do not run any
local node process"), stop at stage 1 and surface the conflict to the user.
Do not degrade the specification's format to fit.

The specification approval in stage 2 is this run's plan gate. Any child
session this run creates, including `spec-delivery` lanes, launches in
interactive or autopilot mode; the approved specification is its plan. A
coordinator launching factory itself should do the same. A run already in
plan mode presents the served specification as its plan and asks for that
one approval.

Repository-specific variants, such as `promptlings-delivery` in the
Promptlings checkout, take precedence in their own repository.

## Stages

1. **Specify.** Run Spec Master to write the specification with
   `design-writing` and the `spec-delivery` specification template. Brief it
   with a spec workspace directory, not a file path: source in session
   artifacts (or the user's chosen system), build dependencies and output
   under the host's external artifact location. Require the Astro Starlight
   site with
   `spec-delivery`'s `references/collaborative-review.md` (commenting on).
   Only the user, or a tracker template the user's work requires, can change
   that format. Required end-to-end behavior goes in as planned journeys in
   the `acceptance-journeys` record form, with no status.
2. **Review the specification.** First check conformance to the artifact
   contract of the required format. For the reading site: a locally served
   build of the reviewed revision, working commenting (the comment control
   renders and the feedback store is recorded), at most one left-hand
   contents list (one hamburger on mobile, no right-hand list, none for a
   bounded correction), full-width content and light/dark appearance. For a
   user-chosen conversation-only or
   tracker format: that destination's own contract and comment mechanism. A
   nonconforming deliverable is a finding that blocks approval. While the
   user reviews, Spec Master watches and replies to comments under that
   reference's storage and ingestion rules. Then have
   Sparring Partner challenge it with
   `intent-alignment` and `design-analysis`. Require Sparring Partner's
   proportionality and finding-disposition rules: required corrections need
   a concrete failure tied to the selected outcome or applicable contract.
   Spec Master revises for required corrections, including buried intent or
   unsupported scope growth. Keep advisory findings and optional notes in
   the review conversation, not the specification, acceptance criteria or an
   implied backlog. They do not trigger revision or another review round
   unless the user selects them. The revised opening must give the product
   context, then state the reported problem and expected behavior, and each
   added obligation must be necessary
   for the selected outcome. Require the reviewer's self-check against
   `intent-alignment`: the combined asks must still serve the original problem,
   not merely make the latest specification internally consistent. When the user asks for team review, run Spec Master's
   contextual team review (the `spec-delivery` collaborative review
   reference). Present the revised specification to the user as its served
   URL (or the user-chosen destination) and reviewed revision, and wait for
   explicit approval of that revision. An approval request that points at a Markdown file is invalid
   for a specification unless the user chose that format. Approval of an
   earlier revision does not carry over to a materially changed one.
3. **Implement.** Spec Master delivers the approved revision under
   `spec-delivery`, which owns test-first evidence, checks and final
   integration. A bounded change stays one owner and one patch. When a large
   feature has concrete independent outcomes, review or deployment risk, or
   genuine dependencies, Spec Master splits it into lanes under that skill's
   rules: an isolated child and branch per lane, briefed with
   `spec-delivery`'s `references/lane-brief-template.md`, every ready independent lane started
   concurrently, and real dependencies expressed as explicit stacks. Size
   alone, or the number of available agents, is not a reason to split. Run
   the required journeys under `acceptance-journeys`; approval of a
   specification that requires them, plus this delivery request, satisfies
   their consent gate.
4. **Spar until green.** Review each lane's change, or the single change,
   with Sparring Partner, or `review-ensemble` for work the user marked
   risky. Spar lanes as they become ready rather than waiting for all of
   them. Its review map lists the end-to-end journeys and runs those its gate
   allows. Apply the same disposition rules to an ensemble's synthesized
   findings. Repair required corrections, rerun the affected checks and journeys, and review
   again. Journeys that span lanes run against the stack or disposable
   checkout `spec-delivery` names for combined testing. Green means all of
   these hold for the same revision of each reviewed change:
   - no unresolved substantiated required correction;
   - every acceptance criterion accounted for as verified, or explicitly left
     unverified by a user decision;
   - every required journey `passed`, or explicitly left unverified by a user
     decision;
   - the repository's checks pass without weakening a test, check or
     criterion.

   Advisory findings and optional notes do not prevent green, create delivery
   obligations or trigger another repair round. Preserve their disposition
   in the review conversation without expanding the approved scope.

   When a required correction survives two repair rounds, or fixing it would change
   the approved scope, take it to the user instead of looping.
5. **Open the pull requests.** Load `pr-description-writing` before writing
   each title or description. Push each green branch and open its pull
   request (one per lane, targeting the delivery branch or its real producer
   in a stack), watch checks asynchronously (for example
   `gh pr checks <n> --watch --fail-fast`) and repair failures. A material
   change after review returns that change to stage 4. Stop with the pull
   requests open and report them.

## Report

Return each pull request link and head revision, the approved specification
revision and its served URL, each acceptance criterion and journey with its
status and evidence, the review rounds with their final disposition, and anything left unverified
with the decision that left it so.

Em dashes are banned from all output. Use commas, colons, semicolons, periods,
or parentheses instead.
