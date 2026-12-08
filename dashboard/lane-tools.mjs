#!/usr/bin/env node
// The lane tools: a local MCP server over stdio that any MCP-capable harness loads.
// Lanes report phase changes, decision requests and completion, read their state and wait for your decisions.
// Foreman uses the same tools with the lane name "foreman" to record the lanes it starts and to wait for requests.
// Everything goes to the dashboard on this PC only; reports are kept on disk while it is down and sent in order later.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { validateReport, KINDS, LANE_ID, REPAIR_LIMIT, WAIT_LIMIT_MS } from "./store.mjs";
import { foremanBase } from "./paths.mjs";

const VERSION = "1.0.0";
const base = foremanBase();
const infoFile = join(base, "dashboard.json");
const spoolDir = join(base, "spool");
const BEAT_MS = 30 * 1000;
// Below the dashboard's own limit and the harnesses' MCP call limits, so an empty wait returns and the lane waits again.
const WAIT_MS = 40 * 1000;
// Foreman's wait with a progress token: the harness restarts its call limit on each progress notice (Copilot CLI's is
// 180 s), so one call spans dashboard waits until the agenda changes and an idle Foreman makes no model calls.
const PROGRESS_MS = Number(process.env.FOREMAN_PROGRESS_MS) > 0 ? Number(process.env.FOREMAN_PROGRESS_MS) : 25 * 1000;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
const PROTOCOLS = ["2025-06-18", "2025-03-26", "2024-11-05"];

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (message) => process.stderr.write(`[lane-tools] ${message}\n`);

// ---------- the dashboard ----------

class Down extends Error {}
// Another answer than accepted, refused or taken stops the flush with the rest kept for the next try.
class Stop extends Error {}

// dashboard.json is reread on every call: the dashboard picks a new key each time it starts.
function dashboard() {
  let info;
  try { info = JSON.parse(readFileSync(infoFile, "utf8")); } catch { throw new Down("The dashboard is not running on this PC."); }
  let url;
  try { url = new URL(info.url); } catch { throw new Down("dashboard.json has no usable address."); }
  if (url.protocol !== "http:" || !LOCAL_HOSTS.has(url.hostname)) throw new Down("dashboard.json points away from this PC, so nothing was sent.");
  if (typeof info.laneKey !== "string" || !info.laneKey) throw new Down("dashboard.json has no lane tools key.");
  return { origin: url.origin, key: info.laneKey };
}

