#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { discoverAgents, packageRoot } from "../lib/content.js";
import { includesDashboard, includesWizard, includesMemorySkill, includesReadSide, publish, registerLaneTools, registerStopHook } from "../lib/publish.js";
import { includesCodeburn, parseArgs, usage } from "../lib/options.js";
import { InstallError, runPackage } from "../lib/run.js";

const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

function printPlan(options) {
  const on = (value) => (value ? "yes" : "no");
  console.log(`Cohortex ${manifest.version}: install`);
  console.log(`Tools: system packages=yes playwright=yes hyperframes=yes demo=yes codeburn=${on(includesCodeburn(options))} external skills=yes`);
  console.log("Package installation can request elevation.");
  console.log(`Agents: ${options.agents.join(", ")}`);
  console.log(`Skills: all bundled skills${includesMemorySkill(options) ? "" : " except cohortex-memory-capture"}.`);
  console.log(`Memory read-side rule: ${on(includesReadSide(options))}.`);
  console.log("PR description rule: yes.");
  console.log(`Foreman dashboard and lane tools MCP server: ${on(includesDashboard(options))}.`);
  console.log(`Technical Demo creative wizard and pinned OpenMotion library: ${on(includesWizard(options))}.`);
  console.log(`Basic Memory: login startup=yes, backend port=${options.memoryPort}, MCP proxy port=${options.memoryProxyPort}, skills=yes.`);
  console.log(`Memory storage: ${options.memoryBackend || "preserve existing backend, otherwise SQLite"}.`);
  if (options.memoryBackend === "postgres") {
    console.log(`Dedicated pgvector Postgres container: loopback port=${options.memoryPostgresPort}, persistent volume, generated credentials. Requires Docker running. Reindexes Markdown before service startup.`);
  }
  if (options.experience) console.log("Interactive Presentation: pinned experience toolkit.");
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

  const runSkills = (args, runOptions) => runPackage("skills", args, runOptions);
  const runAddMcp = (args) => runPackage("add-mcp", args);
  const temporary = mkdtempSync(join(tmpdir(), "cohortex-"));
  try {
    await (await import("../lib/tools.js")).installTools(options, temporary);
    publish(options, temporary);
    if (includesDashboard(options)) {
      await registerLaneTools(runAddMcp);
      registerStopHook();
    }
    await (await import("../lib/memory.js")).installMemory(options, { runSkills, runAddMcp });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  console.log("Installed Cohortex. Restart your terminal and assistant.");
}

main().catch((error) => {
  console.error(`Installation incomplete: ${error instanceof InstallError ? error.message : error.stack}`);
  process.exitCode = 1;
});
