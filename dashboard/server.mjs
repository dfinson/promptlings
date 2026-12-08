#!/usr/bin/env node
// Foreman dashboard server: shows ~/.cohortex/foreman/status/*.json on one local page, joined with
// what its collector (collector.mjs) reads from the code host, tracker and deploys the profile names, and
// with what lanes report through the lane tools (lane-tools.mjs) into the event and decision store (store.mjs).
// Node built-ins only. Listens on 127.0.0.1. The collector reads only while a page is open: it runs the gh,
// az and git CLIs for credentials and remotes, calls those platforms' read APIs, and reads lane sessions
// under ~/.copilot/session-state and ~/.claude/projects. It never writes to any platform. Its writes are
// dashboard.json, the viewer heartbeat that tells Foreman a page is open, the read cache under
// ~/.cohortex/foreman/cache, which holds no credentials, and foreman.db, the store of lane events and decisions.

import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync, mkdirSync, chmodSync, readdirSync, statSync, writeFileSync, renameSync, unlinkSync, appendFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createCollector } from "./collector.mjs";
import { foremanBase } from "./paths.mjs";
import { openStore, classify, itemMove, laneStage, laneCounts, reviewRequest, dailyUpdate, mergedPr, verifiedPr, prOf, loopbackAddress, DEFAULT_UPDATE, WAIT_LIMIT_MS, NOT_REPORTING_AFTER, RECOVERY_LIMIT } from "./store.mjs";
import { createSpend } from "./cost.mjs";

const SERVICE = "cohortex-foreman-dashboard";
const SCHEMA = 2;
const SCHEMAS = new Set([1, 2]);
const MAX_FILE = 1024 * 1024;
const KEY = /^(?!\.{1,2}$)[a-z0-9.-]{1,200}$/;
const LANE_ID = /^[A-Za-z0-9._:-]{1,120}$/;

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "public");
const base = foremanBase();
const statusDir = join(base, "status");
const cacheDir = join(base, "cache");
const profileDir = join(base, "profiles");
const infoFile = join(base, "dashboard.json");
const logFile = join(base, "dashboard.log");

function readVersion() {
  for (const candidate of [join(here, "version.json"), join(here, "..", "package.json")]) {
    try {
      const version = JSON.parse(readFileSync(candidate, "utf8")).version;
      if (typeof version === "string" && version) return version;
    } catch {}
  }
  return "0.0.0";
}

function parsePort(argv) {
  const index = argv.indexOf("--port");
  if (index === -1) return 4747;
  const value = Number(argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    console.error("--port needs a whole number from 1 to 65535.");
    process.exit(2);
  }
  return value;
}

const version = readVersion();
const port = parsePort(process.argv.slice(2));
const startedAt = new Date().toISOString();
const url = `http://127.0.0.1:${port}`;
const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

// Status files, the store and dashboard.json stay readable only by this OS user where the platform supports modes.
mkdirSync(base, { recursive: true, mode: 0o700 });
try { chmodSync(base, 0o700); } catch {}
mkdirSync(statusDir, { recursive: true });

// The page key keeps the API, and with it every decision, readable only by this OS user. It is new on
// every start and written only to dashboard.json, so a key read by a page that squatted the port while the
// dashboard was down is useless once this server listens. `/health` returns `instance` only to a request
// carrying the current key, so a listener that copied it earlier cannot pass Foreman's ownership check.
// The lane key lets the lane tools report and wait; it cannot read the page's API or record a decision.
const pageKey = Buffer.from(randomBytes(32).toString("hex"));
const laneKey = Buffer.from(randomBytes(32).toString("hex"));
const instance = randomBytes(16).toString("hex");
const page = `${url}/#key=${pageKey}`;

function same(given, expected) {
  const value = Buffer.from(String(given || ""));
  return value.length === expected.length && timingSafeEqual(value, expected);
}
const authorized = (request, target) => same(request.headers["x-foreman-key"] || target.searchParams.get("key"), pageKey);
const laneAuthorized = (request) => same(request.headers["x-foreman-lane-key"], laneKey);

function log(message) {
  const line = `${new Date().toISOString()} ${message}\n`;
  try { appendFileSync(logFile, line); } catch {}
  if (process.stdout.isTTY) process.stdout.write(line);
}

// Status files, keyed by repository key.
const repos = new Map();
const clients = new Set();
// Open wait calls from lanes and from Foreman; each is woken by every store change.
const waiters = new Set();
// Listeners outside the server, such as the phone lane, receive every store change as it happens.
const changeListeners = new Set();

let wakePending = false;
// Waiters look again once the current transaction or collector burst has finished.
function wakeWaiters() {
  if (wakePending) return;
  wakePending = true;
  setImmediate(() => { wakePending = false; for (const waiter of [...waiters]) waiter(); });
}
// Every change the store records goes to open pages with its feed id, so a page that reconnects asks for what it missed.
const store = openStore(join(base, "foreman.db"), {
  onChange: (change) => {
    const data = JSON.stringify({ lane: change.lane ?? null, body: change.body ?? {} });
    for (const response of clients) response.write(`id: ${change.id}\nevent: ${change.type}\ndata: ${data}\n\n`);
    for (const listener of changeListeners) { try { listener(change); } catch {} }
    wakeWaiters();
  },
});
// The phone lane's listener, when it is installed and started; see startPhone below.
let phone = null;

// Collector updates arrive in bursts as each source finishes, so the page hears about them once per burst.
let pendingBroadcast = null;
const collector = createCollector({
  log,
  onUpdate: () => {
    // A held lane returns when its pull request changes, so waiters look at each collector update too.
    wakeWaiters();
    if (pendingBroadcast) return;
    pendingBroadcast = setTimeout(() => { pendingBroadcast = null; broadcast("state"); }, 250);
  },
  // Lanes not yet merged name their branch and pull request, so the code host reader looks those up even when Foreman's status file does not list them.
  extraRefs: (key) => {
    const lanes = store.lanes().filter((lane) => lane.repo === key && !lane.data?.merged);
    return {
      branches: lanes.map((lane) => lane.data?.branch).filter((branch) => typeof branch === "string" && branch),
      numbers: lanes.map((lane) => prOf(lane.data?.pr)?.number).filter(Boolean),
    };
  },
});
// Spend reads CodeBurn only when asked and keeps no cost store of its own. A delivery counts once the lane's change
// merged and is verified, so each lane carries those flags and the merge time from its record.
const spend = createSpend({
  spendContext: () => {
    const context = store.spendContext();
    const records = new Map(store.lanes().map((lane) => [lane.id, lane.data ?? {}]));
    return {
      ...context,
      lanes: context.lanes.map((lane) => {
        const data = records.get(lane.id) ?? {};
        return { ...lane, merged: Boolean(data.merged), verified: Boolean(data.verified), mergedAt: data.mergedPr?.mergedAt ?? null };
      }),
    };
  },
  log,
});

function readStatus(name) {
  const key = name.slice(0, -5);
  const path = join(statusDir, name);
  let stat;
  try { stat = statSync(path); } catch { return null; }
  if (!stat.isFile()) return null;
  const profile = readProfile(key);
  const signature = `${stat.mtimeMs}:${stat.size}:${profile.signature}`;
  const previous = repos.get(key);
  if (previous && previous.signature === signature) return previous;
  const entry = { key, signature };
  if (profile.value) entry.profile = profile.value;
  if (stat.size > MAX_FILE) {
    entry.status = "error";
    entry.error = `The file is larger than 1 MB (${stat.size.toLocaleString("en-US")} bytes).`;
    return entry;
  }
  try {
    const file = JSON.parse(readFileSync(path, "utf8"));
    if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error("The file is not a JSON object.");
    if (Number.isInteger(file.schema) && file.schema > SCHEMA) {
      entry.status = "newer";
      entry.schema = file.schema;
    } else if (!SCHEMAS.has(file.schema)) {
      throw new Error(`The file has no supported schema (found ${JSON.stringify(file.schema ?? null)}).`);
    } else {
      entry.status = "ok";
      entry.file = file;
    }
  } catch (error) {
    entry.status = "error";
    entry.error = error.message;
  }
  return entry;
}

// The connection profile Foreman wrote for this repository. An unreadable profile is treated as absent.
function readProfile(key) {
  const path = join(profileDir, `${key}.json`);
  let stat;
  try { stat = statSync(path); } catch { return { signature: "-" }; }
  if (!stat.isFile() || stat.size > MAX_FILE) return { signature: "-" };
  const signature = `${stat.mtimeMs}:${stat.size}`;
  try {
    const value = JSON.parse(readFileSync(path, "utf8"));
    return { signature, value: value && typeof value === "object" && !Array.isArray(value) ? value : undefined };
  } catch {
    return { signature };
  }
}