async function call(path, { body, method = body === undefined ? "GET" : "POST", timeoutMs = 10000, signal } = {}) {
  const { origin, key } = dashboard();
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetch(`${origin}${path}`, {
      method,
      headers: { "x-foreman-lane-key": key, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (problem) {
    if (signal?.aborted) throw problem;
    throw new Down(`The dashboard did not answer (${problem.cause?.code ?? problem.name}).`);
  }
  let payload = null;
  try { payload = await response.json(); } catch {}
  // A 401 means the key changed under us: the next call rereads dashboard.json.
  if (response.status === 401) throw new Down("The dashboard restarted; the lane tools will use its new key on the next call.");
  return { status: response.status, body: payload ?? {} };
}

// ---------- sequence numbers and the spool ----------

const spoolFile = (lane) => join(spoolDir, `${lane}.jsonl`);
const seqFile = (lane) => join(spoolDir, `${lane}.seq`);
const lastSeq = new Map();
const refusedLater = new Map();

function ensureSpool() { mkdirSync(spoolDir, { recursive: true }); }

function savedSeq(lane) {
  try { return Number.parseInt(readFileSync(seqFile(lane), "utf8"), 10) || 0; } catch { return 0; }
}

function rememberSeq(lane, seq) {
  lastSeq.set(lane, seq);
  ensureSpool();
  writeFileSync(seqFile(lane), String(seq));
}

// The next number continues from whatever is highest: this process, the file kept beside the spool, or the dashboard's record.
async function nextSeq(lane) {
  let known = Math.max(lastSeq.get(lane) ?? 0, savedSeq(lane));
  if (!lastSeq.has(lane)) {
    try {
      const { status, body } = await call(`/lane/state?lane=${encodeURIComponent(lane)}`);
      if (status === 200 && Number.isInteger(body.lastSeq)) known = Math.max(known, body.lastSeq);
    } catch {}
  }
  const seq = known + 1;
  rememberSeq(lane, seq);
  return seq;
}

function spooled(lane) {
  try { return readFileSync(spoolFile(lane), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)); } catch { return []; }
}

function keep(lane, report) {
  ensureSpool();
  appendFileSync(spoolFile(lane), `${JSON.stringify(report)}\n`);
}

// Kept reports go first and in order. One that the dashboard refuses is dropped and its message returned on the lane's next call.
// One whose number another sender took is sent at the dashboard's next number, and the rest follow it.
let flushing = Promise.resolve();
function flush(lane) {
  const run = flushing.then(async () => {
    const waiting = spooled(lane);
    if (!waiting.length) return;
    let sent = 0;
    // How far every report not yet sent moves. A refused report moves the rest down one so it leaves no gap.
    // A number another sender already took moves this report and the rest up to the dashboard's next number.
    let shift = 0;
    // The dashboard's own count can be ahead when another sender already used a number, so the next report continues from it.
    let dashboardLast = 0;
    try {
      for (const kept of waiting) {
        for (let tries = 0; ; tries += 1) {
          const report = { ...kept, seq: kept.seq + shift };
          const { status, body } = await call("/lane/report", { body: report });
          if (status === 409 && body.error === "seq-conflict" && Number.isInteger(body.nextSeq) && body.nextSeq > report.seq && tries < 3) {
            shift += body.nextSeq - report.seq;
            continue;
          }
          if (status === 422 || status === 404 || status === 409) {
            refusedLater.set(lane, `Report ${report.seq} (${report.kind}) kept while the dashboard was down was refused: ${body.message ?? body.error ?? status}`);
            shift -= 1;
          } else if (status !== 200) throw new Stop();
          else if (Number.isInteger(body.lastSeq)) dashboardLast = Math.max(dashboardLast, body.lastSeq);
          break;
        }
        sent += 1;
      }
    } catch (problem) {
      if (!(problem instanceof Down) && !(problem instanceof Stop)) throw problem;
    }
    const rest = waiting.slice(sent).map((report) => ({ ...report, seq: report.seq + shift }));
    const local = Math.max(0, (lastSeq.get(lane) ?? savedSeq(lane)) + shift);
    if (shift || dashboardLast > local) rememberSeq(lane, Math.max(local, dashboardLast));
    if (rest.length) {
      writeFileSync(`${spoolFile(lane)}.tmp`, rest.map((report) => `${JSON.stringify(report)}\n`).join(""));
      renameSync(`${spoolFile(lane)}.tmp`, spoolFile(lane));
    } else if (existsSync(spoolFile(lane))) writeFileSync(spoolFile(lane), "");
  });
  flushing = run.catch(() => {});
  return run;
}

// ---------- beats and disconnecting ----------

const lanes = new Set();
function known(lane) {
  if (lanes.has(lane)) return;
  lanes.add(lane);
  if (lanes.size === 1) setInterval(beatAll, BEAT_MS).unref();
}

async function beatAll() {
  for (const lane of lanes) {
    try {
      if (lane !== "foreman") await flush(lane);
      await call("/lane/beat", { body: { lane } });
    } catch {}
  }
}

// The harness closing stdin means its session ended or its terminal closed.
async function disconnectAll(reason) {
  await Promise.allSettled([...lanes].filter((lane) => lane !== "foreman").map((lane) => call("/lane/disconnect", { body: { lane, reason }, timeoutMs: 2000 })));
}

// ---------- the four tools ----------

const laneProperty = { type: "string", description: "Your lane identity from your kickoff, or \"foreman\" for Foreman." };
const TOOLS = [
  {
    name: "report",
    description: "Report to the Foreman dashboard: a phase change, a decision you need, a recovery, a decision you applied, a subagent, completion or the end of the lane. "
      + "A decision request must carry every field an Inbox item shows (question, why, recommendation, reasoning, alternatives each with option and consequence, links, attempt, dependencies, binds with kind, revision and attempt, and category judgment, authorization or outside); "
      + "one missing any field is refused and names what to add, so correct it and report again in the same turn. The sequence number is assigned for you. "
      + `Report kind repair with the finding ID, or file and rule, before each repair round on a review or CI finding. The dashboard counts rounds per finding and refuses round ${REPAIR_LIMIT + 1}: `
      + "that finding is then the person's decision, so report a decision request and hold. "
      + "Foreman reports with lane \"foreman\" and kind register, move, taken, reply or hello. "
      + "A reply answers dashboard chat: text, ids of the chat messages it answers, and forLane when it concerns one lane. Report taken with a chat id after relaying that message to a lane's session.",
    inputSchema: {
      type: "object",
      properties: {
        lane: laneProperty,
        kind: { type: "string", description: `One of ${KINDS.join(", ")}; for Foreman one of register, move, taken, reply, hello.` },
        text: { type: "string", description: "Foreman reply only: the answer shown in the dashboard chat." },
        ids: { type: "array", items: { type: "string" }, description: "Foreman taken or reply: the request or chat message ids handled." },
        forLane: { type: "string", description: "Foreman move or reply: the lane it concerns." },
        phase: { type: "string", description: "For a phase report: Specify, Review spec, Implement, Spar, PR open or Done." },
        doing: { type: "string", description: "Optional. One short line on what the lane is doing now." },
        branch: { type: "string", description: "Optional. The lane's branch; report it once the branch exists." },
        pr: { type: ["integer", "string"], description: "Optional. The pull request number or link, reported when it opens. The dashboard marks the lane verified once the code host shows it open, and merged once it merges." },
        parent: { type: "string", description: "Optional. The parent work item, for grouping by parent." },
        relevantChecks: { type: "array", items: { type: "string" }, description: "Optional. Names, or name fragments, of the pull request checks that exercise your change. Once given, the stop gate waits only on matching checks; others may stay failing or running. The latest list replaces the earlier one; an empty list restores waiting on every check." },
        finding: { type: "string", description: "For a repair report: the finding ID being repaired." },
        file: { type: "string", description: "For a repair report without a finding ID: the file the finding is in, given with rule." },
        rule: { type: "string", description: "For a repair report without a finding ID: the rule or check that raised it, given with file." },
        specNote: { type: "string", description: "Optional, for a specification approval: the review's state in one short phrase, such as 3 comments, all answered, review passed." },
        sites: {
          type: "array",
          description: "Optional. Every review site the lane serves now, shown on the dashboard's Reviews board. The latest list replaces the earlier one; send an empty list when the lane serves none.",
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: ["spec", "code-review"] },
              title: { type: "string" },
              address: { type: "string", description: "The site's own loopback address, such as http://127.0.0.1:4801/." },
              ownerAddress: { type: "string", description: "The complete private launch URL from <store>/owner-url, including /_review/owner?token=..., for the local owner's dashboard only. Never use the bare owner origin or include this credential in shared links." },
              revision: { type: ["integer", "string"] },
              state: { type: "string", description: "spec: open or approved. code-review: reviewing, written-up, posting, posted or stale." },
              counts: { type: "object", description: "Whole numbers: waiting, included, posted, stale.", additionalProperties: { type: "integer", minimum: 0 } },
            },
            required: ["kind", "address"],
          },
        },
        seq: { type: "integer", description: "Optional. Leave it out and the lane tools number the report." },
      },
      required: ["lane", "kind"],
      additionalProperties: true,
    },
  },
  {
    name: "state",
    description: "Read your lane's state on the dashboard: its attention, its open request and its decisions. Foreman passes lane \"foreman\" to read the agenda of requests and lane changes.",
    inputSchema: { type: "object", properties: { lane: laneProperty }, required: ["lane"], additionalProperties: false },
  },
  {
    name: "hold",
    description: "Hold instead of ending your turn while you need the person or your pull request is in flight. Returns only on your decision, a message the person typed to your lane on the dashboard, "
      + "or a change to your pull request: its checks, conflicts, review threads, falling behind its base where the provider reports that, a new head commit or its merge. A decision has no timeout and no default. "
      + "The call stays open with a progress notice every 25 seconds. It returns decision, message (with note) or change (state, checks, conflicts, threads, mergeState, sha, url), and signature when your pull request is known; "
      + "pass that signature back as since on your next hold so a change is measured from what you last saw. Answer a message in your reply in this session, act on a change, then hold again. "
      + "If the harness sends no progress token it returns waitAgain after one bounded wait, so hold again.",
    inputSchema: {
      type: "object",
      properties: {
        lane: { type: "string", description: "Your lane identity from your kickoff." },
        since: { type: "string", description: "Optional. The signature your last hold returned." },
      },
      required: ["lane"],
      additionalProperties: false,
    },
  },
  {
    name: "wait",
    description: "Foreman's wait. Lanes hold instead. Foreman passes lane \"foreman\" and the signature it last saw as since, and gets the agenda (chat, requests, moves, startable, resume, attention) as soon as it changes; "
      + "when the harness sends a progress token, Foreman's wait keeps the call open with progress notices until the agenda changes, whatever timeoutMs says, so an idle Foreman makes no model calls. "
      + "A lane that calls wait gets its decision, a message from the person or empty with waitAgain before the time limit.",
    inputSchema: {
      type: "object",
      properties: {
        lane: laneProperty,
        since: { type: "string", description: "Foreman: the agenda signature it last saw." },
        timeoutMs: { type: "integer", description: `Optional. At most ${WAIT_MS} ms. Foreman leaves it out.` },
      },
      required: ["lane"],
      additionalProperties: false,
    },
  },
];

