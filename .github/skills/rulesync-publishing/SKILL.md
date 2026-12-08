---
name: rulesync-publishing
description: Use when maintaining or reinstalling Cohortex agents, skills, or rules from this checkout with Rulesync. Preserve existing agent and rule registrations during a selective publish.
---

# Publish from a Cohortex checkout

For a repository-only skill, put `SKILL.md` under `.github/skills/<name>/` and stop there. The publisher stages skills from the top-level `skills/` tree, which is also on the npm package allowlist. Use that tree for skills intended for installed users. A repository-only change does not require a global publish or an npm release.

## Before a local reinstall

1. Confirm the revision and intended changes. From that checkout, use `npm ls rulesync --depth=0` to check the local dependency against the package pin. If it is missing or does not match, stop and tell the user. Never run `npm ci` or another dependency install on the user's machine, and do not use a globally installed Rulesync.
2. Record what each affected tool currently loads. For Poolside, keep the `subagents.agents` names **and definitions**. For MiMoCode and OpenCode, keep the ordered `instructions` entries, including custom paths under `memories/`. Keep any needed recovery copies private and outside the repository. If local customizations cannot be recovered, stop before writing.
3. Preview the intended set with `node bin/cohortex.js --agents NAME,NAME --dry-run`. `--agents` selects agents, not individual skills. Every selection includes the complete supporting toolchain and Basic Memory. The preview prints the plan before downloads or writes, without predicting file-level changes. Obtain approval for that complete plan before reinstalling.
4. Compare the selection with the inventory. Cohortex preserves unselected Poolside agent definitions and the ordered existing MiMoCode and OpenCode instruction references. Selected agent definitions and managed rule content are refreshed. Reconcile locally edited selected definitions before writing. The Cohortex memory rule follows the `memory-manager` selection. A file left on disk is not proof that the tool still loads it.

## Publish and verify

For an authorized reinstall, repeat the agreed command without `--dry-run`. Use `--yes` only when the complete printed plan is approved. The checkout's publisher stages the inputs and invokes the pinned Rulesync dependency. An npm release is a separate administrator operation.

Read the installed artifacts in each target's native format. For skills, compare the substantive Markdown and, where emitted, the parsed name and description. YAML folding, line endings and the blank line after frontmatter can differ. TAKT writes flat Markdown without frontmatter. For rules, check the file and its settings reference where required. Claude Code discovers files in its rules directory without a separate reference. Compare agent definitions and ordered rule references with the inventory: only the agreed changes should differ.

If verification finds a loss, do not repeat the global publish. For missing Cohortex content, use `stageRulesync` in `lib/content.js` with the intended inventory of bundled components. Regenerate only the affected target and feature, for example `pool` subagents or `opencode` rules. Staging cannot reconstruct custom content. After generation, restore any displaced local definitions or references from the private copy, preserving their order and any intervening edits. Read the affected configuration back against the inventory before reporting success.