function scan() {
  let changed = false;
  let names = [];
  try { names = readdirSync(statusDir).filter((name) => name.endsWith(".json") && KEY.test(name.slice(0, -5))); } catch {}
  const seen = new Set();
  for (const name of names) {
    const entry = readStatus(name);
    if (!entry) continue;
    seen.add(entry.key);
    if (repos.get(entry.key) !== entry) {
      repos.set(entry.key, entry);
      if (entry.status === "ok") collector.update(entry.key, entry.file, entry.profile);
      changed = true;
    }
  }
  for (const key of [...repos.keys()]) {
    if (!seen.has(key)) {
      repos.delete(key);
      collector.forget(key);
      changed = true;
    }
  }
  if (changed) broadcast("state");
  watchLanes();
}

// ---------- lanes ----------

// The lane tools beat every 30 seconds; a lane whose tools fall silent for 90 seconds counts as stopped.
const BEAT_LOST_MS = 90 * 1000;
const beats = new Map();
// Foreman's last check-in is kept with the dashboard's state, so a restarted dashboard still knows it.
let foremanSeenAt = Number(Date.parse(store.meta("foreman-seen-at") ?? "")) || 0;
let foremanSavedAt = 0;
function foremanSeen(now = Date.now()) {
  foremanSeenAt = now;
  // Writes at most every five seconds; a burst of calls needs only one.
  if (now - foremanSavedAt < 5000) return;
  foremanSavedAt = now;
  try { store.meta("foreman-seen-at", new Date(now).toISOString()); } catch {}
}
let foremanWaits = 0;
let lastObserved = 0;

function watchLanes() {
  const now = Date.now();
  const lanes = store.lanes();
  for (const lane of lanes) {
    if (lane.endedAt || !lane.connected) continue;
    const beat = beats.get(lane.id) ?? Date.parse(startedAt);
    if (now - beat > BEAT_LOST_MS && !lane.waiting) store.connection(lane.id, false, "terminal closed");
  }
  // The code host showing a lane's own pull request open marks it verified; its merge marks it merged and verified.
  // Only the merge makes the lanes that wait on it startable.
  for (const lane of lanes) {
    if (!lane.repo || (lane.data?.merged && lane.data?.verified)) continue;
    const view = collector.get(lane.repo);
    if (!view) continue;
    const prs = [...(view.merged ?? []), ...(view.linked ?? []), ...(view.changeRequests ?? [])];
    const merged = mergedPr(lane.data, prs, lane.startedAt);
    if (merged) store.markMerged(lane.id, merged);
    else if (!lane.data?.verified) {
      const shown = verifiedPr(lane.data, prs, lane.startedAt);
      if (shown) store.markVerified(lane.id, shown);
    }
  }
  syncActive();
  if (now - lastObserved >= 1000) {
    lastObserved = now;
    for (const lane of store.lanes()) {
      if (lane.endedAt || !lane.sessionId) continue;
      const facts = collector.sessionFacts(lane);
      if (!facts) continue;
      if (facts.gone) store.vanish(lane.id, "session history gone");
      else store.observe(lane.id, facts);
    }
  }
  // Attention that changes only with time (Not reporting, Stalled) still reaches open pages, and so does Foreman going on or off line.
  const current = store.lanes();
  const byId = new Map(current.map((lane) => [lane.id, lane]));
  const signature = JSON.stringify([foremanOnline(now), current.map((lane) => {
    const facts = laneFacts(lane, byId);
    return [lane.id, classify(facts, now).word, laneStage(facts), facts.phase, facts.doing, lane.data?.permission ?? null];
  })]);
  if (signature !== watchLanes.signature) {
    if (watchLanes.signature !== undefined) broadcast("state");
    watchLanes.signature = signature;
  }
}

// The lane's own pull request as the collector last read it, open or merged, matched as the store matches it.
function lanePr(record) {
  const view = record?.repo ? collector.get(record.repo) : null;
  if (!view) return null;
  return verifiedPr(record.data, [...(view.merged ?? []), ...(view.linked ?? []), ...(view.changeRequests ?? [])], record.startedAt);
}

// What a held lane returns on: its checks, conflicts, review threads, falling behind the base (when the provider reports it), a new head or a merge.
const prSignature = (pr) => pr ? JSON.stringify([pr.state, pr.checks?.state ?? null, pr.conflicts ?? null, pr.threads?.unresolved ?? null, pr.threads?.waitingOnAuthor ?? null, pr.mergeState ?? null, pr.sha ?? null]) : null;
const prChange = (pr) => ({ state: pr.state, checks: pr.checks ?? null, conflicts: pr.conflicts ?? null, threads: pr.threads ?? null, mergeState: pr.mergeState ?? null, sha: pr.sha ?? null, url: pr.url ?? null });

// The collector reads while a page is open, Foreman is waiting or a lane is still running, so merges and checks keep arriving.
function syncActive() {
  collector.setActive(clients.size > 0 || foremanWaits > 0 || store.lanes().some((lane) => !lane.endedAt || (lane.data?.pr && !lane.data?.merged)));
}

const idOf = (value) => String(value && typeof value === "object" ? value.id ?? "" : value ?? "");

// What a lane's rules need, with its dependencies resolved against the lanes they name.
function laneFacts(lane, byId) {
  const data = lane.data ?? {};
  const dependsOn = (lane.dependsOn ?? []).map((dep) => {
    const id = idOf(dep);
    const other = byId.get(id);
    return { id, title: other?.title ?? dep?.title ?? id, merged: Boolean(dep?.merged || other?.data?.merged) };
  });
  return { ...lane, dependsOn, merged: Boolean(data.merged), verified: Boolean(data.verified), testing: Boolean(data.testing), doing: data.doing ?? null, queued: Boolean(data.queued) };
}

// Subagents the session history showed starting, and those the lane reported, once each in time order.
function activityOf(lane, events) {
  const seen = (lane.data?.subagents ?? []).map((entry) => ({ at: entry.at, who: entry.who ?? null, what: entry.what ?? null }));
  const reported = events.filter((event) => event.kind === "subagent").map((event) => ({ at: event.at, who: event.report.who ?? event.report.agent ?? null, what: event.report.what ?? event.report.doing ?? null }));
  const same = (a, b) => a.who === b.who && a.what === b.what;
  return [...seen, ...reported.filter((entry) => !seen.some((other) => same(other, entry)))].sort((a, b) => String(a.at).localeCompare(String(b.at)));
}

function lanesView(now = Date.now()) {
  const raw = store.lanes();
  const byId = new Map(raw.map((lane) => [lane.id, lane]));
  const moves = store.moves();
  return raw.map((lane) => {
    const facts = laneFacts(lane, byId);
    const events = store.events(lane.id, 200);
    return {
      ...facts,
      attention: classify(facts, now),
      stage: laneStage(facts),
      phases: store.phases(lane.id),
      decisions: store.decisions(lane.id).map((decision) => ({ ...decision, delivery: store.delivery(decision, lane) })),
      blocks: raw.filter((other) => (other.dependsOn ?? []).some((dep) => idOf(dep) === lane.id)).map((other) => ({ id: other.id, title: other.title })),
      moves: moves.filter((move) => move.lane === lane.id),
      activity: activityOf(lane, events),
      recentEvents: events.slice(-30),
      reviewRequest: !facts.merged && (facts.phase === "PR open" || ((facts.phase === "Done" || facts.completedAt) && prOf(facts.data?.pr))) ? reviewRequestFor(facts) : null,
    };
  });
}

// A lane with an open pull request offers a review request to the colleague the lane named, or else a team member who has not reviewed it yet.
function reviewRequestFor(lane) {
  const data = lane.data ?? {};
  const pr = { ...(prOf(data.pr) ?? prOf(data.prUrl) ?? {}) };
  let colleague = typeof data.reviewer === "string" ? data.reviewer : null;
  if (lane.repo) {
    const view = collector.get(lane.repo) ?? {};
    const branch = typeof data.branch === "string" ? data.branch : null;
    const record = (view.changeRequests ?? []).find((cr) => (pr.number ? String(cr.number) === String(pr.number) : branch && cr.head === branch));
    if (!pr.url && record?.url) pr.url = record.url;
    if (!pr.number && record?.number) pr.number = record.number;
    if (!colleague) {
      const me = String(view.me ?? "").toLowerCase();
      const done = new Set([...(record?.approvers ?? []), ...(record?.changers ?? [])].map((login) => String(login).toLowerCase()));
      const member = (view.config?.team?.members ?? []).find((m) => m?.login && String(m.login).toLowerCase() !== me && !done.has(String(m.login).toLowerCase()));
      colleague = member ? member.name || member.login : null;
    }
  }
  const text = reviewRequest({ colleague, title: pr.number ? `PR #${pr.number}, ${lane.title}` : lane.title, url: pr.url, summary: typeof data.summary === "string" ? data.summary : null });
  return text ? { colleague, text } : null;
}

// The daily update names a waiting lane by the Inbox group that holds it, so both read the same.
const INBOX_WORDS = { authorization: "Needs your authorization", judgment: "Needs your judgment", outside: "Needs action outside the session" };