const laneOf = (args) => {
  const lane = typeof args?.lane === "string" ? args.lane : "";
  if (lane !== "foreman" && !LANE_ID.test(lane)) throw new Refused("Name the lane by the identity from your kickoff.");
  return lane;
};

class Refused extends Error {}

const withLater = (lane, result) => {
  const later = refusedLater.get(lane);
  if (!later) return result;
  refusedLater.delete(lane);
  return { ...result, earlierRefusal: later };
};

async function report(args) {
  const lane = laneOf(args);
  known(lane);
  if (lane === "foreman") {
    const { status, body } = await call("/lane/report", { body: args });
    if (status !== 200) throw new Refused(body.error ?? body.message ?? `The dashboard answered ${status}.`);
    return body;
  }
  const input = { ...args };
  if (!Number.isInteger(input.seq)) {
    const check = validateReport({ ...input, seq: 1 });
    if (!check.ok) throw new Refused(check.message);
    input.seq = await nextSeq(lane);
  } else if (input.seq > (lastSeq.get(lane) ?? savedSeq(lane))) rememberSeq(lane, input.seq);
  input.at = input.at ?? new Date().toISOString();
  const check = validateReport(input);
  if (!check.ok) throw new Refused(check.message);
  await flush(lane);
  if (spooled(lane).length) {
    keep(lane, input);
    return withLater(lane, { ok: true, kept: true, seq: input.seq, message: "The dashboard is not reachable, so this report is kept on this PC and sent in order when it is back." });
  }
  try {
    let { status, body } = await call("/lane/report", { body: input });
    // Another sender used this number first: take the next free one once, so the report is stored rather than lost.
    if (status === 409 && body.error === "seq-conflict" && Number.isInteger(body.nextSeq) && !Number.isInteger(args.seq)) {
      input.seq = Math.max(body.nextSeq, (lastSeq.get(lane) ?? 0) + 1);
      rememberSeq(lane, input.seq);
      ({ status, body } = await call("/lane/report", { body: input }));
    }
    if (status === 200) return withLater(lane, { ...body, seq: input.seq });
    // The number goes back so the next report does not leave a gap.
    if ((lastSeq.get(lane) ?? 0) === input.seq) rememberSeq(lane, input.seq - 1);
    throw new Refused(body.message ?? body.error ?? `The dashboard answered ${status}.`);
  } catch (problem) {
    if (!(problem instanceof Down)) throw problem;
    keep(lane, input);
    return withLater(lane, { ok: true, kept: true, seq: input.seq, message: `${problem.message} This report is kept on this PC and sent in order when it is back.` });
  }
}

