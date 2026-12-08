import { arr, endless, num, obj, str } from "./utils";
import { ago, parse, when } from "./format";

// ---------- constants ----------

export const MAX_TARGETS = 5;

export const PHASES = ["Specify", "Review spec", "Implement", "Spar", "PR open", "Done"] as const;
export const PHASE_EMPTY: Record<string, string> = {
  Specify: "Lanes start here when Foreman delegates work.",
  "Review spec": "Specifications wait here for your review.",
  Implement: "Approved specifications are built here.",
  Spar: "Changes are reviewed here until green.",
  "PR open": "Pull requests wait here for merge.",
  Done: "Merged and verified lanes land here.",
};

export type Tone = "red" | "amber" | "blue" | "emerald" | "muted";

export const ATTENTION: Record<string, { label: string; tone: Tone; needsYou: boolean }> = {
  authorization: { label: "Needs your authorization", tone: "red", needsYou: true },
  judgment: { label: "Needs your judgment", tone: "red", needsYou: true },
  outside: { label: "Needs action outside the session", tone: "red", needsYou: true },
  stalled: { label: "Stalled", tone: "amber", needsYou: true },
  recovering: { label: "Recovering", tone: "amber", needsYou: false },
  dependency: { label: "Queued", tone: "muted", needsYou: false },
  moving: { label: "Moving", tone: "blue", needsYou: false },
  done: { label: "Done", tone: "emerald", needsYou: false },
};

export const INBOX_GROUPS: [string, string][] = [
  ["authorization", "Needs your authorization"],
  ["judgment", "Needs your judgment"],
  ["outside", "Needs action outside the session"],
  ["stalled", "Stalled lanes"],
];

export const HOSTS: Record<string, string> = {
  "copilot-app": "Copilot app",
  "copilot-cli": "Copilot CLI",
  "claude-code": "Claude Code",
  unknown: "Unknown host",
};
export const hostName = (h: unknown) => HOSTS[str(h)] || str(h) || HOSTS.unknown;

export const STAGES: Record<string, { word: string; tone: Tone }> = {
  ready: { word: "Ready to merge", tone: "emerald" },
  review: { word: "In review", tone: "blue" },
  changes: { word: "Changes asked", tone: "amber" },
  blocked: { word: "Blocked", tone: "red" },
  draft: { word: "Draft", tone: "muted" },
  merged: { word: "Merged", tone: "emerald" },
  closed: { word: "Closed", tone: "muted" },
};
export const STAGE_ORDER = ["ready", "blocked", "changes", "review", "draft", "merged", "closed"];

export const CI: Record<string, { word: string; tone: Tone }> = {
  failing: { word: "Failing", tone: "red" },
  running: { word: "Running", tone: "blue" },
  passing: { word: "Passing", tone: "emerald" },
  none: { word: "No CI", tone: "muted" },
};

export const ACTIVITY: Record<string, string> = {
  busy: "Working",
  waiting: "Waiting for input",
  idle: "Idle",
  stopped: "Stopped",
  ended: "Ended",
};

export const SRC_STATES: Record<string, string> = {
  ok: "read",
  pending: "waiting for the first read",
  cached: "showing the last saved read",
  auth: "sign-in expired",
  rate: "rate limited",
  unconfigured: "not configured",
  failed: "read failed",
  unsupported: "not supported",
  "status-file": "from Foreman's status file",
  off: "turned off",
};

export const ROLES: Record<string, string> = {
  lanes: "Lane sessions",
  codeHost: "Code host",
  merged: "Merged changes",
  deploys: "Deploys",
  tracker: "Tracker",
};

export const COLUMNS: [string, string][] = [
  ["todo", "To do"],
  ["doing", "Doing"],
  ["testing", "Testing"],
  ["accepting", "Accepting"],
  ["blocked", "Blocked"],
  ["done", "Done"],
];
export const columnName = (c: unknown) => COLUMNS.find(([k]) => k === str(c))?.[1] || str(c);

