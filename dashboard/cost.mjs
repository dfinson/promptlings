// Spend: what lanes, Foreman and other sessions cost, read from CodeBurn's JSON export on this PC.
// It runs `codeburn export -f json` only when asked (the Spend view opening or Refresh), one read at a time,
// and keeps only the totals it computes from that read in memory. It never writes CodeBurn settings, keeps
// no cost store, sets no budget and never stops or holds a lane. It does not need Foreman to be running.
// Copilot cost is shown in AI credits and other providers in money; the two are never added together.

import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";

// CodeBurn prices a Copilot AI credit at $0.01 (AI_CREDIT_USD in its source) and reports it converted to its currency.
const USD_PER_CREDIT = 0.01;
const WINDOW_DAYS = 30;
const READ_TIMEOUT_MS = 10 * 60 * 1000;
export const PERIODS = { today: 1, "7d": 7, "30d": WINDOW_DAYS };
const HARNESS_LABEL = { "copilot-app": "Copilot app", "copilot-cli": "Copilot CLI", "claude-code": "Claude Code" };
const PROVIDER_LABEL = { copilot: "Copilot", claude: "Claude Code" };
// The unit a lane's cost is told in, by its registered harness; any other harness claims none.
const HARNESS_UNIT = { "copilot-app": "credits", "copilot-cli": "credits", "claude-code": "money" };
const unitOf = (harness) => HARNESS_UNIT[str(harness)] ?? null;

const str = (value) => (typeof value === "string" ? value : "");
const arr = (value) => (Array.isArray(value) ? value : []);
const time = (value) => { const at = Date.parse(str(value)); return Number.isFinite(at) ? at : null; };
const pad = (n) => String(n).padStart(2, "0");
// CodeBurn filters by each call's local date, so periods do the same.
export const localDay = (at) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayBefore = (now, days) => { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - days); return localDay(d.getTime()); };
const itemId = (value) => String(value && typeof value === "object" ? value.id ?? "" : value ?? "").trim();

// The CodeBurn command on PATH, or null when it is not installed.
export function findCodeburn(env = process.env) {
  const names = process.platform === "win32" ? ["codeburn.cmd", "codeburn.exe", "codeburn.bat"] : ["codeburn"];
  for (const dir of String(env.PATH ?? "").split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const path = join(dir, name);
      try { if (statSync(path).isFile()) return path; } catch {}
    }
  }
  return null;
}

const blank = () => ({ credits: 0, money: 0, calls: 0, creditsEstimated: false, moneyEstimated: false, unpriced: 0 });
function add(total, rec) {
  total[rec.bucket] += rec.amount;
  if (rec.call) total.calls += 1;
  if (rec.estimated) total[`${rec.bucket}Estimated`] = true;
  if (rec.unpriced) total.unpriced += 1;
}

// A lane's accepted delivery: its change merged and is verified, dated at the merge. Completion or the Done
// phase alone is not acceptance. When the code host gave no merge time, the lane's last known activity stands in.
function delivered(lane, now) {
  if (!lane?.merged || !lane?.verified) return null;
  return time(lane.mergedAt) ?? time(arr(lane.phases).at(-1)?.at) ?? time(lane.endedAt) ?? now;
}

