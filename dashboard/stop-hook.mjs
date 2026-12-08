#!/usr/bin/env node
// The stop hook for Copilot CLI (agentStop) and Claude Code (Stop): a lane that reported completion may not end its turn
// while its pull request's relevant checks (every check when the lane named none) are failing or still running. Every other case, including a dashboard that is not
// running or a session that is not a lane, ends the turn normally: the hook prints nothing and exits 0.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { foremanBase } from "./paths.mjs";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

async function readInput() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim() ? JSON.parse(text) : {};
}

async function main() {
  const input = await readInput();
  // Already blocked once in a row: let the turn end rather than loop up to the host's limit.
  if (input.stop_hook_active === true || input.stopHookActive === true) return;
  const info = JSON.parse(readFileSync(join(foremanBase(), "dashboard.json"), "utf8"));
  const url = new URL(info.url);
  if (url.protocol !== "http:" || !LOCAL_HOSTS.has(url.hostname) || typeof info.laneKey !== "string" || !info.laneKey) return;
  const session = input.sessionId ?? input.session_id;
  const response = await fetch(`${url.origin}/lane/stop-check`, {
    method: "POST",
    headers: { "x-foreman-lane-key": info.laneKey, "content-type": "application/json" },
    body: JSON.stringify({ session: typeof session === "string" ? session : undefined, cwd: input.cwd ?? process.cwd() }),
    signal: AbortSignal.timeout(3000),
  });
  if (!response.ok) return;
  const answer = await response.json();
  if (answer?.block === true && typeof answer.reason === "string") {
    await new Promise((done) => process.stdout.write(JSON.stringify({ decision: "block", reason: answer.reason }), done));
  }
}

main().catch(() => {}).finally(() => process.exit(0));