// The daily update: your saved template filled from what lanes reported and what the tracker plans.
function updateOf(lanes, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const today = (at) => typeof at === "string" && at.slice(0, 10) === day;
  const done = lanes.filter((lane) => today(lane.completedAt)).map((lane) => lane.title);
  const planned = lanes.filter((lane) => !lane.completedAt && !lane.endedAt && !lane.attention.inbox).map((lane) => `${lane.title} (${lane.phase ?? "starting"})`);
  let name = "";
  for (const entry of repos.values()) {
    const view = entry.status === "ok" ? collector.get(entry.key) : null;
    if (!view) continue;
    name ||= String(view.me ?? "");
    for (const item of view.workItems ?? []) if (item.mine === true && item.inSprint !== false && item.column === "todo") planned.push(`${item.id} ${item.title ?? ""}`.trim());
  }
  const waiting = lanes.filter((lane) => lane.attention.inbox || lane.attention.category === "dependency").map((lane) => `${lane.title}: ${INBOX_WORDS[lane.attention.category] ?? lane.attention.word}`);
  const values = { done, planned, waiting, name: store.meta("update-name") ?? name, date: day };
  const saved = store.meta("update-template");
  const template = typeof saved === "string" && saved.trim() ? saved : DEFAULT_UPDATE;
  return { template, defaultTemplate: DEFAULT_UPDATE, saved: template !== DEFAULT_UPDATE, values, text: dailyUpdate(template, values) };
}

// The three needs, plus stalled lanes: a stalled lane has stopped working and only you can restart it.
function inboxOf(lanes) {
  return lanes.filter((lane) => lane.attention.inbox || (lane.attention.stalled && !lane.endedAt)).map((lane) => ({
    lane: lane.id, title: lane.title, repo: lane.repo, harness: lane.harness, sessionId: lane.sessionId, tab: lane.tab, worktree: lane.worktree,
    category: lane.attention.inbox ? lane.attention.category : "stalled", word: lane.attention.word, at: lane.openRequest?.at ?? lane.attention.quietSince ?? lane.lastEventAt ?? lane.startedAt,
    stalled: Boolean(lane.attention.stalled),
    request: lane.openRequest, recovery: lane.attention.recovery ?? null, escalated: Boolean(lane.attention.escalated),
    notReporting: Boolean(lane.attention.notReporting), cause: lane.attention.cause ?? null, where: lane.attention.where ?? null,
    stoppedWithoutReason: Boolean(lane.attention.stoppedWithoutReason), lastMessage: lane.attention.lastMessage ?? null,
    attempt: lane.attempt, dependsOn: lane.dependsOn, deferredUntil: store.deferredUntil(lane.id),
    decisions: lane.decisions.filter((decision) => !["confirmed"].includes(decision.state)),
  }));
}

// Tracker moves Foreman still has to make: forward only, never to Done, as far as the least advanced open lane.
function pendingMoves(lanes) {
  const out = [];
  for (const entry of repos.values()) {
    const mapping = entry.profile?.tracker?.stages;
    if (entry.status !== "ok" || !mapping) continue;
    for (const item of collector.get(entry.key)?.workItems ?? []) {
      const linked = lanes.filter((lane) => lane.repo === entry.key && (lane.workItems ?? []).map(idOf).includes(String(item.id)));
      const move = itemMove({ state: item.state, lanes: linked, mapping });
      if (move) out.push({ repo: entry.key, item: String(item.id), title: item.title ?? null, from: item.state ?? null, to: move.to, stage: move.stage, lanes: linked.map((lane) => lane.id) });
    }
  }
  return out;
}

const foremanOnline = (now = Date.now()) => foremanWaits > 0 || now - foremanSeenAt < NOT_REPORTING_AFTER;

function footerOf(lanes) {
  const hosts = {};
  for (const lane of lanes) if (lane.connected && !lane.endedAt) hosts[lane.harness ?? "unknown"] = (hosts[lane.harness ?? "unknown"] ?? 0) + 1;
  return {
    hosts,
    counts: laneCounts(lanes),
    foreman: { online: foremanOnline(), lastChecked: foremanSeenAt ? new Date(foremanSeenAt).toISOString() : null, ...(store.meta("foreman") ?? {}) },
    // Filled by the spend and phone lanes; absent until then.
    cost: null,
    phone: phoneFooter(),
  };
}

// What Foreman has to act on. Its wait returns as soon as this changes, so it makes no model call to learn lane state.
function agendaOf(lanes = lanesView()) {
  const requests = store.meta("requests") ?? [];
  const startable = lanes.filter((lane) => lane.queued && !lane.connected && !lane.turnSeen && !lane.endedAt && lane.dependsOn.every((dep) => dep.merged)).map((lane) => ({ lane: lane.id, title: lane.title }));
  // A lane is resumed when its session stopped, or brought forward when it ended its own turn without calling wait while its terminal stayed open.
  const resume = lanes.filter((lane) => lane.decisions.some((decision) => decision.delivery.word === "Not delivered yet") && (!lane.connected || lane.decisions.some((decision) => decision.delivery.running)))
    .map((lane) => ({ lane: lane.id, title: lane.title, harness: lane.harness, sessionId: lane.sessionId, worktree: lane.worktree, reason: lane.stopReason, running: lane.connected }));
  const attention = lanes.filter((lane) => lane.attention.inbox || lane.attention.category === "recovering").map((lane) => ({ lane: lane.id, title: lane.title, word: lane.attention.word }));
  // Messages for Foreman, and lane messages Foreman relays because the lane is not waiting to collect them itself.
  const waitingLanes = new Set(lanes.filter((lane) => lane.waiting).map((lane) => lane.id));
  const chat = pendingChat().filter((item) => !item.lane || !waitingLanes.has(item.lane))
    .map(({ id, at, text, lane, repo }) => {
      const view = lane ? lanes.find((entry) => entry.id === lane) : null;
      return { id, at, text, ...(lane ? { lane, title: view?.title ?? null, sessionId: view?.sessionId ?? null, harness: view?.harness ?? null } : {}), ...(repo ? { repo } : {}) };
    });
  const agenda = { chat, requests, moves: pendingMoves(lanes), startable, resume, attention };
  const signature = JSON.stringify([chat.map((item) => item.id), requests.map((request) => request.id), agenda.moves.map((move) => `${move.item}>${move.to}`), startable, resume.map((entry) => entry.lane), attention]);
  return { ...agenda, signature };
}

// The phone listener's footer slot: { on, until, url, paired, signInNeeded }, or null while there is no listener.
function phoneFooter() {
  try { return phone?.footer ? phone.footer() ?? null : phone?.status ? phone.status() ?? null : null; } catch { return null; }
}

function broadcast(event) {
  for (const response of clients) response.write(`event: ${event}\ndata: {}\n\n`);
}

// The summary leaves out what only the lane detail shows.
function summarizeLane(lane) {
  if (!lane || typeof lane !== "object") return lane;
  const copy = { ...lane };
  if (lane.checkpoint && typeof lane.checkpoint === "object") {
    const { sections, ...rest } = lane.checkpoint;
    copy.checkpoint = rest;
    if (sections && typeof sections === "object" && typeof sections.next === "string") copy.checkpoint.next = sections.next;
  }
  if (lane.git && typeof lane.git === "object") {
    const { commits, paths, ...rest } = lane.git;
    copy.git = rest;
  }
  if (Array.isArray(lane.prs)) {
    copy.prs = lane.prs.map((pr) => {
      if (!pr || typeof pr !== "object") return pr;
      const { reviews, ...rest } = pr;
      if (pr.checks && typeof pr.checks === "object") {
        const { failing, passing, running, ...counts } = pr.checks;
        rest.checks = counts;
      }
      return rest;
    });
  }
  return copy;
}

function summary() {
  return {
    server: { version, startedAt, url, statusDir },
    repos: [...repos.values()].map((entry) => {
      const out = { key: entry.key, status: entry.status };
      if (entry.error) out.error = entry.error;
      if (entry.schema) out.schema = entry.schema;
      if (entry.profile) out.profile = entry.profile;
      if (entry.file) out.file = { ...entry.file, lanes: Array.isArray(entry.file.lanes) ? entry.file.lanes.map(summarizeLane) : [] };
      if (entry.status === "ok") {
        const view = collector.get(entry.key);
        if (view) out.view = view;
      }
      return out;
    }),
  };
}

function laneDetail(key, id) {
  const entry = repos.get(key);
  if (!entry || entry.status !== "ok" || !Array.isArray(entry.file.lanes)) return null;
  const lane = entry.file.lanes.find((item) => item && item.id === id);
  if (!lane) return null;
  const events = Array.isArray(entry.file.events) ? entry.file.events.filter((event) => event && event.lane === id) : [];
  const session = collector.get(key)?.lanes?.[id];
  return { repo: key, lane, events, ...(session ? { session } : {}) };
}

// ---------- requests to Foreman ----------

