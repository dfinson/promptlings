// The dashboard's data layer. While a page is open it reads the code host, the tracker and the deploy
// environments on a timer, works out what DOR's Team PRs canvas works out (review stage, who is waiting
// on whom, what is on which environment, which work items are ready to move, copy-ready nudges), joins
// Foreman's lanes to that state through their Copilot sessions, and caches the result so the page opens
// with the last good data. It only reads: no provider call here changes anything.
//
// Connections come from the repository profile that Foreman sets up (see foreman.agent.md section 8),
// else from an existing DOR config, else from the git remote alone. Each role keeps its own state, so
// one failing source never hides the others. A role with no built-in reader falls back to the section
// Foreman writes in the status file.

import { existsSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, closeSync, fstatSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { resolveConfig } from "./config.mjs";
import { foremanBase } from "./paths.mjs";
import { githubClient } from "./providers/github.mjs";
import { adoClient } from "./providers/azure-devops.mjs";
import { jiraClient } from "./providers/jira.mjs";
import { SourceError, backoffMs, firstLine, unique } from "./providers/common.mjs";

const base = foremanBase();
const cacheDir = join(base, "cache");
const sessionDir = join(homedir(), ".copilot", "session-state");
const claudeDir = join(homedir(), ".claude", "projects");
const KEY = /^(?!\.{1,2}$)[a-z0-9.-]{1,200}$/;
const MIN = 60_000;
const EVERY = { lanes: 0.5, codeHost: 3, merged: 10, deploys: 5, tracker: 5 };
const REFRESH_GAP = 20_000;
const TAIL = 64 * 1024;
const TAIL_MAX = 16 * 1024 * 1024;
const BIG_LINE = 16 * 1024;

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const andList = (list) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const workItemRefs = (text) => unique([...String(text ?? "").matchAll(/\bAB#(\d+)/gi)].map((match) => match[1]));

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === "EPERM"; }
}

// ---------- lanes: Foreman's lanes joined to their Copilot sessions ----------

let sessionList = { at: 0, names: [] };
function sessionDirFor(id) {
  if (typeof id !== "string" || !/^[0-9a-f-]{6,64}$/i.test(id)) return null;
  if (Date.now() - sessionList.at > MIN) {
    try { sessionList = { at: Date.now(), names: readdirSync(sessionDir) }; } catch { sessionList = { at: Date.now(), names: [] }; }
  }
  const name = sessionList.names.find((entry) => entry.toLowerCase().startsWith(id.toLowerCase()));
  return name ? join(sessionDir, name) : null;
}

function readWorkspace(dir) {
  const out = {};
  try {
    for (const line of readFileSync(join(dir, "workspace.yaml"), "utf8").split(/\r?\n/)) {
      const match = line.match(/^([a-z_]+):\s*(.*)$/);
      if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {}
  return out;
}

// The end of the session's event log is enough to say whether it is working and on what.
const tails = new Map();
function readActivity(dir) {
  const path = join(dir, "events.jsonl");
  let fd;
  try {
    fd = openSync(path, "r");
    const { size, mtimeMs } = fstatSync(fd);
    const cached = tails.get(path);
    if (cached && cached.size === size && cached.mtimeMs === mtimeMs) return cached.value;
    const length = Math.min(size, TAIL);
    const buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, size - length);
    const lines = buffer.toString("utf8").split("\n");
    if (length < size) lines.shift();
    let open = null;
    let last = null;
    let message = null;
    let intent = null;
    let tool = null;
    for (const line of lines) {
      if (!line.trim()) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      last = event.timestamp ?? last;
      if (event.type === "assistant.turn_start") open = event.timestamp;
      else if (event.type === "assistant.turn_end" || event.type === "session.idle" || event.type === "abort") open = null;
      else if (event.type === "assistant.message") {
        const content = String(event.data?.content ?? "").trim();
        if (content) message = { text: content.slice(0, 600), at: event.timestamp };
        const summary = (event.data?.toolRequests ?? []).map((request) => request.intentionSummary).filter(Boolean).pop();
        if (summary) intent = { text: String(summary).slice(0, 200), at: event.timestamp };
      } else if (event.type === "tool.execution_start") {
        tool = { name: event.data?.toolName, title: event.data?.toolTitle ? String(event.data.toolTitle).slice(0, 160) : undefined, at: event.timestamp };
      }
    }
    let running = false;
    try { running = readdirSync(dir).some((name) => { const match = name.match(/^inuse\.(\d+)\.lock$/); return match && alive(Number(match[1])); }); } catch {}
    // A turn with no end for 20 minutes belongs to a process that went away mid-turn.
    const busy = Boolean(open && running && Date.now() - Date.parse(last) < 20 * MIN);
    const value = { state: busy ? "busy" : running ? "idle" : "stopped", since: busy ? open : last, at: last, message, intent, tool, read: iso() };
    tails.set(path, { size, mtimeMs, value });
    return value;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch {}
  }
}

// ---------- what a lane's own session history says, for its decision rules ----------

// The last bytes of a file as whole lines, or null when it cannot be read.
// Screenshots and other binary assets are single lines of hundreds of kilobytes, so the window doubles until it holds TAIL bytes of ordinary events,
// or reaches the start of the file or TAIL_MAX, so that a prompt or turn before such a line is still read.
export function tailLines(path) {
  let fd;
  try {
    fd = openSync(path, "r");
    const { size } = fstatSync(fd);
    let length = Math.min(size, TAIL);
    for (;;) {
      const buffer = Buffer.alloc(length);
      readSync(fd, buffer, 0, length, size - length);
      const lines = buffer.toString("utf8").split("\n");
      if (length < size) lines.shift();
      const ordinary = lines.reduce((sum, line) => sum + (line.length < BIG_LINE ? line.length + 1 : 0), 0);
      if (length >= size || length >= TAIL_MAX || ordinary >= TAIL / 2) return lines;
      length = Math.min(size, length * 2, TAIL_MAX);
    }
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { closeSync(fd); } catch {}
  }
}

function parseLines(lines) {
  const out = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch {}
  }
  return out;
}

// Copilot CLI: assistant.turn_start opens a turn. assistant.turn_end ends one model call, so it is a stop only when that call asked for no tool,
// no background subagent is still working and no permission prompt is open. session.idle or abort ends the turn unless a subagent still works.
// Events from inside a subagent carry an agentId or a parentToolCallId and say nothing about the lane's own turn, except that a subagent
// the lane started is working: one resumed after subagent.completed (write_agent) keeps or reopens the lane's turn until its agentStop hook
// or its agent_idle notification.
// Work by the lane or any of its subagents: a lane that is still doing this is not Stalled, whenever it last reported.
const WORK_PREFIX = /^(assistant|tool|subagent)\./;
const laterThan = (at, than) => Number.isFinite(Date.parse(at)) && !(Date.parse(than) >= Date.parse(at));
const CHILD_WORK = new Set(["assistant.turn_start", "assistant.message", "tool.execution_start"]);

// A message that is only JSON values, such as tool replies echoed back, is not what the lane said.
function jsonOnly(content) {
  const lines = content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return lines.length > 0 && lines.every((line) => {
    if (!/^[[{]/.test(line)) return false;
    try { return typeof JSON.parse(line) === "object"; } catch { return false; }
  });
}

export function copilotFacts(events) {
  let turnSeen = false;
  let open = false;
  let endedAt = null;
  let lastMessage = null;
  let askedForTool = false;
  const subagents = new Set();
  const tasks = new Map();
  const started = [];
  const agents = new Map();
  const permissions = new Map();
  let activeAt = null;
  // When the lane's own agent last ended its turn, even while a subagent keeps the session busy: a decision cannot reach it until it waits again.
  let mainEndedAt = null;
  const ends = (event) => { open = false; endedAt = event.timestamp ?? endedAt; };
  for (const event of events) {
    const data = event.data ?? {};
    if (WORK_PREFIX.test(event.type ?? "") && laterThan(event.timestamp, activeAt)) activeAt = event.timestamp;
    if (event.type === "tool.execution_start" && data.toolName === "task" && data.toolCallId) tasks.set(data.toolCallId, data.arguments ?? {});
    if (event.type === "subagent.started") {
      if (data.toolCallId) {
        subagents.add(data.toolCallId);
        const task = tasks.get(data.toolCallId) ?? {};
        started.push({ id: data.toolCallId, at: event.timestamp ?? null, who: data.agentDisplayName || data.agentName || task.agent_type || null, what: task.description || task.name || null });
      }
      continue;
    }
    if (event.type === "subagent.completed" || event.type === "subagent.failed") { subagents.delete(data.toolCallId); continue; }
    if (event.type === "system.notification" && data.kind?.type === "agent_idle" && agents.has(data.kind.agentId)) { subagents.delete(agents.get(data.kind.agentId)); continue; }
    // A prompt holds the lane whichever agent asked, so a subagent's prompt is recorded the same way as the lane's own.
    if (event.type === "permission.requested") {
      const request = data.permissionRequest ?? {};
      permissions.set(data.requestId ?? request.toolCallId ?? String(permissions.size), { at: event.timestamp ?? null, kind: request.kind ?? null, intention: request.intention ?? null });
    } else if (event.type === "permission.completed") permissions.delete(data.requestId ?? data.permissionRequest?.toolCallId ?? data.toolCallId);
    if (event.agentId || data.parentToolCallId) {
      const owner = data.parentToolCallId ?? agents.get(event.agentId);
      if (event.agentId && owner) agents.set(event.agentId, owner);
      if (owner && started.some((entry) => entry.id === owner)) {
        if (event.type === "hook.end" && data.hookType === "agentStop") subagents.delete(owner);
        else if (CHILD_WORK.has(event.type) && !subagents.has(owner)) {
          subagents.add(owner);
          if (turnSeen && !open) { open = true; endedAt = null; }
        }
      }
      continue;
    }
    if (event.type === "assistant.turn_start") { turnSeen = true; open = true; endedAt = null; askedForTool = false; mainEndedAt = null; }
    else if (event.type === "assistant.message") {
      const content = String(data.content ?? "").trim();
      if (content && !jsonOnly(content)) lastMessage = content.slice(0, 600);
      askedForTool = Array.isArray(data.toolRequests) && data.toolRequests.length > 0;
    } else if (event.type === "assistant.turn_end") {
      if (!askedForTool && !permissions.size) mainEndedAt = event.timestamp ?? mainEndedAt;
      if ((open || turnSeen) && !askedForTool && !subagents.size && !permissions.size) ends(event);
    } else if (event.type === "session.idle" || event.type === "abort") {
      if (event.type === "abort") permissions.clear();
      mainEndedAt = event.timestamp ?? mainEndedAt;
      if ((open || turnSeen) && !subagents.size) ends(event);
    }
  }
  const permission = permissions.size ? [...permissions.values()].at(-1) : null;
  return { turnSeen, turnEndedAt: open || permission ? null : endedAt, mainTurnEndedAt: permission ? null : mainEndedAt, lastMessage, permission, subagents: started, activeAt };
}

const claudeText = (message) => (Array.isArray(message?.content) ? message.content.filter((part) => part?.type === "text").map((part) => part.text).join("\n") : typeof message?.content === "string" ? message.content : "").trim();

// Claude Code: a user prompt opens a turn; an assistant reply that stops on end_turn or stop_sequence, or a turn_duration record, ends it.
function claudeFacts(events) {
  let turnSeen = false;
  let open = false;
  let endedAt = null;
  let lastMessage = null;
  const subagents = [];
  let activeAt = null;
  for (const event of events) {
    if (["assistant", "user"].includes(event.type) && laterThan(event.timestamp, activeAt)) activeAt = event.timestamp;
    if (event.type === "assistant" && Array.isArray(event.message?.content)) {
      for (const part of event.message.content) {
        if (part?.type === "tool_use" && ["Task", "Agent"].includes(part.name) && part.id) subagents.push({ id: part.id, at: event.timestamp ?? null, who: part.input?.subagent_type ?? null, what: part.input?.description ?? null });
      }
    }
    if (event.type === "user" && !event.isMeta && !(Array.isArray(event.message?.content) && event.message.content.every((part) => part?.type === "tool_result"))) {
      turnSeen = true; open = true; endedAt = null;
    } else if (event.type === "assistant") {
      turnSeen = true;
      const text = claudeText(event.message);
      if (text && !jsonOnly(text)) lastMessage = text.slice(0, 600);
      if (["end_turn", "stop_sequence"].includes(event.message?.stop_reason)) { open = false; endedAt = event.timestamp ?? endedAt; }
    } else if (event.type === "system" && event.subtype === "turn_duration") {
      open = false; endedAt = event.timestamp ?? endedAt;
    }
  }
  return { turnSeen, turnEndedAt: open ? null : endedAt, mainTurnEndedAt: open ? null : endedAt, lastMessage, subagents, activeAt };
}

const claudeFiles = new Map();
function claudeFile(sessionId) {
  if (!/^[0-9a-f-]{8,64}$/i.test(sessionId)) return null;
  const known = claudeFiles.get(sessionId);
  if (known && existsSync(known)) return known;
  try {
    for (const project of readdirSync(claudeDir)) {
      const path = join(claudeDir, project, `${sessionId}.jsonl`);
      if (existsSync(path)) { claudeFiles.set(sessionId, path); return path; }
    }
  } catch {}
  return null;
}

// Session histories this process has read, so a history that disappears afterwards reads as gone.
const seenHistories = new Set();

// Where a lane's session history lives, or null.
function historyPath(lane) {
  const id = String(lane?.sessionId ?? "");
  if (!id) return null;
  const harness = String(lane?.harness ?? "").toLowerCase();
  if (harness.includes("claude")) return claudeFile(id);
  if (!/^[0-9a-f-]{8,64}$/i.test(id)) return null;
  const direct = join(sessionDir, id);
  const dir = existsSync(direct) ? direct : sessionDirFor(id);
  return dir ? join(dir, "events.jsonl") : null;
}

// What a lane's session said and did lately, so the page shows it without opening the session.
// Only the lane's own conversation and its tool calls by name; tool output stays in the session.
export function transcript(lane) {
  const path = historyPath(lane);
  if (!path || !existsSync(path)) return null;
  const events = parseLines(tailLines(path) ?? []);
  const claude = String(lane?.harness ?? "").toLowerCase().includes("claude");
  const out = [];
  const push = (at, who, text) => { const value = String(text ?? "").trim(); if (value) out.push({ at: at ?? null, who, text: value.slice(0, 4000) }); };
  for (const event of events) {
    const data = event.data ?? {};
    if (claude) {
      if (event.type === "user" && !event.isMeta && typeof event.message?.content === "string") push(event.timestamp, "user", event.message.content);
      else if (event.type === "assistant") {
        push(event.timestamp, "agent", claudeText(event.message));
        for (const part of Array.isArray(event.message?.content) ? event.message.content : []) if (part?.type === "tool_use") push(event.timestamp, "tool", part.name);
      }
      continue;
    }
    if (event.agentId || data.parentToolCallId) continue;
    if (event.type === "user.message") push(event.timestamp, "user", data.content);
    else if (event.type === "assistant.message") { const content = String(data.content ?? ""); if (!jsonOnly(content)) push(event.timestamp, "agent", content); }
    else if (event.type === "tool.execution_start") push(event.timestamp, data.toolName === "task" ? "subagent" : "tool", data.toolName === "task" ? data.arguments?.description || data.arguments?.agent_type : [data.toolName, data.arguments?.description].filter(Boolean).join(": "));
    else if (event.type === "permission.requested") push(event.timestamp, "permission", data.permissionRequest?.intention ?? data.permissionRequest?.kind ?? "Permission requested");
  }
  return { entries: out.slice(-150), cut: Math.max(0, out.length - 150) };
}

// What the lane's session history says: whether a turn ran, when the last one ended and its last words.
// Returns { gone: true } once a history that was read is no longer there, and null when there is nothing to read yet.
export function sessionFacts(lane) {
  const id = String(lane?.sessionId ?? "");
  if (!id) return null;
  const harness = String(lane?.harness ?? "").toLowerCase();
  const path = historyPath(lane);
  const key = `${harness}:${id}`;
  if (!path || !existsSync(path)) return seenHistories.has(key) ? { gone: true } : null;
  const lines = tailLines(path);
  if (!lines) return null;
  seenHistories.add(key);
  const events = parseLines(lines);
  return harness.includes("claude") ? claudeFacts(events) : copilotFacts(events);
}

function readLanes(file) {
  const lanes = {};
  for (const lane of Array.isArray(file?.lanes) ? file.lanes : []) {
    if (!lane || typeof lane.id !== "string") continue;
    const dir = sessionDirFor(lane.session?.id);
    const workspace = dir ? readWorkspace(dir) : {};
    const text = [lane.title, lane.note, workspace.name].filter(Boolean).join(" ");
    const links = lane.links && typeof lane.links === "object" ? lane.links : {};
    lanes[lane.id] = {
      session: dir ? { id: workspace.id, name: workspace.name, branch: workspace.branch, cwd: workspace.cwd?.replace(/^\\\\\?\\(UNC\\)?/, (_, unc) => (unc ? "\\\\" : "")), updatedAt: workspace.updated_at } : null,
      activity: dir ? readActivity(dir) : null,
      branch: lane.branch || workspace.branch || undefined,
      changeRequests: unique([
        ...(links.changeRequests ?? []).map(String),
        ...(Array.isArray(lane.prs) ? lane.prs.map((pr) => (pr && pr.number !== undefined ? String(pr.number) : null)) : []),
        ...[...text.matchAll(/\bPR\s*#?(\d+)/gi)].map((match) => match[1]),
      ]),
      workItems: unique([
        ...(links.workItems ?? []).map(String),
        lane.workItem && typeof lane.workItem === "object" ? String(lane.workItem.id ?? "") : lane.workItem ? String(lane.workItem) : null,
        ...workItemRefs(text),
        ...[...`${text} ${workspace.branch ?? ""}`.matchAll(/(?:^|[^\d#])(\d{5,7})(?!\d)/g)].map((match) => match[1]),
      ]),
    };
  }
  return lanes;
}

// ---------- tracker shapes for GitHub issues ----------

export function issueToWorkItem(issue, me) {
  const assignee = issue.assignees?.nodes?.[0];
  const closed = issue.state === "CLOSED";
  return {
    source: "github",
    id: String(issue.number),
    url: issue.url,
    ref: `#${issue.number}`,
    title: issue.title,
    type: issue.issueType?.name ?? "Issue",
    state: closed ? (issue.stateReason === "NOT_PLANNED" ? "Not planned" : "Closed") : "Open",
    column: closed ? "done" : assignee ? "doing" : "todo",
    assignee: assignee ? { name: assignee.name || assignee.login, id: assignee.login.toLowerCase(), login: assignee.login } : null,
    mine: Boolean(me && issue.assignees?.nodes?.some((entry) => entry.login.toLowerCase() === me.toLowerCase())),
    iteration: issue.milestone?.title,
    tags: (issue.labels?.nodes ?? []).map((label) => label.name),
    parent: issue.parent?.number ? String(issue.parent.number) : undefined,
    parentTitle: issue.parent?.title,
    changedAt: issue.updatedAt,
    links: [],
    read: iso(),
  };
}

// ---------- derived state: DOR's rules, generic over providers and environments ----------

function derive({ config, me, raw, file, lanes }) {
  if (config?.trackerOff) raw = { ...raw, tracker: undefined };
  const main = raw.codeHost?.main ?? config.codeHost?.main;
  const members = (config.team?.members ?? []).filter((member) => member && (member.login || member.email));
  const people = new Map();
  for (const member of members) if (member.login) people.set(member.login.toLowerCase(), member);
  const nameOf = (login) => {
    if (!login) return "someone";
    const member = people.get(login.toLowerCase());
    if (member?.name) return member.name;
    return login.replace(/_[a-z0-9]+$/i, "").replace(/\[bot\]$/, "");
  };
  const loginOfAssignee = (assignee) => {
    if (!assignee) return undefined;
    if (assignee.login) return assignee.login;
    const id = String(assignee.id ?? "").toLowerCase();
    return members.find((member) => member.email && member.email.toLowerCase() === id)?.login;
  };
  const team = members.map((member) => member.login).filter((login) => login && login.toLowerCase() !== String(me).toLowerCase());

  const open = (raw.codeHost?.changeRequests ?? []).filter((pr) => pr.state === "open");
  const extra = [...(raw.codeHost?.changeRequests ?? []).filter((pr) => pr.state !== "open"), ...(raw.tracker?.linked ?? [])];
  const merged = raw.merged?.changeRequests ?? [];
  const byNumber = new Map();
  for (const pr of [...extra, ...merged, ...open]) byNumber.set(String(pr.number), pr);

  // Which merged changes each environment has, and which a running deploy is bringing.
  const environments = raw.deploys?.environments ?? [];
  const envFor = (pr) => {
    if (pr.state !== "merged" || !pr.mergeCommit || (main && pr.base && pr.base !== main)) return null;
    const on = [];
    const deploying = [];
    const missing = [];
    for (const environment of environments) {
      if (!environment.head || !environment.complete) continue;
      if (!environment.pending.includes(pr.mergeCommit)) on.push(environment.id);
      else {
        missing.push(environment.id);
        if (environment.running?.pending && !environment.running.pending.includes(pr.mergeCommit)) deploying.push(environment.id);
      }
    }
    const last = environments.at(-1)?.id;
    const first = environments[0]?.id;
    const stage = !environments.length ? "merged"
      : last && on.includes(last) ? `on:${last}`
        : on.length ? `on:${on.at(-1)}`
          : deploying.length ? `deploying:${deploying[0]}` : first ? `awaiting:${first}` : "merged";
    return { on, deploying, missing, stage };
  };
  for (const pr of byNumber.values()) {
    const deploy = envFor(pr);
    if (deploy) pr.deploy = deploy;
    if (pr.state === "merged" && main && pr.base && pr.base !== main) pr.offMain = true;
  }

  // Work items: tracker items, linked both ways to change requests.
  const workItems = (raw.tracker?.workItems ?? (raw.tracker ? [] : null)) ?? [];
  const itemsById = new Map(workItems.map((item) => [item.id, item]));
  const prItems = new Map();
  for (const pr of byNumber.values()) {
    const ids = unique([...workItemRefs(pr.title), ...workItemRefs(pr.head ? pr.head.replace(/ab-(\d+)/i, "AB#$1") : ""), ...(pr.issues ?? [])]);
    prItems.set(String(pr.number), new Set(ids));
  }
  for (const item of workItems) {
    for (const link of item.links ?? []) {
      if (link.provider !== (config.codeHost?.provider ?? "github")) continue;
      if (!prItems.has(String(link.number))) prItems.set(String(link.number), new Set());
      prItems.get(String(link.number)).add(item.id);
    }
  }
  for (const [number, ids] of prItems) {
    const pr = byNumber.get(number);
    if (pr) pr.workItems = [...ids];
    for (const id of ids) {
      const item = itemsById.get(id);
      if (item) (item.changeRequests ??= []).includes(number) || item.changeRequests.push(number);
    }
  }
  const first = environments[0]?.id;
  const last = environments.at(-1)?.id;
  const live = (item) => (item.changeRequests ?? []).map((number) => byNumber.get(number)).filter((pr) => pr && pr.state !== "closed" && !pr.offMain);
  for (const item of workItems) {
    item.changeRequests ??= [];
    const prs = live(item);
    item.deployedTo = environments.map((environment) => environment.id).filter((id) => prs.length && prs.every((pr) => pr.deploy?.on.includes(id)));
    const openPrs = prs.filter((pr) => pr.state === "open" && !pr.draft);
    const mergedPrs = prs.filter((pr) => pr.state === "merged");
    const someOnFirst = first && mergedPrs.some((pr) => pr.deploy?.on.includes(first));
    let hint = null;
    if (item.column === "todo") hint = openPrs.length ? { act: true, text: "Has an open change request. Move it to in progress." } : { text: "Not started" };
    else if (item.column === "blocked") hint = { text: item.state, bad: true };
    else if (item.column === "doing") {
      if (mergedPrs.length && !openPrs.length) hint = { act: true, text: `Merged to ${main ?? "the main branch"}. Move it to testing.` };
      else if (openPrs.length) {
        const best = openPrs[0];
        const left = best.approvals.need - best.approvals.have;
        hint = { text: best.stage === "ready" ? `${best.ref} is ready to merge` : best.stage === "review" ? `${best.ref} needs ${plural(left, "more approval")}` : best.stage === "changes" ? `${best.ref}: changes asked` : `${best.ref}: ${best.blockers[0] ?? "blocked"}` };
      } else hint = { text: item.changeRequests.length ? "Change request not tracked here" : "No change request yet" };
    } else if (item.column === "testing" && first) {
      if (item.deployedTo.includes(first)) hint = { act: true, text: `On ${first}. Test it, then move it on.` };
      else if (prs.find((pr) => pr.state === "open")) hint = { text: `${prs.find((pr) => pr.state === "open").ref} is still open` };
      else if (someOnFirst) hint = { text: `Partly on ${first}, another change isn't yet` };
      else if (mergedPrs.length) hint = { text: `Waiting for the ${first} deploy` };
    } else if (item.column === "accepting" && last) {
      if (item.deployedTo.includes(last)) hint = { act: true, text: `On ${last}. Check it there, then close it.` };
      else if (first && item.deployedTo.includes(first)) hint = { text: `Waiting for the next ${last} release` };
    }
    item.hint = hint ?? undefined;
    item.assigneeLogin = loginOfAssignee(item.assignee);
  }

  // Open change requests: stacks, who is waiting on me, lane links.
  for (const pr of open) {
    const parent = open.find((other) => other !== pr && other.head && other.head === pr.base);
    pr.stackParent = parent ? parent.number : undefined;
    const mine = me && pr.reviewers?.[me];
    const iReviewedHead = Boolean(mine?.at) && !mine.pushedSince;
    pr.waitingOnMe = Boolean(me) && !pr.mine && !pr.draft && !pr.approvers.includes(me) && !(mine?.unanswered > 0)
      && (pr.reviewRequested || pr.recheckBy.includes(me) || (!iReviewedHead && pr.approvals.have < pr.approvals.need && !pr.changesRequested));
  }
  const laneOf = {};
  for (const [id, lane] of Object.entries(lanes ?? {})) {
    const numbers = new Set(lane.changeRequests);
    if (lane.branch) for (const pr of byNumber.values()) if (pr.head === lane.branch) numbers.add(String(pr.number));
    if (lane.session?.branch) for (const pr of byNumber.values()) if (pr.head === lane.session.branch) numbers.add(String(pr.number));
    lane.changeRequests = [...numbers].sort((a, b) => Number(b) - Number(a));
    for (const number of lane.changeRequests) (laneOf[number] ??= []).push(id);
    for (const number of lane.changeRequests) for (const itemId of prItems.get(number) ?? []) if (!lane.workItems.includes(itemId)) lane.workItems.push(itemId);
    lane.workItems = lane.workItems.filter((itemId) => !workItems.length || itemsById.has(itemId) || lane.changeRequests.length === 0);
  }
  for (const pr of byNumber.values()) pr.lanes = laneOf[String(pr.number)] ?? [];

  // Nudges, as DOR writes them: ask for approvals on my PRs, re-review requests, and my open comments.
  const prLine = (pr) => {
    let title = String(pr.title ?? "").replace(/^[^\w(]*\s*/, "").replace(/\s*-?\s*AB#\d+\s*-?\s*/g, " ").replace(/\s+/g, " ").trim();
    const prefix = title.match(/^[a-z]+(\([^)]*\))?!?:\s*(.*)$/i);
    if (prefix) title = prefix[2];
    title = title.replace(/[[\]]/g, "").replace(/\s*\(\s*\)/g, "").replace(/\.+$/, "").trim();
    if (title.length > 70) title = `${title.slice(0, 68).replace(/\s+\S*$/, "")}...`;
    const notes = [];
    if (pr.mine && pr.approvers.length) notes.push(`${andList(pr.approvers.map(nameOf))} approved`);
    if (pr.mine && pr.stackParent) notes.push(`stacked on #${pr.stackParent}`);
    const text = `${title.replace(/^[a-z]/, (letter) => letter.toUpperCase())}${notes.length ? ` (${notes.join(", ")})` : ""}`;
    return `[${pr.ref}](${pr.url}) ${/[.?!]$/.test(text) ? text : `${text}.`}`;
  };
  const tag = (login) => `@${login}`;
  const needs = (left, of) => (of === 2 ? (left === 1 ? "Need a second approval" : "Need both approvals") : left === 1 ? "Need one more approval" : `Need ${left} more approvals`);
  const onFiles = (files) => (!files.length ? "" : files.length > 2 ? ` across ${files.length} files` : ` on ${andList(files.map((file) => file.split("/").pop()))}`);
  const ready = open.filter((pr) => !pr.draft);
  const minePrs = ready.filter((pr) => pr.mine && pr.approvals.have < pr.approvals.need);
  const notReady = minePrs.filter((pr) => pr.checks?.state === "failing" || pr.conflicts);
  const askable = minePrs.filter((pr) => !notReady.includes(pr)).sort((a, b) => a.number - b.number);
  const again = (pr) => team.filter((login) => pr.recheckBy.includes(login) && pr.reviewers?.[login]?.pushedSince && !(pr.reviewers?.[login]?.unanswered > 0));
  const askWho = (pr) => team.filter((login) => !pr.approvers.includes(login) && !pr.changers.includes(login) && !(pr.reviewers?.[login]?.unanswered > 0));
  const sections = [];
  const byLeft = new Map();
  for (const pr of askable.filter((entry) => askWho(entry).length || !again(entry).length)) {
    const left = pr.approvals.need - pr.approvals.have;
    byLeft.set(left, [...(byLeft.get(left) ?? []), pr]);
  }
  for (const [left, prs] of [...byLeft].sort((a, b) => a[0] - b[0])) {
    sections.push([`**${needs(left, prs[0].approvals.need)}**`, ...prs.map((pr) => `- ${prLine(pr)} ${askWho(pr).map(tag).join(" / ")}`.trimEnd())]);
  }
  const recheck = askable.filter((pr) => again(pr).length);
  if (recheck.length) {
    sections.push(["**Re-review please**", ...recheck.map((pr) => {
      const who = again(pr);
      return `- ${prLine(pr)} ${andList(who.map(tag))}, your requested change${who.length > 1 ? "s are" : " is"} fixed. Could you re-review?`;
    })]);
  }
  const waiting = {};
  const myTurn = [];
  for (const pr of ready.filter((entry) => !entry.mine && me && entry.reviewers?.[me]?.at)) {
    const mine = pr.reviewers[me];
    if (!mine.open && !pr.changers.includes(me)) continue;
    if (mine.unanswered || (!mine.open && !mine.pushedSince)) {
      const files = mine.unanswered ? mine.unansweredFiles : mine.files;
      (waiting[pr.author] ??= []).push({ pr, open: mine.unanswered || mine.open, files });
    } else myTurn.push(pr);
  }
  const chase = Object.entries(waiting).map(([author, items]) => ({ author, name: nameOf(author), changeRequests: items.map((item) => item.pr.number) }));
  const theirs = Object.values(waiting).flat().sort((a, b) => a.pr.number - b.pr.number);
  if (theirs.length) {
    const total = theirs.reduce((sum, item) => sum + item.open, 0);
    sections.push([`**Your PR${theirs.length > 1 ? "s" : ""} with my comment${total === 1 ? "" : "s"} still open**`,
      ...theirs.map(({ pr, open: count, files }) => `- ${prLine(pr)} ${tag(pr.author)}, ${count ? `${plural(count, "comment")} open${onFiles(files)}` : "my requested changes are still open"}.`)]);
  }
  const hour = new Date().getHours();
  const hello = `Hi all, ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"} PR recap when you get a sec:`;
  const nudges = {
    all: sections.length ? [hello, ...sections.map((section) => section.join("\n")), "Thanks!"].join("\n\n") : "",
    askable: askable.map((pr) => pr.number),
    notReady: notReady.map((pr) => pr.number),
    chase,
    myTurn: myTurn.map((pr) => pr.number),
  };

  // Work items on the first environment, waiting for someone to accept them.
  let acceptance = { text: "", count: 0 };
  if (first) {
    const ready = workItems.filter((item) => item.column === "testing" && item.deployedTo.includes(first) && (item.mine || !item.assignee || item.assigneeLogin));
    if (ready.length) {
      const owners = new Set(ready.map((item) => item.assigneeLogin).filter(Boolean));
      const short = (title) => (title.length > 80 ? `${title.slice(0, 78).replace(/\s+\S*$/, "")}...` : title).replace(/[[\]]/g, "");
      const groups = new Map();
      for (const item of [...ready].sort((a, b) => Number(a.id) - Number(b.id) || String(a.id).localeCompare(String(b.id)))) {
        const match = item.title.match(/^([^:]{3,40}):\s*(.+)$/);
        const area = /template/i.test(item.title) ? "Templates" : match ? match[1].trim() : "Other";
        const what = match && area === match[1].trim() ? match[2] : item.title;
        const who = owners.size > 1 ? item.assigneeLogin : null;
        if (!groups.has(area)) groups.set(area, []);
        groups.get(area).push(`[${short(what[0].toLowerCase() + what.slice(1))}](${item.url})${who ? ` @${who}` : ""}`);
      }
      for (const [area, lines] of [...groups]) {
        if (area !== "Other" && area !== "Templates" && lines.length === 1) {
          lines[0] = lines[0].replace(/^\[/, `[${area.toLowerCase()}: `);
          groups.delete(area);
          if (!groups.has("Other")) groups.set("Other", []);
          groups.get("Other").push(...lines);
        }
      }
      const ordered = [...groups].sort((a, b) => (a[0] === "Other") - (b[0] === "Other") || b[1].length - a[1].length);
      const firstEnv = environments[0];
      const deployed = firstEnv?.at ? `, deployed ${new Date(firstEnv.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : "";
      acceptance = {
        environment: first,
        count: ready.length,
        items: ready.map((item) => item.id),
        text: [`**On ${first} and ready for acceptance** (${plural(ready.length, "item")}${deployed})`, ...ordered.flatMap(([area, lines]) => [`- **${area}**`, ...lines.map((line) => `  - ${line}`)])].join("\n"),
      };
    }
  }

  // Per environment: merged changes it does not have yet, and what the running deploy brings.
  const deployments = environments.map((environment) => {
    const waitingPrs = merged.filter((pr) => pr.deploy?.missing.includes(environment.id)).map((pr) => pr.number);
    const coming = merged.filter((pr) => pr.deploy?.deploying.includes(environment.id)).map((pr) => pr.number);
    return { ...environment, pending: undefined, pendingCount: environment.pending?.length ?? 0, running: environment.running ? { ...environment.running, pending: undefined } : undefined, waiting: waitingPrs, deploying: coming };
  });

  // People: each member's open change requests, reviews asked of them, and work items.
  const roster = new Map();
  for (const member of members) roster.set((member.login ?? member.email).toLowerCase(), { login: member.login, name: member.name ?? nameOf(member.login), email: member.email, changeRequests: [], reviewing: [], workItems: [] });
  for (const member of raw.tracker?.members ?? []) {
    const known = [...roster.values()].find((entry) => entry.email && entry.email.toLowerCase() === member.email);
    if (known) known.trackerId = member.id;
  }
  const person = (login) => (login ? roster.get(login.toLowerCase()) : undefined);
  for (const pr of open) {
    person(pr.author)?.changeRequests.push(pr.number);
    for (const login of pr.requested) person(login)?.reviewing.push(pr.number);
  }
  for (const item of workItems) {
    const entry = person(item.assigneeLogin) ?? [...roster.values()].find((member) => member.email && item.assignee?.id && member.email.toLowerCase() === item.assignee.id);
    if (entry && item.column !== "done") entry.workItems.push(item.id);
  }

  return {
    me,
    main,
    changeRequests: open,
    merged,
    linked: extra,
    workItems,
    iteration: raw.tracker?.iteration,
    nextIteration: raw.tracker?.nextIteration,
    trackerLinks: raw.tracker?.links,
    deployments,
    team: [...roster.values()],
    nudges,
    acceptance,
    lanes,
    file,
  };
}

// ---------- the collector ----------

// extraRefs(key) names the branches and pull request numbers of the lanes the store knows, so their pull requests are read too.
export function createCollector({ log = () => {}, onUpdate = () => {}, extraRefs = () => ({}) } = {}) {
  const repos = new Map();
  let active = false;
  let timer = null;

  try { mkdirSync(cacheDir, { recursive: true, mode: 0o700 }); } catch {}

  function loadCache(key) {
    try {
      const path = join(cacheDir, `${key}.json`);
      if (!existsSync(path) || statSync(path).size > 20 * 1024 * 1024) return null;
      const value = JSON.parse(readFileSync(path, "utf8"));
      return value && typeof value === "object" && value.raw ? value : null;
    } catch {
      return null;
    }
  }

  function saveCache(repo) {
    const path = join(cacheDir, `${repo.key}.json`);
    const temporary = `${path}.${process.pid}.tmp`;
    try {
      const body = { at: iso(), me: repo.me, config: publicConfig(repo.config), sources: sourcesOf(repo), raw: repo.raw };
      writeFileSync(temporary, `${JSON.stringify(body)}\n`, { mode: 0o600 });
      renameSync(temporary, path);
    } catch (error) {
      log(`Could not save the dashboard cache for ${repo.key}: ${error.message}`);
    }
  }

  function publicConfig(config) {
    if (!config) return null;
    const { codeHost, tracker, deploys, team, origin } = config;
    return {
      codeHost: codeHost ? { provider: codeHost.provider, host: codeHost.host, owner: codeHost.owner, name: codeHost.name, org: codeHost.org, project: codeHost.project, main: codeHost.main, requiredApprovals: codeHost.requiredApprovals } : null,
      tracker: tracker ? { provider: tracker.provider, org: tracker.org, project: tracker.project, site: tracker.site, title: tracker.title, team: tracker.team, areaPath: tracker.areaPath } : null,
      trackerOff: Boolean(config.trackerOff),
      deploys: { environments: (deploys?.environments ?? []).map((environment) => ({ name: environment.name, workflows: environment.workflows, job: environment.job, url: environment.url })) },
      team: { name: team?.name, members: (team?.members ?? []).map((member) => ({ name: member.name, login: member.login, email: member.email })) },
      origin,
    };
  }

  // What each role reads with, given the connections in the config. Null means no built-in reader.
  function readerFor(repo, role) {
    const host = repo.config?.codeHost;
    if (role === "lanes") return "foreman";
    if (role === "codeHost" || role === "merged") return host?.provider === "github" ? "github" : null;
    if (role === "deploys") return host?.provider === "github" ? "github" : null;
    if (role === "tracker") {
      const tracker = repo.config?.tracker;
      if (tracker?.provider === "azure-devops") return "azure-devops";
      if (tracker?.provider === "github-issues" && host?.provider === "github") return "github";
      return null;
    }
    return null;
  }

  function sourcesOf(repo) {
    return Object.keys(EVERY).map((role) => {
      const source = repo.sources[role] ?? {};
      const provider = readerFor(repo, role);
      if (role === "tracker" && repo.config?.trackerOff) {
        return { id: role, role, provider: null, state: "off", reason: "Foreman's profile turns the tracker off, so the dashboard shows no work items.", everyMin: EVERY[role] };
      }
      return {
        id: role,
        role,
        provider: provider ?? source.provider ?? null,
        state: provider ? source.state ?? "waiting" : "status-file",
        at: source.at,
        attemptAt: source.attemptAt,
        reason: provider ? source.reason
          : role === "tracker" && !repo.config?.tracker ? "No tracker is connected. Foreman's status file supplies it."
          : `No built-in reader for ${role === "tracker" ? repo.config.tracker.provider : repo.config?.codeHost?.provider ?? "this code host"}. Foreman's status file supplies it.`,
        retryAt: source.retryAt,
        everyMin: EVERY[role],
      };
    });
  }

  function clientsFor(repo) {
    const signature = JSON.stringify(publicConfig(repo.config)) + JSON.stringify(repo.config?.tracker ?? null);
    if (repo.clientSignature === signature) return repo.clients;
    repo.clientSignature = signature;
    const host = repo.config?.codeHost;
    const tracker = repo.config?.tracker;
    repo.clients = {
      github: host?.provider === "github" ? githubClient({ host: host.host, owner: host.owner, name: host.name }) : null,
      ado: tracker?.provider === "azure-devops" ? adoClient(tracker) : null,
    };
    // Inline readers only: Azure Repos and Pipelines for an Azure DevOps remote, and Jira issues by key.
    const quietly = (make) => { try { return make(); } catch { return null; } };
    repo.clients.adoCode = host?.provider === "azure-devops" && host.org && host.project && host.name
      ? quietly(() => adoClient({ org: host.org, project: host.project, repository: host.name, tenant: tracker?.provider === "azure-devops" ? tracker.tenant : undefined }))
      : null;
    repo.clients.jira = tracker?.provider === "jira" && tracker.site ? quietly(() => jiraClient({ site: tracker.site })) : null;
    return repo.clients;
  }

  async function meFor(repo) {
    if (repo.me && Date.now() - (repo.meAt ?? 0) < 60 * MIN) return repo.me;
    const { github } = clientsFor(repo);
    if (!github) return repo.me;
    repo.me = (await github.viewer()).login;
    repo.meAt = Date.now();
    return repo.me;
  }

  async function repoInfo(repo) {
    if (repo.info && Date.now() - repo.info.at < 2 * MIN) return repo.info;
    repo.info = { ...(await clientsFor(repo).github.repoInfo()), at: Date.now() };
    return repo.info;
  }

  const teamLogins = (repo, me) => unique((repo.config?.team?.members ?? []).map((member) => member.login)).filter((login) => login.toLowerCase() !== String(me).toLowerCase());
  const requiredFor = (repo) => repo.config?.codeHost?.requiredApprovals ?? repo.info?.requiredApprovals ?? 1;
  const mainFor = (repo) => repo.config?.codeHost?.main ?? repo.info?.main;

  const readers = {
    async lanes(repo) {
      repo.lanes = readLanes(repo.file);
      return null;
    },
    async codeHost(repo) {
      const me = await meFor(repo);
      await repoInfo(repo);
      const lanes = Object.values(repo.lanes ?? {});
      let extra = {};
      try { extra = extraRefs(repo.key) ?? {}; } catch {}
      const result = await clientsFor(repo).github.openChangeRequests({
        me,
        team: teamLogins(repo, me),
        branches: unique([...lanes.flatMap((lane) => [lane.branch, lane.session?.branch]), ...(extra.branches ?? [])]),
        numbers: unique([...lanes.flatMap((lane) => lane.changeRequests), ...(extra.numbers ?? [])]).map(Number).filter((number) => Number.isInteger(number) && number > 0),
        required: requiredFor(repo),
        main: mainFor(repo),
      });
      return { ...result, main: mainFor(repo), mainHead: repo.info.mainHead };
    },
    async merged(repo) {
      const me = await meFor(repo);
      await repoInfo(repo);
      const changeRequests = await clientsFor(repo).github.mergedChangeRequests({ me, team: teamLogins(repo, me), main: mainFor(repo), days: repo.config?.codeHost?.lookbackDays ?? 21 });
      return { changeRequests };
    },
    async deploys(repo) {
      const info = await repoInfo(repo);
      const main = mainFor(repo);
      const mainHead = main === info.main ? info.mainHead : await clientsFor(repo).github.branchHead(main);
      const environments = await clientsFor(repo).github.environments({ environments: repo.config?.deploys?.environments ?? [], main, mainHead });
      return { environments };
    },
    async tracker(repo) {
      const { github, ado } = clientsFor(repo);
      const me = repo.me ?? (github ? await meFor(repo) : undefined);
      const prs = [...(repo.raw.codeHost?.changeRequests ?? []), ...(repo.raw.merged?.changeRequests ?? [])];
      const laneItems = Object.values(repo.lanes ?? {}).flatMap((lane) => lane.workItems);
      let result;
      if (ado) {
        const extraIds = unique([...prs.flatMap((pr) => workItemRefs(pr.title)), ...laneItems]);
        const [load, members] = await Promise.all([
          ado.load({ extraIds }),
          !repo.raw.tracker?.members || Date.now() - (repo.raw.tracker.membersAt ?? 0) > 60 * MIN
            ? ado.members().catch(() => repo.raw.tracker?.members ?? []) : Promise.resolve(repo.raw.tracker.members),
        ]);
        result = { ...load, meta: undefined, members, membersAt: members === repo.raw.tracker?.members ? repo.raw.tracker.membersAt : Date.now() };
      } else {
        const numbers = unique([...prs.flatMap((pr) => pr.issues ?? []), ...laneItems]).map(Number);
        result = { workItems: (await github.issues({ me, numbers })).map((issue) => issueToWorkItem(issue, me)), members: [] };
      }
      // Change requests that only a work item points at, for items being tested or accepted.
      if (github) {
        const known = new Set(prs.map((pr) => String(pr.number)));
        const wanted = unique(result.workItems
          .filter((item) => item.column === "testing" || item.column === "accepting" || item.column === "doing")
          .flatMap((item) => (item.links ?? []).filter((link) => link.provider === "github").map((link) => String(link.number)))
          .filter((number) => !known.has(number))).slice(0, 40);
        result.linked = wanted.length ? await github.changeRequestsByNumber({ numbers: wanted, me, required: requiredFor(repo), main: mainFor(repo) }).catch(() => repo.raw.tracker?.linked ?? []) : [];
      }
      return result;
    },
  };

  async function runRole(repo, role) {
    if (repo.running.has(role)) return;
    repo.running.add(role);
    const source = (repo.sources[role] ??= {});
    source.attemptAt = iso();
    source.provider = readerFor(repo, role);
    try {
      const value = await readers[role](repo);
      if (value !== null) repo.raw[role] = value;
      source.state = "ok";
      source.at = iso();
      source.reason = undefined;
      source.retryAt = undefined;
      source.strikes = 0;
      repo.next[role] = Date.now() + EVERY[role] * MIN;
    } catch (error) {
      source.strikes = (source.strikes ?? 0) + 1;
      const wait = error instanceof SourceError && error.retryAt > Date.now() ? error.retryAt - Date.now() : backoffMs(source.strikes);
      source.state = error instanceof SourceError ? error.state : "error";
      source.reason = firstLine(error.message);
      source.retryAt = iso(Date.now() + wait);
      repo.next[role] = Date.now() + wait;
      log(`Dashboard ${role} read for ${repo.key} failed (${source.state}): ${source.reason}`);
    } finally {
      repo.running.delete(role);
    }
    rebuild(repo, role !== "lanes");
  }

  function rebuild(repo, persist) {
    try {
      repo.view = derive({ config: repo.config ?? {}, me: repo.me, raw: structuredClone(repo.raw), file: repo.file, lanes: structuredClone(repo.lanes ?? {}) });
    } catch (error) {
      log(`Dashboard could not combine the data for ${repo.key}: ${error.stack ?? error.message}`);
    }
    repo.version += 1;
    if (persist) saveCache(repo);
    onUpdate(repo.key);
  }

  async function configure(repo) {
    try {
      repo.config = await resolveConfig({ status: repo.file, profile: repo.profile });
    } catch (error) {
      log(`Dashboard could not work out the connections for ${repo.key}: ${error.message}`);
      repo.config = null;
    }
    // A tracker turned off in the profile must not keep showing the last tracker's cached read.
    if (repo.config?.trackerOff && repo.raw.tracker) {
      delete repo.raw.tracker;
      delete repo.sources.tracker;
      rebuild(repo, true);
    }
  }

  // An explicit refresh reads once even with no page open, so Foreman can confirm new connections.
  async function tick(force = false) {
    if (!active && !force) return;
    for (const repo of repos.values()) {
      if (repo.configuring) continue;
      if (repo.stale) {
        repo.stale = false;
        repo.configuring = true;
        await configure(repo);
        repo.configuring = false;
      }
      const due = Object.keys(EVERY).filter((role) => readerFor(repo, role) && Date.now() >= (repo.next[role] ?? 0));
      if (due.includes("lanes")) await runRole(repo, "lanes");
      for (const role of due.filter((entry) => entry !== "lanes")) runRole(repo, role).catch((error) => log(`Dashboard ${role} read stopped: ${error.message}`));
    }
  }

  // The latest status file and profile for a repository. A changed profile or remote resets the readers.
  function update(key, file, profile) {
    if (!KEY.test(key)) return;
    let repo = repos.get(key);
    if (!repo) {
      const cached = loadCache(key);
      repo = { key, raw: cached?.raw ?? {}, me: cached?.me, sources: {}, next: {}, running: new Set(), version: 0, stale: true };
      for (const source of cached?.sources ?? []) if (source.at) repo.sources[source.role] = { at: source.at, state: "cached", reason: "Showing the last saved read until the next one finishes." };
      repos.set(key, repo);
    }
    const signature = JSON.stringify([file?.briefing?.cwd, file?.repo?.remote, file?.repo?.defaultBranch, profile ?? null]);
    if (repo.signature !== signature) {
      if (repo.signature !== undefined) repo.next = {};
      repo.signature = signature;
      repo.stale = true;
    }
    repo.file = file;
    repo.profile = profile;
    if (!repo.view) rebuild(repo, false);
    else repo.next.lanes = 0;
  }

  function forget(key) {
    repos.delete(key);
  }

  // The page's view of one repository: built-in reads where a reader covers the role, else Foreman's sections.
  function get(key) {
    const repo = repos.get(key);
    if (!repo) return null;
    const view = repo.view ?? {};
    const file = repo.file ?? {};
    const sources = sourcesOf(repo);
    const covered = (role) => Boolean(readerFor(repo, role));
    const trackerOff = Boolean(repo.config?.trackerOff);
    // Verification results are Foreman's judgment, so they stay in the status file and join the tracker's items here.
    const verified = new Map((Array.isArray(file.workItems) ? file.workItems : []).filter((item) => item && item.verify && typeof item.verify === "object").map((item) => [String(item.id), item.verify]));
    const withVerify = (items) => items.map((item) => (verified.has(String(item.id)) ? { ...item, verify: verified.get(String(item.id)) } : item));
    return {
      version: repo.version,
      config: publicConfig(repo.config),
      me: view.me,
      main: view.main,
      sources,
      changeRequests: covered("codeHost") ? view.changeRequests ?? [] : Array.isArray(file.changeRequests) ? file.changeRequests : [],
      merged: covered("merged") ? view.merged ?? [] : [],
      linked: view.linked ?? [],
      workItems: trackerOff ? [] : covered("tracker") ? withVerify(view.workItems ?? []) : Array.isArray(file.workItems) ? file.workItems : [],
      iteration: trackerOff ? undefined : covered("tracker") ? view.iteration : file.iteration,
      nextIteration: trackerOff ? undefined : view.nextIteration,
      trackerLinks: trackerOff ? undefined : view.trackerLinks,
      deployments: covered("deploys") ? view.deployments ?? [] : Array.isArray(file.deployments) ? file.deployments : [],
      team: view.team?.length ? view.team : Array.isArray(file.team) ? file.team : [],
      nudges: view.nudges ?? { all: "", askable: [], notReady: [], chase: [], myTurn: [] },
      acceptance: view.acceptance ?? { text: "", count: 0 },
      lanes: view.lanes ?? {},
    };
  }

  // A manual refresh: every covered role reads now, at most once every 20 seconds per repository.
  function refresh(key) {
    const repo = repos.get(key);
    if (!repo) return { ok: false, reason: "No such repository." };
    const wait = (repo.refreshedAt ?? 0) + REFRESH_GAP - Date.now();
    if (wait > 0) return { ok: false, retryAt: iso(Date.now() + wait), reason: "Refreshed a moment ago." };
    repo.refreshedAt = Date.now();
    repo.stale = true;
    for (const role of Object.keys(EVERY)) if (!repo.running.has(role)) repo.next[role] = 0;
    setImmediate(() => tick(true).catch((error) => log(`Dashboard refresh failed: ${error.message}`)));
    return { ok: true };
  }

  // Session activity is read every second, so a lane's intent, tool and last message reach the page within 2 seconds.
  // The event log tails are cached by size and time, so an unchanged session costs one stat.
  function pulse() {
    for (const repo of repos.values()) {
      if (!repo.file || repo.running.has("lanes")) continue;
      let lanes;
      try { lanes = readLanes(repo.file); } catch { continue; }
      const signature = JSON.stringify(Object.entries(lanes).map(([id, lane]) => [id, lane.session, lane.activity && { ...lane.activity, read: undefined }]));
      if (signature === repo.pulseSignature) continue;
      const first = repo.pulseSignature === undefined;
      repo.pulseSignature = signature;
      if (first && repo.lanes) continue;
      repo.lanes = lanes;
      rebuild(repo, false);
    }
  }

  // Reads happen only while a page is open.
  let pulseTimer = null;
  function setActive(value) {
    if (value === active) return;
    active = value;
    if (active) {
      timer = setInterval(() => tick().catch((error) => log(`Dashboard collection failed: ${error.message}`)), 5000);
      pulseTimer = setInterval(pulse, 1000);
      tick().catch((error) => log(`Dashboard collection failed: ${error.message}`));
    } else if (timer) {
      clearInterval(timer);
      clearInterval(pulseTimer);
      timer = null;
      pulseTimer = null;
    }
  }

  // One record read live for the page's inline viewer. Kinds map to the repository's own readers only.
  const DETAIL_TTL = 20_000;
  async function detail(key, kind, id, path = "", fresh = false) {
    const repo = repos.get(key);
    if (!repo) return { status: 404, body: { error: "No such repository." } };
    // Connections are otherwise worked out only while a page is open, so a viewer read can come first.
    if ((repo.stale || !repo.config) && !repo.configuring) {
      repo.stale = false;
      repo.configuring = true;
      try { await configure(repo); } finally { repo.configuring = false; }
    }
    if (!repo.config) return { status: 503, body: { error: "The dashboard could not work out this repository's connections." } };
    const { github, ado, adoCode, jira } = clientsFor(repo);
    const number = Number(id);
    const whole = /^\d{1,12}$/.test(String(id));
    // A code host is GitHub or Azure Repos; both readers return the same shapes.
    const code = github ?? adoCode;
    const readers = {
      file: code && path && (() => code.fileAt(id, path)),
      pr: code && whole && (() => code.pullDetail(number)),
      issue: github && whole && (() => github.issueDetail(number)),
      run: code && whole && (() => code.runDetail(number)),
      job: github ? whole && (() => github.jobLog(number)) : adoCode && /^\d{1,12}-\d{1,12}$/.test(String(id)) && (() => adoCode.jobLog(id)),
      work: ado && whole ? () => ado.item(number) : github && whole && (() => github.issueDetail(number)),
      jira: jira && (() => jira.issue(id)),
    };
    const read = readers[kind];
    if (!read) return { status: 404, body: { error: `No reader for a ${kind} in this repository. Open it at its source.` } };
    repo.details ??= new Map();
    const cacheKey = `${kind}:${id}:${path}`;
    const cached = repo.details.get(cacheKey);
    if (!fresh && cached && Date.now() - cached.at < DETAIL_TTL) return { status: 200, body: cached.body };
    try {
      const body = { ...(await read()), read: iso() };
      repo.details.set(cacheKey, { at: Date.now(), body });
      if (repo.details.size > 60) repo.details.delete(repo.details.keys().next().value);
      return { status: 200, body };
    } catch (error) {
      return { status: error?.status === 404 ? 404 : 502, body: { error: firstLine(error?.message) || "The source did not answer." } };
    }
  }

  return { update, forget, get, refresh, setActive, sessionFacts, transcript, detail };
}