export const VERBS: Record<string, { label: string; writes: string; never: string }> = {
  review: { label: "Start review lane", writes: "Starts a read-only Foreman lane that reads the change and runs its tests.", never: "Posts no review, comment or approval." },
  fix: { label: "Fix with Foreman", writes: "Starts a Foreman lane that may commit to your own change request and reply on threads it handled.", never: "Never approves, merges or pushes to someone else's branch." },
  "merge-when-ready": { label: "Merge when ready", writes: "Turns on the platform's auto-merge, so it merges once its required checks and approvals pass.", never: "Never bypasses required checks or approvals." },
  "move-to-accepting": { label: "Move to Accepting", writes: "Changes this work item's state to Accepting. Offered only after Verify passes.", never: "Changes no other field and adds no comment." },
  verify: { label: "Verify on the environment", writes: "Starts a lane that checks the item on the test environment, creating test data and removing it afterwards.", never: "Never deploys, and never moves the item without a separate confirmation." },
  "daily-update": { label: "Write my update", writes: "Writes a draft of your daily update to your private Foreman storage.", never: "Posts nothing and sends nothing to anyone." },
  connect: { label: "Set up connections", writes: "Asks Foreman to set up or repair this repository's connections (code host, tracker, deploys and team). Foreman writes the settings to its own profile for this repository.", never: "Stores no credentials, and this page posts no settings." },
  refresh: { label: "Ask Foreman to refresh lanes", writes: "Asks Foreman to refresh now, reading its lanes, checkpoints and observers.", never: "Changes nothing in any source." },
  "refresh-lane": { label: "Refresh this lane", writes: "Asks Foreman to read this lane's session and checkpoint again.", never: "Changes nothing in the lane." },
  "recover-lane": { label: "Recover lane", writes: "Asks Foreman to recover this lane's session, or to report why it cannot.", never: "A restart or other destructive step comes back to you as a decision." },
  "launch-lane": { label: "Launch this lane", writes: "Asks Foreman to start this prepared lane in its own session.", never: "Starts no other lane." },
  "review-new-head": { label: "Review the new head", writes: "Asks Foreman to review the change's latest push.", never: "Posts no review, comment or approval." },
  "recheck-environment": { label: "Recheck", writes: "Asks Foreman to check the local environment again.", never: "Installs and changes nothing." },
  "remove-worktree": { label: "Remove worktree", writes: "Asks Foreman to remove this worktree, which its status file marks removable.", never: "Removes no other worktree and deletes no branch." },
  ask: { label: "Ask Foreman", writes: "Sends these words to Foreman, which acts on them in its own session.", never: "Merges nothing, and a new lane's specification still waits for your approval." },
  "resume-lane": { label: "Open in session", writes: "Asks Foreman to bring this lane's session to the front, or to resume it in the same session if it has ended.", never: "Starts no second session for the lane and sends nothing to it." },
};

// ---------- state shapes ----------

export type Entry = { key: string; status: string; file: any; error?: string; view?: any };
export type State = {
  server?: any;
  repos: Entry[];
  lanes: any[];
  inbox: any[];
  footer: any;
  moves: any[];
  update: any;
  requests: any[];
  deferredNeeds?: Record<string, string>;
  recoveryLimit?: number;
  feedId?: number;
  chat?: any[];
};

export const entries = (s: State | null): Entry[] => arr<Entry>(s?.repos);
export const fileOf = (e: Entry | undefined | null) => (e && e.status === "ok" ? e.file : null);
export const viewOf = (e: Entry | undefined | null) => obj(e?.view) || {};
export const nameOf = (e: Entry) => str(fileOf(e)?.repo?.name) || e.key;
export const entryOf = (s: State | null, key: string) => entries(s).find((e) => e.key === key) || null;

export function sortedEntries(s: State | null) {
  const week = Date.now() - 7 * 86400000;
  const at = (e: Entry) => parse(fileOf(e)?.briefing?.at) ?? 0;
  return [...entries(s)].sort((a, b) => {
    const oa = at(a) < week ? 1 : 0;
    const ob = at(b) < week ? 1 : 0;
    return oa - ob || at(b) - at(a) || a.key.localeCompare(b.key);
  });
}

// ---------- lanes ----------

