#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { discoverAgents, packageRoot } from "../lib/content.js";
import { includesDashboard, includesMemorySkill, includesReadSide, publish, registerLaneTools } from "../lib/publish.js";
import { includesCodeburn, parseArgs, phases, usage } from "../lib/options.js";
import { migrateLegacyState, stopLegacyDashboard } from "../lib/legacy.js";
import { InstallError, runPackage } from "../lib/run.js";

const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

function printPlan(options) {
  const steps = phases(options);
  const on = (value) => (value ? "yes" : "no");
  console.log(`Cohortex ${manifest.version}: ${options.command}`);
  if (steps.tools) {
    console.log(`Tools: system packages=${on(options.systemPackages)} ` +
      `playwright=${on(options.playwright)} hyperframes=${on(options.hyperframes)} demo=${on(options.demo)} codeburn=${on(includesCodeburn(options))} external skills=${on(options.skills)}`);
    console.log("Package installation can request elevation.");
  }
  if (steps.publish) {
    console.log(`Agents: ${options.agents.join(", ")}`);
    console.log(`Skills: all bundled skills${includesMemorySkill(options) ? "" : " except cohortex-memory-capture"}.`);
    console.log(`Memory read-side rule: ${on(includesReadSide(options))}.`);
    console.log("PR description rule: yes.");
    console.log(`Foreman dashboard and lane tools MCP server: ${on(includesDashboard(options))}.`);
  }
  if (steps.memory) {
    console.log(`Basic Memory: login startup=${on(options.startup)}, backend port=${options.memoryPort}, MCP proxy port=${options.memoryProxyPort}, skills=${on(options.skills)}.`);
    console.log(`Memory storage: ${options.memoryBackend || "preserve existing backend, otherwise SQLite"}.`);
    if (options.memoryBackend === "postgres") {
      console.log(`Dedicated pgvector Postgres container: loopback port=${options.memoryPostgresPort}, persistent volume, generated credentials. Requires Docker running. Reindexes Markdown before service startup.`);
    }
  }
  for (const notice of options.notices ?? []) console.log(notice);
  console.log("Agent, skill and memory files go to your home directory and global agent configuration. No repository files are changed.");
}

async function approved(options) {
  if (options.yes) return true;
  if (!process.stdin.isTTY) throw new InstallError("Review --dry-run, then pass --yes for noninteractive installation.");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(y|yes)$/i.test((await prompt.question("Install the displayed components? [y/N]: ")).trim());
  } finally {
    prompt.close();
  }
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 20)) throw new InstallError(`Node.js 22.20+ is required. Found ${process.versions.node}.`);
  const allAgents = [...discoverAgents().keys()];
  const options = parseArgs(process.argv.slice(2), allAgents);
  if (options.help) return console.log(usage);
  if (options.version) return console.log(manifest.version);
  if (options.list) return console.log(allAgents.join("\n"));
  printPlan(options);
  if (options.dryRun) return console.log("Dry run. Nothing was downloaded or written.");
  if (!(await approved(options))) return console.log("Cancelled.");

  const steps = phases(options);
  const runSkills = (args, runOptions) => runPackage("skills", args, runOptions);
  const runAddMcp = (args) => runPackage("add-mcp", args);
  // Earlier installs ran as Promptlings. Stop that dashboard before copying its state, so neither writes it during the copy.
  if (steps.publish && includesDashboard(options)) {
    const stopped = await stopLegacyDashboard();
    if (migrateLegacyState("foreman") || stopped) console.log("Restart Foreman sessions so they use the Cohortex dashboard.");
  }
  const temporary = mkdtempSync(join(tmpdir(), "cohortex-"));
  try {
    if (steps.tools) await (await import("../lib/tools.js")).installTools(options, temporary);
    if (steps.publish) publish(options, temporary);
    if (steps.publish && includesDashboard(options)) await registerLaneTools(runAddMcp);
    if (steps.memory) await (await import("../lib/memory.js")).installMemory(options, { runSkills, runAddMcp });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  console.log("Installed selected components. Restart your terminal and assistant.");
}

main().catch((error) => {
  console.error(`Installation incomplete: ${error instanceof InstallError ? error.message : error.stack}`);
  process.exitCode = 1;
});
