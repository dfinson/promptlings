// Foreman phone access: a second listener that serves only the phone page, lane state, live changes,
// recording decisions and redeeming a pairing code, reached through one persistent Microsoft dev tunnel
// restricted to the owner's account. Starting, extending and stopping access, making codes and unpairing
// happen only through setup(), which the PC port calls. Node built-ins only.

import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify } from "./store.mjs";
import { foremanBase } from "./paths.mjs";

export const PHONE_PORT = 4894;
// A second dashboard on the same PC, such as one under test, names its own phone port here; 0 picks a free one.
const portFromEnvironment = () => {
  const value = process.env.FOREMAN_PHONE_PORT;
  if (value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= 65535 ? number : null;
};
const MINUTE = 60000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const FIRST_SPAN = DAY;
const EXTEND_SPAN = 7 * DAY;
const MAX_SPAN = 30 * DAY;
const IDLE_LIMIT = 30 * DAY;
const CODE_LIFE = 5 * MINUTE;
const CODE_TRIES = 5;
const SEEN_SAVE = MINUTE;
const BODY_LIMIT = 16 * 1024;
const HOST_WAIT = 60000;
const COOKIE = "__Host-foreman-phone";
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const SIGN_IN = /log ?in|unauthori[sz]ed|sign[ -]?in|not authenticated/i;
const ROUTES = new Set(["GET /", "GET /api/state", "GET /api/lane", "GET /events", "POST /pair", "POST /api/decide"]);
const PAGE = join(dirname(fileURLToPath(import.meta.url)), "public", "phone.html");

const STATUS_FIELDS = ["category", "word", "inbox", "notReporting", "cause", "waitsOn", "stalled", "escalated", "stoppedWithoutReason", "lastMessage"];
const REQUEST_FIELDS = ["seq", "at", "kind", "category", "needs", "question", "why", "recommendation", "reasoning", "alternatives", "links", "attempt", "binds", "dependencies"];
const DECISION_FIELDS = ["id", "kind", "revision", "attempt", "escalation", "answer", "note", "source", "device", "state", "createdAt", "updatedAt"];

// The latest decision already made for this bind, matched the way the PC page matches it.
export function answeredFor(decisions, bind) {
  if (!bind) return null;
  return (decisions ?? []).filter((decision) => String(decision.kind ?? "") === String(bind.kind ?? "")
    && String(decision.revision ?? "") === String(bind.revision ?? "")
    && Number(decision.attempt) === Number(bind.attempt)
    && (bind.escalation == null || Number(decision.escalation ?? 0) === Number(bind.escalation))).slice(-1)[0] ?? null;
}

let current = null;

// The running listener, for the Phone access setup routes on the PC port.
export function phoneListener() {
  return current;
}

const hash = (value) => createHash("sha256").update(String(value)).digest("hex");
const same = (a, b) => typeof a === "string" && typeof b === "string" && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const pick = (source, fields) => Object.fromEntries(fields.filter((key) => source?.[key] !== undefined).map((key) => [key, source[key]]));

function defaultDevtunnel() {
  return {
    run: (args) => new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let child;
      try {
        child = spawn("devtunnel", args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) {
        resolve({ code: -1, stdout, stderr: `${error.code ?? ""} ${error.message}` });
        return;
      }
      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");
      child.stdout.on("data", (chunk) => { stdout += chunk; });
      child.stderr.on("data", (chunk) => { stderr += chunk; });
      child.on("error", (error) => resolve({ code: -1, stdout, stderr: `${stderr}${error.code ?? ""} ${error.message}` }));
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    }),
    spawnHost: (args) => spawn("devtunnel", args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }),
    restartDelay: 5000,
  };
}

// Reads a JSON request body of at most 16 KB.
export function readJsonBody(request, limit = BODY_LIMIT) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let failed = false;
    request.on("data", (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(Object.assign(new Error("The request body is too large."), { status: 413 }));
        request.resume();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (failed) return;
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        const value = text ? JSON.parse(text) : {};
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
        resolve(value);
      } catch {
        reject(Object.assign(new Error("The request body is not a JSON object."), { status: 400 }));
      }
    });
    request.on("error", (error) => { if (!failed) { failed = true; reject(error); } });
  });
}