export const laneById = (s: State | null, id: string) => arr(s?.lanes).find((l) => l.id === id) || null;
// A stalled lane needs you too: it has stopped and only you can restart it.
export const needsYou = (l: any) => Boolean(ATTENTION[str(obj(l?.attention)?.category)]?.needsYou || (obj(l?.attention)?.stalled && !l?.endedAt));
export const foundByScan = (l: any) => !l.verified && !l.lastEventAt;
// A lane with no phase yet is shown in Specify, where every lane starts; its text says "Starting".
export const columnOf = (l: any) => (PHASES.includes(str(l.phase) as any) ? str(l.phase) : obj(l.attention)?.category === "done" ? "Done" : "Specify");
export const phaseText = (l: any) => str(l?.phase) || (obj(l?.attention)?.category === "done" ? "Done" : "Starting, in Specify");
export const recoveryLimit = (s: State | null) => num(s?.recoveryLimit) ?? 3;
export const startOrder = (a: any, b: any) => (parse(a.startedAt) ?? 0) - (parse(b.startedAt) ?? 0) || str(a.id).localeCompare(str(b.id));

export function laneStateBadge(l: any): { word: string; tone: Tone; icon: string } {
  const a = obj(l.attention) || {};
  const cat = str(a.category);
  if (a.stalled) return { word: "Stalled", tone: "amber", icon: "pause" };
  if (cat === "done") return { word: "Done", tone: "emerald", icon: "done" };
  if (cat === "dependency") return { word: "Queued", tone: "muted", icon: "queued" };
  if (cat === "recovering") return { word: str(a.word) || "Recovering", tone: "amber", icon: "recovering" };
  if (ATTENTION[cat]?.needsYou) return { word: str(a.word) || ATTENTION[cat].label, tone: "red", icon: cat === "outside" ? "outside" : "hand" };
  return { word: "Working", tone: "blue", icon: "working" };
}

export function laneDoing(l: any) {
  const a = obj(l.attention) || {};
  const deps = arr(l.dependsOn).filter((d: any) => !d.merged);
  if (str(l.doing)) return endless(l.doing);
  if (str(l.lastMessage)) return endless(l.lastMessage);
  if (a.category === "dependency") return deps.length ? "Foreman starts it when its dependency merges" : "Queued by Foreman, not started yet";
  return l.phase ? `In ${str(l.phase)}` : "Starting";
}

