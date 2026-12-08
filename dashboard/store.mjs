// The event and decision store, and the rules the dashboard applies to what lanes report.
// Everything here is synchronous and takes the clock as an argument so it can be checked without a server.
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";

const MIN = 60 * 1000;
export const LANE_ID = /^[A-Za-z0-9._:-]{1,120}$/;
// The repository key form of section 8, the same form the server checks.
export const REPO_KEY = /^(?!\.{1,2}$)[a-z0-9.-]{1,200}$/;
export const PHASES = ["Specify", "Review spec", "Implement", "Spar", "PR open", "Done"];
export const KINDS = ["phase", "decision", "completion", "recovery", "applied", "subagent", "ended", "repair"];
export const CATEGORIES = ["judgment", "authorization", "outside"];
export const DECISION_STATES = ["recorded", "authorized", "dispatched", "received", "applied", "confirmed", "uncertain"];
export const NOT_REPORTING_AFTER = 2 * MIN;
export const STALLED_AFTER = 20 * MIN;
export const RECOVERY_LIMIT = 3;
// The third repair round on one finding is the person's decision, not the lane's.
export const REPAIR_LIMIT = 2;
export const WAIT_LIMIT_MS = 45 * 1000;
// A recovery needs the person when it needs something outside the lane or has used its attempts.
const needsPerson = (recovery) => Boolean(recovery) && (recovery.needs === "outside" || (recovery.attempts ?? 0) >= RECOVERY_LIMIT);

// ---------- reports ----------

const text = (value) => typeof value === "string" && value.trim().length > 0;
const list = (value) => Array.isArray(value) && value.length > 0;

// Every field an Inbox item shows. A decision request missing any of them is refused so the lane corrects it in the same turn.
export const INBOX_FIELDS = {
  question: "the question or requested authorization",
  why: "why it needs the person",
  recommendation: "the recommended answer",
  reasoning: "the reasoning for the recommendation",
  alternatives: "the alternatives, each with its consequence",
  links: "links to the specification, artifact, preview, pull request or evidence",
  attempt: "the lane's attempt number",
  dependencies: "the lane's dependencies (an empty list when it has none)",
  binds: "what an answer binds to: kind, revision and attempt",
  category: "the category: judgment, authorization or outside",
};

// A finding is named by its ID, or by its file and rule together.
export function repairKey(report) {
  if (text(report?.finding)) return report.finding.trim().slice(0, 200);
  return text(report?.file) && text(report?.rule) ? `${report.file.trim().slice(0, 300)}#${report.rule.trim().slice(0, 100)}` : null;
}

export function validateReport(report) {
  const missing = [];
  const r = report && typeof report === "object" ? report : {};
  if (!text(r.lane) || !LANE_ID.test(r.lane)) missing.push("lane: the lane identity from the kickoff");
  if (!Number.isInteger(r.seq) || r.seq < 1) missing.push("seq: a sequence number of 1 or more");
  if (!KINDS.includes(r.kind)) missing.push(`kind: one of ${KINDS.join(", ")}`);
  if (r.kind === "phase" && !PHASES.includes(r.phase)) missing.push(`phase: one of ${PHASES.join(", ")}`);
  if (r.kind === "applied" && !text(r.decision)) missing.push("decision: the id of the decision applied");
  if (r.kind === "repair" && !repairKey(r)) missing.push("finding: the finding ID, or file and rule together");
  if (r.sites !== undefined && !Array.isArray(r.sites)) missing.push("sites: a list of the review sites the lane serves (an empty list when it serves none)");
  if (r.kind === "decision") {
    for (const field of ["question", "why", "recommendation", "reasoning"]) if (!text(r[field])) missing.push(`${field}: ${INBOX_FIELDS[field]}`);
    if (!list(r.alternatives) || !r.alternatives.every((a) => a && text(a.option) && text(a.consequence))) missing.push(`alternatives: ${INBOX_FIELDS.alternatives}`);
    if (!list(r.links) || !r.links.every((link) => text(typeof link === "string" ? link : link?.url))) missing.push(`links: ${INBOX_FIELDS.links}`);
    if (!Number.isInteger(r.attempt) || r.attempt < 1) missing.push(`attempt: ${INBOX_FIELDS.attempt}`);
    if (!Array.isArray(r.dependencies)) missing.push(`dependencies: ${INBOX_FIELDS.dependencies}`);
    const binds = r.binds;
    if (!binds || !text(binds.kind) || !text(String(binds.revision ?? "")) || !Number.isInteger(binds.attempt)) missing.push(`binds: ${INBOX_FIELDS.binds}`);
    if (!CATEGORIES.includes(r.category)) missing.push(`category: ${INBOX_FIELDS.category}`);
  }
  return missing.length ? { ok: false, missing, message: `Report refused. Add: ${missing.join("; ")}.` } : { ok: true };
}

// ---------- review sites ----------

export const SITE_KINDS = ["spec", "code-review"];
const MAX_SITES = 20;
const SITE_COUNTS = ["waiting", "included", "posted", "stale"];
// A review site runs on this PC, so only a loopback http address is kept; anything else is dropped.
export function loopbackAddress(value) {
  if (typeof value !== "string" || value.length > 300) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" && ["127.0.0.1", "localhost"].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}
// The review sites a lane serves, as it last reported them. Entries with an unknown kind or an address away from this PC are dropped.
export function cleanSites(sites) {
  const out = [];
  for (const site of Array.isArray(sites) ? sites : []) {
    if (out.length >= MAX_SITES) break;
    if (!site || typeof site !== "object" || !SITE_KINDS.includes(site.kind)) continue;
    const address = loopbackAddress(site.address);
    if (!address) continue;
    const counts = {};
    for (const key of SITE_COUNTS) {
      const n = site.counts?.[key];
      if (Number.isInteger(n) && n >= 0) counts[key] = n;
    }
    const clip = (value, n) => (typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, n) : "");
    out.push({
      kind: site.kind, title: clip(site.title, 200), address, ownerAddress: loopbackAddress(site.ownerAddress),
      revision: clip(site.revision, 40), state: clip(site.state, 40).toLowerCase(), counts,
    });
  }
  return out;
}

// ---------- harness and launching ----------

// Two reports are the same when they match apart from the time the lane tools stamped on them.
const canonical = (value) => (Array.isArray(value) ? value.map(canonical) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value);
function sameReport(a, b) {
  const strip = ({ at, seq, ...rest }) => rest;
  return JSON.stringify(canonical(strip(a))) === JSON.stringify(canonical(strip(b)));
}