export function startPhoneListener(context, options = {}) {
  const clock = options.clock ?? Date.now;
  const dataDir = options.dataDir ?? foremanBase();
  const file = join(dataDir, "phone.json");
  const tunnel = { ...defaultDevtunnel(), ...(options.devtunnel ?? {}) };
  const store = context.store;
  const decide = (input) => (context.decide ? context.decide(input) : store.decide({ ...input, source: "phone" }));
  const log = (message) => { try { context.log?.(`Phone access: ${message}`); } catch {} };
  const iso = (ms) => new Date(ms).toISOString();
  const page = readFileSync(PAGE, "utf8");

  const blank = () => ({
    access: { on: false, startedAt: null, until: null, endedAt: null, endReason: null, tunnelId: null, url: null, port: null, signInNeeded: false },
    code: null,
    pairings: [],
  });
  let data = blank();
  try {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    data = {
      access: { ...data.access, ...(saved.access ?? {}) },
      code: saved.code ?? null,
      pairings: Array.isArray(saved.pairings) ? saved.pairings : [],
    };
  } catch (error) {
    if (error.code !== "ENOENT") log(`could not read ${file}, starting with access off: ${error.message}`);
  }
  const save = () => {
    mkdirSync(dataDir, { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
    renameSync(temporary, file);
  };

  let port = null;
  const preferred = options.port ?? portFromEnvironment() ?? PHONE_PORT;
  let movedFrom = null;
  let listening = false;
  let portError = null;
  let closed = false;
  let host = null;
  let restartTimer = null;
  let expiryTimer = null;
  let changeTimer = null;
  const streams = new Set();

  const sse = (response, event, payload) => {
    try { response.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`); } catch {}
  };
  // Phones hear about changes once per burst and then read the state again.
  const changed = () => {
    try { context.changed?.(); } catch {}
    if (changeTimer || closed) return;
    changeTimer = setTimeout(() => {
      changeTimer = null;
      for (const stream of streams) sse(stream.response, "change", { at: iso(clock()) });
    }, 250);
    changeTimer.unref?.();
  };
  const dropStreams = () => {
    const ids = new Set(data.pairings.map((pairing) => pairing.id));
    for (const stream of [...streams]) {
      if (ids.has(stream.pairing)) continue;
      streams.delete(stream);
      sse(stream.response, "unpaired", {});
      stream.response.end();
    }
  };
  let unsubscribe = null;
  try { unsubscribe = context.subscribe?.(() => changed()) ?? null; } catch (error) { log(`could not follow changes: ${error.message}`); }
  const keepAlive = setInterval(() => {
    for (const stream of streams) { try { stream.response.write(": keep-alive\n\n"); } catch {} }
  }, 25000);
  keepAlive.unref?.();

  // A pairing ends after 30 days unused.
  const prune = () => {
    const now = clock();
    const before = data.pairings.length;
    data.pairings = data.pairings.filter((pairing) => Date.parse(pairing.lastSeen) + IDLE_LIMIT >= now);
    if (data.pairings.length === before) return;
    save();
    dropStreams();
    changed();
  };

  const stopHost = () => {
    clearTimeout(restartTimer);
    restartTimer = null;
    if (!host) return;
    const child = host;
    host = null;
    child.intentional = true;
    try { child.kill(); } catch (error) { log(`could not stop the tunnel host: ${error.message}`); }
  };

  // Hosts the tunnel and resolves with its browser address. A host that exits on its own is started again.
  const hostTunnel = (id) => new Promise((resolve, reject) => {
    let output = "";
    let settled = false;
    let timer = null;
    const settle = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    let child;
    try {
      child = tunnel.spawnHost(["host", id]);
    } catch (error) {
      reject(error);
      return;
    }
    host = child;
    timer = setTimeout(() => settle(reject, Object.assign(new Error("The tunnel host did not report its address within a minute."), { output })), HOST_WAIT);
    timer.unref?.();
    const read = (chunk) => {
      output = `${output}${chunk}`.slice(-16384);
      const found = /Connect via browser:\s*(https:\/\/\S+)/.exec(output);
      if (found) settle(resolve, found[1].replace(/\/+$/, ""));
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.on("error", (error) => settle(reject, Object.assign(error, { output })));
    child.on("exit", (code) => {
      if (host === child) host = null;
      settle(reject, Object.assign(new Error(`The tunnel host exited with ${code} before it was ready.`), { output }));
      if (child.intentional || closed || !data.access.on || data.access.tunnelId !== id) return;
      if (SIGN_IN.test(output)) {
        data.access.signInNeeded = true;
        save();
        changed();
        log("the tunnel host stopped because the PC's tunnel sign-in lapsed");
        return;
      }
      log(`the tunnel host exited with ${code}; starting it again`);
      clearTimeout(restartTimer);
      restartTimer = setTimeout(() => {
        restartTimer = null;
        if (closed || host || !data.access.on || data.access.tunnelId !== id) return;
        hostTunnel(id).then((url) => {
          if (data.access.tunnelId !== id || !data.access.on) return;
          data.access.url = url;
          data.access.signInNeeded = false;
          save();
          changed();
        }, (error) => log(`the tunnel host did not start again: ${error.message}`));
      }, tunnel.restartDelay ?? 5000);
      restartTimer.unref?.();
    });
  });

  // Ending access deletes the tunnel and tells each phone when access ended.
  const endAccess = (reason, at = clock()) => {
    if (!data.access.on) return Promise.resolve(true);
    const id = data.access.tunnelId;
    const endedAt = iso(at);
    data.access = { ...data.access, on: false, until: null, endedAt, endReason: reason, url: null, tunnelId: null };
    data.code = null;
    save();
    clearTimeout(expiryTimer);
    stopHost();
    for (const stream of streams) {
      sse(stream.response, "ended", { endedAt, endReason: reason });
      stream.response.end();
    }
    streams.clear();
    changed();
    log(`access ${reason} at ${endedAt}`);
    if (!id) return Promise.resolve(true);
    return Promise.resolve(tunnel.run(["delete", id, "-f"])).then((result) => {
      if (result.code === 0) return true;
      log(`could not delete tunnel ${id}: ${`${result.stderr ?? ""} ${result.stdout ?? ""}`.trim()}`);
      return false;
    }, (error) => {
      log(`could not delete tunnel ${id}: ${error.message}`);
      return false;
    });
  };
  const expired = () => data.access.on && clock() >= Date.parse(data.access.until);
  const checkExpiry = () => {
    if (expired()) endAccess("expired", Date.parse(data.access.until));
  };
  const scheduleExpiry = () => {
    clearTimeout(expiryTimer);
    if (!data.access.on || closed) return;
    const wait = Math.max(1000, Math.min(Date.parse(data.access.until) - clock(), 2 ** 31 - 1));
    expiryTimer = setTimeout(() => { checkExpiry(); scheduleExpiry(); }, wait);
    expiryTimer.unref?.();
  };

  const status = () => {
    checkExpiry();
    prune();
    const access = data.access;
    const now = clock();
    return {
      on: access.on,
      startedAt: access.on ? access.startedAt : null,
      until: access.until,
      longest: access.on ? iso(Date.parse(access.startedAt) + MAX_SPAN) : null,
      endedAt: access.endedAt,
      endReason: access.endReason,
      url: access.on ? access.url : null,
      tunnelId: access.tunnelId,
      signInNeeded: Boolean(access.signInNeeded),
      port,
      preferredPort: preferred,
      portMoved: movedFrom != null && port != null ? { from: movedFrom, to: port, reason: "in-use" } : null,
      portError: portError ? portError.message : null,
      code: data.code && Date.parse(data.code.expires) > now ? { expires: data.code.expires } : null,
      pairings: data.pairings.map((pairing) => ({
        id: pairing.id, name: pairing.name, created: pairing.created, lastSeen: pairing.lastSeen,
        expires: iso(Date.parse(pairing.lastSeen) + IDLE_LIMIT),
      })),
    };
  };

  const failure = (result, what) => {
    const text = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim();
    if (result.code === -1 && /ENOENT/.test(text)) {
      return { status: 409, body: { ...status(), error: "devtunnel-missing", message: "The devtunnel CLI is not installed on this PC. Install it with winget install Microsoft.devtunnel, sign in with devtunnel user login, then start phone access again." } };
    }
    if (SIGN_IN.test(text)) {
      data.access.signInNeeded = true;
      save();
      changed();
      return { status: 409, body: { ...status(), error: "sign-in", message: "The PC's tunnel sign-in has lapsed. Run devtunnel user login with the Microsoft account that owns this PC's tunnel, then start phone access again." } };
    }
    return { status: 502, body: { ...status(), error: "devtunnel", message: `${what} did not work. The tunnel tool reported: ${text || `exit code ${result.code}`}` } };
  };

  const start = async () => {
    checkExpiry();
    if (data.access.on) return { status: 200, body: status() };
    if (!listening) return { status: 503, body: { ...status(), error: "port", message: "Phone access could not open a port on this PC. Restart the dashboard and try again." } };
    const name = `foreman-phone-${randomBytes(4).toString("hex")}`;
    const created = await tunnel.run(["create", name, "-e", "24h", "-j"]);
    if (created.code !== 0) return failure(created, "Creating the tunnel");
    let id = null;
    try { id = JSON.parse(created.stdout).tunnel?.tunnelId ?? null; } catch {}
    id ??= /"tunnelId"\s*:\s*"([^"]+)"/.exec(created.stdout)?.[1] ?? /Tunnel ID\s*:\s*(\S+)/i.exec(created.stdout)?.[1] ?? null;
    const discard = async (tunnelId) => {
      stopHost();
      const removed = await tunnel.run(["delete", tunnelId, "-f"]);
      if (removed.code !== 0) log(`could not delete tunnel ${tunnelId}: ${`${removed.stderr} ${removed.stdout}`.trim()}`);
    };
    if (!id) {
      await discard(name);
      return { status: 502, body: { ...status(), error: "devtunnel", message: `Creating the tunnel did not report its id: ${created.stdout.trim()}` } };
    }
    const ported = await tunnel.run(["port", "create", id, "-p", String(port), "--protocol", "http", "-j"]);
    if (ported.code !== 0) {
      await discard(id);
      return failure(ported, "Adding the phone port to the tunnel");
    }
    let url;
    try {
      url = await hostTunnel(id);
    } catch (error) {
      await discard(id);
      return failure({ code: 1, stdout: error.output ?? "", stderr: error.message }, "Hosting the tunnel");
    }
    const now = clock();
    data.access = { on: true, startedAt: iso(now), until: iso(now + FIRST_SPAN), endedAt: null, endReason: null, tunnelId: id, url, port, signInNeeded: false };
    save();
    scheduleExpiry();
    changed();
    log(`access on until ${data.access.until} through ${url}`);
    return { status: 200, body: status() };
  };

  // devtunnel counts an expiration from now, so it gets the time left until the new end.
  const span = (ms) => (ms % DAY === 0 ? `${ms / DAY}d` : `${Math.ceil(ms / HOUR)}h`);
  const extend = async () => {
    checkExpiry();
    if (!data.access.on) return { status: 409, body: { ...status(), error: "off", message: "Phone access is off. Start it first." } };
    const now = clock();
    const longest = Date.parse(data.access.startedAt) + MAX_SPAN;
    const until = Math.max(Date.parse(data.access.until), Math.min(now + EXTEND_SPAN, longest));
    const result = await tunnel.run(["update", data.access.tunnelId, "-e", span(until - now)]);
    if (result.code !== 0) return failure(result, "Extending the tunnel");
    data.access.until = iso(until);
    save();
    scheduleExpiry();
    changed();
    return { status: 200, body: status() };
  };

  const stop = async () => {
    checkExpiry();
    if (!data.access.on) return { status: 200, body: status() };
    const deleted = await endAccess("stopped");
    return { status: 200, body: { ...status(), deleted } };
  };

  const newCode = () => {
    checkExpiry();
    if (!data.access.on) return { status: 409, body: { ...status(), error: "off", message: "Start phone access before pairing a phone." } };
    const raw = Array.from(randomBytes(8), (byte) => ALPHABET[byte & 31]).join("");
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    const expires = iso(clock() + CODE_LIFE);
    data.code = { hash: hash(raw), expires, failures: 0 };
    save();
    const link = `${data.access.url}/#pair=${code}`;
    return { status: 200, body: { code, url: link, qr: qrSvg(link), expires } };
  };

  const unpair = (id) => {
    const before = data.pairings.length;
    data.pairings = data.pairings.filter((pairing) => pairing.id !== id);
    if (data.pairings.length === before) return { status: 404, body: { ...status(), error: "unknown-pairing" } };
    save();
    dropStreams();
    changed();
    return { status: 200, body: status() };
  };

  // When the dashboard starts again while access is on, the same tunnel is hosted again.
  const restore = async () => {
    if (!data.access.on) return;
    if (expired()) {
      await endAccess("expired", Date.parse(data.access.until));
      return;
    }
    const id = data.access.tunnelId;
    if (data.access.port !== port) {
      if (data.access.port) {
        const removed = await tunnel.run(["port", "delete", id, "-p", String(data.access.port)]);
        if (removed.code !== 0) log(`could not remove the old port ${data.access.port} from the tunnel: ${`${removed.stderr} ${removed.stdout}`.trim()}`);
      }
      const ported = await tunnel.run(["port", "create", id, "-p", String(port), "--protocol", "http", "-j"]);
      if (ported.code !== 0) {
        const text = `${ported.stderr} ${ported.stdout}`.trim();
        if (SIGN_IN.test(text)) {
          data.access.signInNeeded = true;
          save();
        } else await endAccess("unavailable");
        log(`could not add the phone port to tunnel ${id}: ${text}`);
        return;
      }
      data.access.port = port;
      save();
    }
    scheduleExpiry();
    try {
      data.access.url = await hostTunnel(id);
      data.access.signInNeeded = false;
      save();
      changed();
    } catch (error) {
      if (SIGN_IN.test(`${error.message} ${error.output ?? ""}`)) {
        data.access.signInNeeded = true;
        save();
        changed();
      }
      log(`could not host tunnel ${id} again: ${error.message}`);
    }
  };

  let chain = Promise.resolve();
  const serial = (fn) => {
    const result = chain.then(fn);
    chain = result.catch(() => {});
    return result;
  };

  const json = (response, code, body, extra = {}) => {
    response.writeHead(code, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      ...extra,
    });
    response.end(JSON.stringify(body));
  };

  const authenticate = (request) => {
    const cookies = String(request.headers.cookie ?? "").split(";").map((part) => part.trim());
    const token = cookies.find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    prune();
    const fingerprint = hash(token);
    const pairing = data.pairings.find((candidate) => same(candidate.fingerprint, fingerprint));
    if (!pairing) return null;
    const now = clock();
    const saved = Date.parse(pairing.lastSeen);
    pairing.lastSeen = iso(now);
    if (now - saved >= SEEN_SAVE) save();
    return pairing;
  };

  const safeLane = (lane, now, recent) => {
    const raw = classify(lane, now);
    const status = pick(raw, STATUS_FIELDS);
    if (raw.recovery) status.recovery = pick(raw.recovery, ["attempts", "needs"]);
    const decisions = store.decisions(lane.id);
    const safeDecision = (decision) => ({ ...pick(decision, DECISION_FIELDS), delivery: store.delivery(decision, lane) });
    const request = lane.openRequest ? pick(lane.openRequest, REQUEST_FIELDS) : null;
    // Matched over every decision, so the short list sent with the state cannot hide an answer.
    if (request) {
      const answered = answeredFor(decisions, request.binds);
      request.answered = answered ? safeDecision(answered) : null;
    }
    return {
      ...pick(lane, ["id", "title", "repo", "harness", "phase", "attempt", "revision", "startedAt", "endedAt", "completedAt", "connected", "waiting", "lastEventAt", "lastMessage", "stopReason"]),
      dependsOn: (lane.dependsOn ?? []).map((dep) => pick(dep, ["id", "title", "merged"])),
      status,
      request,
      decisions: (recent ? decisions.slice(-recent) : decisions).map(safeDecision),
    };
  };

  const stateFor = (pairing) => {
    const now = clock();
    const lanes = store.lanes().map((lane) => safeLane(lane, now, 3));
    let spend = null;
    try { spend = context.state?.()?.spend ?? null; } catch (error) { log(`could not read spend: ${error.message}`); }
    return {
      at: iso(now),
      until: data.access.until,
      device: { id: pairing.id, name: pairing.name },
      lanes,
      inbox: lanes.filter((lane) => lane.status.inbox).map((lane) => lane.id),
      spend,
    };
  };

  const pairRoute = async (request, response) => {
    const body = await readJsonBody(request);
    const code = String(body.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const now = clock();
    const pending = data.code;
    const live = pending && now <= Date.parse(pending.expires);
    if (!live || code.length !== 8 || !same(hash(code), pending.hash)) {
      if (pending && !live) data.code = null;
      else if (pending && (pending.failures = (pending.failures ?? 0) + 1) >= CODE_TRIES) data.code = null;
      if (pending) save();
      json(response, 403, { error: "code-refused", message: "That code is wrong, already used or older than 5 minutes. Make a new code on the PC." });
      return;
    }
    data.code = null;
    const token = randomBytes(32).toString("base64url");
    const name = String(body.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "Phone";
    const pairing = { id: randomUUID(), name, fingerprint: hash(token), created: iso(now), lastSeen: iso(now) };
    data.pairings.push(pairing);
    save();
    changed();
    log(`paired ${name}`);
    json(response, 201, { device: { id: pairing.id, name } }, {
      "Set-Cookie": `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${IDLE_LIMIT / 1000}`,
    });
  };

  const decideRoute = async (request, response, pairing) => {
    const body = await readJsonBody(request);
    const attempt = Number(body.attempt);
    const answer = typeof body.answer === "string" ? body.answer.trim() : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) : "";
    if (typeof body.lane !== "string" || typeof body.kind !== "string" || body.revision == null || !Number.isInteger(attempt) || !answer || answer.length > 4000) {
      json(response, 400, { ok: false, error: "invalid", message: "A decision needs a lane, kind, revision, attempt and answer." });
      return;
    }
    const result = decide({
      lane: body.lane, kind: body.kind, revision: String(body.revision), attempt, answer,
      note: note || null, device: pairing.name,
    });
    if (!result?.ok) {
      json(response, { stale: 409, "unknown-lane": 404, unauthorized: 403 }[result?.error] ?? 400, result ?? { ok: false, error: "failed" });
      return;
    }
    json(response, 200, { ...result, delivery: store.delivery(result.decision) });
  };

  const handle = async (request, response) => {
    if (!["localhost", `localhost:${port}`, `127.0.0.1:${port}`].includes(String(request.headers.host ?? "").toLowerCase())) {
      request.resume();
      json(response, 403, { error: "host" });
      return;
    }
    const target = new URL(request.url, "http://localhost");
    const route = `${request.method} ${target.pathname}`;
    if (request.method !== "POST" || !ROUTES.has(route)) request.resume();
    if (!ROUTES.has(route)) {
      json(response, 404, { error: "not-found" });
      return;
    }
    if (route === "GET /") {
      const nonce = randomBytes(16).toString("base64");
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      });
      response.end(page.replaceAll("{{nonce}}", nonce));
      return;
    }
    checkExpiry();
    if (!data.access.on) {
      request.resume();
      json(response, 403, { error: "off", endedAt: data.access.endedAt, endReason: data.access.endReason });
      return;
    }
    if (route === "POST /pair") {
      await pairRoute(request, response);
      return;
    }
    const pairing = authenticate(request);
    if (!pairing) {
      request.resume();
      json(response, 401, { error: "unpaired", message: "This phone is not paired. Pair it from the PC's Phone access view." });
      return;
    }
    if (route === "GET /api/state") {
      json(response, 200, stateFor(pairing));
      return;
    }
    if (route === "GET /api/lane") {
      const lane = store.lane(target.searchParams.get("id") ?? "");
      if (!lane) {
        json(response, 404, { error: "unknown-lane" });
        return;
      }
      json(response, 200, { lane: { ...safeLane(lane, clock()), phases: store.phases(lane.id) } });
      return;
    }
    if (route === "GET /events") {
      response.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        Connection: "keep-alive",
      });
      response.write("retry: 5000\n\n");
      const stream = { response, pairing: pairing.id };
      streams.add(stream);
      response.on("close", () => streams.delete(stream));
      return;
    }
    if (request.headers["x-foreman-phone"] !== "1") {
      request.resume();
      json(response, 403, { error: "header", message: "Decisions are accepted only from the phone page." });
      return;
    }
    await decideRoute(request, response, pairing);
  };

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (!error.status) log(`request failed: ${error.stack ?? error.message}`);
      if (response.headersSent) {
        response.end();
        return;
      }
      json(response, error.status ?? 500, { error: error.status ? "invalid" : "failed", message: error.message });
    });
  });

  // The preferred port is tried first; when another program holds it, the system picks a free one.
  const ready = new Promise((resolve) => {
    const listen = (target) => server.listen(target, "127.0.0.1");
    server.on("listening", () => {
      port = server.address().port;
      listener.port = port;
      listening = true;
      if (movedFrom != null) log(`port ${movedFrom} was in use, so phone access listens on port ${port}`);
      restore().catch((error) => log(`could not restore access: ${error.message}`)).finally(resolve);
    });
    server.on("error", (error) => {
      if (listening) return;
      if (error.code === "EADDRINUSE" && preferred !== 0 && movedFrom == null) {
        movedFrom = preferred;
        listen(0);
        return;
      }
      portError = error;
      log(`the phone port could not listen: ${error.message}`);
      resolve();
    });
    listen(preferred);
  });

  let stopping = null;
  const listener = {
    port: null,
    ready,
    // What the PC port's Phone access setup routes call.
    setup: (action, body = {}) => serial(async () => {
      await ready;
      if (closed) return { status: 503, body: { error: "closed" } };
      if (action === "status") return { status: 200, body: status() };
      if (action === "start") return start();
      if (action === "stop") return stop();
      if (action === "extend") return extend();
      if (action === "code") return newCode();
      if (action === "unpair") return unpair(body?.id);
      return { status: 404, body: { error: "unknown-action" } };
    }),
    // The footer slot on the PC page: null while access is off and signed in.
    footer: () => {
      checkExpiry();
      const access = data.access;
      const moved = movedFrom != null && port != null ? { from: movedFrom, to: port, reason: "in-use" } : null;
      if (access.on) return { on: true, until: access.until, url: access.url, paired: data.pairings.length, signInNeeded: Boolean(access.signInNeeded), port, portMoved: moved };
      if (access.signInNeeded) return { on: false, signInNeeded: true, port, portMoved: moved };
      return moved ? { on: false, signInNeeded: false, port, portMoved: moved } : null;
    },
    // Stops listening and hosting without ending access, so a restarted dashboard hosts the same tunnel.
    stop: () => {
      stopping ??= (async () => {
        await ready;
        await chain;
        closed = true;
        clearTimeout(expiryTimer);
        clearTimeout(restartTimer);
        clearTimeout(changeTimer);
        clearInterval(keepAlive);
        try { unsubscribe?.(); } catch {}
        stopHost();
        for (const stream of streams) stream.response.end();
        streams.clear();
        if (current === listener) current = null;
        if (!listening) return;
        await new Promise((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections?.();
        });
        listening = false;
      })();
      return stopping;
    },
  };
  current = listener;
  return listener;
}