export const laneBranch = (l: any) => str(obj(l.data)?.branch);
const httpUrl = (v: unknown) => (/^https?:\/\//i.test(str(v)) ? str(v) : "");

// The lane's pull request from whatever it reported: a number, a link or an object, or the merged record.
export function lanePr(l: any): { number: string; url: string; merged: boolean; mergedAt: string } | null {
  const d = obj(l?.data) || {};
  const m = obj(d.mergedPr);
  let number = "";
  let url = "";
  for (const c of [d.pr, d.prUrl, m]) {
    if (c == null) continue;
    if (obj(c)) {
      number ||= str(c.number).replace(/^#/, "");
      url ||= httpUrl(c.url);
    } else if (/^#?\d+$/.test(str(c))) number ||= str(c).replace(/^#/, "");
    else if (httpUrl(c)) {
      url ||= str(c);
      const n = str(c).match(/\/(?:pull|pullrequest|merge_requests)\/(\d+)/i);
      if (n) number ||= n[1];
    }
  }
  if (!number && !url) return null;
  return { number, url, merged: Boolean(l?.merged || m), mergedAt: str(m?.mergedAt) };
}

// What a waiting permission prompt asks to do, in the lane's own words when it gave them.
export function permissionText(p: any) {
  const x = obj(p);
  if (!x) return "";
  return endless(x.intention) || (str(x.kind) ? `use ${str(x.kind).replace(/[-_]/g, " ")}` : "");
}

// ---------- inbox ----------

export const isDeferred = (i: any) => (parse(i.deferredUntil) ?? 0) > Date.now();
// An open question the person already answered stays with the lane until it applies the answer, but no longer needs the person.
const answeredAlready = (i: any) => {
  const d = answeredFor(i, bindsOf(i));
  return Boolean(d) && !uncertain(d);
};
export const inboxItems = (s: State | null, deferred = false) => arr(s?.inbox).filter((i) => isDeferred(i) === deferred && !answeredAlready(i));
export const inboxFor = (s: State | null, lane: string) => arr(s?.inbox).find((i) => i.lane === lane) || null;

export const KINDS: Record<string, [string, number]> = {
  blocked: ["Blocked", 0],
  "lane-failed": ["Lane failed", 0],
  "ci-failing": ["CI failing", 1],
  "service-down": ["Service down", 1],
  decision: ["Decision", 2],
  "re-review": ["Re-review", 3],
};
export const RED = new Set(["blocked", "lane-failed", "ci-failing"]);
export const kindOf = (item: any): [string, number] => KINDS[str(item.kind)] || [str(item.kind) || "Item", 4];
export const needKey = (repo: string, item: any) => `${repo}|${str(item.kind)}|${str(item.lane)}|${str(item.title)}`;

// Items only Foreman's status file knows about, for lanes the store does not hold. Each carries its key and any deferral the server keeps for it.
export function allFileNeeds(s: State | null) {
  const held = new Set(arr(s?.lanes).map((l) => l.id));
  const out: { repo: string; item: any; key: string }[] = [];
  for (const e of entries(s)) for (const item of arr(fileOf(e)?.attention)) {
    if (held.has(item.lane)) continue;
    const key = needKey(e.key, item);
    out.push({ repo: e.key, key, item: { ...item, needKey: key, deferredUntil: s?.deferredNeeds?.[key] ?? null } });
  }
  return out.sort((a, b) => kindOf(a.item)[1] - kindOf(b.item)[1] || (parse(a.item.since || a.item.at) ?? Infinity) - (parse(b.item.since || b.item.at) ?? Infinity));
}
export const fileNeeds = (s: State | null, deferred = false) => allFileNeeds(s).filter((x) => isDeferred(x.item) === deferred);
export const needGroup = (item: any) => (RED.has(str(item.kind)) ? "outside" : "judgment");

// Requests the page queued for Foreman about one lane or one status-file item, still waiting to be read.
export function repliesFor(s: State | null, match: { lane?: string; title?: string }) {
  return arr(s?.requests).filter((r) => {
    const req = obj(r.request) || r;
    if (str(req.request || r.request) !== "ask") return false;
    if (match.lane && (str(r.lane) === match.lane || str(req.lane) === match.lane)) return true;
    return Boolean(match.title) && str(req.text || r.displayPrompt).includes(str(match.title));
  });
}

// The page's conversation: messages to Foreman (no lane) or to one lane's session, and Foreman's replies.
export type ChatItem = { id: string; at: string; from: "user" | "foreman"; text: string; lane?: string; repo?: string; deliveredAt?: string; deliveredBy?: string; answers?: string[] };
export const chatOf = (s: State | null, lane: string | null): ChatItem[] =>
  arr(s?.chat).filter((c: any) => (lane ? str(c.lane) === lane : !str(c.lane))) as ChatItem[];

// ---------- the collector's view of one repository ----------

export function srcList(e: Entry) {
  return arr(viewOf(e).sources);
}
export const srcOf = (e: Entry, role: string) => srcList(e).find((s) => s.role === role) || null;
export function srcFacts(src: any) {
  const state = str(src?.state);
  const label = SRC_STATES[state] || state || "unknown";
  if (state === "ok") return `read ${ago(src.at)}`;
  if (state === "status-file" || state === "off") return label;
  const parts = [label, src.at ? `last read ${when(src.at)}` : "never read"];
  if ((parse(src.retryAt) ?? 0) > Date.now()) parts.push(`retry ${when(src.retryAt)}`);
  if (str(src.reason)) parts.push(str(src.reason));
  return parts.join(", ");
}
export const NO_VIEW = "The dashboard's collector has not read this repository yet. It reads while this page is open.";

export const crNum = (c: any) => str(c.number) || str(c.id);
export const crRef = (c: any) => str(c.ref) || `#${crNum(c)}`;
export const isOpen = (c: any) => !str(c.state) || str(c.state).toLowerCase() === "open";
export const openCrs = (e: Entry) => arr(viewOf(e).changeRequests).filter(isOpen);
export const allCrs = (e: Entry) => {
  const seen = new Set<string>();
  const out: any[] = [];
  for (const c of [...arr(viewOf(e).changeRequests), ...arr(viewOf(e).linked), ...arr(viewOf(e).merged)]) {
    const n = crNum(c);
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push(c);
  }
  return out;
};
export const crByNum = (e: Entry, n: string) => allCrs(e).find((c) => crNum(c) === n) || null;
export const itemRef = (w: any) => str(w.ref) || str(w.id);

export function approvalsOf(c: any) {
  const a = obj(c.approvals);
  const have = num(a?.have);
  const need = num(a?.need);
  return have !== null && need !== null ? { have, need } : null;
}

export function ciOf(c: any): string | null {
  const checks = obj(c.checks);
  if (!checks) return null;
  if (CI[str(checks.state)]) return str(checks.state);
  if (num(checks.failed)) return "failing";
  if (num(checks.pending)) return "running";
  if (num(checks.passed)) return "passing";
  return "none";
}
export function ciDetail(c: any) {
  const checks = obj(c.checks) || {};
  const ci = ciOf(c);
  const names = arr(checks.failing || checks.failedNames || checks.names).map(str).filter(Boolean);
  const count = ci === "failing" ? num(checks.failed) : ci === "running" ? num(checks.pending) : null;
  return { ci, count, title: ci === "failing" && names.length ? `Failing: ${names.join(", ")}` : "" };
}
export const threadsOf = (c: any) => num(obj(c.threads)?.unresolved) ?? 0;

export function stageOf(c: any) {
  if (STAGES[str(c.stage)]) return str(c.stage);
  const state = str(c.state).toLowerCase();
  if (state === "merged" || state === "closed") return state;
  if (c.draft === true) return "draft";
  if (c.changesRequested === true) return "changes";
  const ap = approvalsOf(c);
  if (ap && ap.have < ap.need) return "review";
  if (ciOf(c) === "failing" || c.conflicts === true) return "blocked";
  return "ready";
}

// ---------- people ----------

export const meOf = (e: Entry) => str(viewOf(e).me).toLowerCase();
export const isMe = (e: Entry, login: unknown) => Boolean(str(login)) && str(login).toLowerCase() === meOf(e);
export const members = (e: Entry) => arr(obj(viewOf(e).config?.team)?.members);
export function personName(e: Entry, login: unknown) {
  const l = str(login);
  if (!l) return "";
  const m = members(e).find((x: any) => str(x?.login).toLowerCase() === l.toLowerCase());
  if (m && str(m.name)) return str(m.name);
  return l.replace(/\[bot\]$/i, "").replace(/_[a-z0-9]+$/i, "");
}
export const authorOf = (e: Entry, c: any) => personName(e, c.author?.login ?? c.author);
export const assigneeName = (e: Entry, w: any) => personName(e, w.assignee?.login ?? w.assignee);

export function lanesFor(e: Entry, kind: "changeRequests" | "workItems", id: string) {
  const vl = obj(viewOf(e).lanes) || {};
  return Object.keys(vl).filter((laneId) => arr(obj(vl[laneId])?.[kind]).map(str).includes(id));
}

export function crWhy(e: Entry, c: any): string[] {
  const out: string[] = [];
  if (c.mine !== true) {
    const who = authorOf(e, c);
    if (who) out.push(`by ${who}`);
  }
  const t = threadsOf(c);
  if (t) out.push(`${t} open ${t === 1 ? "thread" : "threads"}`);
  if (c.conflicts === true) out.push("conflicts");
  const changers = arr(c.changers).map((l) => personName(e, l)).filter(Boolean);
  if (c.changesRequested === true && changers.length) out.push(`changes asked by ${changers.join(", ")}`);
  if (arr(c.recheckBy).some((l) => isMe(e, l))) out.push("re-review asked");
  if (c.autoMerge === true) out.push("merge when ready is on");
  const at = c.updatedAt || c.createdAt;
  if (at) out.push(`updated ${ago(at)}`);
  return out;
}

export function verifyText(v: any) {
  const o = obj(v) || {};
  const env = str(o.env) || "the environment";
  if (o.passed === true) return `Verified on ${env}${o.at ? ` at ${when(o.at)}` : ""}`;
  if (o.passed === false) return `Verify did not pass on ${env}`;
  return `Verify on ${env}${o.sha ? `, deployed at ${str(o.sha).slice(0, 7)}` : ""}`;
}

// ---------- activity ----------

export function sessionActivity(e: Entry | null, lane: any) {
  const vl = e ? obj(viewOf(e).lanes) : null;
  return obj(obj(vl?.[lane.id])?.activity) || obj(obj(lane.session)?.activity);
}
export function activityKey(a: any) {
  const s = str(obj(a)?.state).toLowerCase();
  if (["busy", "working", "running"].includes(s)) return "busy";
  if (["waiting", "awaiting-input", "input", "needs-input"].includes(s)) return "waiting";
  if (s === "idle") return "idle";
  if (["ended", "stopped", "closed", "archived"].includes(s)) return "stopped";
  return null;
}
export function activityWords(a: any) {
  const o = obj(a);
  if (!o) return "";
  const tool = obj(o.tool);
  const intent = obj(o.intent);
  const msg = obj(o.message);
  if (activityKey(o) === "busy" && tool && str(tool.title || tool.name)) return `${str(intent?.text) ? `${str(intent.text)}: ` : ""}${str(tool.title) || str(tool.name)}`;
  if (str(intent?.text)) return str(intent.text);
  return str(msg?.text);
}

// ---------- Focus ----------

export type FocusRow = { id: string; name: string; url?: string; verb: string | null; off: string | null; why: string[]; lanes: string[]; cr?: string; item?: string };
export type FocusGroup = { key: string; title: string; roles: string[]; rows: FocusRow[]; single?: boolean; info?: boolean };

export const crName = (c: any) => `${crRef(c)} ${str(c.title)}`.trim();
export const itemName = (w: any) => `${itemRef(w)} ${str(w.title)}`.trim();

export function focusGroups(s: State | null, e: Entry): FocusGroup[] {
  const v = viewOf(e);
  const open = openCrs(e);
  const items = arr(v.workItems);
  const crRow = (c: any, verb: string, off?: string | null): FocusRow => ({ id: crNum(c), name: crName(c), url: str(c.url), verb, off: off || null, why: crWhy(e, c), lanes: arr(c.lanes).map(str), cr: crNum(c) });
  const itemRow = (w: any, verb: string | null, why: string[], off?: string | null): FocusRow => ({ id: str(w.id), name: itemName(w), url: str(w.url), verb, off: off || null, why, lanes: lanesFor(e, "workItems", str(w.id)), item: str(w.id) });
  const reviews = open.filter((c) => c.waitingOnMe === true).sort((a, b) => (parse(a.createdAt) ?? 0) - (parse(b.createdAt) ?? 0)).map((c) => crRow(c, "review"));
  const mine = open.filter((c) => c.mine === true);
  const blocked = mine.filter((c) => !c.draft && (ciOf(c) === "failing" || c.conflicts === true || c.changesRequested === true)).map((c) => crRow(c, "fix"));
  const ready = mine.filter((c) => stageOf(c) === "ready" && c.autoMerge !== true).map((c) => crRow(c, "merge-when-ready", c.draft === true ? "A draft cannot merge. Mark it ready first." : null));
  const testing = items.filter((w) => w.column === "testing" && obj(w.verify));
  const moves = testing.filter((w) => w.verify.passed === true).map((w) => itemRow(w, "move-to-accepting", [verifyText(w.verify), "Each move is confirmed on its own"]));
  const verify = testing.filter((w) => w.verify.passed !== true).map((w) => itemRow(w, "verify", [verifyText(w.verify), ...(w.verify.lane ? [`verify lane ${str(w.verify.lane)}`] : [])], str(w.verify.off) || null));
  const taken = new Set([...moves, ...verify].map((r) => r.id));
  const acts = items
    .filter((w) => w.mine === true && obj(w.hint) && (w.hint.act === true || w.hint.bad === true) && !taken.has(str(w.id)) && w.inSprint !== false)
    .sort((a, b) => Number(b.hint.bad === true) - Number(a.hint.bad === true) || (num(a.rank) ?? Infinity) - (num(b.rank) ?? Infinity))
    .map((w) => itemRow(w, null, [str(w.hint.text), assigneeName(e, w), columnName(w.column)].filter(Boolean)));
  const laneRows: FocusRow[] = arr(s?.lanes)
    .filter((l) => (l.repo === e.key || entries(s).length === 1) && needsYou(l))
    .map((l) => ({ id: l.id, name: str(l.title) || l.id, verb: null, off: null, why: [str(l.attention?.word)].filter(Boolean), lanes: [l.id] }));
  const busy: FocusRow[] = arr(s?.lanes)
    .filter((l) => (l.repo === e.key || entries(s).length === 1) && obj(l.attention)?.category !== "done" && activityKey(sessionActivity(e, l)) === "busy")
    .map((l) => ({ id: l.id, name: str(l.title) || l.id, verb: null, off: null, why: [activityWords(sessionActivity(e, l))].filter(Boolean), lanes: [l.id] }));
  const pending: FocusRow[] = arr(s?.moves)
    .filter((m) => m.repo === e.key || entries(s).length === 1)
    .map((m) => {
      const w = items.find((x) => str(x.id) === str(m.item));
      return { id: `move-${str(m.item)}`, name: `${str(m.item)} ${str(m.title)}`.trim(), url: str(w?.url) || undefined, verb: null, off: null, why: [`${str(m.from) || "Current state"} to ${str(m.to)}`, str(m.stage) ? `lanes reached ${str(m.stage)}` : ""].filter(Boolean), lanes: arr(m.lanes).map(str), item: str(m.item) };
    });
  return [
    { key: "reviews", title: "Waiting on your review", roles: ["codeHost"], rows: reviews },
    { key: "blocked", title: "Your changes blocked", roles: ["codeHost"], rows: blocked },
    { key: "ready", title: "Yours ready to merge", roles: ["codeHost"], rows: ready },
    { key: "lanes", title: "Lanes need you", roles: ["lanes"], rows: laneRows },
    { key: "moves", title: "Work items to move to Accepting", roles: ["tracker"], rows: moves, single: true },
    { key: "verify", title: "Ready to verify", roles: ["tracker", "deploys"], rows: verify },
    { key: "items", title: "Your work items to move along", roles: ["tracker"], rows: acts },
    { key: "busy", title: "Lanes working now", roles: ["lanes"], rows: busy, info: true },
    { key: "foremanMoves", title: "Work items Foreman will move", roles: ["tracker"], rows: pending, info: true },
  ];
}

export function targetBody(verb: string, repo: string, targets: string[]) {
  return verb === "move-to-accepting" ? { request: verb, repo, target: targets[0] } : { request: verb, repo, targets };
}

// ---------- events ----------

export type EventRow = { at: string; text: string; source: string; lane: string; repo: string; cr: string; count: number };

export function eventsOf(s: State | null): EventRow[] {
  const rows: EventRow[] = [];
  for (const e of entries(s)) {
    for (const ev of arr(fileOf(e)?.events)) {
      const text = str(ev.text);
      if (!text) continue;
      const cr = str(ev.cr) || str(ev.pr) || (text.match(/#(\d{1,7})\b/)?.[1] ?? "");
      rows.push({ at: str(ev.at), text, source: str(ev.source), lane: str(ev.lane), repo: e.key, cr, count: 1 });
    }
  }
  rows.sort((a, b) => (parse(b.at) ?? 0) - (parse(a.at) ?? 0));
  const folded: EventRow[] = [];
  for (const r of rows) {
    const last = folded[folded.length - 1];
    if (last && last.text === r.text && last.lane === r.lane && last.repo === r.repo) last.count += 1;
    else folded.push({ ...r });
  }
  return folded;
}

// ---------- decisions ----------

export const bindsOf = (item: any) => obj(item?.request?.binds);
export const retryBind = (lane: any, rec: any) => ({ revision: str(lane?.revision) || "none", attempt: num(rec?.attempts) ?? 0, escalation: num(rec?.escalation) ?? 0 });

// The newest answer already recorded for this question, if any.
export function answeredFor(item: any, binds: any) {
  const decisions = arr(item?.decisions);
  if (!binds) return null;
  return decisions.filter((d) => str(d.kind) === str(binds.kind) && str(d.revision) === str(binds.revision) && Number(d.attempt) === Number(binds.attempt)).pop() || null;
}
export const deliveryWord = (d: any) => str(obj(d?.delivery)?.word) || str(d?.state) || "recorded";
export const uncertain = (d: any) => /uncertain|unknown/i.test(deliveryWord(d));

export function questionOf(item: any) {
  if (item.notReporting) return `Not reporting: ${str(item.cause)}`;
  if (item.stoppedWithoutReason) return "Stopped without saying why";
  return str(item.request?.question) || str(item.recovery?.what) || str(item.word);
}