// The page's buttons queue requests here, and Foreman's wait on the lane tools returns them. Nothing is sent into a session.
const MAX_BODY = 64 * 1024;
// A lane's decision request carries its question, reasoning, alternatives and links.
const MAX_LANE_BODY = 64 * 1024;
const MAX_TARGETS = 5;
const REPEAT_MS = 15000;
const REFRESH_MS = 20000;
const MAX_QUEUE = 50;
const REMOVABLE = new Set(["superseded head", "PR merged, removable", "PR closed, removable"]);
const CACHE_FRESH_MS = 30 * 60 * 1000;
// The dashboard collector names roles differently from the status file.
const CACHE_ROLE = { "code-host": "codeHost", "tracker": "tracker" };

const isOpen = (record) => record.state === "open";
const findIn = (list, id) => (Array.isArray(list) ? list : []).find((record) => record && String(record.id) === id);
const changeRequest = (data, id) => findIn(data.changeRequests, id);
const workItem = (data, id) => findIn(data.workItems, id);

// Each write request names the source role it acts through, how it finds its records and which records qualify.
const REQUESTS = {
  "refresh": { label: "Refresh all", display: () => "Dashboard: refresh all" },
  "refresh-lane": { label: "Refresh this lane", lane: true, display: (r) => `Dashboard: refresh lane ${r.lane}` },
  "recover-lane": { label: "Recover this lane", lane: true, display: (r) => `Dashboard: recover lane ${r.lane}` },
  "launch-lane": { label: "Launch this lane", lane: true, display: (r) => `Dashboard: launch lane ${r.lane}` },
  "resume-lane": { label: "Resume this lane", lane: true, display: (r) => `Dashboard: resume lane ${r.lane}` },
  "review-new-head": { label: "Review the new head", lane: true, display: (r) => `Dashboard: review the new head of ${r.lane}` },
  "recheck-environment": { label: "Recheck environment", display: () => "Dashboard: recheck the environment" },
  "remove-worktree": { label: "Remove worktree", path: true, display: (r) => `Dashboard: remove worktree ${r.path}` },
  "ask": { label: "Ask Foreman", display: (r) => `Dashboard: ${r.text}` },
  "review": {
    label: "Review", targets: true, role: "code-host", find: changeRequest,
    eligible: (record) => isOpen(record) && !record.mine || "it is not an open change request by someone else",
    display: (r) => `Dashboard: review ${r.targets.join(", ")}`,
  },
  "fix": {
    label: "Fix", targets: true, role: "code-host", find: changeRequest,
    eligible: (record) => isOpen(record) && record.mine === true || "it is not one of your open change requests",
    display: (r) => `Dashboard: fix ${r.targets.join(", ")}`,
  },
  "merge-when-ready": {
    label: "Merge when ready", targets: true, role: "code-host", find: changeRequest,
    eligible: (record) => isOpen(record) && record.mine === true && !record.draft && !record.autoMerge
      || "it is not one of your open, non-draft change requests without automatic merge",
    display: (r) => `Dashboard: merge when ready ${r.targets.join(", ")}`,
  },
  "verify": {
    label: "Verify", targets: true, role: "tracker", find: workItem,
    eligible: (record) => record.column === "testing" && record.verify && typeof record.verify === "object" && record.verify.passed !== true && !record.verify.off
      || "it is not a work item in Testing that is ready to verify",
    display: (r) => `Dashboard: verify ${r.targets.join(", ")}`,
  },
  "move-to-accepting": {
    label: "Move to Accepting", target: true, role: "tracker", find: workItem,
    eligible: (record) => record.column === "testing" && record.verify && record.verify.passed === true
      || "it is not a work item in Testing whose verification passed",
    display: (r) => `Dashboard: move ${r.target} to Accepting`,
  },
  "daily-update": { label: "Write my update", display: () => "Dashboard: write my daily update" },
  "connect": { label: "Set up connections", display: () => "Dashboard: set up connections" },
};

const recentRequests = new Map();
const refreshedRepos = new Map();

function readBody(request, limit = MAX_BODY) {
  return new Promise((done, fail) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(new Error(`The request is larger than ${limit / 1024} KB.`));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
    request.on("error", fail);
  });
}

async function readJson(request, limit) {
  try {
    const body = JSON.parse((await readBody(request, limit)) || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "The request body must be a JSON object." };
    return { body };
  } catch (error) {
    return { error: error.message.includes(" KB.") ? error.message : "The request body is not valid JSON." };
  }
}

function validateRequest(body) {
  const spec = REQUESTS[body.request];
  if (!spec || !Object.hasOwn(REQUESTS, body.request)) return `Unknown request ${JSON.stringify(body.request)}.`;
  // A lane request for a lane in Foreman's store needs no status file; such a lane may have no repository.
  // A reply to Foreman about one lane, sent from that lane's Inbox row, is accepted on the same terms.
  const stored = (spec.lane || body.request === "ask") && typeof body.lane === "string" && LANE_ID.test(body.lane) ? store.lane(body.lane) : null;
  if (stored && (body.repo === undefined || body.repo === null || body.repo === "")) body.repo = stored.repo ?? "";
  else if (typeof body.repo !== "string" || !KEY.test(body.repo)) return "The repository key is not valid.";
  // Connect is how a repository gets its first connections, so it may arrive before any status file exists.
  const entry = body.repo ? repos.get(body.repo) : null;
  const status = entry?.status === "ok" ? entry.file : body.request === "connect" || stored ? {} : null;
  if (!status) return `There is no readable status file for ${body.repo}.`;
  const lanes = Array.isArray(status.lanes) ? status.lanes : [];
  if (body.lane !== undefined && body.lane !== null) {
    if (typeof body.lane !== "string" || !LANE_ID.test(body.lane)) return "The lane id is not valid.";
    if (!lanes.some((lane) => lane && lane.id === body.lane) && !store.lane(body.lane)) return `Foreman has no lane ${body.lane}.`;
  } else if (spec.lane) {
    return `${body.request} needs a lane.`;
  }
  if (spec.path) {
    const worktrees = Array.isArray(status.worktrees) ? status.worktrees : [];
    const match = worktrees.find((worktree) => worktree && worktree.path === body.path);
    if (typeof body.path !== "string" || !match) return "The status file has no such worktree.";
    if (!REMOVABLE.has(match.condition)) return "The status file does not label that worktree removable.";
  } else if (body.path !== undefined) {
    return `${body.request} takes no path.`;
  }
  if (body.request === "ask") {
    if (typeof body.text !== "string" || !body.text.trim()) return "Ask Foreman needs some words.";
  } else if (body.request === "connect" && body.text !== undefined) {
    if (typeof body.text !== "string") return "The note must be text.";
  } else if (body.text !== undefined) {
    return `${body.request} takes no text.`;
  }
  return validateTargets(body, spec, status);
}

// The collector's last read for this repository, when it is recent enough to trust.
function readCache(repo) {
  try {
    const cache = JSON.parse(readFileSync(join(cacheDir, `${repo}.json`), "utf8"));
    const at = Date.parse(cache?.at);
    if (!cache?.raw || !Number.isFinite(at) || Date.now() - at > CACHE_FRESH_MS) return null;
    return cache;
  } catch {
    return null;
  }
}

// Where the records for a role come from: the collector's cache when it reads that role itself, otherwise the status file Foreman writes.
function recordsFor(body, spec, status) {
  const cache = readCache(body.repo);
  const role = CACHE_ROLE[spec.role];
  const source = (Array.isArray(cache?.sources) ? cache.sources : []).find((entry) => entry && entry.role === role);
  if (!cache || !source || source.state === "status-file") return { status };
  if (source.state !== "ok") return { problem: `The ${spec.role} source is ${source.state || "unknown"}${source.reason ? `: ${source.reason}` : ""}.` };
  if (role === "codeHost") return { cached: { changeRequests: cache.raw.codeHost?.changeRequests } };
  // Verification results live only in the status file, so join them onto the collector's work items.
  const verify = new Map();
  for (const item of Array.isArray(status.workItems) ? status.workItems : []) {
    if (item && item.verify && typeof item.verify === "object") verify.set(String(item.id), item.verify);
  }
  const workItems = (Array.isArray(cache.raw.tracker?.workItems) ? cache.raw.tracker.workItems : [])
    .map((item) => (item && verify.has(String(item.id)) ? { ...item, verify: verify.get(String(item.id)) } : item));
  return { cached: { workItems } };
}

const targetList = (body) => (body.target !== undefined ? [body.target] : body.targets);