// Reading state is not a sign of life: Foreman reads lanes it has not started, so a read does not add the lane to the beats.
async function state(args) {
  const lane = laneOf(args);
  if (lane !== "foreman") await flush(lane).catch(() => {});
  const { status, body } = await call(`/lane/state?lane=${encodeURIComponent(lane)}`);
  if (status !== 200) throw new Refused(body.error ?? `The dashboard answered ${status}.`);
  return withLater(lane, body);
}

// While the dashboard is down the wait keeps trying until its limit, then returns empty so the caller waits again.
async function wait(args, signal) {
  const lane = laneOf(args);
  known(lane);
  const limit = Math.max(1000, Math.min(Number.isInteger(args.timeoutMs) ? args.timeoutMs : WAIT_MS, WAIT_MS, WAIT_LIMIT_MS));
  const deadline = Date.now() + limit;
  let down = null;
  while (Date.now() < deadline - 500) {
    if (signal.aborted) return null;
    try {
      if (lane !== "foreman") await flush(lane);
      const body = { lane, timeoutMs: deadline - Date.now(), ...(typeof args.since === "string" ? { since: args.since } : {}) };
      const { status, body: answer } = await call("/lane/wait", { body, timeoutMs: deadline - Date.now() + 5000, signal });
      if (status !== 200) throw new Refused(answer.error ?? `The dashboard answered ${status}.`);
      return withLater(lane, answer);
    } catch (problem) {
      if (signal.aborted) return null;
      if (!(problem instanceof Down)) throw problem;
      down = problem.message;
      await sleep(Math.min(2000, Math.max(0, deadline - Date.now())));
    }
  }
  return withLater(lane, lane === "foreman" ? { unchanged: true, waitAgain: true, dashboard: down } : { decision: null, waitAgain: true, ...(down ? { dashboard: down } : {}) });
}

