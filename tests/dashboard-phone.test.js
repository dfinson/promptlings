// Criterion phone-access: pairing, owner-only tunnel, refusals, one attributed decision, restart and stop.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { EventEmitter, once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOUR = 3600000;
const DAY = 24 * HOUR;

let modules;
async function load() {
  modules ??= {
    store: await import("../dashboard/store.mjs"),
    phone: await import("../dashboard/phone.mjs"),
  };
  return modules;
}

// A stand-in for the devtunnel CLI: records every command and hosts a tunnel that prints its browser address.
function fakeDevtunnel({ failCreate = null } = {}) {
  const calls = [];
  const hosts = [];
  return {
    calls,
    hosts,
    commands: () => calls.map((args) => args.join(" ")),
    run: async (args) => {
      calls.push(args);
      if (args[0] === "create" && failCreate) return { code: 1, stdout: "", stderr: failCreate };
      if (args[0] === "create") return { code: 0, stdout: JSON.stringify({ tunnel: { tunnelId: `${args[1]}.euw` } }), stderr: "" };
      if (args[0] === "delete") return { code: 0, stdout: `Deleted: ${args[1]}`, stderr: "" };
      return { code: 0, stdout: "{}", stderr: "" };
    },
    spawnHost: (args) => {
      calls.push(args);
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.killed = false;
      child.kill = () => { if (!child.killed) { child.killed = true; setImmediate(() => child.emit("exit", null)); } };
      hosts.push(child);
      setImmediate(() => child.stdout.emit("data", `Hosting port\nConnect via browser: https://abc123-4748.euw.devtunnels.ms\n`));
      return child;
    },
  };
}