function validateTargets(body, spec, status) {
  if (!spec.targets && !spec.target) {
    return body.targets !== undefined || body.target !== undefined ? `${body.request} takes no targets.` : "";
  }
  if (spec.target) {
    if (body.targets !== undefined) return `${spec.label} takes exactly one target.`;
    if (typeof body.target !== "string") return `${spec.label} needs one target.`;
  } else {
    if (body.target !== undefined) return `${spec.label} takes a list of targets.`;
    if (!Array.isArray(body.targets) || body.targets.length < 1 || body.targets.length > MAX_TARGETS) return `${spec.label} takes 1 to ${MAX_TARGETS} targets.`;
    if (new Set(body.targets).size !== body.targets.length) return "The targets repeat.";
  }
  for (const id of targetList(body)) {
    if (typeof id !== "string" || id.length < 1 || id.length > 120 || /[\u0000-\u001f\u007f]/.test(id)) return "A target id is not valid.";
  }
  const records = recordsFor(body, spec, status);
  if (records.problem) return records.problem;
  if (records.cached) {
    for (const id of targetList(body)) {
      const record = spec.find(records.cached, id);
      if (!record) return `The dashboard's last read has no record ${id}.`;
      const eligible = spec.eligible(record);
      if (eligible !== true) return `${spec.label} cannot act on ${id}: ${eligible}.`;
    }
    return "";
  }
  const sources = Array.isArray(status.sources) ? status.sources : [];
  for (const id of targetList(body)) {
    const record = spec.find(status, id);
    if (!record) return `The status file has no record ${id}.`;
    const eligible = spec.eligible(record);
    if (eligible !== true) return `${spec.label} cannot act on ${id}: ${eligible}.`;
    const source = sources.find((entry) => entry && entry.id === record.source);
    if (!source || source.role !== spec.role) return `${id} does not come from a ${spec.role} source.`;
    if (source.state !== "available") return `The ${spec.role} source for ${id} is ${source.state || "unknown"}${source.reason ? `: ${source.reason}` : ""}.`;
    const unsupported = source.unsupported && typeof source.unsupported === "object" ? source.unsupported[body.request] : undefined;
    if (unsupported) return `${source.tool || source.id} cannot ${spec.label.toLowerCase()}: ${unsupported}.`;
  }
  return "";
}

// The words Foreman reads for one request.
function compose(body) {
  const spec = REQUESTS[body.request];
  const lines = ["[Foreman dashboard request]", `request: ${body.request}`, `repo: ${body.repo}`];
  if (body.lane) lines.push(`lane: ${body.lane}`);
  if (body.path) lines.push(`path: ${body.path}`);
  if (spec.targets || spec.target) lines.push(`targets: ${targetList(body).join(", ")}`);
  if (body.request === "ask") {
    lines.push("The user wrote this in the Foreman dashboard's Ask Foreman box:");
    for (const line of body.text.trim().split(/\r?\n/)) lines.push(`> ${line}`);
  } else if (body.request === "connect") {
    lines.push("The user asked Foreman to set up or repair this repository's dashboard connections.");
    lines.push(`Detect the code host and tracker, check sign-in, write ${join(profileDir, `${body.repo}.json`)} without secrets, then confirm the sources in ${join(cacheDir, `${body.repo}.json`)} read ok.`);
    if (body.text && body.text.trim()) {
      lines.push("The user added this note in the dashboard's Connections view:");
      for (const line of body.text.trim().split(/\r?\n/)) lines.push(`> ${line}`);
    }
  } else {
    lines.push(`The user pressed "${spec.label}" in the Foreman dashboard.`);
  }
  const display = spec.display({ ...body, text: body.text ? body.text.trim().replace(/\s+/g, " ") : "" });
  return { prompt: lines.join("\n"), displayPrompt: display };
}

// Queues one request for Foreman. The answer says whether Foreman is online to pick it up now.
function queueRequest(body) {
  const problem = validateRequest(body);
  if (problem) return { status: 400, body: { error: problem } };
  const now = Date.now();
  for (const [key, at] of recentRequests) if (now - at > REPEAT_MS) recentRequests.delete(key);
  if (body.request === "refresh") {
    const last = refreshedRepos.get(body.repo) || 0;
    if (now - last < REFRESH_MS) return { status: 429, body: { error: "Foreman refreshed this repository moments ago.", retryAt: new Date(last + REFRESH_MS).toISOString() } };
  }
  const extra = body.target ?? body.targets ?? "";
  const key = [body.request, body.repo, body.lane || "", body.path || "", body.text || "", JSON.stringify(extra)].join("\u0000");
  if (recentRequests.has(key)) return { status: 200, body: { sent: true, repeated: true, at: new Date(recentRequests.get(key)).toISOString(), foreman: foremanOnline(now) } };
  recentRequests.set(key, now);
  if (body.request === "refresh") refreshedRepos.set(body.repo, now);
  const message = compose(body);
  const queued = (store.meta("requests") ?? []).slice(-(MAX_QUEUE - 1));
  const item = {
    id: randomBytes(8).toString("hex"), at: new Date(now).toISOString(), request: body.request, repo: body.repo,
    ...(body.lane ? { lane: body.lane } : {}), ...(body.path ? { path: body.path } : {}),
    ...(body.target !== undefined || body.targets !== undefined ? { targets: targetList(body) } : {}),
    prompt: message.prompt, displayPrompt: message.displayPrompt,
  };
  store.meta("requests", [...queued, item]);
  store.feed("request", body.lane ?? null, { id: item.id, request: item.request, repo: item.repo, at: item.at });
  return { status: 200, body: { sent: true, queued: true, id: item.id, at: item.at, foreman: foremanOnline(now) } };
}

// ---------- chat ----------

// The conversation on the page: the person's messages to Foreman or to one lane's session, and Foreman's replies.
// A lane's own answers are read from its session history, so they are not kept here.
const MAX_CHAT = 200;
const MAX_CHAT_TEXT = 4000;
const chatLog = () => store.meta("chat") ?? [];
function chatAppend(entry) {
  const item = { id: randomBytes(8).toString("hex"), at: new Date().toISOString(), ...entry };
  store.meta("chat", [...chatLog().slice(-(MAX_CHAT - 1)), item]);
  // meta writes do not wake waiters on their own; the feed entry does, and tells open pages.
  store.feed("chat", item.lane ?? null, { id: item.id, from: item.from });
  return item;
}
function chatDelivered(ids, by) {
  const wanted = new Set(ids.map(String));
  if (!wanted.size) return 0;
  let count = 0;
  const at = new Date().toISOString();
  store.meta("chat", chatLog().map((item) => {
    if (!wanted.has(item.id) || item.from !== "user" || item.deliveredAt) return item;
    count += 1;
    return { ...item, deliveredAt: at, deliveredBy: by };
  }));
  if (count) store.feed("chat", null, { delivered: [...wanted] });
  return count;
}
const pendingChat = () => chatLog().filter((item) => item.from === "user" && !item.deliveredAt);
// A message waiting for this lane's own wait to collect it.
const laneMessage = (lane) => pendingChat().find((item) => item.lane === lane);

function postChat(body) {
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return { status: 400, body: { ok: false, error: "Write a message first." } };
  if (text.length > MAX_CHAT_TEXT) return { status: 400, body: { ok: false, error: `A message takes at most ${MAX_CHAT_TEXT.toLocaleString("en-US")} characters.` } };
  let lane = null;
  if (body.lane != null) {
    if (typeof body.lane !== "string" || !LANE_ID.test(body.lane) || !store.lane(body.lane)) return { status: 404, body: { ok: false, error: "No such lane." } };
    lane = body.lane;
  }
  const repo = typeof body.repo === "string" && KEY.test(body.repo) ? body.repo : null;
  const item = chatAppend({ from: "user", text, ...(lane ? { lane } : {}), ...(repo ? { repo } : {}) });
  broadcast("state");
  const record = lane ? store.lane(lane) : null;
  return { status: 200, body: { ok: true, id: item.id, at: item.at, foreman: foremanOnline(), laneWaiting: record ? Boolean(record.waiting) : null } };
}

// ---------- the lane tools' routes ----------

// One lane's view for the lane tools' read: its attention, its open request and its decisions.
function laneState(id) {
  const view = lanesView().find((lane) => lane.id === id);
  if (!view) return null;
  const { recentEvents, activity, ...rest } = view;
  return rest;
}

// A wait call: returns as soon as `check` produces something, or empty just before the limit so the caller waits again.
function waitFor(response, limitMs, check) {
  return new Promise((done) => {
    let finished = false;
    let timer = null;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      waiters.delete(waiter);
      done(value);
    };
    const waiter = () => { const value = check(); if (value !== undefined) finish(value); };
    const first = check();
    if (first !== undefined) { finish(first); return; }
    waiters.add(waiter);
    timer = setTimeout(() => finish(null), limitMs);
    // The request's own close fires once its body is read; the response's close before it is sent means the caller left.
    response.on("close", () => { if (!response.writableEnded) finish(undefined); });
  });
}

const notStarted = (lane) => Boolean(lane.data?.queued) && !lane.turnSeen && !lane.lastSeq && !lane.endedAt;

// The stop hook's question: may this session end its turn? A running lane that claims it is done while its pull request's
// relevant checks (all checks when the lane named none) are failing or still running may not. Anything that is not such a lane is allowed.
const samePath = (a, b) => typeof a === "string" && typeof b === "string" && a && b &&
  resolve(a).toLowerCase().replace(/[\\/]+$/, "") === resolve(b).toLowerCase().replace(/[\\/]+$/, "");