// ---------- QR code ----------
// Byte mode, error correction level M, versions 1 to 10: enough for a tunnel address with its pairing code.

const QR_BLOCKS = [null,
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
const QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function gfMultiply(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function rsDivisor(degree) {
  const result = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 2);
  }
  return result;
}

function rsRemainder(data, divisor) {
  const result = divisor.map(() => 0);
  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    divisor.forEach((coefficient, i) => { result[i] ^= gfMultiply(coefficient, factor); });
  }
  return result;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function penalty(modules) {
  const size = modules.length;
  let score = 0;
  const lines = [];
  for (let i = 0; i < size; i++) {
    lines.push(modules[i]);
    lines.push(modules.map((row) => row[i]));
  }
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run += 1;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    for (let i = 0; i + 7 <= size; i++) {
      if (!(line[i] && !line[i + 1] && line[i + 2] && line[i + 3] && line[i + 4] && !line[i + 5] && line[i + 6])) continue;
      const lightBefore = [1, 2, 3, 4].every((k) => i - k < 0 || !line[i - k]);
      const lightAfter = [7, 8, 9, 10].every((k) => i + k >= size || !line[i + k]);
      if (lightBefore || lightAfter) score += 40;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) dark += 1;
      if (y + 1 < size && x + 1 < size) {
        const value = modules[y][x];
        if (modules[y][x + 1] === value && modules[y + 1][x] === value && modules[y + 1][x + 1] === value) score += 3;
      }
    }
  }
  const total = size * size;
  score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
  return score;
}