// Turns one CodeBurn export into the Spend view's totals. `context` is store.spendContext().
export function summarize(exported, context, now = Date.now()) {
  const currency = exported?.currency && typeof exported.currency === "object" ? exported.currency : {};
  const rate = Number(currency.rate) > 0 ? Number(currency.rate) : 1;
  const today = localDay(now);
  const from = Object.fromEntries(Object.entries(PERIODS).map(([key, days]) => [key, dayBefore(now, days - 1)]));
  const lanes = arr(context?.lanes).filter((lane) => lane && lane.id);
  const bySession = new Map(lanes.filter((lane) => str(lane.sessionId)).map((lane) => [lane.sessionId, lane]));
  const foremanSession = str(context?.foreman?.sessionId);
  const foremanHarness = str(context?.foreman?.harness);
  const phasesOf = new Map(lanes.map((lane) => [lane.id, arr(lane.phases).map((p) => ({ phase: str(p.phase) || "Unknown phase", at: time(p.at) ?? 0 })).sort((a, b) => a.at - b.at)]));
  const moneyProviders = new Set();

  const periods = {};
  for (const key of Object.keys(PERIODS)) {
    const days = [];
    for (let d = PERIODS[key] - 1; d >= 0; d -= 1) days.push(dayBefore(now, d));
    periods[key] = {
      from: from[key], to: today,
      lanes: blank(), foreman: blank(), other: blank(), all: blank(),
      daily: Object.fromEntries(days.map((day) => [day, { day, credits: 0, money: 0, creditsEstimated: false, moneyEstimated: false }])),
      by: { lane: new Map(), item: new Map(), host: new Map(), model: new Map(), phase: new Map() },
    };
  }
  const laneTotals = new Map(lanes.map((lane) => [lane.id, blank()]));
  const row = (map, key, label, extra) => {
    if (!map.has(key)) map.set(key, { key, label, ...blank(), ...extra });
    return map.get(key);
  };

  let records = 0;
  for (const r of arr(exported?.records)) {
    const at = time(r?.timestamp);
    if (at === null) continue;
    const day = localDay(at);
    if (day < from["30d"] || day > today) continue;
    records += 1;
    const provider = str(r.provider) || "unknown";
    const bucket = provider === "copilot" ? "credits" : "money";
    if (bucket === "money") moneyProviders.add(provider);
    const cost = Number(r.cost) || 0;
    const rec = {
      bucket,
      amount: bucket === "credits" ? cost / rate / USD_PER_CREDIT : cost,
      call: r.supplementary !== true,
      estimated: r.estimated === true || r.costBasis === "estimated",
      unpriced: r.unpriced === true,
    };
    const lane = bySession.get(str(r.sessionId));
    const owner = lane ? "lanes" : foremanSession && r.sessionId === foremanSession ? "foreman" : "other";
    const host = lane ? HARNESS_LABEL[lane.harness] ?? PROVIDER_LABEL[provider] ?? provider
      : owner === "foreman" && HARNESS_LABEL[foremanHarness] ? HARNESS_LABEL[foremanHarness]
        : PROVIDER_LABEL[provider] ?? provider;
    let phase = owner === "foreman" ? "Foreman" : "Other sessions";
    if (lane) {
      phase = "Starting";
      for (const p of phasesOf.get(lane.id)) { if (p.at <= at) phase = p.phase; else break; }
      add(laneTotals.get(lane.id), rec);
    }
    for (const key of Object.keys(PERIODS)) {
      if (day < from[key]) continue;
      const p = periods[key];
      add(p[owner], rec);
      add(p.all, rec);
      const daily = p.daily[day];
      if (daily) { daily[bucket] += rec.amount; if (rec.estimated) daily[`${bucket}Estimated`] = true; }
      if (lane) {
        add(row(p.by.lane, `lane:${lane.id}`, str(lane.title) || lane.id, { lane: lane.id }), rec);
        const items = arr(lane.workItems).map(itemId).filter(Boolean);
        if (items.length) for (const item of new Set(items)) add(row(p.by.item, `item:${item}`, item), rec);
        else add(row(p.by.item, "none", "No work item"), rec);
      } else {
        const label = owner === "foreman" ? "Foreman" : "Other sessions";
        add(row(p.by.lane, owner, label), rec);
        add(row(p.by.item, owner, label), rec);
      }
      add(row(p.by.host, `host:${host}`, host), rec);
      add(row(p.by.model, `model:${str(r.model) || "unknown"}`, str(r.model) || "Unknown model"), rec);
      add(row(p.by.phase, lane ? `phase:${phase}` : owner, phase), rec);
    }
  }

  const laneMeta = new Map(lanes.map((lane) => [lane.id, lane]));
  const out = {};
  for (const [key, p] of Object.entries(periods)) {
    const start = time(`${p.from}T00:00:00`) ?? 0;
    // Accepted deliveries in the period, counted toward Copilot credits or Claude Code money by the lane's harness.
    const deliveries = { credits: 0, money: 0 };
    for (const lane of lanes) {
      const doneAt = delivered(lane, now);
      const unit = unitOf(lane.harness);
      if (doneAt === null || doneAt < start || !unit) continue;
      deliveries[unit] += 1;
    }
    // What those deliveries cost: only lanes accepted in the period, credits only from credits lanes and money
    // only from money lanes, so each figure divides the same lanes it counts.
    const deliveryCost = { credits: 0, money: 0, creditsEstimated: false, moneyEstimated: false };
    for (const entry of p.by.lane.values()) {
      const lane = entry.lane ? laneMeta.get(entry.lane) : null;
      const unit = lane ? unitOf(lane.harness) : null;
      const doneAt = lane ? delivered(lane, now) : null;
      if (!unit || doneAt === null || doneAt < start) continue;
      deliveryCost[unit] += entry[unit];
      if (entry[`${unit}Estimated`]) deliveryCost[`${unit}Estimated`] = true;
    }
    const by = {};
    for (const [name, map] of Object.entries(p.by)) {
      by[name] = [...map.values()].map((entry) => {
        if (!entry.lane) return entry;
        const lane = laneMeta.get(entry.lane);
        const doneAt = delivered(lane, now);
        return {
          ...entry,
          workItems: arr(lane.workItems).map(itemId).filter(Boolean),
          host: HARNESS_LABEL[lane.harness] ?? str(lane.harness),
          deliveries: doneAt !== null && doneAt >= start ? 1 : 0,
        };
      }).sort((a, b) => (Number(Boolean(b.lane)) - Number(Boolean(a.lane))) || (b.credits - a.credits) || (b.money - a.money) || a.label.localeCompare(b.label));
    }
    out[key] = {
      from: p.from, to: p.to, lanes: p.lanes, foreman: p.foreman, other: p.other, all: p.all,
      daily: Object.values(p.daily), deliveries, deliveryCost, by,
    };
  }

  const laneOut = {};
  for (const lane of lanes) {
    const started = time(lane.startedAt);
    laneOut[lane.id] = { ...laneTotals.get(lane.id), matched: Boolean(str(lane.sessionId)), unit: unitOf(lane.harness), host: HARNESS_LABEL[lane.harness] ?? str(lane.harness), partial: started !== null && localDay(started) < from["30d"] };
  }
  const labels = [...moneyProviders].map((p) => PROVIDER_LABEL[p] ?? p);
  return {
    currency: { code: str(currency.code) || "USD", symbol: str(currency.symbol) || "$" },
    moneyLabel: labels.length && labels.some((l) => l !== "Claude Code") ? [...new Set(labels)].join(" and ") : "Claude Code",
    foremanKnown: Boolean(foremanSession),
    records,
    periods: out,
    lanes: laneOut,
  };
}