// The order matters: the Copilot app sets Copilot variables too, and CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS is set globally here, so it says nothing.
export function detectHarness({ sessionTool = false, env = {}, terminal = false } = {}) {
  if (sessionTool) return { harness: "copilot-app", launch: "session-tool" };
  if (env.COPILOT_CLI || env.COPILOT_AGENT_SESSION_ID) return terminal ? { harness: "copilot-cli", launch: "terminal" } : { harness: "copilot-cli", launch: "prepared", missing: "Windows Terminal (wt.exe)" };
  if (env.CLAUDECODE) return terminal ? { harness: "claude-code", launch: "terminal" } : { harness: "claude-code", launch: "prepared", missing: "Windows Terminal (wt.exe)" };
  return { harness: "unknown", launch: "prepared", missing: "a session tool or a terminal Foreman can open" };
}

// Windows Terminal splits its command line on semicolons, so they are escaped inside the kickoff.
const wtArg = (value) => String(value).replace(/;/g, "\\;");
// The tab runs the harness through cmd, which ends the command at the first line break, expands %NAME% even inside quotes and ends a quoted
// argument at any inner double quote, and a trailing backslash escapes the closing quote. So the kickoff becomes one line with single quotes,
// no percent sign and no trailing backslash.
const promptArg = (value) =>
  wtArg(String(value).replace(/\r\n|\r|\n/g, " ").replace(/"/g, "'").replace(/%/g, " percent").replace(/^\s+|[\s\\]+$/g, ""));
const quote = (value) => (/[\s"&|<>^]/.test(value) || value === "" ? `"${String(value).replace(/"/g, '\\"')}"` : String(value));

export function launchCommand({ harness, title, worktree, sessionId, kickoff, resume = false }) {
  if (!["copilot-cli", "claude-code"].includes(harness)) throw new Error(`No terminal launch recipe for ${harness}.`);
  if (!text(title) || !text(worktree) || !text(sessionId)) throw new Error("A launch needs a title, a worktree and a session id.");
  if (!resume && !text(kickoff)) throw new Error("A new lane needs its kickoff.");
  // npm installs both harnesses as .cmd shims, which Windows Terminal cannot start on its own, so the tab runs them through cmd.
  const tool = ["cmd", "/c", harness === "copilot-cli" ? "copilot" : "claude"];
  const run = resume
    ? [...tool, "--agent", "factory", "--resume", sessionId]
    : harness === "copilot-cli"
      ? [...tool, "--agent", "factory", "--session-id", sessionId, "-i", promptArg(kickoff)]
      : [...tool, "--agent", "factory", "--session-id", sessionId, promptArg(kickoff)];
  const argv = ["wt", "-w", "0", "new-tab", "--title", wtArg(title), "-d", worktree, ...run];
  return { argv, command: argv.map(quote).join(" ") };
}

// ---------- attention ----------

// One category per lane. Only the three needs reach the Inbox.
export function classify(lane, now = Date.now()) {
  const at = (value) => (value ? Date.parse(value) : NaN);
  const started = at(lane.startedAt);
  // A lane is alive while it reports or calls its wait, so the 40 s wait cycle never reads as Stalled between calls.
  const lastEvent = Math.max(...[at(lane.lastEventAt), at(lane.aliveAt)].filter(Number.isFinite));
  const open = lane.openRequest;
  if (lane.completedAt || lane.phase === "Done") return { category: "done", word: "Done", inbox: false };
  // The harness is holding the lane at a permission prompt, so the turn did not stop on its own and a first report call may be the one held: someone has to answer the prompt in the tab.
  // A subagent's prompt holds the lane even while the lane's own wait call is open, so the prompt wins over any earlier attention.
  if (lane.data?.permission) return { category: "authorization", word: "Needs approval", inbox: true, permission: lane.data.permission, where: lane.tab || lane.sessionId || lane.id };
  // A queued lane has not been started yet, so its silence is expected.
  if (!lane.queued && !lane.connectedAt && Number.isFinite(started) && now - started >= NOT_REPORTING_AFTER) {
    const cause = lane.turnSeen
      ? "the session is running but has not loaded the lane tools"
      : "a folder trust prompt, a harness that is missing or signed out, or a crash at start";
    return { category: "outside", word: "Not reporting", inbox: true, notReporting: true, cause, where: lane.tab || lane.sessionId || lane.id };
  }
  if (open) {
    const word = open.category === "authorization" ? open.needs || "Needs approval" : open.category === "outside" ? "Needs outside action" : "Needs judgment";
    return { category: open.category, word, inbox: true };
  }
  if (lane.recovery?.needs === "outside") return { category: "outside", word: "Needs outside action", inbox: true, recovery: lane.recovery };
  if ((lane.recovery?.attempts ?? 0) >= RECOVERY_LIMIT) return { category: "judgment", word: "Needs judgment", inbox: true, recovery: lane.recovery, escalated: true };
  // A lane holding its open pull request ends its turn between rechecks on purpose; Stalled still catches one that stops waking.
  if (lane.turnEndedAt && !lane.waiting && lane.phase !== "PR open" && at(lane.turnEndedAt) >= (at(lane.lastAskAt) || 0)) {
    return { category: "judgment", word: "Needs judgment", inbox: true, stoppedWithoutReason: true, lastMessage: lane.lastMessage ?? null };
  }
  const waitsOn = (lane.dependsOn ?? []).filter((dep) => !dep.merged);
  if (waitsOn.length || lane.queued) return { category: "dependency", word: "Queued", inbox: false, waitsOn: waitsOn.map((dep) => dep.title || dep.id) };
  // A lane counts as running while its lane tools are connected: once they disconnect and the session shows no activity since, it has stopped working now, not in 20 minutes.
  const disconnected = at(lane.disconnectedAt);
  if (!lane.waiting && Number.isFinite(disconnected) && !(at(lane.connectedAt) > disconnected) && !(lastEvent > disconnected)) {
    return { category: "recovering", word: "Stalled", inbox: false, stalled: true, disconnected: true, cause: `its lane tools disconnected (${lane.stopReason || "terminal closed"})` };
  }
  if (!lane.waiting && Number.isFinite(lastEvent) && now - lastEvent >= STALLED_AFTER) {
    return { category: "recovering", word: "Stalled", inbox: false, stalled: true, quietSince: new Date(lastEvent).toISOString(), cause: `no report for ${Math.round((now - lastEvent) / 60000)} minutes` };
  }
  if (lane.recovery && lane.recovery.attempts > 0) return { category: "recovering", word: "Recovering", inbox: false, recovery: lane.recovery };
  return { category: "moving", word: "Moving", inbox: false };
}

// The board's attention, folded into the few states the sidebar footer names, in this order.
const COUNT_STATES = ["need you", "working", "stalled", "queued", "done"];
export function laneCounts(lanes) {
  const counts = Object.fromEntries(COUNT_STATES.map((state) => [state, 0]));
  for (const lane of lanes) {
    const attention = lane.attention ?? {};
    const state = attention.inbox ? "need you"
      : attention.category === "done" ? "done"
        : attention.category === "dependency" ? "queued"
          : attention.stalled ? "stalled"
            : "working";
    counts[state] += 1;
  }
  const parts = COUNT_STATES.filter((state) => counts[state]).map((state) => `${counts[state]} ${state}`);
  const text = `${lanes.length} ${lanes.length === 1 ? "lane" : "lanes"}${parts.length ? `: ${parts.join(", ")}` : ""}`;
  return { total: lanes.length, ...counts, text };
}

// ---------- tracker ----------

export const STAGES = ["Doing", "Testing", "Accepting"];

// A reported pull request as { number, url }: a number, a link or an object with either.
export function prOf(value) {
  if (value === undefined || value === null || value === "") return null;
  const url = typeof value === "object" ? (typeof value.url === "string" ? value.url : null) : typeof value === "string" && /^https?:/.test(value) ? value : null;
  const raw = typeof value === "object" ? value.number : url ? url.match(/\/pull\/(\d+)/)?.[1] ?? url.match(/pullrequest\/(\d+)/i)?.[1] : value;
  const number = Number(String(raw ?? "").replace(/^#/, ""));
  return Number.isInteger(number) && number > 0 ? { number, url } : url ? { number: null, url } : null;
}

// The lane's own pull request in one of the given states, matched by number, link or branch.
// A branch outlives its lanes, so a branch alone counts only for a pull request opened at or after the lane started.
function ownPr(data, prs, startedAt, states) {
  const pr = prOf(data?.pr) ?? prOf(data?.prUrl);
  const branch = typeof data?.branch === "string" ? data.branch.trim() : "";
  const since = startedAt ? Date.parse(startedAt) : NaN;
  for (const candidate of prs ?? []) {
    if (!candidate || !states.includes(candidate.state)) continue;
    if (pr?.number && Number(candidate.number) === pr.number) return candidate;
    if (pr?.url && candidate.url === pr.url) return candidate;
  }
  if (!branch || !Number.isFinite(since)) return null;
  for (const candidate of prs ?? []) {
    if (!candidate || !states.includes(candidate.state) || candidate.head !== branch) continue;
    const opened = candidate.createdAt ? Date.parse(candidate.createdAt) : NaN;
    if (Number.isFinite(opened) && opened >= since) return candidate;
  }
  return null;
}

// The merged pull request that delivered a lane; open and closed ones do not count.
export function mergedPr(data, prs, startedAt) {
  return ownPr(data, prs, startedAt, ["merged"]);
}

// The lane's pull request as the code host shows it, open or merged; one closed without merging does not count.
export function verifiedPr(data, prs, startedAt) {
  return ownPr(data, prs, startedAt, ["open", "merged"]);
}

export function laneStage(lane) {
  if (lane.merged && lane.verified) return "Accepting";
  const writingSpec = lane.phase === "Specify" || lane.phase === "Review spec";
  if ((lane.testing && !writingSpec) || lane.phase === "Spar" || lane.phase === "PR open" || lane.phase === "Done") return "Testing";
  return "Doing";
}

// Where one work item should be: the stage of its least advanced open lane, never backward and never to Done.
export function itemMove({ state, lanes, mapping }) {
  if (!mapping || !lanes?.length) return null;
  const open = lanes.filter((lane) => !lane.endedAt);
  const counted = open.length ? open : lanes;
  const target = Math.min(...counted.map((lane) => STAGES.indexOf(laneStage(lane))));
  const stateOf = (stage) => mapping[stage];
  const current = STAGES.findIndex((stage) => stateOf(stage) === state);
  if (mapping.Done && state === mapping.Done) return null;
  if (Array.isArray(mapping.beyond) && mapping.beyond.includes(state)) return null;
  if (current >= target) return null;
  const to = stateOf(STAGES[target]);
  return to && to !== mapping.Done ? { stage: STAGES[target], to } : null;
}

// ---------- ready messages ----------

export const DEFAULT_UPDATE = "Update for {date} ({name})\n\nDone:\n{done}\n\nPlanned:\n{planned}\n\nWaiting:\n{waiting}";

const bullets = (items) => (items?.length ? items.map((item) => `- ${item}`).join("\n") : "- Nothing");

export function reviewRequest({ colleague, title, url, summary }) {
  if (!text(colleague)) return null;
  const first = String(colleague).trim().split(/\s+/)[0];
  return `Hi ${first}, could you review "${title}"? ${summary ? `${summary} ` : ""}${url ?? ""}`.trim();
}

export function dailyUpdate(template, { done = [], planned = [], waiting = [], name = "", date = "" } = {}) {
  const fields = { done: bullets(done), planned: bullets(planned), waiting: bullets(waiting), name, date };
  return String(text(template) ? template : DEFAULT_UPDATE).replace(/\{(done|planned|waiting|name|date)\}/g, (_, key) => fields[key]);
}

// ---------- the store ----------

const SCHEMA = `
CREATE TABLE IF NOT EXISTS lanes (
  id TEXT PRIMARY KEY, repo TEXT, title TEXT, harness TEXT, session_id TEXT, worktree TEXT, tab TEXT,
  started_at TEXT NOT NULL, ended_at TEXT, connected_at TEXT, disconnected_at TEXT, stop_reason TEXT,
  last_seq INTEGER NOT NULL DEFAULT 0, last_event_at TEXT, waiting INTEGER NOT NULL DEFAULT 0,
  turn_seen INTEGER NOT NULL DEFAULT 0, turn_ended_at TEXT, last_message TEXT,
  phase TEXT, attempt INTEGER NOT NULL DEFAULT 1, revision TEXT, completed_at TEXT,
  depends_on TEXT NOT NULL DEFAULT '[]', work_items TEXT NOT NULL DEFAULT '[]', recovery TEXT, open_request TEXT, last_ask_at TEXT, data TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, lane TEXT NOT NULL, seq INTEGER NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, body TEXT NOT NULL,
  UNIQUE (lane, seq)
);
CREATE TABLE IF NOT EXISTS held (lane TEXT NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (lane, seq));
CREATE TABLE IF NOT EXISTS phases (lane TEXT NOT NULL, seq INTEGER NOT NULL, phase TEXT NOT NULL, attempt INTEGER NOT NULL, by TEXT, at TEXT NOT NULL, PRIMARY KEY (lane, seq));
CREATE TABLE IF NOT EXISTS decisions (
  id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, lane TEXT NOT NULL, kind TEXT NOT NULL, revision TEXT NOT NULL, attempt INTEGER NOT NULL,
  answer TEXT NOT NULL, note TEXT, source TEXT NOT NULL, device TEXT, state TEXT NOT NULL, request_seq INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS decision_log (decision TEXT NOT NULL, state TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS moves (item TEXT NOT NULL, lane TEXT, from_state TEXT, to_state TEXT NOT NULL, by TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS feed (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, lane TEXT, body TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

const json = (value, fallback) => { try { return value == null ? fallback : JSON.parse(value); } catch { return fallback; } };
const HANDABLE = ["authorized", "dispatched"];

function laterThan(value, reference) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  const base = Date.parse(reference);
  return !Number.isFinite(base) || time > base;
}

// Lane times compare as strings in SQL and on the board, so every stored start time is UTC.
function utc(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
const FEED_KEEP = 5000;

export function openStore(file, { clock = () => Date.now(), onChange = () => {} } = {}) {
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2000;");
  db.exec(SCHEMA);
  // Stores made before decisions named the paired phone gain the column.
  if (!db.prepare("PRAGMA table_info(decisions)").all().some((column) => column.name === "device")) db.exec("ALTER TABLE decisions ADD COLUMN device TEXT");
  if (!db.prepare("PRAGMA table_info(decisions)").all().some((column) => column.name === "escalation")) db.exec("ALTER TABLE decisions ADD COLUMN escalation INTEGER");
  for (const column of ["alive_at", "waited_at", "main_turn_ended_at"]) {
    if (!db.prepare("PRAGMA table_info(lanes)").all().some((existing) => existing.name === column)) db.exec(`ALTER TABLE lanes ADD COLUMN ${column} TEXT`);
  }
  for (const row of db.prepare("SELECT id, started_at FROM lanes WHERE started_at NOT LIKE '%Z'").all()) {
    const fixed = utc(row.started_at);
    if (fixed) db.prepare("UPDATE lanes SET started_at = ? WHERE id = ?").run(fixed, row.id);
  }
  const iso = () => new Date(clock()).toISOString();
  const q = (sql) => db.prepare(sql);
  const tx = (fn) => (...args) => {
    db.exec("BEGIN IMMEDIATE");
    try { const value = fn(...args); db.exec("COMMIT"); return value; } catch (error) { db.exec("ROLLBACK"); throw error; }
  };

  const feed = (type, lane, body) => {
    const row = q("INSERT INTO feed (type, lane, body, at) VALUES (?, ?, ?, ?) RETURNING id").get(type, lane ?? null, JSON.stringify(body ?? {}), iso());
    q("DELETE FROM feed WHERE id <= ?").run(row.id - FEED_KEEP);
    onChange({ id: row.id, type, lane, body });
    return row.id;
  };

  const laneRow = (id) => q("SELECT * FROM lanes WHERE id = ?").get(id);
  const laneOut = (row) => row && ({
    id: row.id, repo: row.repo, title: row.title, harness: row.harness, sessionId: row.session_id, worktree: row.worktree, tab: row.tab,
    startedAt: row.started_at, endedAt: row.ended_at, connectedAt: row.connected_at, disconnectedAt: row.disconnected_at, stopReason: row.stop_reason,
    connected: Boolean(row.connected_at) && (!row.disconnected_at || row.disconnected_at < row.connected_at),
    lastSeq: row.last_seq, lastEventAt: row.last_event_at, aliveAt: row.alive_at ?? null, waiting: Boolean(row.waiting), turnSeen: Boolean(row.turn_seen), turnEndedAt: row.turn_ended_at,
    mainTurnEndedAt: row.main_turn_ended_at ?? null, lastMessage: row.last_message, phase: row.phase, attempt: row.attempt, revision: row.revision, completedAt: row.completed_at,
    dependsOn: json(row.depends_on, []), workItems: json(row.work_items, []), recovery: json(row.recovery, null), openRequest: json(row.open_request, null),
    lastAskAt: row.last_ask_at, data: json(row.data, {}),
  });
  const decisionOut = (row) => row && ({
    id: row.id, lane: row.lane, kind: row.kind, revision: row.revision, attempt: row.attempt, escalation: row.escalation ?? null, answer: row.answer, note: row.note, source: row.source,
    device: row.device ?? null, state: row.state, createdAt: row.created_at, updatedAt: row.updated_at,
    history: q("SELECT state, at FROM decision_log WHERE decision = ? ORDER BY rowid").all(row.id).map((entry) => ({ ...entry })),
  });
  const setDecision = (id, state) => {
    const at = iso();
    q("UPDATE decisions SET state = ?, updated_at = ? WHERE id = ?").run(state, at, id);
    q("INSERT INTO decision_log (decision, state, at) VALUES (?, ?, ?)").run(id, state, at);
    const row = q("SELECT * FROM decisions WHERE id = ?").get(id);
    feed("decision", row.lane, decisionOut(row));
    return row;
  };

  // Foreman's record of a lane it started. Reports from lanes not in this record are refused.
  const registerLane = tx((lane) => {
    if (!lane || !LANE_ID.test(String(lane.id ?? ""))) throw new Error("A lane needs an id of letters, digits, dot, colon, dash or underscore.");
    if (lane.repo != null && (typeof lane.repo !== "string" || !REPO_KEY.test(lane.repo))) throw new Error("The repository key is not valid: use lowercase letters, digits, dot or dash.");
    const existing = laneRow(lane.id);
    // A queued lane's start time is set again when Foreman starts it, so the 2-minute rule counts from the launch.
    const starting = existing && json(existing.data, {}).queued && !lane.data?.queued;
    const startedAt = starting ? utc(lane.startedAt) ?? iso() : existing?.started_at ?? utc(lane.startedAt) ?? iso();
    q(`INSERT INTO lanes (id, repo, title, harness, session_id, worktree, tab, started_at, depends_on, work_items, data)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, repo = excluded.repo, title = excluded.title, harness = excluded.harness, session_id = excluded.session_id,
       worktree = excluded.worktree, tab = excluded.tab, depends_on = excluded.depends_on, work_items = excluded.work_items, data = excluded.data, ended_at = NULL`)
      .run(lane.id, lane.repo ?? null, lane.title ?? lane.id, lane.harness ?? null, lane.sessionId ?? null, lane.worktree ?? null, lane.tab ?? null, startedAt,
        JSON.stringify(lane.dependsOn ?? []), JSON.stringify(lane.workItems ?? []), JSON.stringify(lane.data ?? {}));
    const out = laneOut(laneRow(lane.id));
    feed("lane", lane.id, out);
    return out;
  });

  // Applying one report in sequence order. Callers hold the transaction.
  const apply = (lane, report) => {
    const at = report.at ?? iso();
    q("INSERT INTO events (lane, seq, kind, at, body) VALUES (?, ?, ?, ?, ?)").run(lane.id, report.seq, report.kind, at, JSON.stringify(report));
    const set = { last_seq: report.seq, last_event_at: at };
    // One sentence of what the lane is doing now, kept until the next report that says.
    const data = { ...json(lane.data, {}) };
    let dataChanged = false;
    if (text(report.doing)) Object.assign(data, { doing: report.doing.trim().slice(0, 300), doingAt: at }), (dataChanged = true);
    // The branch and pull request let the server read the lane's merge from the code host.
    if (text(report.branch)) Object.assign(data, { branch: report.branch.trim() }), (dataChanged = true);
    // A later report that names the pull request only by number or only by link keeps what an earlier one gave.
    const pr = prOf(report.pr);
    if (pr) {
      const before = prOf(data.pr);
      const same = !before || !pr.number || !before.number || before.number === pr.number;
      Object.assign(data, { pr: same ? { number: pr.number ?? before?.number ?? null, url: pr.url ?? before?.url ?? null } : pr });
      dataChanged = true;
    }
    // The colleague the lane named for its review request.
    if (text(report.reviewer)) Object.assign(data, { reviewer: report.reviewer.trim().slice(0, 100) }), (dataChanged = true);
    // The parent work item groups the lane under it, whichever tracker holds it.
    if (text(report.parent)) Object.assign(data, { parent: report.parent.trim().slice(0, 200) }), (dataChanged = true);
    // The checks that exercise the lane's change; the latest list replaces the earlier one and an empty list clears it.
    if (Array.isArray(report.relevantChecks)) {
      Object.assign(data, { relevantChecks: report.relevantChecks.filter(text).map((item) => item.trim().slice(0, 200)).slice(0, 30) });
      dataChanged = true;
    }
    // The latest list of review sites replaces the earlier one; an empty list clears it.
    if (Array.isArray(report.sites)) Object.assign(data, { sites: cleanSites(report.sites), sitesAt: at }), (dataChanged = true);
    if (report.kind === "phase") {
      const attempt = Number.isInteger(report.attempt) ? report.attempt : lane.attempt;
      set.phase = report.phase;
      set.attempt = attempt;
      if (report.revision !== undefined) set.revision = String(report.revision);
      set.recovery = null;
      set.turn_ended_at = null;
      // A new revision or attempt supersedes the request the lane raised for the earlier one.
      const binds = json(lane.open_request, null)?.binds;
      if (binds && ((report.revision !== undefined && String(report.revision) !== String(binds.revision)) || (Number.isInteger(report.attempt) && report.attempt !== binds.attempt))) {
        set.open_request = null;
      }
      if (report.testing !== undefined) Object.assign(data, { testing: Boolean(report.testing) }), (dataChanged = true);
      q("INSERT OR IGNORE INTO phases (lane, seq, phase, attempt, by, at) VALUES (?, ?, ?, ?, ?, ?)").run(lane.id, report.seq, report.phase, attempt, report.by ?? null, at);
      for (const row of q("SELECT id FROM decisions WHERE lane = ? AND state = 'applied'").all(lane.id)) setDecision(row.id, "confirmed");
    } else if (report.kind === "decision") {
      const request = { seq: report.seq, at, ...report };
      set.open_request = JSON.stringify(request);
      set.last_ask_at = at;
      if (report.binds?.revision !== undefined) set.revision = String(report.binds.revision);
      set.turn_ended_at = null;
    } else if (report.kind === "completion") {
      set.completed_at = at;
      set.open_request = null;
      set.last_ask_at = at;
    } else if (report.kind === "recovery") {
      const before = json(lane.recovery, null);
      // Earlier attempts stay listed, so an escalated recovery shows everything that was tried.
      const history = before?.attempts ? [...(before.history ?? []), { attempts: before.attempts, what: before.what ?? null, fix: before.fix ?? null, at: before.at ?? null }].slice(-10) : [];
      const attempts = Number.isInteger(report.attempts) ? report.attempts : (before?.attempts ?? 0) + 1;
      const needs = report.needs ?? null;
      // Each time the recovery comes to need the person counts once and never resets, so a retry binds to its own escalation.
      if (needsPerson({ attempts, needs }) && !needsPerson(before)) Object.assign(data, { escalations: (data.escalations ?? 0) + 1 }), (dataChanged = true);
      set.recovery = JSON.stringify({
        attempts, what: report.what ?? before?.what ?? null, fix: report.fix ?? null, needs, at, history, escalation: data.escalations ?? 0,
      });
    } else if (report.kind === "applied") {
      const decision = q("SELECT * FROM decisions WHERE id = ? AND lane = ?").get(report.decision, lane.id);
      if (decision && ["dispatched", "received"].includes(decision.state)) {
        if (decision.state === "dispatched") setDecision(decision.id, "received");
        setDecision(decision.id, "applied");
      }
      if (decision?.kind === "retry") set.recovery = JSON.stringify({ ...json(lane.recovery, {}), needs: null, attempts: 0 });
      else set.open_request = null;
      // The lane is working on the answer, so a turn end seen while the person decided no longer holds it in the Inbox.
      set.turn_ended_at = null;
    } else if (report.kind === "ended") {
      set.ended_at = at;
    } else if (report.kind === "repair") {
      const key = repairKey(report);
      Object.assign(data, { repairs: { ...data.repairs, [key]: (data.repairs?.[key] ?? 0) + 1 } }), (dataChanged = true);
    }
    if (dataChanged) set.data = JSON.stringify(data);
    const columns = Object.keys(set);
    q(`UPDATE lanes SET ${columns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`).run(...columns.map((column) => set[column]), lane.id);
    feed("event", lane.id, { seq: report.seq, kind: report.kind, at, report });
  };

  // Reports arrive with the lane identity from its kickoff and a sequence number. Repeats are ignored, early arrivals wait for the gap to fill.
  const report = tx((input) => {
    const check = validateReport(input);
    if (!check.ok) return { ok: false, refused: true, missing: check.missing, message: check.message };
    const lane = laneRow(input.lane);
    if (!lane) return { ok: false, refused: true, message: `Report refused: Foreman has no record of a lane named ${input.lane}. Use the lane identity from your kickoff.` };
    const stored = input.seq <= lane.last_seq
      ? q("SELECT body FROM events WHERE lane = ? AND seq = ?").get(input.lane, input.seq)
      : q("SELECT body FROM held WHERE lane = ? AND seq = ?").get(input.lane, input.seq);
    if (input.seq <= lane.last_seq || stored) {
      // A repeat carries the same report; different content under a held number would be lost, so it is refused for renumbering.
      if (stored && sameReport(JSON.parse(stored.body), input)) return { ok: true, duplicate: true, lastSeq: lane.last_seq };
      if (!stored) return { ok: true, duplicate: true, lastSeq: lane.last_seq };
      const top = Math.max(lane.last_seq, q("SELECT MAX(seq) AS seq FROM held WHERE lane = ?").get(input.lane)?.seq ?? 0);
      return { ok: false, error: "seq-conflict", lastSeq: lane.last_seq, nextSeq: top + 1, message: `Report ${input.seq} differs from the report already held under that number. Send it as ${top + 1}.` };
    }
    if (input.kind === "repair") {
      // Rounds already applied plus rounds waiting for an earlier number, so an early report cannot slip past the limit.
      const key = repairKey(input);
      const waiting = q("SELECT body FROM held WHERE lane = ?").all(input.lane).filter((row) => { const r = JSON.parse(row.body); return r.kind === "repair" && repairKey(r) === key; }).length;
      if ((json(lane.data, {}).repairs?.[key] ?? 0) + waiting >= REPAIR_LIMIT) {
        return { ok: false, refused: true, error: "repair-limit", finding: key, message: `Report refused: this would be repair round ${REPAIR_LIMIT + 1} on finding ${key}. Do not repair it again. It is now the person's decision: report a decision request with your recommendation, then hold.` };
      }
    }
    if (input.seq > lane.last_seq + 1) {
      q("INSERT INTO held (lane, seq, body, at) VALUES (?, ?, ?, ?)").run(input.lane, input.seq, JSON.stringify(input), iso());
      return { ok: true, held: true, lastSeq: lane.last_seq };
    }
    apply(lane, input);
    let next = input.seq + 1;
    for (;;) {
      const early = q("SELECT body FROM held WHERE lane = ? AND seq = ?").get(input.lane, next);
      if (!early) break;
      q("DELETE FROM held WHERE lane = ? AND seq = ?").run(input.lane, next);
      apply(laneRow(input.lane), JSON.parse(early.body));
      next += 1;
    }
    // A report means the lane tools are connected.
    if (!laneOut(laneRow(input.lane)).connected) q("UPDATE lanes SET connected_at = ?, disconnected_at = NULL, stop_reason = NULL WHERE id = ?").run(iso(), input.lane);
    q("UPDATE lanes SET turn_seen = 1 WHERE id = ?").run(input.lane);
    return { ok: true, lastSeq: next - 1 };
  });

  // A decision is recorded and authorized before anything is sent. A repeat returns the existing record; a superseded revision is refused.
  const decide = tx(({ lane: laneId, kind, revision, attempt, escalation, answer, note = null, source, device = null }) => {
    if (!["pc", "phone"].includes(source)) return { ok: false, error: "unauthorized", message: "Only the PC page or a paired phone can record a decision." };
    const lane = laneRow(laneId);
    if (!lane) return { ok: false, error: "unknown-lane", message: `No lane named ${laneId}.` };
    const open = json(lane.open_request, null);
    // A retry answers a recovery that needs the person: it binds to the lane's revision, the recovery attempt it follows and the escalation it answers.
    const recovery = json(lane.recovery, null);
    const epoch = kind === "retry" ? (Number.isInteger(escalation) ? escalation : recovery?.escalation ?? 0) : null;
    const key = kind === "retry" ? `${laneId}|${kind}|${revision}|${attempt}|e${epoch}` : `${laneId}|${kind}|${revision}|${attempt}`;
    // The answer already recorded for this request stays the answer, after the lane applied it too, while the lane is still on that revision.
    const existing = q("SELECT * FROM decisions WHERE key = ?").get(key)
      ?? (kind === "retry" && epoch === 0 ? q("SELECT * FROM decisions WHERE key = ?").get(`${laneId}|${kind}|${revision}|${attempt}`) : undefined);
    if (existing && (lane.revision == null || String(lane.revision) === existing.revision)) return { ok: true, repeat: true, decision: decisionOut(existing) };
    const binds = kind === "retry"
      ? (needsPerson(recovery) ? { kind: "retry", revision: lane.revision ?? "none", attempt: recovery.attempts ?? 0, escalation: recovery.escalation ?? 0 } : null)
      : open?.binds;
    if (!binds || binds.kind !== kind || String(binds.revision) !== String(revision) || binds.attempt !== attempt
      || (kind === "retry" && binds.escalation !== epoch)
      || (lane.revision != null && String(lane.revision) !== String(revision))) {
      return { ok: false, error: "stale", message: `Stale: the lane is waiting on ${binds ? `${binds.kind} for revision ${binds.revision}, attempt ${binds.attempt}` : "no decision"}, so nothing was sent.` };
    }
    const id = randomUUID();
    const at = iso();
    q("INSERT INTO decisions (id, key, lane, kind, revision, attempt, escalation, answer, note, source, device, state, request_seq, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?, ?, ?)")
      .run(id, key, laneId, kind, String(revision), attempt, epoch, String(answer), note, source, source === "phone" && typeof device === "string" ? device.slice(0, 120) : null, kind === "retry" ? null : open?.seq ?? null, at, at);
    q("INSERT INTO decision_log (decision, state, at) VALUES (?, 'recorded', ?)").run(id, at);
    const row = setDecision(id, "authorized");
    return { ok: true, decision: decisionOut(row) };
  });

  // The lane's wait takes one decision. A decision it has received is never handed over again, even after a resume.
  const take = tx((laneId) => {
    const row = q(`SELECT * FROM decisions WHERE lane = ? AND state IN (${HANDABLE.map(() => "?").join(", ")}) ORDER BY created_at LIMIT 1`).get(laneId, ...HANDABLE);
    if (!row) return null;
    return decisionOut(row.state === "dispatched" ? row : setDecision(row.id, "dispatched"));
  });

  const received = tx((laneId, id) => {
    const row = q("SELECT * FROM decisions WHERE id = ? AND lane = ?").get(id, laneId);
    if (!row) return null;
    return decisionOut(row.state === "dispatched" ? setDecision(id, "received") : row);
  });

  const setWaiting = tx((laneId, waiting, reason = null) => {
    const lane = laneRow(laneId);
    if (!lane) return null;
    const at = iso();
    if (waiting) {
      if (!laneOut(lane).connected) q("UPDATE lanes SET connected_at = ?, disconnected_at = NULL WHERE id = ?").run(at, laneId);
      q("UPDATE lanes SET waiting = 1, alive_at = ?, waited_at = ?, main_turn_ended_at = NULL, stop_reason = NULL, turn_ended_at = NULL WHERE id = ?").run(at, at, laneId);
    } else q("UPDATE lanes SET waiting = 0, alive_at = ?, waited_at = ?, main_turn_ended_at = NULL, stop_reason = COALESCE(?, stop_reason) WHERE id = ?").run(at, at, reason, laneId);
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // The lane tools say when they connect and disconnect; a lane counts as running while they are connected.
  const connection = tx((laneId, connected, reason = null) => {
    const lane = laneRow(laneId);
    if (!lane) return null;
    const at = iso();
    if (connected) q("UPDATE lanes SET connected_at = ?, disconnected_at = NULL, stop_reason = NULL WHERE id = ?").run(at, laneId);
    else {
      q("UPDATE lanes SET disconnected_at = ?, waiting = 0, stop_reason = ? WHERE id = ?").run(at, reason ?? "terminal closed", laneId);
      // The lane went away holding what it was handed: that is uncertain and is never sent again on its own, even after a resume.
      for (const row of q("SELECT id FROM decisions WHERE lane = ? AND state IN ('dispatched', 'received', 'applied')").all(laneId)) setDecision(row.id, "uncertain");
    }
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // What the collector observed in the session's history. A turn the history shows open again clears an earlier turn end, and a permission
  // prompt waiting for an answer is kept until the history shows it answered.
  const observe = tx((laneId, { turnSeen, turnEndedAt, mainTurnEndedAt, lastMessage, permission, subagents, activeAt } = {}) => {
    let lane = laneRow(laneId);
    if (!lane) return null;
    // Work in the session history keeps the lane alive without a feed entry, so a busy subagent does not flood the feed.
    const active = Date.parse(activeAt);
    if (Number.isFinite(active) && !(Date.parse(lane.alive_at) >= active)) {
      q("UPDATE lanes SET alive_at = ? WHERE id = ?").run(new Date(active).toISOString(), laneId);
      lane = laneRow(laneId);
    }
    const kept = json(lane.data, {}).subagents ?? [];
    const known = new Set(kept.map((entry) => entry.id));
    const added = (Array.isArray(subagents) ? subagents : []).filter((entry) => entry?.id && !known.has(entry.id));
    const ended = turnEndedAt && (!lane.last_event_at || turnEndedAt > lane.last_event_at) ? turnEndedAt : null;
    const nextEnded = turnEndedAt === undefined ? lane.turn_ended_at : ended ?? (turnEndedAt === null ? null : lane.turn_ended_at);
    const data = json(lane.data, {});
    const nextPermission = permission === undefined ? data.permission ?? null : permission;
    // The lane's own turn end counts only after its last wait: one from before then says nothing about the lane now.
    const nextMain = mainTurnEndedAt === undefined ? lane.main_turn_ended_at ?? null
      : mainTurnEndedAt && laterThan(mainTurnEndedAt, lane.waited_at) ? new Date(Date.parse(mainTurnEndedAt)).toISOString() : null;
    const changed = (turnSeen && !lane.turn_seen) || (nextEnded ?? null) !== (lane.turn_ended_at ?? null) || nextMain !== (lane.main_turn_ended_at ?? null)
      || JSON.stringify(nextPermission ?? null) !== JSON.stringify(data.permission ?? null) || added.length > 0;
    if (!changed) return laneOut(lane);
    if (nextPermission) data.permission = nextPermission;
    else delete data.permission;
    if (added.length) data.subagents = [...kept, ...added].slice(-20);
    q("UPDATE lanes SET turn_seen = MAX(turn_seen, ?), turn_ended_at = ?, main_turn_ended_at = ?, last_message = COALESCE(?, last_message), data = ? WHERE id = ?")
      .run(turnSeen ? 1 : 0, nextEnded ?? null, nextMain, lastMessage ?? null, JSON.stringify(data), laneId);
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // The code host shows the lane's pull request merged: the lane is merged and verified from then on.
  const markMerged = tx((laneId, pr) => {
    const lane = laneRow(laneId);
    if (!lane || !pr) return null;
    const data = json(lane.data, {});
    if (data.merged && data.verified) return laneOut(lane);
    Object.assign(data, { merged: true, verified: true, mergedPr: { number: pr.number ?? null, url: pr.url ?? null, mergedAt: pr.mergedAt ?? null } });
    q("UPDATE lanes SET data = ? WHERE id = ?").run(JSON.stringify(data), laneId);
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // The code host shows the lane's own pull request open: the lane is verified, not merged, so nothing waiting on it starts yet.
  const markVerified = tx((laneId, pr) => {
    const lane = laneRow(laneId);
    if (!lane || !pr) return null;
    const data = json(lane.data, {});
    if (data.verified) return laneOut(lane);
    Object.assign(data, { verified: true, verifiedPr: { number: pr.number ?? null, url: pr.url ?? null } });
    q("UPDATE lanes SET data = ? WHERE id = ?").run(JSON.stringify(data), laneId);
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // The lane vanished before confirming: what it was handed is uncertain and is never sent again on its own.
  const vanish = tx((laneId, reason = "session gone") => {
    if (!laneRow(laneId)) return null;
    q("UPDATE lanes SET ended_at = COALESCE(ended_at, ?), stop_reason = ?, waiting = 0 WHERE id = ?").run(iso(), reason, laneId);
    for (const row of q("SELECT id FROM decisions WHERE lane = ? AND state IN ('dispatched', 'received', 'applied')").all(laneId)) setDecision(row.id, "uncertain");
    const out = laneOut(laneRow(laneId));
    feed("lane", laneId, out);
    return out;
  });

  // After a restart no lane tools are connected until they reconnect, and nobody is waiting.
  const restarted = tx(() => {
    const at = iso();
    q("UPDATE lanes SET disconnected_at = ?, stop_reason = 'PC restarted', waiting = 0 WHERE ended_at IS NULL AND connected_at IS NOT NULL AND (disconnected_at IS NULL OR disconnected_at < connected_at)").run(at);
    q("UPDATE lanes SET waiting = 0").run();
    feed("restart", null, { at });
  });

  const defer = (laneId, until) => {
    if (!laneRow(laneId)) return null;
    const all = meta("deferred") ?? {};
    const now = clock();
    for (const [key, value] of Object.entries(all)) if (Date.parse(value) <= now) delete all[key];
    if (until) all[laneId] = until; else delete all[laneId];
    meta("deferred", all);
    feed("lane", laneId, { deferredUntil: until ?? null });
    return until ?? null;
  };
  const deferredUntil = (laneId) => {
    const until = (meta("deferred") ?? {})[laneId];
    return until && Date.parse(until) > clock() ? until : null;
  };
  // Items only Foreman's status file knows about have no lane in the store, so they are deferred by the page's item key.
  const deferNeed = (key, until) => {
    const all = meta("deferred-needs") ?? {};
    const now = clock();
    for (const [k, value] of Object.entries(all)) if (Date.parse(value) <= now) delete all[k];
    if (until) all[key] = until; else delete all[key];
    meta("deferred-needs", all);
    return until ?? null;
  };
  const deferredNeeds = () => {
    const now = clock();
    return Object.fromEntries(Object.entries(meta("deferred-needs") ?? {}).filter(([, until]) => Date.parse(until) > now));
  };

  const recordMove = tx(({ item, lane = null, from = null, to, by = "Foreman" }) => {
    const at = iso();
    q("INSERT INTO moves (item, lane, from_state, to_state, by, at) VALUES (?, ?, ?, ?, ?, ?)").run(String(item), lane, from, to, by, at);
    feed("move", lane, { item: String(item), from, to, by, at });
    return { item: String(item), lane, from, to, by, at };
  });

  const lanes = () => q("SELECT * FROM lanes ORDER BY started_at, id").all().map(laneOut);
  const lane = (id) => laneOut(laneRow(id));
  const events = (id, limit = 200) => q("SELECT seq, kind, at, body FROM events WHERE lane = ? ORDER BY seq DESC LIMIT ?").all(id, limit).reverse().map((row) => ({ seq: row.seq, kind: row.kind, at: row.at, report: json(row.body, {}) }));
  const phases = (id) => q("SELECT seq, phase, attempt, by, at FROM phases WHERE lane = ? ORDER BY seq").all(id).map((row) => ({ ...row }));
  const decisions = (id) => (id ? q("SELECT * FROM decisions WHERE lane = ? ORDER BY created_at").all(id) : q("SELECT * FROM decisions ORDER BY created_at").all()).map(decisionOut);
  const decision = (id) => decisionOut(q("SELECT * FROM decisions WHERE id = ?").get(id));
  const moves = (item) => (item ? q("SELECT * FROM moves WHERE item = ? ORDER BY rowid").all(String(item)) : q("SELECT * FROM moves ORDER BY rowid").all())
    .map((row) => ({ item: row.item, lane: row.lane, from: row.from_state, to: row.to_state, by: row.by, at: row.at }));
  const since = (id) => q("SELECT id, type, lane, body, at FROM feed WHERE id > ? ORDER BY id").all(Number(id) || 0).map((row) => ({ id: row.id, type: row.type, lane: row.lane, at: row.at, body: json(row.body, {}) }));
  const lastFeedId = () => q("SELECT COALESCE(MAX(id), 0) AS id FROM feed").get().id;
  const meta = (key, value) => {
    if (value === undefined) return json(q("SELECT value FROM meta WHERE key = ?").get(key)?.value, null);
    q("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(value));
    return value;
  };

  // How a decision reads on the page, including Not delivered yet with its reason.
  const delivery = (d, laneValue = lane(d.lane)) => {
    if (HANDABLE.includes(d.state) && laneValue && (!laneValue.connected || (laneValue.stopReason === "session taken over" && !laneValue.waiting))) {
      return { word: "Not delivered yet", reason: laneValue.stopReason ?? "terminal closed" };
    }
    // The terminal is open but the lane's own turn ended without calling wait (a resumed subagent may still keep the session busy): nothing takes it.
    if (HANDABLE.includes(d.state) && laneValue && !laneValue.waiting && laneValue.mainTurnEndedAt) {
      return { word: "Not delivered yet", reason: "its session ended its turn without calling wait", running: true };
    }
    if (d.state === "uncertain") return { word: "Uncertain", reason: laneValue?.stopReason ?? "the lane went away before confirming" };
    return { word: d.state[0].toUpperCase() + d.state.slice(1) };
  };

  // The spend lane's entry point: every lane's harness, session and phase timeline, and Foreman's own session.
  const spendContext = () => ({
    foreman: meta("foreman"),
    lanes: lanes().map((value) => ({
      id: value.id, title: value.title, repo: value.repo, harness: value.harness, sessionId: value.sessionId,
      startedAt: value.startedAt, endedAt: value.endedAt, workItems: value.workItems, completedAt: value.completedAt,
      phases: phases(value.id),
    })),
  });

  return {
    db, registerLane, report, decide, take, received, setWaiting, connection, observe, markMerged, markVerified, vanish, restarted, recordMove,
    lanes, lane, events, phases, decisions, decision, moves, since, lastFeedId, meta, delivery, spendContext, defer, deferredUntil, deferNeed, deferredNeeds,
    feed: (type, laneId, body) => feed(type, laneId, body),
    close: () => db.close(),
  };
}