function request(port, method, path, { cookie, headers = {}, body, host = `localhost:${port}` } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : JSON.stringify(body);
    const req = httpRequest({
      host: "127.0.0.1", port, method, path, agent: false,
      headers: {
        Host: host,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(payload ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { text += chunk; });
      res.on("end", () => {
        let json = null;
        try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// Reads server-sent events until one named `name` arrives.
function streamUntil(port, cookie, name) {
  return new Promise((resolve, reject) => {
    const seen = [];
    const req = httpRequest({ host: "127.0.0.1", port, path: "/events", headers: { Host: `localhost:${port}`, Cookie: cookie } }, (res) => {
      let buffer = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        buffer += chunk;
        let index;
        while ((index = buffer.indexOf("\n\n")) !== -1) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (!event) continue;
          seen.push(event);
          if (event === name) { req.destroy(); resolve({ seen, data: JSON.parse(data) }); return; }
        }
      });
      res.on("end", () => resolve({ seen, data: null }));
    });
    req.on("error", (error) => { if (error.code !== "ECONNRESET") reject(error); });
    req.end();
    streamUntil.ready = new Promise((ready) => req.on("response", ready));
  });
}

function request2(seq, revision = "r7", attempt = 1) {
  return {
    lane: "core", seq, kind: "decision", category: "authorization", needs: "Needs approval",
    question: "Approve the specification?", why: "The lane waits for approval before it builds.",
    recommendation: "Approve", reasoning: "The review found no open issue.",
    alternatives: [{ option: "Ask for changes", consequence: "The lane revises the specification." }],
    links: ["http://127.0.0.1:4893/"], attempt, dependencies: [], binds: { kind: "spec-approval", revision, attempt },
  };
}

async function setup(t, { devtunnel = fakeDevtunnel(), dir } = {}) {
  const { store: storeModule, phone } = await load();
  dir ??= mkdtempSync(join(tmpdir(), "foreman-phone-"));
  const clock = { now: Date.parse("2026-11-20T10:00:00Z") };
  const now = () => clock.now;
  const store = storeModule.openStore(join(dir, "foreman.db"), { clock: now });
  store.registerLane({
    id: "core", repo: "cohortex", title: "Core", harness: "copilot-cli", sessionId: "11111111-1111-1111-1111-111111111111",
    worktree: "C:\\work\\core", startedAt: new Date(clock.now).toISOString(),
  });
  store.connection("core", true);
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Review spec", revision: "r7" });
  store.report(request2(2));
  const subscribers = new Set();
  const context = {
    store,
    state: () => ({ footer: { phone: null }, spend: { today: 1.25 } }),
    subscribe: (fn) => { subscribers.add(fn); return () => subscribers.delete(fn); },
    decide: (input) => store.decide({ ...input, source: "phone" }),
    changes: 0,
    changed: () => { context.changes += 1; },
    log: () => {},
  };
  const open = [];
  const start = async () => {
    const listener = phone.startPhoneListener(context, { port: 0, dataDir: dir, clock: now, devtunnel: { ...devtunnel, restartDelay: 0 } });
    await listener.ready;
    open.push(listener);
    return listener;
  };
  const listener = await start();
  t.after(async () => {
    for (const item of open) await item.stop();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { phone, store, context, clock, dir, devtunnel, listener, start, subscribers };
}

async function pair(listener, name = "Pixel") {
  const code = await listener.setup("code");
  const res = await request(listener.port, "POST", "/pair", { body: { code: code.body.code, name } });
  assert.equal(res.status, 201, res.text);
  return res.headers["set-cookie"][0].split(";")[0];
}

const decision = { lane: "core", kind: "spec-approval", revision: "r7", attempt: 1, answer: "Approve" };

test("phone access is off until the PC starts it, and an off phone port refuses pairing and state", async (t) => {
  const { listener, devtunnel } = await setup(t);
  assert.equal((await listener.setup("status")).body.on, false);
  assert.deepEqual(devtunnel.calls, []);
  const page = await request(listener.port, "GET", "/");
  assert.equal(page.status, 200);
  for (const [method, path] of [["GET", "/api/state"], ["GET", "/events"], ["POST", "/pair"], ["POST", "/api/decide"]]) {
    const res = await request(listener.port, method, path, { body: method === "POST" ? { code: "AAAA-AAAA" } : undefined });
    assert.equal(res.status, 403, `${method} ${path}`);
    assert.equal(res.json.error, "off");
  }
  assert.equal((await listener.setup("code")).status, 409);
});

test("starting access creates an owner-only tunnel to the phone port alone, for 24 hours", async (t) => {
  const { listener, devtunnel } = await setup(t);
  const started = await listener.setup("start");
  assert.equal(started.status, 200, JSON.stringify(started.body));
  assert.equal(started.body.on, true);
  assert.equal(started.body.until, "2026-11-21T10:00:00.000Z");
  assert.equal(started.body.url, "https://abc123-4748.euw.devtunnels.ms");
  const [create, port, host] = devtunnel.calls;
  assert.equal(create[0], "create");
  assert.match(create[1], /^foreman-phone-[0-9a-f]{8}$/);
  assert.deepEqual(create.slice(2, 4), ["-e", "24h"]);
  assert.ok(!create.includes("-a") && !create.includes("--allow-anonymous"), "the tunnel never allows anonymous visitors");
  assert.deepEqual(port, ["port", "create", `${create[1]}.euw`, "-p", String(listener.port), "--protocol", "http", "-j"]);
  assert.deepEqual(host, ["host", `${create[1]}.euw`]);
});

test("a pairing code works once within five minutes, and only its fingerprint is stored", async (t) => {
  const { listener, clock, dir } = await setup(t);
  await listener.setup("start");
  const first = await listener.setup("code");
  assert.match(first.body.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(first.body.url, `https://abc123-4748.euw.devtunnels.ms/#pair=${first.body.code}`);
  assert.match(first.body.qr, /^<svg /);

  assert.equal((await request(listener.port, "POST", "/pair", { body: { code: "ZZZZ-ZZZZ", name: "Pixel" } })).status, 403);
  const paired = await request(listener.port, "POST", "/pair", { body: { code: first.body.code.toLowerCase(), name: "Pixel" } });
  assert.equal(paired.status, 201);
  const cookie = paired.headers["set-cookie"][0];
  assert.match(cookie, /^__Host-foreman-phone=[A-Za-z0-9_-]{43};/);
  for (const flag of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) assert.ok(cookie.includes(flag), flag);
  const token = cookie.split(";")[0].split("=")[1];
  const saved = readFileSync(join(dir, "phone.json"), "utf8");
  assert.ok(!saved.includes(token), "the cookie value is never stored");
  assert.ok(!saved.includes(first.body.code.replace("-", "")), "the code is never stored");

  const reused = await request(listener.port, "POST", "/pair", { body: { code: first.body.code, name: "Second" } });
  assert.equal(reused.status, 403);
  assert.equal(reused.json.error, "code-refused");

  const second = await listener.setup("code");
  clock.now += 5 * 60000 + 1;
  assert.equal((await request(listener.port, "POST", "/pair", { body: { code: second.body.code, name: "Late" } })).status, 403);
  assert.deepEqual((await listener.setup("status")).body.pairings.map((p) => p.name), ["Pixel"]);
});

test("anonymous, unpaired and forged clients are refused", async (t) => {
  const { listener, store } = await setup(t);
  await listener.setup("start");
  await pair(listener);
  for (const cookie of [undefined, "__Host-foreman-phone=forged", "other=1"]) {
    for (const [method, path] of [["GET", "/api/state"], ["GET", "/api/lane?id=core"], ["GET", "/events"], ["POST", "/api/decide"]]) {
      const res = await request(listener.port, method, path, { cookie, headers: { "X-Foreman-Phone": "1" }, body: method === "POST" ? decision : undefined });
      assert.equal(res.status, 401, `${method} ${path} with ${cookie}`);
    }
  }
  assert.equal((await request(listener.port, "GET", "/api/state", { host: "evil.example" })).status, 403);
  assert.deepEqual(store.decisions("core"), []);
});

test("a paired phone sees the board and inbox and records a decision that reaches its lane once, attributed to the phone", async (t) => {
  const { listener, store, dir } = await setup(t);
  await listener.setup("start");
  const cookie = await pair(listener, "Pixel 9");

  const state = await request(listener.port, "GET", "/api/state", { cookie });
  assert.equal(state.status, 200);
  assert.equal(state.json.device.name, "Pixel 9");
  const lane = state.json.lanes.find((l) => l.id === "core");
  assert.equal(lane.status.word, "Needs approval");
  assert.equal(lane.status.inbox, true);
  assert.equal(lane.request.question, "Approve the specification?");
  assert.deepEqual(lane.request.binds, { kind: "spec-approval", revision: "r7", attempt: 1 });
  assert.deepEqual(state.json.inbox, ["core"]);
  assert.deepEqual(state.json.spend, { today: 1.25 });
  for (const field of ["worktree", "sessionId", "tab", "data"]) assert.ok(!(field in lane), `${field} stays on the PC`);
  assert.equal((await request(listener.port, "GET", "/api/lane?id=core", { cookie })).json.lane.id, "core");

  const plain = await request(listener.port, "POST", "/api/decide", { cookie, body: decision });
  assert.equal(plain.status, 403, "a decision needs the phone header as well as the cookie");
  assert.deepEqual(store.decisions("core"), []);

  const made = await request(listener.port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: decision });
  assert.equal(made.status, 200, made.text);
  assert.equal(made.json.decision.source, "phone");
  assert.equal(made.json.decision.device, "Pixel 9");
  assert.equal(made.json.decision.note, null, "the device name is not folded into the note");
  const again = await request(listener.port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: decision });
  assert.equal(again.json.repeat, true);
  assert.equal(store.decisions("core").length, 1);
  assert.equal(store.take("core").id, made.json.decision.id);
  store.received("core", made.json.decision.id);
  assert.equal(store.take("core"), null, "the lane receives it once");

  assert.equal(store.decisions("core")[0].device, "Pixel 9", "the store records which phone decided");
  const saved = JSON.parse(readFileSync(join(dir, "phone.json"), "utf8"));
  assert.ok(!("decisions" in saved), "the store, not phone.json, is the record of decisions");

  const stale = await request(listener.port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: { ...decision, revision: "r6" } });
  assert.equal(stale.status, 409);
});

test("lane tools, store files and setup actions are refused on the phone port", async (t) => {
  const { listener } = await setup(t);
  await listener.setup("start");
  const cookie = await pair(listener);
  const paths = [
    "/api/talk?repo=cohortex", "/api/screenshot?repo=cohortex&id=a", "/api/refresh?repo=cohortex", "/api/tools", "/api/lane-tools",
    "/foreman.db", "/phone.json", "/status/cohortex.json", "/dashboard.json", "/app.js", "/index.html", "/..%2fphone.json",
    "/api/phone", "/api/phone/start", "/api/phone/stop", "/api/phone/extend", "/api/phone/code", "/api/phone/unpair", "/api/spec", "/api/session",
  ];
  for (const path of paths) {
    for (const method of ["GET", "POST"]) {
      const res = await request(listener.port, method, path, { cookie, headers: { "X-Foreman-Phone": "1" }, body: method === "POST" ? {} : undefined });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  }
  assert.equal((await listener.setup("status")).body.on, true, "nothing on the phone port changed access");
});

test("when another program holds the phone port, phone access listens on a free port and says which one it moved from", async (t) => {
  const { phone, context } = await setup(t);
  const blocker = createServer();
  await new Promise((done) => blocker.listen(0, "127.0.0.1", done));
  const busy = blocker.address().port;
  const dir = mkdtempSync(join(tmpdir(), "foreman-phone-busy-"));
  const moved = phone.startPhoneListener(context, { port: busy, dataDir: dir, clock: () => Date.parse("2026-11-20T10:00:00Z"), devtunnel: { ...fakeDevtunnel(), restartDelay: 0 } });
  t.after(async () => {
    await moved.stop();
    await new Promise((done) => blocker.close(done));
    rmSync(dir, { recursive: true, force: true });
  });
  await moved.ready;
  assert.ok(moved.port && moved.port !== busy, "a free port was chosen");
  const status = (await moved.setup("status")).body;
  assert.equal(status.portError, null);
  assert.equal(status.preferredPort, busy);
  assert.deepEqual(status.portMoved, { from: busy, to: moved.port, reason: "in-use" });
  assert.deepEqual(moved.footer().portMoved, { from: busy, to: moved.port, reason: "in-use" });
  assert.equal((await request(moved.port, "GET", "/")).status, 200, "the moved port serves the phone page");
});

test("a pairing survives a dashboard restart, and the persistent tunnel is hosted again", async (t) => {
  const { listener, start, devtunnel, store } = await setup(t);
  await listener.setup("start");
  const cookie = await pair(listener);
  const creates = devtunnel.calls.filter((c) => c[0] === "create").length;
  await listener.stop();
  assert.ok(!devtunnel.commands().some((c) => c.startsWith("delete")), "a restart keeps the tunnel");

  const restarted = await start();
  assert.equal((await restarted.setup("status")).body.on, true);
  assert.equal(devtunnel.calls.filter((c) => c[0] === "create").length, creates);
  assert.equal(devtunnel.calls.filter((c) => c[0] === "host").length, 2);
  assert.equal((await request(restarted.port, "GET", "/api/state", { cookie })).status, 200);
  if (restarted.port !== listener.port) {
    assert.ok(devtunnel.commands().some((c) => c.startsWith(`port delete`) && c.includes(`-p ${listener.port}`)), "the old port leaves the tunnel");
  }
  const made = await request(restarted.port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: decision });
  assert.equal(made.status, 200);
  assert.equal(store.decisions("core").length, 1);
});

test("the tunnel host is restarted if it exits", async (t) => {
  const { listener, devtunnel } = await setup(t);
  await listener.setup("start");
  devtunnel.hosts[0].emit("exit", 1);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(devtunnel.calls.filter((c) => c[0] === "host").length, 2);
  assert.equal((await listener.setup("status")).body.on, true);
});

test("access extends to 7 days, never past 30 days, and ends on its own when it runs out", async (t) => {
  const { listener, clock, devtunnel, context } = await setup(t);
  await listener.setup("start");
  const startedAt = clock.now;
  const extended = await listener.setup("extend");
  assert.equal(extended.body.until, new Date(startedAt + 7 * DAY).toISOString());
  assert.ok(devtunnel.commands().some((c) => /^update \S+ -e 7d/.test(c)));

  clock.now += 6 * DAY;
  await listener.setup("extend");
  clock.now += 6 * DAY;
  await listener.setup("extend");
  clock.now += 6 * DAY;
  await listener.setup("extend");
  clock.now += 6 * DAY;
  const capped = await listener.setup("extend");
  assert.equal(capped.body.until, new Date(startedAt + 30 * DAY).toISOString(), "never longer than 30 days");
  assert.ok(devtunnel.commands().some((c) => /^update \S+ -e 6d/.test(c)), "devtunnel counts the expiration from now");

  clock.now = startedAt + 30 * DAY;
  context.changes = 0;
  const res = await request(listener.port, "GET", "/api/state");
  assert.equal(res.status, 403);
  assert.equal(res.json.endReason, "expired");
  assert.equal(res.json.endedAt, new Date(clock.now).toISOString());
  assert.ok(devtunnel.commands().some((c) => /^delete \S+ -f$/.test(c)), "the tunnel is deleted when access runs out");
  assert.ok(context.changes > 0, "open PC pages hear that access ran out");
});

test("a pairing left unused for 30 days ends, and the PC can unpair a phone", async (t) => {
  const { listener, clock } = await setup(t);
  await listener.setup("start");
  const idle = await pair(listener, "Old phone");
  const kept = await pair(listener, "New phone");
  const status = (await listener.setup("status")).body;
  assert.deepEqual(status.pairings.map((p) => [p.name, p.lastSeen]), [["Old phone", "2026-11-20T10:00:00.000Z"], ["New phone", "2026-11-20T10:00:00.000Z"]]);

  for (let day = 0; day < 31; day += 5) {
    clock.now += 5 * DAY;
    if (!(await listener.setup("status")).body.on) await listener.setup("start");
    await listener.setup("extend");
    assert.equal((await request(listener.port, "GET", "/api/state", { cookie: kept })).status, 200);
  }
  assert.equal((await request(listener.port, "GET", "/api/state", { cookie: idle })).status, 401);
  const names = (await listener.setup("status")).body.pairings.map((p) => p.name);
  assert.deepEqual(names, ["New phone"]);

  const id = (await listener.setup("status")).body.pairings[0].id;
  assert.equal((await listener.setup("unpair", { id })).status, 200);
  assert.equal((await request(listener.port, "GET", "/api/state", { cookie: kept })).status, 401);
});

test("stopping access deletes the tunnel and tells the phone when access ended", async (t) => {
  const { listener, devtunnel, context } = await setup(t);
  const seen = () => { const count = context.changes; context.changes = 0; return count; };
  seen();
  await listener.setup("start");
  assert.ok(seen() > 0, "open PC pages hear that access started");
  const cookie = await pair(listener);
  assert.ok(seen() > 0, "open PC pages hear about the new pairing");
  const tunnelId = devtunnel.calls.find((c) => c[0] === "port")[2];
  const ended = streamUntil(listener.port, cookie, "ended");
  await streamUntil.ready;
  const stopped = await listener.setup("stop");
  assert.equal(stopped.body.on, false);
  const event = await ended;
  assert.equal(event.data.endedAt, stopped.body.endedAt);
  assert.ok(devtunnel.commands().includes(`delete ${tunnelId} -f`));
  assert.equal(devtunnel.hosts[0].killed, true);
  assert.ok(seen() > 0, "open PC pages hear that access stopped");
  const after = await request(listener.port, "GET", "/api/state", { cookie });
  assert.equal(after.status, 403);
  assert.equal(after.json.endedAt, stopped.body.endedAt);
  assert.equal(after.json.endReason, "stopped");
});

test("when the tunnel sign-in has lapsed, starting fails and the PC is asked to sign in again", async (t) => {
  const { listener } = await setup(t, { devtunnel: fakeDevtunnel({ failCreate: "Unauthorized. Login required: run devtunnel user login." }) });
  const started = await listener.setup("start");
  assert.equal(started.status, 409);
  assert.equal(started.body.error, "sign-in");
  const status = (await listener.setup("status")).body;
  assert.equal(status.on, false);
  assert.equal(status.signInNeeded, true);
});

test("a sleeping PC turns the phone's decisions off with nothing queued", async (t) => {
  const { listener, start, store } = await setup(t);
  await listener.setup("start");
  const cookie = await pair(listener);
  const port = listener.port;
  await listener.stop();
  await assert.rejects(request(port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: decision }), { code: "ECONNREFUSED" });
  const awake = await start();
  assert.equal((await request(awake.port, "GET", "/api/state", { cookie })).status, 200);
  assert.deepEqual(store.decisions("core"), [], "nothing sent while the PC slept arrives later");

  const page = readFileSync(join(__dirname, "..", "dashboard", "public", "phone.html"), "utf8");
  assert.ok(page.includes("Decisions are off until it answers again, and nothing is queued."));
  assert.ok(page.includes("On your phone through Phone access. Decisions you make here go straight to your PC. Opening a session or reading a full specification needs the PC."));
});

// Runs phone.html's own script in a minimal stand-in for the browser DOM, fetching from a real phone listener as a paired phone.
class FakeNode {
  constructor(tag, text = null) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.attrs = {};
    this.listeners = {};
    this.hidden = false;
    this.className = "";
    this.text = text;
  }
  append(...nodes) { this.text = null; this.children.push(...nodes); }
  replaceChildren(...nodes) { this.text = null; this.children = [...nodes]; }
  setAttribute(key, value) { this.attrs[key] = value; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  click() { for (const fn of this.listeners.click ?? []) fn({ currentTarget: this, stopPropagation() {} }); }
  contains(node) { return node === this || this.children.some((child) => child.contains(node)); }
  all() { return [this, ...this.children.flatMap((child) => child.all())]; }
  get textContent() { return this.text ?? this.children.map((child) => child.textContent).join(" "); }
  set textContent(value) { this.children = []; this.text = String(value); }
}

async function phonePage(port, cookie) {
  const html = readFileSync(join(__dirname, "..", "dashboard", "public", "phone.html"), "utf8");
  const script = /<script nonce="\{\{nonce\}\}">([\s\S]*?)<\/script>/.exec(html)[1];
  const ids = Object.fromEntries(["title", "menu", "menu-count", "from", "scrim", "sidebar", "through", "unreachable", "view"].map((id) => [id, new FakeNode("div")]));
  const document = {
    activeElement: null,
    body: new FakeNode("body"),
    getElementById: (id) => ids[id],
    createElement: (tag) => new FakeNode(tag),
    createTextNode: (text) => new FakeNode("#text", text),
  };
  const fetch = async (path, options = {}) => {
    const res = await request(port, options.method ?? "GET", path, { cookie, headers: options.headers, body: options.body ? JSON.parse(options.body) : undefined });
    return { status: res.status, ok: res.status >= 200 && res.status < 300, json: async () => res.json };
  };
  class EventSource { addEventListener() {} close() {} }
  const context = vm.createContext({
    document, Node: FakeNode, fetch, EventSource, setTimeout, clearTimeout,
    location: { hash: "", pathname: "/" }, history: { replaceState() {} }, navigator: { userAgent: "Pixel 9 Chrome" },
  });
  vm.runInContext(script, context);
  const settle = async (seen) => {
    for (let i = 0; i < 100 && !seen(ids.view.textContent); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  const labels = () => ids.view.all().filter((node) => ["BUTTON", "TEXTAREA"].includes(node.tagName)).map((node) => node.tagName === "TEXTAREA" ? "textarea" : node.textContent.trim());
  return { ids, settle, labels };
}

test("after a reload the phone shows an answered request as answered, with nothing more to send", async (t) => {
  const { listener, store } = await setup(t);
  await listener.setup("start");
  const cookie = await pair(listener, "Pixel 9");
  const made = await request(listener.port, "POST", "/api/decide", { cookie, headers: { "X-Foreman-Phone": "1" }, body: decision });
  assert.equal(made.status, 200, made.text);

  // A fresh page has no memory of what it sent: the answer has to come from the PC.
  const reloaded = await phonePage(listener.port, cookie);
  await reloaded.settle((text) => text.includes("Approve the specification?"));
  const word = store.delivery(store.decisions("core")[0]).word;
  assert.ok(reloaded.ids.view.textContent.includes(`Answered already: Approve, ${word}. Nothing more to send.`), reloaded.ids.view.textContent);
  for (const label of ["Approve", "Ask for changes", "Retry", "Defer", "Send answer", "textarea"]) {
    assert.ok(!reloaded.labels().includes(label), `${label} is not offered again`);
  }

  // A decision the lane may or may not have got is uncertain, and the phone sends nothing more for it either.
  store.take("core");
  store.received("core", made.json.decision.id);
  store.vanish("core");
  const later = await phonePage(listener.port, cookie);
  await later.settle((text) => text.includes("Board"));
  later.ids.sidebar.all().find((node) => node.tagName === "BUTTON" && node.textContent.includes("Board")).click();
  await later.settle((text) => text.includes("Core"));
  later.ids.view.all().find((node) => node.className === "lane-link").click();
  await later.settle((text) => text.includes("Approve the specification?"));
  assert.ok(later.ids.view.textContent.includes("Answered already (Approve). It is uncertain whether the lane got it, so nothing more is sent from here."), later.ids.view.textContent);
  for (const label of ["Approve", "Ask for changes", "Retry", "Defer", "Send answer", "textarea"]) {
    assert.ok(!later.labels().includes(label), `${label} is not offered for an uncertain decision`);
  }
});

test("the pairing QR code encodes the address", async () => {
  const { phone } = await load();
  const text = "https://abc123-4748.euw.devtunnels.ms/#pair=ABCD-EFGH";
  const qr = phone.qrMatrix(text);
  assert.equal(qr.size, qr.version * 4 + 17);
  assert.equal(qr.modules.length, qr.size);
  const finder = [[1, 1, 1, 1, 1, 1, 1], [1, 0, 0, 0, 0, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 0, 0, 0, 0, 1], [1, 1, 1, 1, 1, 1, 1]];
  for (const [x0, y0] of [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]]) {
    assert.deepEqual(finder.map((row, y) => row.map((_, x) => (qr.modules[y0 + y][x0 + x] ? 1 : 0))), finder);
  }
  assert.match(phone.qrSvg(text), /^<svg [^>]*viewBox="0 0 \d+ \d+"/);
});

// A port nothing listens on right now, for a dashboard started by a test.
async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

test("the PC dashboard serves the phone setup routes with its page key, and only from its header", async (t) => {
  const home = mkdtempSync(join(tmpdir(), "foreman-server-"));
  const noTools = join(home, "bin");
  mkdirSync(noTools);
  // A separate home keeps the real store and dashboard.json untouched; a PATH without devtunnel stops
  // start before any tunnel exists; FOREMAN_PHONE_PORT=0 keeps the phone listener off 4894.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toLowerCase() !== "path"));
  Object.assign(env, { USERPROFILE: home, HOME: home, PATH: noTools, FOREMAN_PHONE_PORT: "0" });
  const port = await freePort();
  const child = spawn(process.execPath, [join(__dirname, "..", "dashboard", "server.mjs"), "--port", String(port)], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  const exited = once(child, "exit");
  t.after(async () => {
    if (child.exitCode === null) { child.kill(); await exited; }
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  const info = join(home, ".cohortex", "foreman", "dashboard.json");
  const deadline = Date.now() + 15000;
  let phone;
  let key;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) assert.fail(`the dashboard exited: ${output}`);
    if (!key && existsSync(info)) {
      try { key = new URL(JSON.parse(readFileSync(info, "utf8")).page).hash.replace("#key=", ""); } catch {}
    }
    if (key) {
      phone = await request(port, "GET", "/api/phone", { headers: { "X-Foreman-Key": key } });
      if (phone.status !== 503) break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(key, `dashboard.json carries the page key: ${output}`);
  assert.equal(phone.status, 200, phone.text);
  assert.equal(phone.json.on, false);

  assert.equal((await request(port, "GET", "/api/phone")).status, 401, "status needs the page key");
  const fromQuery = await request(port, "POST", `/api/phone/start?key=${key}`, { body: {} });
  assert.equal(fromQuery.status, 401, "a key in the address, which a link or form can carry, does not start access");
  const unknown = await request(port, "POST", "/api/phone/share", { headers: { "X-Foreman-Key": key }, body: {} });
  assert.equal(unknown.status, 404);
  const started = await request(port, "POST", "/api/phone/start", { headers: { "X-Foreman-Key": key }, body: {} });
  assert.equal(started.status, 409, started.text);
  assert.equal(started.json.error, "devtunnel-missing", "the start reached the phone listener");
  assert.equal((await request(port, "GET", "/api/phone", { headers: { "X-Foreman-Key": key } })).json.on, false);
});