// Runs one export into a private temporary folder and returns the parsed JSON.
function runExport(bin, from, to, onChild) {
  return new Promise((resolve, reject) => {
    const dir = mkdtempSync(join(tmpdir(), "foreman-spend-"));
    const file = join(dir, "export.json");
    const done = (error, value) => {
      clearTimeout(timer);
      onChild(null);
      try { rmSync(dir, { recursive: true, force: true }); } catch {}
      if (error) reject(error); else resolve(value);
    };
    // The Windows command is a .cmd shim, which only runs through a shell.
    const command = `"${bin}" export -f json --from ${from} --to ${to} -o "${file}"`;
    const child = spawn(command, { shell: true, windowsHide: true, stdio: ["ignore", "ignore", "pipe"], detached: process.platform !== "win32" });
    onChild(child);
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    const timer = setTimeout(() => { stop(child); done(new Error("CodeBurn took longer than 10 minutes.")); }, READ_TIMEOUT_MS);
    child.on("error", (error) => done(error));
    child.on("close", (code) => {
      if (code !== 0) { done(new Error(stderr.trim() || `CodeBurn exited with code ${code}.`)); return; }
      try { done(null, JSON.parse(readFileSync(file, "utf8"))); }
      catch (error) { done(new Error(`CodeBurn's export could not be read: ${error.message}`)); }
    });
  });
}

function stop(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    else process.kill(-child.pid, "SIGKILL");
  } catch {}
}

// The server's spend reader. snapshot() returns what is known now; read() starts a read unless one is running.
export function createSpend({ spendContext, log = () => {}, find = findCodeburn } = {}) {
  let state = { status: "idle", readAt: null, error: null };
  let running = null;
  let child = null;
  process.once("exit", () => stop(child));

  const read = () => {
    if (running) return running;
    const bin = find();
    if (!bin) {
      state = { status: "missing", readAt: null, error: null, text: "CodeBurn not installed" };
      return Promise.resolve(state);
    }
    const started = Date.now();
    state = { ...state, status: "reading", error: null, readingSince: new Date(started).toISOString() };
    running = runExport(bin, dayBefore(started, WINDOW_DAYS - 1), localDay(started), (value) => { child = value; })
      .then((exported) => {
        const result = summarize(exported, spendContext(), started);
        state = { status: "ready", readAt: new Date().toISOString(), error: null, ...result };
        log(`spend: read ${result.records} CodeBurn calls in ${Math.round((Date.now() - started) / 1000)} s`);
      })
      .catch((error) => {
        const { readingSince, ...rest } = state;
        state = { ...rest, status: "failed", error: String(error?.message ?? error).slice(0, 2000), failedAt: new Date().toISOString() };
        log(`spend: CodeBurn read failed: ${state.error}`);
      })
      .finally(() => { running = null; })
      .then(() => state);
    return running;
  };

  // Before the first read, and after one that found nothing, a PATH check says whether CodeBurn is installed.
  const snapshot = () => {
    if (!running && (state.status === "idle" || state.status === "missing")) {
      state = find() ? { status: "idle", readAt: null, error: null } : { status: "missing", readAt: null, error: null, text: "CodeBurn not installed" };
    }
    return state;
  };

  return {
    snapshot,
    read,
    reading: () => Boolean(running),
  };
}