// The modules of a QR code for `text`, as rows of booleans where true is dark.
export function qrMatrix(text) {
  const bytes = [...Buffer.from(String(text), "utf8")];
  const capacity = (version) => QR_BLOCKS[version][1].reduce((sum, [count, length]) => sum + count * length, 0);
  let version = 1;
  while (version <= 10 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > capacity(version) * 8) version += 1;
  if (version > 10) throw new Error("The text is too long for the pairing QR code.");
  const [ecLength, groups] = QR_BLOCKS[version];
  const dataLength = capacity(version);

  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) put(byte, 8);
  put(0, Math.min(4, dataLength * 8 - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < dataLength * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((value, bit) => (value << 1) | bit, 0));

  const divisor = rsDivisor(ecLength);
  const blocks = [];
  let offset = 0;
  for (const [count, length] of groups) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + length);
      offset += length;
      blocks.push({ data: block, ec: rsRemainder(block, divisor) });
    }
  }
  const codewords = [];
  const longest = Math.max(...blocks.map((block) => block.data.length));
  for (let i = 0; i < longest; i++) for (const block of blocks) if (i < block.data.length) codewords.push(block.data[i]);
  for (let i = 0; i < ecLength; i++) for (const block of blocks) codewords.push(block.ec[i]);

  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { modules[y][x] = dark; fixed[y][x] = true; };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, distance !== 2 && distance !== 4);
      }
    }
  }
  const align = QR_ALIGN[version];
  const last = align.length - 1;
  align.forEach((ay, i) => align.forEach((ax, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = (target, mask) => {
    const value = mask; // level M has format bits 00
    let remainder = value;
    for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ ((remainder >>> 9) * 0x537);
    const word = ((value << 10) | remainder) ^ 0x5412;
    const bit = (i) => ((word >>> i) & 1) === 1;
    const place = (x, y, dark) => { target[y][x] = dark; fixed[y][x] = true; };
    for (let i = 0; i <= 5; i++) place(8, i, bit(i));
    place(8, 7, bit(6));
    place(8, 8, bit(7));
    place(7, 8, bit(8));
    for (let i = 9; i < 15; i++) place(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) place(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) place(8, size - 15 + i, bit(i));
    place(8, size - 8, true);
  };
  format(modules, 0);
  if (version >= 7) {
    let remainder = version;
    for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ ((remainder >>> 11) * 0x1f25);
    const word = (version << 12) | remainder;
    for (let i = 0; i < 18; i++) {
      const dark = ((word >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }

  let index = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - step : step;
        if (fixed[y][x] || index >= codewords.length * 8) continue;
        modules[y][x] = ((codewords[index >>> 3] >>> (7 - (index & 7))) & 1) === 1;
        index += 1;
      }
    }
  }

  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = modules.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== MASKS[mask](x, y))));
    format(candidate, mask);
    const score = penalty(candidate);
    if (!best || score < best.score) best = { score, mask, modules: candidate };
  }
  return { version, size, mask: best.mask, modules: best.modules };
}

// The QR code as an SVG with a four-module quiet zone.
export function qrSvg(text) {
  const { size, modules } = qrMatrix(text);
  const full = size + 8;
  let path = "";
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" width="${full * 6}" height="${full * 6}" shape-rendering="crispEdges" role="img" aria-label="Pairing QR code"><rect width="${full}" height="${full}" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}
