import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { discoverAgents, stageRulesync } from "../../lib/content.js";
import { hashTree } from "./evidence.js";
import { artifactRoot, repoRoot } from "./paths.js";

function run(command, args, options) {
  const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} exited ${result.status}: ${(result.stderr || result.stdout || "").trim()}`);
  }
  return result.stdout;
}

export function resolveRef(ref) {
  return run("git", ["rev-parse", "--verify", `${ref}^{commit}`], { cwd: repoRoot }).trim();
}

// Extracts evaluated content. Publication uses this runner's runtime, never the evaluated CLI.
export function prepareSource(ref, { root = artifactRoot() } = {}) {
  const sha = resolveRef(ref);
  const target = join(root, "sources", sha);
  if (existsSync(join(target, ".ready"))) return { sha, dir: target };
  const staging = `${target}.tmp-${process.pid}-${Date.now()}`;
  mkdirSync(staging, { recursive: true });
  try {
    const archive = join(staging, "..", `${sha}-${process.pid}.tar`);
    run("git", ["archive", "--format=tar", `--output=${archive}`, sha], { cwd: repoRoot });
    run("tar", ["-xf", archive, "-C", staging]);
    rmSync(archive, { force: true });
    writeFileSync(join(staging, ".ready"), `${sha}\n`);
    try {
      renameSync(staging, target);
    } catch (error) {
      if (!existsSync(join(target, ".ready"))) throw error;
      rmSync(staging, { recursive: true, force: true });
    }
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    throw error;
  }
  return { sha, dir: target };
}

export function selectionArgs(selection) {
  if (Array.isArray(selection)) {
    if (selection.length === 2 && selection[0] === "--agents" && typeof selection[1] === "string") return selection;
    throw new Error('Raw evaluation arguments support only ["--agents", "NAME,NAME"].');
  }
  if (selection === undefined || selection === null) return [];
  if (typeof selection !== "string") throw new Error(`Arm selection must be a string or an array, got ${JSON.stringify(selection)}.`);
  const text = selection.trim();
  if (!text || text === "all") return [];
  if (text === "review") return ["--agents", "the-nitcracker,sparring-partner"];
  if (text.startsWith("--")) throw new Error("Use selection: review, all, agent names or an explicit --agents array.");
  return ["--agents", text];
}

function installerEnv(home) {
  const env = { HOME: home, USERPROFILE: home };
  for (const key of ["PATH", "Path", "SystemRoot", "ComSpec", "PATHEXT", "TEMP", "TMP", "TMPDIR"]) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  return env;
}

export function preflightInstall(arm, { sourceDir = repoRoot } = {}) {
  const args = selectionArgs(arm.selection);
  const available = [...discoverAgents(sourceDir).keys()];
  const agents = args.length ? args[1].split(",") : available;
  const unknown = agents.filter((name) => !available.includes(name));
  if (!agents.length || unknown.length) {
    throw new Error(`Arm ${arm.id}: unknown agent ${unknown.join(", ") || "(empty)"}.`);
  }
  const temporary = mkdtempSync(join(tmpdir(), "cohortex-eval-preflight-"));
  try {
    stageRulesync(temporary, { agents, includeMemory: false, readSide: false }, sourceDir);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return { args, agents, plan: `Stage agents: ${agents.join(", ")}. Publish bundled content in the isolated arm home.` };
}

/** Prepares each installing arm's source and checks its selection with preflightInstall. */
export function preflightArms(arms, { root } = {}) {
  const plans = {};
  for (const arm of arms) {
    if (isStockArm(arm)) continue;
    const source = prepareSource(arm.resolvedRef ?? arm.ref, { root });
    plans[arm.id] = preflightInstall(arm, { sourceDir: source.dir }).args;
  }
  return plans;
}

export function isStockArm(arm) {
  return arm.ref === null || arm.ref === undefined || arm.ref === "none";
}

/**
 * Resolves every arm's ref to a commit SHA. `null` or "none" is a stock arm. "candidate" is the current
 * checkout's HEAD unless `candidateRef` is given; "previous" requires `previousRef`; any other string is a
 * Git ref. Returns { refs: {armId: sha|null}, arms: arms with `resolvedRef` set }.
 */
export function resolveArmRefs(arms, { candidateRef, previousRef } = {}) {
  const refs = {};
  const resolved = arms.map((arm) => {
    if (isStockArm(arm)) {
      refs[arm.id] = null;
      return { ...arm, resolvedRef: null };
    }
    let ref = arm.ref;
    if (ref === "candidate") ref = candidateRef || "HEAD";
    else if (ref === "previous") {
      if (!previousRef) throw new Error(`Arm ${arm.id} installs the previous ref; pass --previous-ref <git-ref>.`);
      ref = previousRef;
    }
    const sha = resolveRef(ref);
    refs[arm.id] = sha;
    return { ...arm, resolvedRef: sha };
  });
  return { refs, arms: resolved };
}

// Installs the arm's Cohortex ref into the isolated home and returns the hashes of every file it wrote.
// A stock arm installs nothing.
export function installArm(arm, { home, env, root }) {
  if (isStockArm(arm)) return { installedHashes: {}, sourceSha: null };
  if (arm.ref === "previous" && !arm.resolvedRef) throw new Error(`Arm ${arm.id} installs the previous ref; pass --previous-ref <git-ref>.`);
  const ref = arm.resolvedRef ?? (arm.ref === "candidate" ? "HEAD" : arm.ref);
  const source = prepareSource(ref, { root });
  const before = hashTree(home);
  const { agents } = preflightInstall(arm, { sourceDir: source.dir });
  const program = `
    import { mkdtempSync, rmSync } from "node:fs";
    import { tmpdir } from "node:os";
    import { join } from "node:path";
    import { publish } from ${JSON.stringify(pathToFileURL(join(repoRoot, "lib", "publish.js")).href)};
    const temporary = mkdtempSync(join(tmpdir(), "cohortex-eval-"));
    try {
      publish({ agents: ${JSON.stringify(agents)}, memory: false, readside: false, dashboard: false },
        temporary, ${JSON.stringify(source.dir)});
    } finally { rmSync(temporary, { recursive: true, force: true }); }
  `;
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", program], {
    cwd: home, env: { ...installerEnv(home), ...env }, encoding: "utf8", windowsHide: true,
  });
  if (result.error || result.status !== 0) {
    throw new Error(`Evaluation content publication failed (${result.status}): ${(result.error?.message || result.stderr || result.stdout || "").trim()}`);
  }
  const after = hashTree(home);
  const installedHashes = {};
  for (const [path, hash] of Object.entries(after)) {
    if (before[path] !== hash) installedHashes[path] = hash;
  }
  return { installedHashes, sourceSha: source.sha, log: result.stdout };
}