function stopCheck(body) {
  const session = typeof body.session === "string" ? body.session : "";
  const lanes = store.lanes().filter((lane) => !lane.endedAt && lane.id !== "foreman");
  const lane = (session && lanes.find((item) => item.sessionId === session)) || lanes.find((item) => samePath(item.worktree, body.cwd));
  if (!lane || (lane.phase !== "Done" && !lane.completedAt)) return { block: false };
  const pr = lanePr(lane);
  const checks = pr?.state === "open" ? pr.checks : null;
  if (!checks || !(checks.failed > 0 || checks.pending > 0)) return { block: false };
  const name = (item) => String(item?.name ?? item ?? "");
  let failing = Array.isArray(checks.failing) ? checks.failing.map(name) : [];
  let running = Array.isArray(checks.running) ? checks.running.map(name) : [];
  let failed = checks.failed;
  let pending = checks.pending;
  // A lane that named the checks exercising its change waits only on those; other checks may stay red or running.
  // Providers that report only counts (no name lists) keep blocking on every check.
  const hasNames = Array.isArray(checks.failing) && Array.isArray(checks.running);
  const relevant = hasNames && Array.isArray(lane.data?.relevantChecks) ? lane.data.relevantChecks.map((item) => String(item).toLowerCase()).filter(Boolean) : [];
  if (relevant.length) {
    const matches = (check) => relevant.some((want) => check.toLowerCase().includes(want));
    failing = failing.filter(matches);
    running = running.filter(matches);
    failed = failing.length;
    pending = running.length;
    if (!failed && !pending) return { block: false };
  }
  const named = [failing.length ? ` Failing: ${failing.join(", ")}.` : "", running.length ? ` Running: ${running.join(", ")}.` : ""].join("");
  return {
    block: true, lane: lane.id,
    reason: `Lane ${lane.id} reported completion, but pull request ${pr.url ?? ""} has ${failed} failing and ${pending} pending ${relevant.length ? "relevant " : ""}checks.${named} ` +
      "Do not end the turn as done: fix the failures, or call hold to wait for the checks, then report again.",
  };
}

const waitLimit = (value) => Math.max(1000, Math.min(Number.isFinite(Number(value)) ? Number(value) : WAIT_LIMIT_MS, WAIT_LIMIT_MS));

async function laneRoute(path, request, response, target) {
  const pathName = path.slice("/lane/".length);
  if (request.method === "GET" && pathName === "state") {
    const id = target.searchParams.get("lane") || "";
    if (id === "foreman") { foremanSeen(); const lanes = lanesView(); send(response, 200, { agenda: agendaOf(lanes), footer: footerOf(lanes) }); return; }
    const state = LANE_ID.test(id) ? laneState(id) : null;
    if (state) send(response, 200, state); else send(response, 404, { error: `Foreman has no record of a lane named ${id}. Use the lane identity from your kickoff.` });
    return;
  }
  if (request.method !== "POST") { response.setHeader("Allow", "GET, POST"); send(response, 405, { error: "Use POST." }); return; }
  const { body, error } = await readJson(request, MAX_LANE_BODY);
  if (error) { send(response, 400, { ok: false, error }); return; }
  if (pathName === "stop-check") { send(response, 200, stopCheck(body)); return; }
  const lane = typeof body.lane === "string" ? body.lane : "";
  const now = Date.now();
  if (lane === "foreman") foremanSeen(now);
  // A beat for a queued lane that has not reported yet comes from another session's tools, not the lane, so it neither connects nor keeps it alive.
  else if (LANE_ID.test(lane) && store.lane(lane) && !(pathName === "beat" && notStarted(store.lane(lane)))) beats.set(lane, now);
  if (lane === "foreman") { await foremanRoute(pathName, body, request, response); return; }
  if (!LANE_ID.test(lane)) { send(response, 400, { ok: false, error: "Name the lane by the identity from your kickoff." }); return; }
  if (pathName === "report") {
    const result = store.report(body);
    send(response, result.ok ? 200 : result.error === "seq-conflict" ? 409 : 422, result);
    return;
  }
  if (!store.lane(lane)) { send(response, 404, { ok: false, error: `Foreman has no record of a lane named ${lane}. Use the lane identity from your kickoff.` }); return; }
  if (pathName === "beat") {
    const record = store.lane(lane);
    if (!record.connected && !notStarted(record)) store.connection(lane, true);
    send(response, 200, { ok: true });
    return;
  }
  if (pathName === "disconnect") {
    beats.delete(lane);
    store.connection(lane, false, typeof body.reason === "string" ? body.reason.slice(0, 200) : "terminal closed");
    send(response, 200, { ok: true });
    return;
  }
  if (pathName === "received") {
    const decision = typeof body.decision === "string" ? store.received(lane, body.decision) : null;
    if (decision) send(response, 200, { ok: true, decision }); else send(response, 404, { ok: false, error: "No such decision for this lane." });
    return;
  }
  if (pathName === "wait") {
    store.setWaiting(lane, true);
    // A held lane passes the pull request signature it last saw as since; without one a change is never reported.
    const since = typeof body.since === "string" ? body.since : null;
    // A chat message for this lane is looked at first and only marked delivered once it is actually sent back.
    const answer = await waitFor(response, waitLimit(body.timeoutMs), () => {
      const message = laneMessage(lane);
      if (message) return { message };
      const decision = store.take(lane);
      if (decision) return decision;
      if (since === null) return undefined;
      const pr = lanePr(store.lane(lane));
      const signature = prSignature(pr);
      return signature && signature !== since ? { change: prChange(pr), signature } : undefined;
    });
    // A wait the harness cancels means the person typed into the session, which takes over as it does today.
    if (answer === undefined) { store.setWaiting(lane, false, "session taken over"); return; }
    store.setWaiting(lane, false);
    if (answer?.change) { send(response, 200, { decision: null, change: answer.change, signature: answer.signature }); return; }
    const signature = prSignature(lanePr(store.lane(lane)));
    const tracked = signature ? { signature } : {};
    if (answer?.message) {
      chatDelivered([answer.message.id], "lane");
      const { id, at, text } = answer.message;
      send(response, 200, { message: { id, at, text, from: "the person on the dashboard" }, decision: null, note: "Answer this message in your reply, then call hold again if you were holding.", ...tracked });
      return;
    }
    send(response, 200, answer ? { decision: answer, ...tracked } : { decision: null, waitAgain: true, ...tracked });
    return;
  }
  send(response, 404, { error: "Not found." });
}

// Foreman's calls: its record of the lanes it starts, the tracker moves it made, the requests it took and its waits.
// An item reaches Accepting only when every lane on it has its pull request merged and verified, whatever Foreman reports.
function acceptingRefusal(body) {
  const item = String(body.item);
  const raw = store.lanes();
  const byId = new Map(raw.map((lane) => [lane.id, lane]));
  const linked = raw.filter((lane) => lane.id === body.forLane || (lane.workItems ?? []).map(idOf).includes(item));
  const acceptingState = (lane) => [...repos.values()].find((entry) => entry.key === lane.repo)?.profile?.tracker?.stages?.Accepting;
  const accepting = /accept/i.test(body.to) || linked.some((lane) => acceptingState(lane) === body.to);
  if (!accepting) return null;
  if (!linked.length) return `Item ${item} has no lane in Foreman's record, so nothing shows it merged and verified. Move it to Accepting only after its lane's pull request merged.`;
  // As in the agenda's own proposal: when a lane on the item is still open, a lane that already ended does not count.
  const current = linked.filter((lane) => !lane.endedAt);
  const counted = current.length ? current : linked;
  const open = counted.filter((lane) => laneStage(laneFacts(lane, byId)) !== "Accepting");
  return open.length ? `Item ${item} cannot move to Accepting until its pull requests are merged and verified. Not merged yet: ${open.map((lane) => lane.title || lane.id).join(", ")}.` : null;
}

