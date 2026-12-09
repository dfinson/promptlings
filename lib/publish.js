import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { dump, load } from "js-yaml";
import { applyEdits, modify, parse } from "jsonc-parser";
import { ruleTargets } from "./pins.js";
import { claudeRulesRoot, packageRoot, stageRulesync } from "./content.js";
import { runPackage } from "./run.js";

export const includesMemorySkill = (options) => options.agents.includes("memory-manager") && options.memory;
export const includesReadSide = (options) => includesMemorySkill(options) && options.readside;
export const includesDashboard = (options) => options.agents.includes("foreman") && options.dashboard;
export const includesWizard = (options) => options.agents.includes("technical-demo") && options.demo;

// These registries are rebuilt by Rulesync rather than merged with unselected entries.
function preserveRegistrations(home) {
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const read = (path, yaml) => {
    const text = readFileSync(path, "utf8");
    const errors = [];
    const value = yaml ? (load(text) ?? {}) : parse(text, errors, { allowTrailingComma: true });
    if (errors.length || !object(value)) throw new Error(`Invalid assistant configuration: ${path}`);
    return { text, value };
  };
  const pool = join(home, ".config", "poolside", "settings.yaml");
  const before = [];
  if (existsSync(pool)) {
    const { value } = read(pool, true);
    if (value.subagents !== undefined && !object(value.subagents)) throw new Error(`Invalid subagents in ${pool}`);
    const agents = value.subagents?.agents;
    if (agents !== undefined && !object(agents)) throw new Error(`Invalid subagents.agents in ${pool}`);
    if (agents) before.push({ path: pool, yaml: true, entries: agents });
  }
  for (const tool of ["opencode", "mimocode"]) {
    for (const extension of ["json", "jsonc"]) {
      const path = join(home, ".config", tool, `${tool}.${extension}`);
      if (!existsSync(path)) continue;
      const { value } = read(path, false);
      if (value.instructions !== undefined &&
          (!Array.isArray(value.instructions) || value.instructions.some((item) => typeof item !== "string"))) {
        throw new Error(`Invalid instructions in ${path}`);
      }
      if (value.instructions) before.push({ path, yaml: false, entries: value.instructions });
    }
  }
  return () => {
    for (const { path, yaml, entries } of before) {
      const { text, value } = read(path, yaml);
      if (yaml) {
        value.subagents ??= {};
        value.subagents.agents = { ...entries, ...value.subagents.agents };
        writeFileSync(path, dump(value, { lineWidth: -1, noRefs: true }));
      } else {
        const instructions = [...entries, ...(value.instructions ?? []).filter((entry) => !entries.includes(entry))];
        writeFileSync(path, applyEdits(text, modify(text, ["instructions"], instructions,
          { formattingOptions: { insertSpaces: true, tabSize: 2 } })));
      }
    }
  };
}

// Copies Foreman's dashboard, its lane tools and a default settings file. The installed folder ends up holding exactly
// the shipped files, so a page file an older version left behind is never served. Opting out never deletes an existing copy.
export function installDashboard(home = homedir(), root = packageRoot) {
  const source = join(root, "dashboard");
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
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(target, "version.json"), `${JSON.stringify({ version }, null, 2)}\n`);
  const state = join(home, ".cohortex", "foreman");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  try { chmodSync(state, 0o700); } catch {}
  const settings = join(state, "settings.json");
  if (!existsSync(settings)) writeFileSync(settings, `${JSON.stringify({ pollMinutes: 5 }, null, 2)}\n`);
  return join(target, "lane-tools.mjs");
}

// Copies the prebuilt creative-direction wizard. Like the dashboard, the installed folder holds exactly the shipped files.
export function installWizard(home = homedir(), root = packageRoot) {
  const source = join(root, "wizard");
  const target = join(home, ".cohortex", "creative-wizard");
  mkdirSync(target, { recursive: true });
  const modules = readdirSync(source).filter((name) => name.endsWith(".mjs"));
  const folders = ["data", "public"];
  const shipped = new Set([...modules, ...folders, "version.json"]);
  for (const entry of readdirSync(target)) if (!shipped.has(entry)) rmSync(join(target, entry), { recursive: true, force: true });
  for (const file of modules) copyFileSync(join(source, file), join(target, file));
  for (const folder of folders) {
    rmSync(join(target, folder), { recursive: true, force: true });
    cpSync(join(source, folder), join(target, folder), { recursive: true });
  }
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(target, "version.json"), `${JSON.stringify({ version }, null, 2)}\n`);
  return join(target, "server.mjs");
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

// Registers the lane stop hook as a user-level hook in each harness whose home folder exists. Copilot CLI reads every
// JSON file in its hooks folder, so Cohortex owns one file there. Claude Code's settings file is merged in place:
// an earlier Cohortex entry is replaced and every other hook is kept.
export function registerStopHook(home = homedir(), script = join(home, ".cohortex", "foreman-dashboard", "stop-hook.mjs"), env = process.env) {
  const copilot = env.COPILOT_HOME || join(home, ".copilot");
  if (existsSync(copilot)) {
    const hooks = join(copilot, "hooks");
    mkdirSync(hooks, { recursive: true });
    const entry = { type: "command", exec: process.execPath, args: [script], timeoutSec: 10 };
    writeFileSync(join(hooks, "cohortex-foreman.json"), `${JSON.stringify({ version: 1, hooks: { agentStop: [entry] } }, null, 2)}\n`);
  }
  const claude = join(home, ".claude");
  if (!existsSync(claude)) return;
  const path = join(claude, "settings.json");
  const text = existsSync(path) ? readFileSync(path, "utf8") : "{}\n";
  const errors = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (errors.length || value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid assistant configuration: ${path}`);
  const stop = value.hooks?.Stop ?? [];
  if (!Array.isArray(stop)) throw new Error(`Invalid hooks.Stop in ${path}`);
  const ours = (group) => group?.hooks?.some?.((hook) => typeof hook?.command === "string" && hook.command.includes("foreman-dashboard") && hook.command.includes("stop-hook.mjs"));
  const command = `"${process.execPath}" "${script}"`;
  const groups = [...stop.filter((group) => !ours(group)), { hooks: [{ type: "command", command, timeout: 10 }] }];
  writeFileSync(path, applyEdits(text, modify(text, ["hooks", "Stop"], groups, { formattingOptions: { insertSpaces: true, tabSize: 2 } })));
}

// Publishes selected agents, bundled skills and global rules to every supported harness.
export function publish(options, temporary, root = packageRoot) {
  const source = join(temporary, "rulesync");
  mkdirSync(source, { recursive: true });
  const rules = stageRulesync(source,
    { agents: options.agents, includeMemory: includesMemorySkill(options), readSide: includesReadSide(options) }, root);
  const restore = preserveRegistrations(homedir());
  try {
    runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", "*", "-f", "subagents,skills"], { cwd: source });
    if (rules.length) {
      const targets = ruleTargets.split(",");
      const shared = targets.filter((target) => target !== "claudecode").join(",");
      runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", shared, "-f", "rules"], { cwd: source });
      if (targets.includes("claudecode")) {
        runPackage("rulesync", ["generate", "-g", "--input-roots", claudeRulesRoot, "-t", "claudecode", "-f", "rules"], { cwd: source });
      }
    }
  } finally {
    restore();
  }
  if (includesDashboard(options)) installDashboard(homedir(), root);
  if (includesWizard(options)) installWizard(homedir(), root);
}
