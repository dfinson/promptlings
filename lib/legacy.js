// Cohortex was published as Promptlings. These helpers retire what earlier installs left in the home directory.
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fail } from "./run.js";

export const legacyName = "promptlings";
export const legacyHome = (home = homedir()) => join(home, `.${legacyName}`);

// Stops a legacy dashboard only when its /health proves it is the instance recorded in dashboard.json.
export async function stopLegacyDashboard(home = homedir(), deps = { fetch, kill: process.kill.bind(process) }) {
  let info;
  try { info = JSON.parse(readFileSync(join(legacyHome(home), "foreman", "dashboard.json"), "utf8")); } catch { return false; }
  const key = /#key=([^&]+)/.exec(info.page ?? "")?.[1];
  if (!key || !info.instance || !Number.isInteger(info.pid)) return false;
  try {
    const response = await deps.fetch(new URL("/health", info.url), {
      headers: { "x-foreman-key": decodeURIComponent(key) }, signal: AbortSignal.timeout(2000),
    });
    if ((await response.json()).instance !== info.instance) return false;
    deps.kill(info.pid);
  } catch { return false; }
  // Copying state while the old dashboard still writes it could lose decisions, so wait for it to exit.
  const alive = () => { try { deps.kill(info.pid, 0); return true; } catch { return false; } };
  for (let waited = 0; alive() && waited < 5000; waited += 100) await new Promise((done) => setTimeout(done, 100));
  if (alive()) fail(`The legacy Promptlings dashboard (pid ${info.pid}) did not exit. Close it, then rerun the installer.`);
  console.log(`+ stopped the legacy Promptlings dashboard (pid ${info.pid})`);
  return true;
}

// Copies legacy state once, before the new location has any. The legacy directory stays as a backup.
export function migrateLegacyState(relativePath, home = homedir()) {
  const source = join(legacyHome(home), relativePath);
  const target = join(home, ".cohortex", relativePath);
  if (existsSync(target) || !existsSync(source)) return false;
  cpSync(source, target, { recursive: true, errorOnExist: true });
  console.log(`+ copied ${source} to ${target}`);
  return true;
}

// Carries accepted but undelivered memory writes over. Call only after the legacy service has stopped
// and released the journal's owner lock. SQLite rebuilds the shared-memory index from the WAL on open.
export function migrateLegacyMemory(home = homedir()) {
  const journal = "write-queue.sqlite3";
  const source = join(legacyHome(home), "memory");
  const target = join(home, ".cohortex", "memory");
  if (existsSync(join(target, journal)) || !existsSync(join(source, journal))) return false;
  mkdirSync(target, { recursive: true });
  for (const name of [journal, `${journal}-wal`]) {
    if (existsSync(join(source, name))) copyFileSync(join(source, name), join(target, name));
  }
  console.log(`+ copied the legacy memory write journal to ${target}`);
  return true;
}

const legacyRules = new Map([
  ["code-review-routing", "<!-- promptlings-code-review-routing-start -->"],
  ["memory", "<!-- memory-manager-read-side-start -->"],
  ["pr-description-writing", "<!-- promptlings-pr-description-writing-start -->"],
]);
const legacySkill = `${legacyName}-memory-capture`;
const ruleFile = new RegExp(`^${legacyName}-(${[...legacyRules.keys()].join("|")})(?:\\.instructions)?\\.mdc?$`);

function owned(path, name, isDirectory) {
  try {
    if (isDirectory) {
      return name === legacySkill &&
        new RegExp(`^name:\\s*["']?${legacySkill}["']?\\s*$`, "m").test(readFileSync(join(path, "SKILL.md"), "utf8"));
    }
    // Some harnesses, such as takt, flatten each skill into one Markdown file without frontmatter.
    if (name === `${legacySkill}.md`) return /^# Memory Capture$/m.test(readFileSync(path, "utf8"));
    const match = ruleFile.exec(name);
    return Boolean(match) && readFileSync(path, "utf8").includes(legacyRules.get(match[1]));
  } catch { return false; }
}

// Harnesses keep global rules and skills under home dot-directories, at most three levels down.
// Cline keeps global rules under Documents, and Hermes keeps its profile in HERMES_HOME or, on
// Windows, AppData\Local\hermes. Only files and skill folders carrying a legacy managed name and
// marker are removed.
export function removeLegacyPublications(home = homedir()) {
  const removed = [];
  const visit = (directory, depth) => {
    let entries;
    try { entries = readdirSync(directory, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink() || entry.name === "node_modules") continue;
      if (owned(path, entry.name, entry.isDirectory())) {
        rmSync(path, { recursive: true, force: true });
        removed.push(path);
      } else if (entry.isDirectory() && depth < 3) visit(path, depth + 1);
    }
  };
  for (const entry of readdirSync(home, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith(".") && entry.name !== `.${legacyName}`) {
      visit(join(home, entry.name), 1);
    }
  }
  visit(join(home, "Documents", "Cline", "Rules"), 3);
  for (const root of [process.env.HERMES_HOME, join(home, "AppData", "Local", "hermes")]) if (root) visit(root, 1);
  for (const path of removed) console.log(`- removed legacy Promptlings publication: ${path}`);
  return removed;
}