async function foremanRoute(pathName, body, request, response) {
  if (pathName === "report") {
    if (body.kind === "register") {
      try { send(response, 200, { ok: true, lane: store.registerLane(body.record ?? {}) }); } catch (problem) { send(response, 422, { ok: false, error: problem.message }); }
      return;
    }
    if (body.kind === "move") {
      if (!body.item || typeof body.to !== "string") { send(response, 422, { ok: false, error: "A move needs the item and the tracker state it moved to." }); return; }
      const refusal = acceptingRefusal(body);
      if (refusal) { send(response, 422, { ok: false, error: refusal }); return; }
      send(response, 200, { ok: true, move: store.recordMove({ item: body.item, lane: typeof body.forLane === "string" ? body.forLane : null, from: typeof body.from === "string" ? body.from : null, to: body.to, by: "Foreman" }) });
      return;
    }
    if (body.kind === "taken") {
      const taken = new Set(Array.isArray(body.ids) ? body.ids.map(String) : []);
      store.meta("requests", (store.meta("requests") ?? []).filter((item) => !taken.has(item.id)));
      // The same ids mark chat messages Foreman relayed to a lane's session.
      chatDelivered([...taken], "foreman");
      store.feed("request", null, { taken: [...taken] });
      send(response, 200, { ok: true });
      return;
    }
    if (body.kind === "reply") {
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) { send(response, 422, { ok: false, error: "A reply needs its text." }); return; }
      if (text.length > MAX_CHAT_TEXT) { send(response, 422, { ok: false, error: `A reply takes at most ${MAX_CHAT_TEXT.toLocaleString("en-US")} characters.` }); return; }
      const lane = typeof body.forLane === "string" && LANE_ID.test(body.forLane) && store.lane(body.forLane) ? body.forLane : null;
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      chatDelivered(ids, "foreman");
      const item = chatAppend({ from: "foreman", text, ...(lane ? { lane } : {}), ...(ids.length ? { answers: ids } : {}) });
      broadcast("state");
      send(response, 200, { ok: true, id: item.id });
      return;
    }
    if (body.kind === "hello") {
      store.meta("foreman", { sessionId: typeof body.sessionId === "string" ? body.sessionId : null, harness: typeof body.harness === "string" ? body.harness : null, at: new Date().toISOString() });
      send(response, 200, { ok: true });
      return;
    }
    send(response, 422, { ok: false, error: "Foreman reports one of: register, move, taken, reply, hello." });
    return;
  }
  if (pathName === "beat") { send(response, 200, { ok: true }); return; }
  if (pathName === "wait") {
    foremanWaits += 1;
    syncActive();
    const since = typeof body.since === "string" ? body.since : null;
    try {
      const agenda = await waitFor(response, waitLimit(body.timeoutMs), () => { const value = agendaOf(); return value.signature !== since ? value : undefined; });
      // A wait whose caller left is not a sign of life: Foreman stopped or was interrupted.
      if (agenda !== undefined) {
        foremanSeen();
        send(response, 200, agenda ?? { ...agendaOf(), unchanged: true });
      }
    } finally {
      foremanWaits -= 1;
      syncActive();
    }
    return;
  }
  send(response, 404, { error: "Not found." });
}

const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".png": "image/png", ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};
// The page is a prebuilt single-page app: index.html, the favicon and the hashed files Vite writes to assets/.
const ASSET_PATH = /^\/assets\/[A-Za-z0-9_.-]+$/;
function staticFile(path) {
  if (path === "/" || path === "/index.html") return "index.html";
  if (path === "/favicon.svg") return "favicon.svg";
  if (ASSET_PATH.test(path) && !path.includes("..")) return path.slice(1);
  return null;
}
// Any other page address without a file extension is one of the app's own views, so it gets the app.
const appRoute = (path) => !path.startsWith("/api/") && !path.startsWith("/lane/") && path !== "/events" && path !== "/health" && !/\.[A-Za-z0-9]+$/.test(path);

function headers(type) {
  return {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    // Panels lock page scrolling with a generated style element, so inline styles are allowed while scripts stay same-origin only.
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self' http://localhost:* http://127.0.0.1:*",
  };
}

function send(response, status, body, type = "application/json; charset=utf-8") {
  response.writeHead(status, headers(type));
  response.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// Whether each review site a live lane reports is answering. Only loopback http addresses are probed, each at most
// once every few seconds, so an open Reviews page never reaches beyond this PC or floods a site.
const SITE_PROBE_MS = 1500;
const SITE_FRESH_MS = 5000;
const siteChecks = new Map();
async function probeSite(address) {
  const known = siteChecks.get(address);
  if (known && Date.now() - known.at < SITE_FRESH_MS) return known.pending ?? known.result;
  const pending = (async () => {
    let answering = false;
    try {
      const reply = await fetch(address, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(SITE_PROBE_MS) });
      answering = true;
      await reply.body?.cancel().catch(() => {});
    } catch {}
    const result = { answering, checkedAt: new Date().toISOString() };
    siteChecks.set(address, { at: Date.now(), result });
    return result;
  })();
  siteChecks.set(address, { at: Date.now(), pending, result: known?.result });
  return pending;
}
async function sitesHealth() {
  const addresses = new Set();
  for (const lane of store.lanes()) {
    if (lane.endedAt) continue;
    for (const site of Array.isArray(lane.data?.sites) ? lane.data.sites : []) {
      const address = loopbackAddress(site?.address);
      if (address) addresses.add(address);
    }
  }
  for (const address of siteChecks.keys()) if (!addresses.has(address)) siteChecks.delete(address);
  const entries = await Promise.all([...addresses].map(async (address) => [address, await probeSite(address)]));
  return Object.fromEntries(entries);
}

// The page's state: the status files and what the collector read, the lanes with their attention, the Inbox and the sidebar footer.
function pageState() {
  const lanes = lanesView();
  // Requests Foreman has not taken yet, so an Inbox row can say its reply is waiting.
  const requests = (store.meta("requests") ?? []).map(({ id, at, request, repo, lane, displayPrompt }) => ({ id, at, request, repo, lane: lane ?? null, displayPrompt }));
  return { ...summary(), lanes, inbox: inboxOf(lanes), footer: footerOf(lanes), moves: pendingMoves(lanes), update: updateOf(lanes), requests, chat: chatLog(), deferredNeeds: store.deferredNeeds(), recoveryLimit: RECOVERY_LIMIT, feedId: store.lastFeedId() };
}

// Phone access setup: started, extended and stopped, and phones paired and unpaired, from this PC page
// only. The phone listener (phone.mjs) runs the actions; its own port never offers them.
const PHONE_ACTIONS = new Set(["start", "stop", "extend", "code", "unpair"]);
const MAX_PHONE_BODY = 16 * 1024;
async function phoneSetup(action, request) {
  if (typeof phone?.setup !== "function") {
    request?.resume();
    return { status: 503, body: { error: "unavailable", message: "Phone access is not running in this dashboard." } };
  }
  let body = {};
  if (request) {
    const read = await readJson(request, MAX_PHONE_BODY);
    if (read.error) return { status: 400, body: { error: "invalid", message: read.error } };
    body = read.body;
  }
  return phone.setup(action, body);
}

// The spend lane's entry point for the card cost line and the Spend view: each lane's harness, session and phase timeline.
function spendContext() {
  return store.spendContext();
}