// Repeats Foreman's wait until the agenda changes or the harness cancels the call, sending a progress notice every
// PROGRESS_MS. Foreman's timeoutMs is ignored here: a bounded wait would wake its model with nothing to do.
async function foremanWait(args, signal, progress) {
  let count = 0;
  const notice = setInterval(() => { count += 1; progress(count).catch(() => {}); }, PROGRESS_MS);
  const { timeoutMs, ...rest } = args;
  try {
    for (;;) {
      const answer = await wait(rest, signal);
      if (answer === null || !answer.unchanged) return answer;
      if (typeof answer.signature === "string") rest.since = answer.signature;
    }
  } finally {
    clearInterval(notice);
  }
}

// A lane's hold: repeats the lane's wait until the person decides, writes to the lane or its pull request changes,
// sending a progress notice every PROGRESS_MS. A decision has no timeout and no default.
async function hold(args, signal, progress) {
  const lane = laneOf(args);
  if (lane === "foreman") throw new Refused("Foreman waits with wait; hold is for lanes.");
  const rest = { lane, ...(typeof args.since === "string" ? { since: args.since } : {}) };
  // Without a progress token nothing keeps the call alive past the harness's limit, so it returns after one wait
  // with waitAgain, as Foreman's wait does, rather than being cancelled and read as the session taken over.
  if (!progress) return wait(rest, signal);
  let count = 0;
  const notice = setInterval(() => { count += 1; progress(count).catch(() => {}); }, PROGRESS_MS);
  try {
    for (let first = rest.since === undefined; ; first = false) {
      // Without a signature to compare, a short first wait takes one so a change soon after the hold begins is not missed.
      const answer = await wait(first ? { ...rest, timeoutMs: 1000 } : rest, signal);
      if (answer === null || !answer.waitAgain) return answer;
      if (typeof answer.signature === "string") rest.since = answer.signature;
    }
  } finally {
    clearInterval(notice);
  }
}

