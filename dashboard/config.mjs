// Works out what the dashboard reads for one repository: the code host from the git remote, and the
// tracker, deploy environments and team from the saved profile, else from an existing DOR Team PRs
// config in the repository. Nothing here needs a Setup step before the code host is read.

import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { run } from "./providers/common.mjs";

const DOR_CONFIG = join(".github", "extensions", "team-pr-dashboard", "team.config.json");
const DOR_PERSONAL = join(homedir(), ".copilot", "extensions", "team-pr-dashboard", "personal.json");

// A remote URL in any of the usual forms, to provider, host and repository.
export function parseRemote(remote) {
  if (typeof remote !== "string" || !remote.trim()) return null;
  let value = remote.trim().replace(/\.git$/i, "");
  const scp = value.match(/^(?:[^@/]+@)?([^:/]+):(?!\/)(.+)$/);
  let host;
  let path;
  if (scp && !/^[a-z]+:\/\//i.test(value)) {
    host = scp[1];
    path = scp[2];
  } else {
    try {
      const url = new URL(value);
      host = url.hostname;
      path = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    } catch {
      return null;
    }
  }
  host = host.toLowerCase();
  const parts = path.split("/").filter(Boolean);
  if (host === "dev.azure.com" || host === "ssh.dev.azure.com" || host.endsWith(".visualstudio.com")) {
    // https://dev.azure.com/org/project/_git/repo, git@ssh.dev.azure.com:v3/org/project/repo, https://org.visualstudio.com/project/_git/repo
    const cleaned = parts.filter((part) => part !== "_git" && part !== "v3");
    const org = host.endsWith(".visualstudio.com") ? host.split(".")[0] : cleaned[0];
    const rest = host.endsWith(".visualstudio.com") ? cleaned : cleaned.slice(1);
    const [project, name] = rest.length >= 2 ? rest.slice(-2) : [rest[0], rest[0]];
    return { provider: "azure-devops", host: "dev.azure.com", org: `https://dev.azure.com/${org}`, project, owner: project, name, remote };
  }
  if (parts.length < 2) return null;
  const name = parts.pop();
  const owner = parts.join("/");
  const provider = host === "github.com" || host.includes("github") ? "github"
    : host === "gitlab.com" || host.includes("gitlab") ? "gitlab"
      : host === "bitbucket.org" || host.includes("bitbucket") ? "bitbucket" : "unknown";
  return { provider, host, owner, name, remote };
}

const readJson = (path) => {
  try {
    if (!existsSync(path) || statSync(path).size > 1024 * 1024) return null;
    const value = JSON.parse(readFileSync(path, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

const firstName = (email) => {
  const word = String(email).split("@")[0].split(/[._-]/)[0] ?? "";
  return word ? word[0].toUpperCase() + word.slice(1) : email;
};

// DOR's team.config.json plus the person's personal.json, in this dashboard's terms.
export function importDor(cwd) {
  const config = cwd ? readJson(join(cwd, DOR_CONFIG)) : null;
  if (!config) return null;
  const personal = readJson(DOR_PERSONAL) ?? {};
  const pods = Array.isArray(config.pods) ? config.pods : [];
  const pod = pods.find((entry) => entry.id === personal.pod) ?? pods[0];
  const github = config.github ?? {};
  const loginFor = (email) => github.loginOverrides?.[email] ?? `${String(email).split("@")[0].replace(/\./g, "-")}${github.loginSuffix ?? ""}`;
  const squads = (pod?.squads ?? []).map((squad) => ({ id: squad.id, name: squad.name, members: (squad.members ?? []).map(String) }));
  const squad = personal.squad ? squads.find((entry) => entry.id === personal.squad) : null;
  const emails = [...new Set((squad ? squad.members : squads.flatMap((entry) => entry.members)).map((email) => email.toLowerCase()))];
  const environments = [];
  // DOR reads every run of these workflows whatever branch it came from, and compares the deployed
  // revision with the main branch, so no branch filter is carried over.
  if (config.qa?.workflow) environments.push({ name: "QA", workflows: [config.qa.workflow], url: config.qa.host ? `https://${config.qa.host}` : undefined });
  if (config.prod?.workflows?.length) environments.push({ name: "Production", workflows: config.prod.workflows, job: config.prod.job, url: config.prod.host ? `https://${config.prod.host}` : undefined });
  const ado = config.ado ?? {};
  return {
    from: join(cwd, DOR_CONFIG),
    codeHost: {
      requiredApprovals: Number.isInteger(config.requiredApprovals) ? config.requiredApprovals : undefined,
      main: config.mainBranch,
      lookbackDays: Number.isInteger(config.mergedLookbackDays) ? config.mergedLookbackDays : undefined,
    },
    tracker: ado.org && ado.project ? {
      provider: "azure-devops",
      org: ado.org,
      project: ado.project,
      team: pod?.adoTeam,
      areaPath: pod?.areaPath,
      tenant: ado.tenant,
      resource: ado.resource,
      types: ado.types,
      activeStates: ado.activeStates,
      backlogStates: ado.backlogStates,
      backlogSize: ado.backlogSize,
    } : undefined,
    deploys: { environments },
    team: {
      name: squad?.name ?? pod?.name,
      members: emails.map((email) => ({ name: firstName(email), email, login: loginFor(email) })),
      groups: squads.map((entry) => ({ id: entry.id, name: entry.name, logins: entry.members.map((email) => loginFor(email.toLowerCase())) })),
    },
  };
}

const remoteCache = new Map();
async function gitRemote(cwd) {
  if (!cwd) return null;
  const cached = remoteCache.get(cwd);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.value;
  let value = null;
  try {
    value = await run("git", ["-C", cwd, "remote", "get-url", "origin"], { timeout: 10_000 });
  } catch {}
  remoteCache.set(cwd, { at: Date.now(), value });
  return value;
}

const plain = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

// Profile fields win over the DOR import, which wins over what the remote says.
export async function resolveConfig({ status, profile }) {
  const cwd = typeof status?.briefing?.cwd === "string" ? status.briefing.cwd.replace(/^\\\\\?\\/, "") : "";
  const remote = (await gitRemote(cwd)) || status?.repo?.remote || "";
  const detected = parseRemote(remote);
  const dor = importDor(cwd);
  const saved = plain(profile);
  const codeHost = detected ? {
    ...detected,
    main: status?.repo?.defaultBranch,
    ...Object.fromEntries(Object.entries(plain(dor?.codeHost)).filter(([, value]) => value !== undefined)),
    ...Object.fromEntries(Object.entries(plain(saved.codeHost)).filter(([, value]) => value !== undefined && value !== "")),
  } : null;
  // An explicit "none" turns the tracker off, which differs from finding no tracker to read.
  const trackerOff = saved.tracker?.provider === "none";
  const tracker = trackerOff ? null
    : saved.tracker?.provider ? saved.tracker
      : dor?.tracker ?? (detected?.provider === "azure-devops" ? { provider: "azure-devops", org: detected.org, project: detected.project }
        : detected?.provider === "github" ? { provider: "github-issues" } : null);
  const deploys = saved.deploys ?? dor?.deploys ?? { environments: [] };
  const team = saved.team ?? dor?.team ?? { members: [] };
  return {
    cwd,
    codeHost,
    tracker,
    trackerOff,
    deploys,
    team,
    origin: { codeHost: detected ? (remote === status?.repo?.remote ? "status file" : "git remote") : "none", dor: dor?.from, profile: Boolean(profile) },
  };
}
