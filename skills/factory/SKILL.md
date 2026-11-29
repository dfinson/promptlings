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

Invoking this skill grants no approval, merge, release or install authority.
The user approves the specification, and merging stays with the user unless
they explicitly authorize it. Stop before merge.

If a required agent or skill is unavailable, stop at that stage and name what
is missing. Do not substitute a weaker method or skip the stage.

Repository-specific variants, such as `promptlings-delivery` in the
Promptlings checkout, take precedence in their own repository.

## Stages

1. **Specify.** Run Spec Master to write the specification with
   `design-writing` and the `spec-delivery` specification template. Required
   end-to-end behavior goes in as planned journeys in the `acceptance-journeys`
   record form, with no status.
2. **Review the specification.** Have Sparring Partner challenge it with
   `intent-alignment` and `design-analysis`. Spec Master revises for each
   substantiated point. When the user asks for team review, run Spec Master's
   contextual team review (the `spec-delivery` collaborative review
   reference). Present the revised specification to the user and wait for explicit
   approval of that revision. Approval of an earlier revision does not carry
   over to a materially changed one.
3. **Implement.** Deliver the approved revision under `spec-delivery`, which
   owns lanes, test-first evidence, checks and final integration. Run the
   required journeys under `acceptance-journeys`; approval of a specification
   that requires them, plus this delivery request, satisfies their consent
   gate.
4. **Spar until green.** Review the integrated change with Sparring Partner,
   or `review-ensemble` for work the user marked risky. Its review map lists
   the end-to-end journeys and runs those its gate allows. Repair each
   substantiated finding, rerun the affected checks and journeys, and review
   again. Green means all of these hold for the same revision:
   - no unresolved substantiated finding;
   - every acceptance criterion accounted for as verified, or explicitly left
     unverified by a user decision;
   - every required journey `passed`, or explicitly left unverified by a user
     decision;
   - the repository's checks pass without weakening a test, check or
     criterion.

   When a finding survives about two repair rounds, or fixing it would change
   the approved scope, take it to the user instead of looping.
5. **Open the pull request.** Load `pr-description-writing` before writing the
   title or description. Push the branch, open the pull request, watch its
   checks asynchronously (for example `gh pr checks <n> --watch --fail-fast`)
   and repair failures. A material change after review returns to stage 4.
   Stop with the pull request open and report it.

## Report

Return the pull request link and head revision, the approved specification
revision, each acceptance criterion and journey with its status and evidence,
the review rounds with their final disposition, and anything left unverified
with the decision that left it so.

Em dashes are banned from all output. Use commas, colons, semicolons, periods,
or parentheses instead.