async function pageRoute(path, request, response, target) {
  if (request.method === "POST") {
    const phoneAction = /^\/api\/phone\/([a-z]+)$/.exec(path)?.[1];
    if (phoneAction) {
      // A setup action needs the key in its header, which a link or another site's form cannot set.
      if (!request.headers["x-foreman-key"]) { request.resume(); send(response, 401, { error: "Open the dashboard from the address Foreman reports in its briefing." }); return; }
      if (!PHONE_ACTIONS.has(phoneAction)) { request.resume(); send(response, 404, { error: "Not found." }); return; }
      const result = await phoneSetup(phoneAction, request);
      send(response, result.status, result.body);
      return;
    }
    const { body, error } = await readJson(request);
    if (error) { send(response, 400, { ok: false, error }); return; }
    if (path === "/api/decide") {
      const result = store.decide({ lane: body.lane, kind: body.kind, revision: body.revision, attempt: body.attempt, escalation: body.escalation, answer: body.answer, note: typeof body.note === "string" ? body.note : null, source: "pc" });
      const lane = result.decision ? store.lane(result.decision.lane) : null;
      send(response, result.ok ? 200 : result.error === "stale" ? 409 : result.error === "unknown-lane" ? 404 : 403, result.decision ? { ...result, delivery: store.delivery(result.decision, lane) } : result);
      return;
    }
    if (path === "/api/defer") {
      const minutes = Number(body.minutes);
      // A status-file item has no lane in the store, so the page defers it by its item key instead.
      const need = typeof body.need === "string" && body.need.length > 0 && body.need.length <= 600 ? body.need : null;
      if (!need && (typeof body.lane !== "string" || !LANE_ID.test(body.lane) || !store.lane(body.lane))) { send(response, 404, { ok: false, error: "No such lane." }); return; }
      if (!(minutes >= 0 && minutes <= 24 * 60)) { send(response, 400, { ok: false, error: "Defer takes 0 to 1,440 minutes." }); return; }
      const at = minutes ? new Date(Date.now() + minutes * 60 * 1000).toISOString() : null;
      const until = need ? store.deferNeed(need, at) : store.defer(body.lane, at);
      if (need) broadcast("state");
      send(response, 200, { ok: true, deferredUntil: until });
      return;
    }
    if (path === "/api/update-template") {
      // Saving null or an empty template returns to the default.
      if (body.template !== null && typeof body.template !== "string") { send(response, 400, { ok: false, error: "The template must be text." }); return; }
      if (typeof body.template === "string" && body.template.length > 4000) { send(response, 400, { ok: false, error: "The template takes at most 4,000 characters." }); return; }
      store.meta("update-template", body.template && body.template.trim() ? body.template : null);
      broadcast("state");
      send(response, 200, { ok: true, update: updateOf(lanesView()) });
      return;
    }
    if (path === "/api/request") {
      const result = queueRequest(body);
      send(response, result.status, result.body);
      return;
    }
    if (path === "/api/chat") {
      const result = postChat(body);
      send(response, result.status, result.body);
      return;
    }
    send(response, 404, { error: "Not found." });
    return;
  }
  if (request.method !== "GET") { response.setHeader("Allow", "GET, POST"); send(response, 405, { error: "Use GET or POST." }); return; }
  if (path === "/api/state") {
    send(response, 200, pageState());
    return;
  }
  if (path === "/api/spend-context") {
    send(response, 200, spendContext());
    return;
  }
  if (path === "/api/sites/health") {
    send(response, 200, await sitesHealth());
    return;
  }
  if (path === "/api/phone") {
    const result = await phoneSetup("status", null);
    send(response, result.status, result.body);
    return;
  }
  if (path === "/api/spend") {
    // CodeBurn runs only when Spend opens or on its Refresh; the card and footer read the last result.
    if (target.searchParams.get("read") === "1") spend.read();
    send(response, 200, spend.snapshot());
    return;
  }
  if (path === "/api/lane") {
    const key = target.searchParams.get("repo") || "";
    const id = target.searchParams.get("lane") || "";
    const stored = LANE_ID.test(id) ? lanesView().find((lane) => lane.id === id) : null;
    const detail = KEY.test(key) && LANE_ID.test(id) ? laneDetail(key, id) : null;
    if (detail || stored) send(response, 200, { ...(detail ?? { repo: stored.repo, lane: null, events: [] }), ...(stored ? { stored } : {}) });
    else send(response, 404, { error: "No such lane." });
    return;
  }
  if (path === "/api/view") {
    const key = target.searchParams.get("repo") || "";
    const kind = target.searchParams.get("kind") || "";
    const id = target.searchParams.get("id") || "";
    if (kind === "session") {
      const stored = LANE_ID.test(id) ? store.lanes().find((item) => item.id === id) : null;
      const filed = !stored && KEY.test(key) && LANE_ID.test(id) ? laneDetail(key, id)?.lane : null;
      const lane = stored ?? (filed?.session?.id ? { sessionId: String(filed.session.id), harness: filed.harness ?? filed.session.harness } : null);
      const text = lane ? collector.transcript(lane) : null;
      if (text) send(response, 200, { kind, lane: id, ...text });
      else send(response, 404, { error: "This lane's session history is not on this machine." });
      return;
    }
    const file = kind === "file" ? target.searchParams.get("path") || "" : "";
    const fileOk = kind === "file" && /^[\w.\/-]{1,200}$/.test(id) && !id.includes("..") && /^[^\0\\]{1,400}$/.test(file) && !file.split("/").some((s) => s === ".." || s === "." || s === "");
    const idOk = (/^(pr|issue|run|job|work)$/.test(kind) && /^\d{1,12}$/.test(id))
      || (kind === "job" && /^\d{1,12}-\d{1,12}$/.test(id))
      || (kind === "jira" && /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/.test(id));
    if (!KEY.test(key) || !(fileOk || idOk)) { send(response, 400, { error: "Unknown record." }); return; }
    const result = await collector.detail(key, kind, id, file, target.searchParams.get("fresh") === "1");
    send(response, result.status, { kind, id, ...result.body });
    return;
  }
  if (path === "/api/refresh") {
    const key = target.searchParams.get("repo") || "";
    if (!KEY.test(key) || repos.get(key)?.status !== "ok") { send(response, 404, { ok: false, reason: "No such repository." }); return; }
    const result = collector.refresh(key);
    send(response, result.ok ? 200 : 429, result);
    return;
  }
  if (path === "/events") {
    response.writeHead(200, { ...headers("text/event-stream; charset=utf-8"), Connection: "keep-alive" });
    response.write(`retry: 5000\nevent: hello\ndata: ${JSON.stringify({ feedId: store.lastFeedId() })}\n\n`);
    // A page that reconnects names the last change it saw and receives what it missed, in order.
    const last = Number(request.headers["last-event-id"] ?? target.searchParams.get("lastEventId"));
    if (Number.isInteger(last) && last > 0) {
      for (const change of store.since(last)) response.write(`id: ${change.id}\nevent: ${change.type}\ndata: ${JSON.stringify({ lane: change.lane ?? null, body: change.body ?? {}, replay: true })}\n\n`);
    }
    clients.add(response);
    syncActive();
    request.on("close", () => {
      clients.delete(response);
      syncActive();
    });
    return;
  }
  send(response, 404, { error: "Not found." });
}

const server = createServer((request, response) => {
  if (!allowedHosts.has(String(request.headers.host || "").toLowerCase())) {
    send(response, 403, { error: "This server answers only 127.0.0.1 and localhost." });
    return;
  }
  let target;
  try { target = new URL(request.url, url); } catch { send(response, 404, { error: "Not found." }); return; }
  const path = target.pathname;
  // Browsers mark cross-site requests; nothing on another site may post to this server.
  if (request.method === "POST" && request.headers["sec-fetch-site"] && !["same-origin", "none"].includes(request.headers["sec-fetch-site"])) {
    send(response, 403, { error: "Requests from other sites are refused." });
    return;
  }
  const failed = (error) => { try { send(response, 500, { error: error?.message || "Dashboard error." }); } catch {} };

  if (path.startsWith("/lane/")) {
    if (!laneAuthorized(request)) { send(response, 401, { error: "The lane tools key is missing or out of date; the lane tools reread it from dashboard.json." }); return; }
    laneRoute(path, request, response, target).catch(failed);
    return;
  }
  if (request.method === "GET" && (staticFile(path) || appRoute(path))) {
    const name = staticFile(path) ?? "index.html";
    try {
      send(response, 200, readFileSync(join(publicDir, name)), types[name.slice(name.lastIndexOf("."))] || "application/octet-stream");
    } catch {
      send(response, 404, { error: "Not found." });
    }
    return;
  }
  if (request.method === "GET" && path === "/health") {
    // Only Foreman asks for /health with the key, when it opens the dashboard, so that call is a check-in too.
    const signedIn = authorized(request, target);
    if (signedIn) foremanSeen();
    send(response, 200, { service: SERVICE, version, schema: SCHEMA, ...(signedIn ? { instance } : {}) });
    return;
  }
  if (path.startsWith("/api/") || path === "/events") {
    if (!authorized(request, target)) { send(response, 401, { error: "Open the dashboard from the address Foreman reports in its briefing." }); return; }
    pageRoute(path, request, response, target).catch(failed);
    return;
  }
  send(response, 404, { error: "Not found." });
});

function writeInfo() {
  const temporary = `${infoFile}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ url, page, laneKey: String(laneKey), instance, pid: process.pid, version, startedAt }, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, infoFile);
}

function removeInfo() {
  try {
    const info = JSON.parse(readFileSync(infoFile, "utf8"));
    if (info.pid === process.pid) unlinkSync(infoFile);
  } catch {}
}

// The phone lane's start point. When dashboard/phone.mjs is installed, its startPhoneListener receives the store,
// the page state, a subscription to store changes, the PC decision path with source "phone" (an optional device names
// the paired phone on the decision record) and changed(), which pushes a state broadcast to open pages after a start,
// stop or expiry. It may return { stop(), footer() }; footer() fills the sidebar footer's phone slot. Without the file
// there is no phone access.
async function startPhone() {
  const file = join(here, "phone.mjs");
  if (!existsSync(file)) return;
  try {
    const module = await import(pathToFileURL(file).href);
    if (typeof module.startPhoneListener !== "function") return;
    const subscribe = (listener) => { changeListeners.add(listener); return () => changeListeners.delete(listener); };
    const decide = (input) => store.decide({ ...input, source: "phone" });
    const changed = () => broadcast("state");
    phone = (await module.startPhoneListener({ store, state: pageState, subscribe, decide, changed, log })) ?? null;
    broadcast("state");
  } catch (error) {
    log(`The phone listener did not start: ${error.message}`);
  }
}

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") log(`Port ${port} is already in use; the dashboard did not start.`);
  else log(`The dashboard server failed: ${error.message}`);
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  // No lane tools are connected to a server that just started; they reconnect within one beat.
  store.restarted();
  writeInfo();
  scan();
  setInterval(scan, 1000);
  setInterval(() => {
    // A named event, unlike a comment, reaches the page, which reconnects when these stop arriving.
    for (const response of clients) response.write("event: ping\ndata: {}\n\n");
  }, 15000);
  log(`Foreman dashboard ${version} listening at ${url}, reading ${statusDir}`);
  startPhone();
});

function stop(signal) {
  log(`Stopping on ${signal}.`);
  removeInfo();
  for (const response of clients) response.end();
  try { phone?.stop?.(); } catch {}
  server.close();
  try { store.close(); } catch {}
  process.exit(0);
}

for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) {
  try { process.on(signal, () => stop(signal)); } catch {}
}
process.on("exit", removeInfo);
// Record why the server died, so a stopped dashboard leaves a reason in its log.
for (const event of ["uncaughtException", "unhandledRejection"]) {
  process.on(event, (error) => {
    log(`The dashboard server stopped after an unexpected error: ${error && error.stack ? error.stack : String(error)}`);
    removeInfo();
    process.exit(1);
  });
}