// ---------- MCP over stdio ----------

const write = (message) => new Promise((done) => process.stdout.write(`${JSON.stringify(message)}\n`, done));
const textResult = (value, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }], ...(isError ? { isError: true } : {}) });
const running = new Map();

async function toolCall(id, params) {
  const controller = new AbortController();
  running.set(id, controller);
  const args = params?.arguments ?? {};
  let result;
  try {
    if (params?.name === "report") result = textResult(await report(args));
    else if (params?.name === "state") result = textResult(await state(args));
    else if (params?.name === "wait" || params?.name === "hold") {
      const token = params?._meta?.progressToken;
      const holding = params.name === "hold";
      const long = (holding || args.lane === "foreman") && token !== undefined;
      const text = holding ? "Holding for your decision, a message or a pull request change." : "Waiting for the agenda to change.";
      const progress = (count) => write({ jsonrpc: "2.0", method: "notifications/progress", params: { progressToken: token, progress: count, message: text } });
      const answer = holding ? await hold(args, controller.signal, long ? progress : null)
        : long ? await foremanWait(args, controller.signal, progress) : await wait(args, controller.signal);
      if (answer === null) return;
      result = textResult(answer);
      await write({ jsonrpc: "2.0", id, result });
      // The decision is in the harness's hands now; the dashboard shows it as received.
      if (answer.decision?.id) await call("/lane/received", { body: { lane: args.lane, decision: answer.decision.id } }).catch(() => {});
      return;
    } else {
      await write({ jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool ${params?.name}.` } });
      return;
    }
  } catch (problem) {
    if (problem instanceof Refused || problem instanceof Down) result = textResult(problem.message, true);
    else { log(problem.stack ?? String(problem)); result = textResult(`The lane tools failed: ${problem.message}`, true); }
  } finally {
    running.delete(id);
  }
  await write({ jsonrpc: "2.0", id, result });
}

async function handle(message) {
  const { id, method, params } = message;
  if (method === "initialize") {
    const asked = params?.protocolVersion;
    await write({ jsonrpc: "2.0", id, result: {
      protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0],
      capabilities: { tools: {} },
      serverInfo: { name: "foreman-lane-tools", version: VERSION },
      instructions: "Foreman's lane tools. Report with your lane identity from your kickoff, and call hold instead of ending your turn when you need the person or your pull request is in flight.",
    } });
    return;
  }
  // A cancelled wait means the person typed into the session; the dashboard shows the session as taken over.
  if (method === "notifications/cancelled") { running.get(params?.requestId)?.abort(); return; }
  if (method?.startsWith("notifications/")) return;
  if (method === "ping") { await write({ jsonrpc: "2.0", id, result: {} }); return; }
  if (method === "tools/list") { await write({ jsonrpc: "2.0", id, result: { tools: TOOLS } }); return; }
  if (method === "tools/call") { await toolCall(id, params); return; }
  if (id !== undefined) await write({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
}

const input = createInterface({ input: process.stdin });
input.on("line", (line) => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); } catch { write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error." } }); return; }
  handle(message).catch((problem) => log(problem.stack ?? String(problem)));
});
input.on("close", async () => {
  for (const controller of running.values()) controller.abort();
  await disconnectAll("terminal closed");
  process.exit(0);
});
