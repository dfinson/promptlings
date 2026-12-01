// Shared plumbing for the dashboard's read-only source readers: running a CLI, limiting concurrency,
// retrying flaky reads and naming failures the page can explain. Tokens stay in memory only.

import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Where a CLI lives, and whether it needs a shell. On Windows `az` is az.cmd, which execFile cannot start
// on its own, so .cmd and .bat files go through cmd.exe.
export function findBin(name, { win = process.platform === "win32", env = process.env } = {}) {
  const dirs = win
    ? (env.PATH ?? env.Path ?? "").split(";")
    : [...(env.PATH ?? "").split(":"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", join(homedir(), ".local/bin")];
  const exts = win ? [".exe", ".cmd", ".bat"] : [""];
  for (const dir of dirs.filter(Boolean)) {
    for (const ext of exts) {
      const path = win ? `${dir.replace(/[\\/]+$/, "")}\\${name}${ext}` : join(dir, name + ext);
      if (existsSync(path)) return { path, shell: win && ext !== ".exe" };
    }
  }
  return null;
}

export class SourceError extends Error {
  constructor(state, message, retryAt = 0) {
    super(message);
    this.state = state;
    this.retryAt = retryAt;
  }
}
export class Flaky extends Error {}

// Arguments are fixed words (ids, hosts, flags, paths), so quoting each one is enough for cmd.exe.
export function run(bin, args, { timeout = 30_000, cwd, env } = {}) {
  const found = findBin(bin);
  if (!found) return Promise.reject(new SourceError("not-configured", `${bin} is not installed`));
  const file = found.shell ? [found.path, ...args].map((arg) => `"${String(arg).replace(/"/g, "")}"`).join(" ") : found.path;
  const argv = found.shell ? [] : args;
  return new Promise((resolveRun, reject) => {
    execFile(file, argv, { timeout, cwd, env, maxBuffer: 20 * 1024 * 1024, shell: found.shell, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        const reason = error.killed ? "timed out" : (String(stderr).trim().split(/\r?\n/).pop() || String(error.code));
        reject(new Error(`${bin} ${args.slice(0, 2).join(" ")} failed: ${reason}`));
      } else {
        resolveRun(String(stdout).trim());
      }
    });
  });
}

// At most `max` calls at once; the rest wait their turn.
export function limiter(max) {
  let inflight = 0;
  const queue = [];
  return async (fn) => {
    if (inflight < max) inflight += 1;
    else await new Promise((next) => queue.push(next));
    try {
      return await fn();
    } finally {
      const next = queue.shift();
      if (next) next();
      else inflight -= 1;
    }
  };
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const FLAKY_STATUS = new Set([502, 503, 504]);

// Up to 3 tries for a gateway that gave up or a reply cut short. Anything else goes straight back.
export async function withRetry(fn) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof Flaky) || attempt >= 3) throw error;
      await wait(1000 * 2 ** (attempt - 1) + Math.random() * 500);
    }
  }
}

export async function readJson(response, what) {
  const text = await response.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    throw new Flaky(`${what} sent back an incomplete reply`);
  }
}

// Each failure in a row waits twice as long (2, 4, 8, then 15 minutes).
export const backoffMs = (strikes) => Math.min(2 * 60_000 * 2 ** Math.max(0, strikes - 1), 15 * 60_000);

export const firstLine = (value) => String(value ?? "").split(/\r?\n/)[0].slice(0, 300);

// A provider that says "slow down" is left alone until it says it is ready, or for a growing pause.
export function makeGate(name) {
  let pausedUntil = 0;
  let strikes = 0;
  return {
    check() {
      if (Date.now() < pausedUntil) throw new SourceError("rate-limited", `${name} asked for a pause until ${new Date(pausedUntil).toLocaleTimeString()}`, pausedUntil);
    },
    pause(ms) {
      strikes += 1;
      pausedUntil = Date.now() + Math.max(30_000, ms ?? backoffMs(strikes));
      throw new SourceError("rate-limited", `${name} is limiting reads until ${new Date(pausedUntil).toLocaleTimeString()}`, pausedUntil);
    },
    ok() { strikes = 0; },
  };
}

function waitHint(response) {
  const after = Number(response.headers.get("retry-after"));
  if (after > 0) return after * 1000;
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  if (reset > 0) return reset * 1000 - Date.now() + 5000;
  return undefined;
}

// One read with the failure handling every provider shares. `follow` keeps redirects for hosts that
// use them for renamed resources; providers that redirect to a sign-in page turn it off.
export async function request(url, { method = "GET", headers = {}, body, gate, name, timeout = 30_000, onAuth, follow = true } = {}) {
  gate?.check();
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
      redirect: follow ? "follow" : "manual",
    });
  } catch (error) {
    throw new Flaky(`${name} did not answer (${error?.name === "TimeoutError" ? "timed out" : firstLine(error?.message)})`);
  }
  if (response.status === 401 || response.status === 203 || (response.status >= 300 && response.status < 400)) {
    onAuth?.();
    throw new SourceError("auth-expired", `${name} rejected the sign-in`);
  }
  if (response.status === 429) gate?.pause(waitHint(response));
  if (response.status === 403) {
    const text = await response.clone().text().catch(() => "");
    if (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.get("retry-after") || /rate limit/i.test(text)) gate?.pause(waitHint(response));
  }
  if (FLAKY_STATUS.has(response.status)) throw new Flaky(`${name} answered ${response.status}`);
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    let message = "";
    try { message = JSON.parse(text).message ?? ""; } catch {}
    const error = new Error(`${name} answered ${response.status}${message ? `: ${firstLine(message)}` : ""}`);
    error.status = response.status;
    throw error;
  }
  gate?.ok();
  return response.status === 204 ? null : readJson(response, name);
}

export const nodes = (connection) => (Array.isArray(connection?.nodes) ? connection.nodes.filter(Boolean) : []);
export const daysAgo = (days) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
export const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, index * size + size));
export const unique = (list) => [...new Set(list.filter((value) => value !== undefined && value !== null && value !== ""))];
