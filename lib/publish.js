import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { ruleTargets } from "./pins.js";
import { claudeRulesRoot, packageRoot, stageRulesync } from "./content.js";
import { removeLegacyPublications } from "./legacy.js";
import { runPackage } from "./run.js";

export const includesMemorySkill = (options) => options.agents.includes("memory-manager") && options.memory;
export const includesReadSide = (options) => includesMemorySkill(options) && options.readside;
export const includesDashboard = (options) => options.agents.includes("foreman") && options.dashboard;

// Copies Foreman's dashboard, its lane tools and a default settings file. The installed folder ends up holding exactly
// the shipped files, so a page file an older version left behind is never served. Opting out never deletes an existing copy.
export function installDashboard(home = homedir()) {
  const source = join(packageRoot, "dashboard");
  const target = join(home, ".cohortex", "foreman-dashboard");
  mkdirSync(target, { recursive: true });
  // Every top-level module: the server, collector, settings, store, lane tools and the phone listener when present.
  const modules = readdirSync(source).filter((name) => name.endsWith(".mjs"));
  const folders = ["providers", "public"];
  const shipped = new Set([...modules, ...folders, "version.json"]);
  for (const entry of readdirSync(target)) if (!shipped.has(entry)) rmSync(join(target, entry), { recursive: true, force: true });
  for (const file of modules) copyFileSync(join(source, file), join(target, file));
  for (const folder of folders) {
    rmSync(join(target, folder), { recursive: true, force: true });
    cpSync(join(source, folder), join(target, folder), { recursive: true });
  }
  const { version } = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));
  writeFileSync(join(target, "version.json"), `${JSON.stringify({ version }, null, 2)}\n`);
  const state = join(home, ".cohortex", "foreman");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  try { chmodSync(state, 0o700); } catch {}
  const settings = join(state, "settings.json");
  if (!existsSync(settings)) writeFileSync(settings, `${JSON.stringify({ pollMinutes: 5 }, null, 2)}\n`);
  return join(target, "lane-tools.mjs");
}

// The harnesses Foreman has a launch recipe for. The Copilot app reads Copilot CLI's MCP settings.
export const laneHarnesses = ["github-copilot-cli", "claude-code"];

// Registers the lane tools as one stdio MCP server in each detected lane harness, and nowhere else.
export async function registerLaneTools(runAddMcp, script = join(homedir(), ".cohortex", "foreman-dashboard", "lane-tools.mjs"), detect) {
  const { detectGlobalAgents } = await import("add-mcp");
  const detected = await (detect ?? detectGlobalAgents)();
  const targets = laneHarnesses.filter((agent) => detected.includes(agent)).flatMap((agent) => ["-a", agent]);
  if (!targets.length) return console.warn("Warning: neither Copilot CLI nor Claude Code was detected. foreman-lane-tools was not registered.");
  runAddMcp([process.execPath, "--args", script, "-g", "-y", "-n", "foreman-lane-tools", ...targets]);
}

// Publishes selected agents, bundled skills and global rules to every supported harness.
export function publish(options, temporary) {
  const source = join(temporary, "rulesync");
  mkdirSync(source, { recursive: true });
  const rules = stageRulesync(source,
    { agents: options.agents, includeMemory: includesMemorySkill(options), readSide: includesReadSide(options) });
  runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", "*", "-f", "subagents,skills"], { cwd: source });
  if (rules.length) {
    const targets = ruleTargets.split(",");
    const shared = targets.filter((target) => target !== "claudecode").join(",");
    runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", shared, "-f", "rules"], { cwd: source });
    if (targets.includes("claudecode")) {
      runPackage("rulesync", ["generate", "-g", "--input-roots", claudeRulesRoot, "-t", "claudecode", "-f", "rules"], { cwd: source });
    }
  }
  removeLegacyPublications();
  if (includesDashboard(options)) installDashboard();
}
