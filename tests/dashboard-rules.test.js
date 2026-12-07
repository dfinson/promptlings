// Criteria any-harness-lane, recovery-routing, ticket-moves, ready-messages and one-decision (the wait).
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { detectHarness, launchCommand, classify, laneStage, laneCounts, mergedPr, verifiedPr, itemMove, reviewRequest, dailyUpdate, NOT_REPORTING_AFTER, STALLED_AFTER, WAIT_LIMIT_MS } from "../dashboard/store.mjs";
import { copilotFacts, issueToWorkItem, tailLines } from "../dashboard/collector.mjs";

const MIN = 60 * 1000;
const now = Date.parse("2026-11-20T10:00:00Z");
const ago = (ms) => new Date(now - ms).toISOString();
const sessionId = "11111111-1111-1111-1111-111111111111";

// ---------- harness detection and the launch command ----------

test("the harness is detected from the session tool, then Copilot, then Claude Code, and a lane is Prepared only without a session tool or terminal", () => {
  assert.deepEqual(detectHarness({ sessionTool: true, env: { COPILOT_CLI: "1" } }), { harness: "copilot-app", launch: "session-tool" });
  assert.deepEqual(detectHarness({ env: { COPILOT_CLI: "1" }, terminal: true }), { harness: "copilot-cli", launch: "terminal" });
  assert.deepEqual(detectHarness({ env: { COPILOT_AGENT_SESSION_ID: "x" }, terminal: false }), { harness: "copilot-cli", launch: "prepared", missing: "Windows Terminal (wt.exe)" });
  assert.deepEqual(detectHarness({ env: { CLAUDECODE: "1" }, terminal: true }), { harness: "claude-code", launch: "terminal" });
  assert.equal(detectHarness({ env: { CLAUDECODE: "1" } }).launch, "prepared");
  const unknown = detectHarness({ env: { CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS: "1" }, terminal: true });
  assert.equal(unknown.harness, "unknown");
  assert.equal(unknown.launch, "prepared");
  assert.match(unknown.missing, /session tool or a terminal/);
});

test("a Copilot lane opens a Windows Terminal tab that runs copilot through cmd with factory, its session id and the kickoff after -i", () => {
  const { argv, command } = launchCommand({ harness: "copilot-cli", title: "Core", worktree: "C:\\work\\core", sessionId, kickoff: 'Do the "core"; then hand off' });
  assert.deepEqual(argv, ["wt", "-w", "0", "new-tab", "--title", "Core", "-d", "C:\\work\\core", "cmd", "/c", "copilot", "--agent", "factory", "--session-id", sessionId, "-i", "Do the 'core'\\; then hand off"]);
  assert.equal(command, `wt -w 0 new-tab --title Core -d C:\\work\\core cmd /c copilot --agent factory --session-id ${sessionId} -i "Do the 'core'\\; then hand off"`);
});

test("a multi-line kickoff becomes one line, so cmd keeps the lane id after the first line break", () => {
  const { argv, command } = launchCommand({ harness: "copilot-cli", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Take #231.\r\nLane id: core-a.\nReport with the lane tools.\n" });
  assert.equal(argv.at(-1), "Take #231. Lane id: core-a. Report with the lane tools.");
  assert.ok(!/[\r\n]/.test(command));
});

test("a kickoff loses its percent signs, so cmd cannot expand a variable inside the quoted prompt", () => {
  const { argv } = launchCommand({ harness: "copilot-cli", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Budget 50%PATH% here" });
  assert.equal(argv.at(-1), "Budget 50 percentPATH percent here");
});

test("a kickoff loses a trailing backslash, so it cannot escape the closing quote", () => {
  const { argv, command } = launchCommand({ harness: "claude-code", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Worktree is C:\\repo\\\n" });
  assert.equal(argv.at(-1), "Worktree is C:\\repo");
  assert.ok(command.endsWith('"Worktree is C:\\repo"'));
});

test("a Claude Code lane passes the kickoff as its prompt with no -i, and a resume reuses the same session id", () => {
  const claude = launchCommand({ harness: "claude-code", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Start" }).argv;
  assert.deepEqual(claude.slice(8), ["cmd", "/c", "claude", "--agent", "factory", "--session-id", sessionId, "Start"]);
  assert.ok(!claude.includes("-i"));
  for (const harness of ["copilot-cli", "claude-code"]) {
    const resumed = launchCommand({ harness, title: "Core", worktree: "C:\\w", sessionId, resume: true }).argv;
    assert.deepEqual(resumed.slice(11), ["--agent", "factory", "--resume", sessionId]);
  }
});

test("there is no terminal recipe for an unknown harness, and a new lane needs its kickoff", () => {
  assert.throws(() => launchCommand({ harness: "copilot-app", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Start" }), /No terminal launch recipe/);
  assert.throws(() => launchCommand({ harness: "unknown", title: "Core", worktree: "C:\\w", sessionId, kickoff: "Start" }), /No terminal launch recipe/);
  assert.throws(() => launchCommand({ harness: "copilot-cli", title: "Core", worktree: "C:\\w", sessionId }), /needs its kickoff/);
});

// ---------- the 2-minute rule and attention ----------

const lane = (extra = {}) => ({ id: "core", sessionId, startedAt: ago(5 * MIN), connectedAt: ago(4 * MIN), lastEventAt: ago(MIN), ...extra });

test("a lane that has not connected 2 minutes after it started is Not reporting and goes to Needs outside action", () => {
  assert.equal(classify(lane({ connectedAt: null, startedAt: ago(NOT_REPORTING_AFTER - 1000) }), now).word, "Moving");
  const silent = classify(lane({ connectedAt: null, startedAt: ago(NOT_REPORTING_AFTER) }), now);
  assert.deepEqual([silent.word, silent.category, silent.inbox, silent.notReporting], ["Not reporting", "outside", true, true]);
  assert.match(silent.cause, /folder trust prompt/);
  const turns = classify(lane({ connectedAt: null, startedAt: ago(10 * MIN), turnSeen: true }), now);
  assert.equal(turns.word, "Not reporting");
  assert.match(turns.cause, /has not loaded the lane tools/);
  assert.equal(classify(lane({ startedAt: ago(10 * MIN), turnSeen: true }), now).word, "Moving");
});

test("a lane with no event for 20 minutes is Stalled unless it is waiting for you", () => {
  assert.equal(classify(lane({ lastEventAt: ago(STALLED_AFTER - 1000) }), now).word, "Moving");
  const stalled = classify(lane({ lastEventAt: ago(STALLED_AFTER) }), now);
  assert.deepEqual([stalled.word, stalled.inbox], ["Stalled", false]);
  assert.equal(classify(lane({ lastEventAt: ago(STALLED_AFTER), waiting: true }), now).word, "Moving");
});

test("a lane whose lane tools disconnected and whose session shows no activity since is Stalled at once, not Moving", () => {
  const exited = classify(lane({ lastEventAt: ago(3 * MIN), disconnectedAt: ago(MIN), stopReason: "terminal closed" }), now);
  assert.deepEqual([exited.word, exited.category, exited.inbox, exited.stalled, exited.disconnected], ["Stalled", "recovering", false, true, true]);
  assert.match(exited.cause, /terminal closed/);
  assert.equal(classify(lane({ lastEventAt: ago(3 * MIN), disconnectedAt: ago(MIN), aliveAt: ago(30 * 1000) }), now).word, "Moving", "the session is still working");
  assert.equal(classify(lane({ lastEventAt: ago(3 * MIN), disconnectedAt: ago(MIN), connectedAt: ago(30 * 1000) }), now).word, "Moving", "the lane tools reconnected");
  assert.equal(classify(lane({ disconnectedAt: ago(MIN), completedAt: ago(2 * MIN) }), now).word, "Done");
});

test("three failed recoveries escalate to Needs judgment, and a recovery that needs the outside goes to Needs outside action", () => {
  assert.equal(classify(lane({ recovery: { attempts: 2, problem: "tests fail" } }), now).word, "Recovering");
  const escalated = classify(lane({ recovery: { attempts: 3, problem: "tests fail" } }), now);
  assert.deepEqual([escalated.word, escalated.category, escalated.inbox, escalated.escalated], ["Needs judgment", "judgment", true, true]);
  const outside = classify(lane({ recovery: { attempts: 1, needs: "outside", problem: "signed out" } }), now);
  assert.deepEqual([outside.word, outside.category, outside.inbox], ["Needs outside action", "outside", true]);
});

test("an open request maps to its category word, and only the three needs reach the Inbox", () => {
  const word = (openRequest) => classify(lane({ openRequest }), now);
  assert.deepEqual([word({ category: "authorization", needs: "Needs merge approval" }).word, word({ category: "authorization" }).word], ["Needs merge approval", "Needs approval"]);
  assert.equal(word({ category: "judgment" }).word, "Needs judgment");
  assert.equal(word({ category: "outside" }).word, "Needs outside action");
  assert.ok(["judgment", "authorization", "outside"].every((category) => word({ category }).inbox));
  for (const quiet of [lane(), lane({ completedAt: ago(1000) }), lane({ dependsOn: [{ id: "spend", title: "Spend", merged: false }] }), lane({ lastEventAt: ago(STALLED_AFTER) })]) assert.equal(classify(quiet, now).inbox, false);
});

test("a turn that ended without a wait or request reads Stopped without saying why, and a phase report after it clears it", () => {
  const stopped = classify(lane({ turnEndedAt: ago(30 * 1000), lastAskAt: ago(60 * 1000), lastMessage: "Done for now." }), now);
  assert.deepEqual([stopped.word, stopped.stoppedWithoutReason, stopped.lastMessage], ["Needs judgment", true, "Done for now."]);
  assert.equal(classify(lane({ turnEndedAt: ago(30 * 1000), waiting: true }), now).word, "Moving");
  assert.equal(classify(lane({ turnEndedAt: ago(30 * 1000), lastAskAt: ago(10 * 1000) }), now).word, "Moving");
});

test("a lane held at a permission prompt reads Needs approval in the Inbox, not Stopped without saying why", () => {
  const permission = { at: ago(20 * 1000), kind: "shell", intention: "Run the dashboard tests" };
  const held = classify(lane({ turnEndedAt: ago(30 * 1000), data: { permission } }), now);
  assert.deepEqual([held.word, held.category, held.inbox, held.stoppedWithoutReason ?? false], ["Needs approval", "authorization", true, false]);
  assert.deepEqual(held.permission, permission);
  // A subagent's prompt can hold the lane while its own call waits, and a stall or earlier attention does not hide it.
  assert.equal(classify(lane({ data: { permission }, waiting: true }), now).word, "Needs approval");
  assert.equal(classify(lane({ data: { permission }, lastEventAt: ago(STALLED_AFTER * 3), recovery: { attempts: 1, problem: "stalled" } }), now).word, "Needs approval");
});

test("a lane whose first report call is held at a permission prompt reads Needs approval, not Not reporting", () => {
  const permission = { at: ago(NOT_REPORTING_AFTER), kind: "mcp", intention: "Report the lane's phase" };
  const held = classify(lane({ connectedAt: null, startedAt: ago(10 * MIN), turnSeen: true, data: { permission } }), now);
  assert.deepEqual([held.word, held.category, held.inbox, held.notReporting ?? false], ["Needs approval", "authorization", true, false]);
  assert.deepEqual(held.permission, permission);
});

// ---------- session history: when a Copilot turn really stopped ----------

const ev = (type, at, data = {}, extra = {}) => ({ type, timestamp: ago(at), data, ...extra });

test("a turn end between model calls, while a tool runs, is not a stop", () => {
  const facts = copilotFacts([
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Running the tests", toolRequests: [{ toolCallId: "t1", name: "powershell" }] }),
    ev("assistant.turn_end", 58_000),
  ]);
  assert.deepEqual([facts.turnSeen, facts.turnEndedAt, facts.lastMessage], [true, null, "Running the tests"]);
});

test("a turn end while a background subagent is still working is not a stop, and its own turn ends are ignored", () => {
  const facts = copilotFacts([
    ev("assistant.turn_start", 60_000),
    ev("subagent.started", 59_000, { toolCallId: "s1", agentName: "spec-master" }, { agentId: "a1" }),
    ev("assistant.message", 58_000, { content: "Waiting for the review" }),
    ev("assistant.turn_end", 57_000),
    ev("assistant.message", 56_000, { content: "subagent words" }, { agentId: "a1" }),
    ev("assistant.turn_end", 55_000, {}, { agentId: "a1" }),
  ]);
  assert.deepEqual([facts.turnEndedAt, facts.lastMessage], [null, "Waiting for the review"]);
  const done = copilotFacts([
    ev("assistant.turn_start", 60_000),
    ev("subagent.started", 59_000, { toolCallId: "s1" }, { agentId: "a1" }),
    ev("subagent.completed", 58_000, { toolCallId: "s1" }, { agentId: "a1" }),
    ev("assistant.message", 57_000, { content: "All done" }),
    ev("assistant.turn_end", 56_000),
  ]);
  assert.equal(done.turnEndedAt, ago(56_000));
});

test("a background subagent resumed after it completed keeps the lane's turn open until it stops again", () => {
  const child = (type, at, data = {}) => ev(type, at, { parentToolCallId: "X", ...data }, { agentId: "a1" });
  const resumed = [
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Starting the review", toolRequests: [{ toolCallId: "X", name: "task" }] }),
    ev("subagent.started", 58_500, { toolCallId: "X", agentName: "sparring-partner" }),
    ev("assistant.turn_end", 58_000),
    child("hook.end", 54_000, { hookType: "agentStop" }),
    ev("subagent.completed", 53_000, { toolCallId: "X" }),
    ev("assistant.turn_start", 52_000),
    ev("assistant.message", 51_000, { content: "Asking for one more check", toolRequests: [{ toolCallId: "w1", name: "write_agent" }] }),
    ev("assistant.turn_end", 50_000),
    child("assistant.message", 49_000, { content: "checking" }),
    ev("assistant.turn_start", 48_000),
    ev("assistant.message", 47_000, { content: "Waiting for the reviewer" }),
    ev("assistant.turn_end", 46_000),
    child("tool.execution_start", 45_000, { toolName: "grep" }),
  ];
  assert.equal(copilotFacts(resumed).turnEndedAt, null);
  const finished = [
    ...resumed,
    child("hook.end", 40_000, { hookType: "agentStop" }),
    ev("system.notification", 39_000, { kind: { type: "agent_idle", agentId: "a1" } }),
    ev("assistant.turn_start", 38_000),
    ev("assistant.message", 37_000, { content: "Review done" }),
    ev("assistant.turn_end", 36_000),
  ];
  assert.equal(copilotFacts(finished).turnEndedAt, ago(36_000));
  // The lane's turn ended before the resumed subagent's first event was written: its work opens the turn again.
  const early = [
    ev("assistant.turn_start", 60_000),
    ev("subagent.started", 59_000, { toolCallId: "X" }),
    child("hook.end", 58_000, { hookType: "agentStop" }),
    ev("subagent.completed", 57_500, { toolCallId: "X" }),
    ev("assistant.message", 57_000, { content: "Resumed the reviewer" }),
    ev("assistant.turn_end", 56_000),
    child("assistant.message", 55_000, { content: "checking" }),
  ];
  assert.equal(copilotFacts(early).turnEndedAt, null);
});

test("the lane's own turn end is reported while a resumed subagent keeps the session busy, and its next turn clears it", () => {
  const child = (type, at, data = {}) => ev(type, at, { parentToolCallId: "X", ...data }, { agentId: "a1" });
  const ended = [
    ev("assistant.turn_start", 60_000),
    ev("subagent.started", 59_000, { toolCallId: "X", agentName: "spec-master" }),
    child("hook.end", 58_000, { hookType: "agentStop" }),
    ev("subagent.completed", 57_500, { toolCallId: "X" }),
    ev("assistant.message", 57_000, { content: "Relaying", toolRequests: [{ toolCallId: "w1", name: "write_agent" }] }),
    ev("assistant.turn_end", 56_000),
    ev("assistant.turn_start", 55_900),
    child("assistant.turn_start", 55_000),
    ev("assistant.message", 54_000, { content: "Spec Master confirmed." }),
    ev("assistant.turn_end", 53_000),
    child("tool.execution_start", 52_000, { toolName: "powershell" }),
  ];
  const facts = copilotFacts(ended);
  assert.deepEqual([facts.turnEndedAt, facts.mainTurnEndedAt], [null, ago(53_000)]);
  assert.equal(copilotFacts([...ended, ev("assistant.turn_start", 10_000)]).mainTurnEndedAt, null);
});

test("a final message that is only raw JSON replies is not taken as the lane's last words", () => {
  const facts = copilotFacts([
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Reported the plan to the dashboard." }),
    ev("assistant.message", 58_000, { content: '{"ok":true,"seq":5}\n{"ok":true,"seq":6,"duplicate":true}' }),
    ev("assistant.message", 57_000, { content: '[{"ok":true}]' }),
    ev("assistant.turn_end", 56_000),
  ]);
  assert.equal(facts.lastMessage, "Reported the plan to the dashboard.");
});

test("every subagent the session history shows started is listed with its agent and task", () => {
  const facts = copilotFacts([
    ev("tool.execution_start", 60_000, { toolCallId: "c1", toolName: "task", arguments: { description: "Specify multiply", agent_type: "spec-master", name: "multiply-spec" } }),
    ev("subagent.started", 60_000, { toolCallId: "c1", agentName: "spec-master", agentDisplayName: "spec-master" }),
    ev("tool.execution_start", 30_000, { toolCallId: "c2", toolName: "task", arguments: { description: "Recover specification authoring stage", agent_type: "spec-master" } }),
    ev("subagent.started", 30_000, { toolCallId: "c2", agentName: "spec-master" }),
  ]);
  assert.deepEqual(facts.subagents, [
    { id: "c1", at: ago(60_000), who: "spec-master", what: "Specify multiply" },
    { id: "c2", at: ago(30_000), who: "spec-master", what: "Recover specification authoring stage" },
  ]);
});
test("a final answer with no tool request is a stop, and the next turn clears it", () => {
  const stop = [ev("assistant.turn_start", 60_000), ev("assistant.message", 59_000, { content: "I stopped." }), ev("assistant.turn_end", 58_000)];
  assert.equal(copilotFacts(stop).turnEndedAt, ago(58_000));
  assert.equal(copilotFacts([...stop, ev("assistant.turn_start", 10_000)]).turnEndedAt, null);
});

test("a permission prompt still waiting for an answer is reported, and cleared once answered", () => {
  const asked = [
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Reading the folder", toolRequests: [{ toolCallId: "t1" }] }),
    ev("permission.requested", 58_000, { requestId: "p1", permissionRequest: { kind: "read", toolCallId: "t1", intention: "Read the user folder", path: "C:\\Users" } }),
  ];
  assert.deepEqual(copilotFacts(asked).permission, { at: ago(58_000), kind: "read", intention: "Read the user folder" });
  assert.equal(copilotFacts([...asked, ev("permission.completed", 50_000, { requestId: "p1", result: { kind: "approved" } })]).permission, null);
});

test("a permission prompt inside a subagent is reported, keeps the lane's turn open, and clears once answered", () => {
  const child = (type, at, data = {}) => ev(type, at, { parentToolCallId: "X", ...data }, { agentId: "56e86ae3" });
  const asked = [
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Starting the spec", toolRequests: [{ toolCallId: "X", name: "task" }] }),
    ev("subagent.started", 58_500, { toolCallId: "X", agentName: "spec-master" }),
    child("assistant.message", 58_000, { content: "Building the site", toolRequests: [{ toolCallId: "sh1", name: "powershell" }] }),
    child("permission.requested", 57_000, { requestId: "sp1", permissionRequest: { kind: "shell", toolCallId: "sh1", intention: "Build the spec site" } }),
    ev("assistant.message", 56_000, { content: "Waiting for the spec" }),
    ev("assistant.turn_end", 55_000),
    ev("session.idle", 54_000),
  ];
  const facts = copilotFacts(asked);
  assert.deepEqual(facts.permission, { at: ago(57_000), kind: "shell", intention: "Build the spec site" });
  assert.equal(facts.turnEndedAt, null);
  const held = classify(lane({ data: { permission: facts.permission } }), now);
  assert.deepEqual([held.word, held.inbox], ["Needs approval", true]);
  const answered = copilotFacts([...asked, child("permission.completed", 50_000, { requestId: "sp1", result: { kind: "approved" } })]);
  assert.equal(answered.permission, null);
  assert.equal(classify(lane({ data: { permission: answered.permission } }), now).word, "Moving");
  // A prompt from a subagent whose start the history does not show still holds the lane after its own turn ends.
  const untracked = copilotFacts([
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Waiting for the spec" }),
    ev("assistant.turn_end", 58_000),
    child("permission.requested", 57_000, { requestId: "sp2", permissionRequest: { kind: "shell", toolCallId: "sh2" } }),
  ]);
  assert.deepEqual([untracked.turnEndedAt, untracked.permission?.kind], [null, "shell"]);
});

test("the session history's latest work, a subagent's included, is reported as the lane's activity", () => {
  // r6b 11:12:38Z: the lane read Stalled while its subagent was running tools, because only lane reports counted as events.
  const child = (type, at, data = {}) => ev(type, at, { parentToolCallId: "X", ...data }, { agentId: "b470f107" });
  const facts = copilotFacts([
    ev("assistant.turn_start", 40 * MIN),
    ev("assistant.message", 39 * MIN, { content: "Starting the spec", toolRequests: [{ toolCallId: "X", name: "task" }] }),
    ev("subagent.started", 39 * MIN, { toolCallId: "X", agentName: "spec-master" }),
    child("tool.execution_start", 2 * MIN, { toolCallId: "sh9", toolName: "powershell" }),
    child("tool.execution_complete", MIN, { toolCallId: "sh9" }),
    ev("session.idle", 30_000),
  ]);
  assert.equal(facts.activeAt, ago(MIN));
  const working = classify(lane({ lastEventAt: ago(30 * MIN), aliveAt: facts.activeAt }), now);
  assert.equal(working.word, "Moving");
});

test("a pending subagent prompt stays reported when large events such as screenshots follow it in the history", (t) => {
  // r6b: a 196 KB session.binary_asset after subagent prompt 29dc4c88 pushed the prompt out of the history tail, and the lane lost Needs approval.
  const dir = mkdtempSync(join(tmpdir(), "foreman-tail-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const child = (type, at, data = {}) => ev(type, at, { parentToolCallId: "X", ...data }, { agentId: "b470f107" });
  const history = [
    ev("assistant.turn_start", 60_000),
    ev("assistant.message", 59_000, { content: "Starting the spec", toolRequests: [{ toolCallId: "X", name: "task" }] }),
    ev("subagent.started", 58_500, { toolCallId: "X", agentName: "spec-master" }),
    child("assistant.message", 58_000, { content: "Reading the screenshot", toolRequests: [{ toolCallId: "r1", name: "view" }] }),
    child("permission.requested", 57_000, { requestId: "29dc4c88", permissionRequest: { kind: "read", toolCallId: "r1", intention: "Read file" } }),
    ev("session.binary_asset", 56_000, { data: "A".repeat(200 * 1024) }),
    child("assistant.message", 55_000, { content: "Still waiting" }),
  ];
  const path = join(dir, "events.jsonl");
  writeFileSync(path, `${history.map((event) => JSON.stringify(event)).join("\n")}\n`);
  const lines = tailLines(path).filter((line) => line.trim()).map((line) => JSON.parse(line));
  assert.deepEqual(copilotFacts(lines).permission, { at: ago(57_000), kind: "read", intention: "Read file" });
});

test("a lane that depends on an unmerged lane is Queued naming it, and moves once it merges", () => {
  const queued = classify(lane({ dependsOn: [{ id: "core", title: "Core", merged: false }, { id: "phone", title: "Phone", merged: true }] }), now);
  assert.deepEqual([queued.word, queued.waitsOn], ["Queued", ["Core"]]);
  assert.equal(classify(lane({ dependsOn: [{ id: "core", title: "Core", merged: true }] }), now).word, "Moving");
  const waiting = classify(lane({ queued: true, connectedAt: null, startedAt: ago(10 * MIN), dependsOn: [{ id: "core", title: "Core", merged: false }] }), now);
  assert.deepEqual([waiting.word, waiting.inbox], ["Queued", false], "a lane not started yet is never Not reporting");
  assert.equal(classify(lane({ phase: "Done" }), now).word, "Done");
});

test("a lane's merge is read from the code host by its pull request number, link or branch, and an open pull request is not a merge", () => {
  const prs = [
    { number: 6, url: "https://github.com/o/r/pull/6", head: "foreman-core", state: "merged", createdAt: "2026-11-20T09:00:00Z", mergedAt: "2026-11-20T10:00:00Z" },
    { number: 8, url: "https://github.com/o/r/pull/8", head: "foreman-phone", state: "open" },
  ];
  assert.equal(mergedPr({ pr: { number: 6 } }, prs)?.number, 6);
  assert.equal(mergedPr({ pr: 6 }, prs)?.number, 6);
  assert.equal(mergedPr({ prUrl: "https://github.com/o/r/pull/6" }, prs)?.number, 6);
  assert.equal(mergedPr({ branch: "foreman-core" }, prs, "2026-11-20T08:00:00Z")?.number, 6);
  assert.equal(mergedPr({ pr: 8, branch: "foreman-phone" }, prs), null);
  assert.equal(mergedPr({}, prs), null);
  assert.equal(mergedPr({ pr: 6 }, []), null);
});

test("a pull request merged on the lane's branch before the lane started is not its delivery unless the lane reported it", () => {
  const startedAt = "2026-11-20T07:48:11Z";
  const earlier = { number: 14, url: "https://github.com/o/r/pull/14", head: "factory/multiply-docs", state: "merged", createdAt: "2026-11-20T06:02:00Z", mergedAt: "2026-11-20T06:18:04Z" };
  assert.equal(mergedPr({ branch: "factory/multiply-docs" }, [earlier], startedAt), null);
  assert.equal(mergedPr({ branch: "factory/multiply-docs" }, [earlier]), null, "without a start time a branch alone proves nothing");
  assert.equal(mergedPr({ branch: "factory/multiply-docs", pr: 14 }, [earlier], startedAt)?.number, 14);
  assert.equal(mergedPr({ branch: "factory/multiply-docs", prUrl: earlier.url }, [earlier], startedAt)?.number, 14);
  const own = { ...earlier, number: 17, url: "https://github.com/o/r/pull/17", createdAt: "2026-11-20T08:10:00Z", mergedAt: "2026-11-20T08:30:00Z" };
  assert.equal(mergedPr({ branch: "factory/multiply-docs" }, [earlier, own], startedAt)?.number, 17);
  assert.equal(mergedPr({ branch: "factory/multiply-docs" }, [{ ...own, createdAt: undefined }], startedAt), null, "a branch match needs the pull request's creation time");
});

test("the code host showing the lane's own open pull request verifies the lane without merging it, and a closed one does not", () => {
  const startedAt = "2026-12-03T12:50:45Z";
  const open = { number: 39, url: "https://github.com/o/r/pull/39", head: "r7sa-multiply-31", state: "open", createdAt: "2026-12-03T14:18:40Z" };
  assert.equal(verifiedPr({ pr: { number: 39, url: open.url } }, [open], startedAt)?.number, 39);
  assert.equal(verifiedPr({ pr: 39 }, [open])?.number, 39);
  assert.equal(verifiedPr({ prUrl: open.url }, [open])?.number, 39);
  assert.equal(verifiedPr({ branch: "r7sa-multiply-31" }, [open], startedAt)?.number, 39, "a branch match opened after the lane started counts");
  assert.equal(mergedPr({ pr: 39, branch: "r7sa-multiply-31" }, [open], startedAt), null, "an open pull request is still not a merge");
  assert.equal(verifiedPr({ pr: 39 }, [{ ...open, state: "closed" }], startedAt), null, "a pull request closed without merging does not verify");
  assert.equal(verifiedPr({ branch: "r7sa-multiply-31" }, [{ ...open, createdAt: "2026-12-03T12:00:00Z" }], startedAt), null, "an earlier pull request on the branch is not the lane's");
  assert.equal(verifiedPr({ pr: 39 }, [{ ...open, state: "merged" }], startedAt)?.number, 39, "a merged pull request verifies too");
  assert.equal(verifiedPr({}, [open], startedAt), null);
});

// ---------- the tracker ----------

const mapping = { Doing: "Active", Testing: "In review", Accepting: "Resolved", Done: "Closed", beyond: ["Blocked"] };

test("a lane's stage is Doing while it works, Testing from Spar and Accepting only once its verified change merged", () => {
  assert.equal(laneStage({ phase: "Implement" }), "Doing");
  assert.equal(laneStage({ phase: "Spar" }), "Testing");
  assert.equal(laneStage({ phase: "PR open", merged: true }), "Testing");
  assert.equal(laneStage({ phase: "Done", merged: true, verified: true }), "Accepting");
});

test("checks run while the specification is written or reviewed keep the lane's stage at Doing", () => {
  assert.equal(laneStage({ phase: "Specify", testing: true }), "Doing");
  assert.equal(laneStage({ phase: "Review spec", testing: true }), "Doing");
  assert.equal(laneStage({ phase: "Implement", testing: true }), "Testing");
});

test("a work item moves only forward to the mapped state, never backward or to Done", () => {
  assert.deepEqual(itemMove({ state: "New", lanes: [{ phase: "Implement" }], mapping }), { stage: "Doing", to: "Active" });
  assert.deepEqual(itemMove({ state: "Active", lanes: [{ phase: "Spar" }], mapping }), { stage: "Testing", to: "In review" });
  assert.equal(itemMove({ state: "In review", lanes: [{ phase: "Implement" }], mapping }), null);
  assert.equal(itemMove({ state: "Closed", lanes: [{ phase: "Done", merged: true, verified: true }], mapping }), null);
  assert.equal(itemMove({ state: "Blocked", lanes: [{ phase: "Spar" }], mapping }), null);
  assert.equal(itemMove({ state: "Resolved", lanes: [{ phase: "Done", merged: true, verified: true }], mapping: { ...mapping, Accepting: "Closed" } }), null);
  assert.equal(itemMove({ state: "New", lanes: [{ phase: "Implement" }], mapping: null }), null);
});

test("an item with several lanes moves only as far as its least advanced open lane", () => {
  const lanes = [{ phase: "Done", merged: true, verified: true }, { phase: "Spar" }, { phase: "Implement", endedAt: ago(MIN) }];
  assert.deepEqual(itemMove({ state: "Active", lanes, mapping }), { stage: "Testing", to: "In review" });
  assert.equal(itemMove({ state: "Active", lanes: [{ phase: "Spar" }, { phase: "Implement" }], mapping }), null);
});

// ---------- ready messages ----------

test("a review request addresses the named colleague by first name, and there is none without a colleague", () => {
  assert.equal(reviewRequest({ colleague: "Dana Levi", title: "Foreman core", url: "https://github.com/o/r/pull/1", summary: "Adds the lane tools." }), 'Hi Dana, could you review "Foreman core"? Adds the lane tools. https://github.com/o/r/pull/1');
  assert.equal(reviewRequest({ colleague: "  ", title: "Foreman core" }), null);
});

test("the daily update fills the saved template, or the default one, and says Nothing for an empty list", () => {
  const filled = dailyUpdate("{name} {date}: {done} | {planned} | {waiting}", { done: ["Core"], planned: ["Spend", "Phone"], waiting: [], name: "David", date: "2026-11-20" });
  assert.equal(filled, "David 2026-11-20: - Core | - Spend\n- Phone | - Nothing");
  assert.equal(dailyUpdate("", { name: "David", date: "2026-11-20" }), "Update for 2026-11-20 (David)\n\nDone:\n- Nothing\n\nPlanned:\n- Nothing\n\nWaiting:\n- Nothing");
});

// ---------- the wait ----------

const freePort = () => new Promise((done) => { const probe = createServer().listen(0, "127.0.0.1", () => { const { port } = probe.address(); probe.close(() => done(port)); }); });
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

test("the sidebar counts each lane once by the state it is in, and names only the states that have lanes", () => {
  const lanes = [
    { attention: { category: "moving" } },
    { attention: { category: "recovering", word: "Recovering" } },
    { attention: { category: "recovering", stalled: true } },
    { attention: { category: "judgment", inbox: true } },
    { attention: { category: "dependency" } },
    { attention: { category: "done" } },
    { attention: { category: "done" } },
  ];
  const counts = laneCounts(lanes);
  assert.deepEqual([counts.total, counts["need you"], counts.working, counts.stalled, counts.queued, counts.done], [7, 1, 2, 1, 1, 2]);
  assert.equal(counts.text, "7 lanes: 1 need you, 2 working, 1 stalled, 1 queued, 2 done");
  assert.equal(laneCounts([{ attention: { category: "moving" } }, { attention: { category: "moving" } }, { attention: { category: "done" } }]).text, "3 lanes: 2 working, 1 done");
  assert.equal(laneCounts([]).text, "0 lanes");
});

test("Foreman's last check-in survives a dashboard restart, so a Foreman that called a minute ago still reads as online", { timeout: 30000 }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), "foreman-seen-"));
  const script = fileURLToPath(new URL("../dashboard/server.mjs", import.meta.url));
  const children = [];
  t.after(async () => { for (const child of children) child.kill(); await sleep(500); rmSync(home, { recursive: true, force: true }); });
  const start = async () => {
    const port = await freePort();
    const child = spawn(process.execPath, [script, "--port", String(port)], { env: { ...process.env, USERPROFILE: home, HOME: home }, stdio: "ignore" });
    children.push(child);
    let info;
    for (let i = 0; i < 100 && !info; i++) {
      await sleep(100);
      try { const read = JSON.parse(readFileSync(join(home, ".cohortex", "foreman", "dashboard.json"), "utf8")); if (read.page.includes(`:${port}/`)) info = read; } catch {}
    }
    assert.ok(info, "the dashboard wrote its info file");
    const base = `http://127.0.0.1:${port}`;
    const key = new URL(info.page).hash.slice(5);
    return { child, base, info, footer: () => fetch(`${base}/api/state`, { headers: { "x-foreman-key": key } }).then((r) => r.json()).then((body) => body.footer) };
  };
  const first = await start();
  assert.equal((await first.footer()).foreman.online, false, "no Foreman call yet");
  assert.equal((await fetch(`${first.base}/lane/state?lane=foreman`, { headers: { "x-foreman-lane-key": first.info.laneKey } })).status, 200);
  const checked = (await first.footer()).foreman.lastChecked;
  assert.ok(checked);
  first.child.kill();
  await once(first.child, "exit");
  const second = await start();
  const footer = await second.footer();
  assert.equal(footer.foreman.online, true, "the restarted dashboard remembers the check-in");
  assert.equal(footer.foreman.lastChecked, checked);
  assert.equal(footer.counts.text, "0 lanes");
});

test("a wait with nothing to hand over returns empty before its limit so the lane waits again, and the repeat receives the decision", { timeout: 30000 }, async (t) => {
  assert.ok(WAIT_LIMIT_MS < 60 * 1000, "the wait limit stays below the harness MCP call timeout");
  const home = mkdtempSync(join(tmpdir(), "foreman-wait-"));
  const port = await freePort();
  const server = spawn(process.execPath, [fileURLToPath(new URL("../dashboard/server.mjs", import.meta.url)), "--port", String(port)], { env: { ...process.env, USERPROFILE: home, HOME: home }, stdio: "ignore" });
  t.after(async () => { server.kill(); await sleep(500); rmSync(home, { recursive: true, force: true }); });
  let info;
  for (let i = 0; i < 100 && !info; i++) { await sleep(100); try { info = JSON.parse(readFileSync(join(home, ".cohortex", "foreman", "dashboard.json"), "utf8")); } catch {} }
  assert.ok(info, "the dashboard wrote its info file");
  const base = `http://127.0.0.1:${port}`;
  const key = new URL(info.page).hash.slice(5);
  const lane = (path, body) => fetch(`${base}/lane/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-foreman-lane-key": info.laneKey }, body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json()]);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "core", repo: "cohortex", title: "Core", harness: "copilot-cli", sessionId } }))[0], 200);
  assert.equal((await lane("report", { lane: "core", seq: 1, kind: "decision", category: "authorization", needs: "Needs approval", question: "Approve?", why: "Needed.", recommendation: "Approve", reasoning: "Resolved.", alternatives: [{ option: "Revise", consequence: "Another round." }], links: ["http://127.0.0.1/"], attempt: 1, dependencies: [], binds: { kind: "spec-approval", revision: "r7", attempt: 1 } }))[0], 200);

  const update = await fetch(`${base}/api/update-template`, { method: "POST", headers: { "content-type": "application/json", "x-foreman-key": key }, body: JSON.stringify({ template: null }) }).then((r) => r.json());
  assert.deepEqual(update.update.values.waiting, ["Core: Needs your authorization"], "the daily update names the Inbox group that holds the lane");

  const started = Date.now();
  assert.deepEqual(await lane("wait", { lane: "core", timeoutMs: 1000 }), [200, { decision: null, waitAgain: true }]);
  assert.ok(Date.now() - started >= 900, "the empty wait held until its limit");

  const again = lane("wait", { lane: "core", timeoutMs: 10000 });
  await sleep(300);
  const decided = await fetch(`${base}/api/decide`, { method: "POST", headers: { "content-type": "application/json", "x-foreman-key": key }, body: JSON.stringify({ lane: "core", kind: "spec-approval", revision: "r7", attempt: 1, answer: "approve" }) });
  assert.equal(decided.status, 200);
  const [status, body] = await again;
  assert.equal(status, 200);
  assert.deepEqual([body.decision.answer, body.decision.state], ["approve", "dispatched"]);
});

async function startDashboard(t) {
  const home = mkdtempSync(join(tmpdir(), "foreman-rules-"));
  const port = await freePort();
  const server = spawn(process.execPath, [fileURLToPath(new URL("../dashboard/server.mjs", import.meta.url)), "--port", String(port)], { env: { ...process.env, USERPROFILE: home, HOME: home }, stdio: "ignore" });
  t.after(async () => { server.kill(); await sleep(500); rmSync(home, { recursive: true, force: true }); });
  let info;
  for (let i = 0; i < 100 && !info; i++) { await sleep(100); try { info = JSON.parse(readFileSync(join(home, ".cohortex", "foreman", "dashboard.json"), "utf8")); } catch {} }
  assert.ok(info, "the dashboard wrote its info file");
  const base = `http://127.0.0.1:${port}`;
  const key = new URL(info.page).hash.slice(5);
  const lane = (path, body) => fetch(`${base}/lane/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-foreman-lane-key": info.laneKey }, body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json()]);
  const page = () => fetch(`${base}/api/state`, { headers: { "x-foreman-key": key } }).then((r) => r.json());
  const agenda = () => fetch(`${base}/lane/state?lane=foreman`, { headers: { "x-foreman-lane-key": info.laneKey } }).then((r) => r.json()).then((body) => body.agenda);
  const spend = () => fetch(`${base}/api/spend-context`, { headers: { "x-foreman-key": key } }).then((r) => r.json());
  const api = (path, body) => fetch(`${base}/api/${path}`, { method: "POST", headers: { "content-type": "application/json", "x-foreman-key": key }, body: JSON.stringify(body) }).then(async (r) => [r.status, await r.json().catch(() => null)]);
  return { lane, page, agenda, spend, api, home };
}

test("an Inbox item from a lane's own files can be deferred by its key and brought back, though the store holds no such lane", { timeout: 30000 }, async (t) => {
  const { page, api } = await startDashboard(t);
  const need = "files/repo|decision|ghost|Pick a schema";
  const [status, body] = await api("defer", { need, minutes: 60 });
  assert.equal(status, 200);
  const until = Date.parse(body.deferredUntil);
  assert.ok(until > Date.now() + 59 * 60000 && until <= Date.now() + 60 * 60000, `deferred for an hour: ${body.deferredUntil}`);
  assert.equal((await page()).deferredNeeds[need], body.deferredUntil);
  assert.equal((await api("defer", { need, minutes: 0 }))[0], 200);
  assert.equal((await page()).deferredNeeds[need], undefined, "Bring back now removes the deferral");
  assert.equal((await api("defer", { lane: "ghost", minutes: 60 }))[0], 404, "a lane deferral still needs a lane the store holds");
  assert.equal((await api("defer", { need, minutes: 5000 }))[0], 400);
});

// The lane tools as a harness runs them: one MCP server over stdio, answering one JSON-RPC line at a time.
function laneTools(t, home, env = {}) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("../dashboard/lane-tools.mjs", import.meta.url))], { env: { ...process.env, USERPROFILE: home, HOME: home, ...env }, stdio: ["pipe", "pipe", "ignore"] });
  t.after(() => child.kill());
  const answers = new Map();
  const notices = [];
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    for (let at = buffer.indexOf("\n"); at >= 0; at = buffer.indexOf("\n")) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      const message = JSON.parse(line);
      if (message.id !== undefined) answers.get(message.id)?.(message);
      else notices.push(message);
    }
  });
  let next = 0;
  const rpc = (method, params) => new Promise((done) => {
    next += 1;
    answers.set(next, done);
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: next, method, params })}\n`);
  });
  rpc.notices = notices;
  return rpc;
}

test("Foreman's wait with a progress token holds until the agenda changes, whatever timeoutMs it passes, so an idle Foreman makes no model calls", { timeout: 60000 }, async (t) => {
  const { lane, agenda, home } = await startDashboard(t);
  const rpc = laneTools(t, home, { FOREMAN_PROGRESS_MS: "300" });
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  const since = (await agenda()).signature;
  let answered = null;
  const pending = rpc("tools/call", { name: "wait", arguments: { lane: "foreman", since, timeoutMs: 1000 }, _meta: { progressToken: "idle-1" } }).then((message) => { answered = message; return message; });
  await sleep(3000);
  assert.equal(answered, null, "the call is still open after timeoutMs and with nothing new for Foreman");
  const progress = rpc.notices.filter((message) => message.method === "notifications/progress" && message.params.progressToken === "idle-1");
  assert.ok(progress.length >= 3, `progress notices keep the harness's call limit from ending the call: ${progress.length}`);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "square", title: "Square", harness: "copilot-cli", sessionId, data: { queued: true } } }))[0], 200);
  const message = await pending;
  const result = JSON.parse(message.result.content[0].text);
  assert.equal(result.unchanged, undefined, "it returns with the changed agenda");
  assert.deepEqual(result.startable, [{ lane: "square", title: "Square" }]);
});

test("a lane that reports completed with its pull request open offers a review request with the pull request link", { timeout: 30000 }, async (t) => {
  const { lane, page } = await startDashboard(t);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "multiply", title: "Multiply", harness: "copilot-cli", sessionId } }))[0], 200);
  assert.equal((await lane("report", { lane: "multiply", seq: 1, kind: "phase", phase: "PR open", branch: "factory/multiply", pr: 14, reviewer: "Dana Levi" }))[0], 200);
  assert.equal((await lane("report", { lane: "multiply", seq: 2, kind: "phase", phase: "Done", pr: "https://github.com/o/r/pull/14" }))[0], 200);
  assert.equal((await lane("report", { lane: "multiply", seq: 3, kind: "completion" }))[0], 200);
  const view = (await page()).lanes.find((entry) => entry.id === "multiply");
  assert.ok(view.reviewRequest, "a finished lane with an unmerged pull request still offers Copy review request");
  assert.equal(view.reviewRequest.colleague, "Dana Levi");
  assert.match(view.reviewRequest.text, /^Hi Dana, could you review "PR #14, Multiply"\? https:\/\/github\.com\/o\/r\/pull\/14$/);
});

test("Foreman's reads and beats do not start a queued lane, so it stays startable", { timeout: 30000 }, async (t) => {
  const { lane, agenda } = await startDashboard(t);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "square", title: "Square", harness: "copilot-cli", sessionId, data: { queued: true } } }))[0], 200);
  assert.deepEqual((await agenda()).startable, [{ lane: "square", title: "Square" }]);
  assert.equal((await lane("beat", { lane: "square" }))[0], 200);
  assert.deepEqual((await agenda()).startable, [{ lane: "square", title: "Square" }], "a beat for a lane that has not started does not connect it");
});

test("Foreman's move to Accepting is refused until every lane on the item is merged and verified", { timeout: 30000 }, async (t) => {
  const { lane } = await startDashboard(t);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "multiply", title: "Multiply", harness: "copilot-cli", sessionId, workItems: ["8", "10"] } }))[0], 200);
  assert.equal((await lane("report", { lane: "multiply", seq: 1, kind: "phase", phase: "PR open", pr: 14 }))[0], 200);
  const [status, body] = await lane("report", { lane: "foreman", kind: "move", item: "8", from: "Testing", to: "Accepting", forLane: "multiply" });
  assert.equal(status, 422, "an Accepting move before the merge is refused");
  assert.equal(body.ok, false);
  assert.match(body.error, /merged/);
  assert.equal((await lane("report", { lane: "foreman", kind: "move", item: "10", from: "Testing", to: "Accepting" }))[0], 422, "a lane linked through its work items counts too");
  assert.equal((await lane("report", { lane: "foreman", kind: "move", item: "8", from: "Todo", to: "Testing", forLane: "multiply" }))[0], 200, "earlier stages are still recorded");
});

test("an ended lane left unmerged does not hold back an item whose open lane is merged and verified, as the agenda already assumes", { timeout: 30000 }, async (t) => {
  const { lane } = await startDashboard(t);
  const merged = { merged: true, verified: true, mergedPr: { number: 14, url: null, mergedAt: null } };
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "first-try", title: "First try", harness: "copilot-cli", sessionId, workItems: ["8"] } }))[0], 200);
  assert.equal((await lane("report", { lane: "first-try", seq: 1, kind: "ended", reason: "superseded" }))[0], 200);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "second-try", title: "Second try", harness: "copilot-cli", sessionId, workItems: ["8"], data: merged } }))[0], 200);
  assert.deepEqual(itemMove({ state: "Testing", lanes: [{ endedAt: "2026-11-20T10:00:00Z" }, merged], mapping: { Doing: "Doing", Testing: "Testing", Accepting: "Accepting", Done: "Done" } }), { stage: "Accepting", to: "Accepting" }, "the agenda proposes Accepting");
  const [status, body] = await lane("report", { lane: "foreman", kind: "move", item: "8", from: "Testing", to: "Accepting", forLane: "second-try" });
  assert.equal(status, 200, `the move the agenda proposed is accepted: ${body.error ?? ""}`);
});

test("a spooled report whose number another sender took is sent after it, and the reports kept after it follow in order", { timeout: 30000 }, async (t) => {
  const { lane, spend, home } = await startDashboard(t);
  assert.equal((await lane("report", { lane: "foreman", kind: "register", record: { id: "core", title: "Core", harness: "copilot-cli", sessionId } }))[0], 200);
  assert.equal((await lane("report", { lane: "core", seq: 1, kind: "phase", phase: "Specify" }))[0], 200);
  // Kept while the dashboard was down: 2 and 3. Meanwhile another sender stored a different report at 2.
  const spool = join(home, ".cohortex", "foreman", "spool");
  mkdirSync(spool, { recursive: true });
  const at = new Date().toISOString();
  writeFileSync(join(spool, "core.jsonl"), [{ lane: "core", seq: 2, kind: "phase", phase: "Review spec", at }, { lane: "core", seq: 3, kind: "phase", phase: "Implement", at }].map((report) => `${JSON.stringify(report)}\n`).join(""));
  writeFileSync(join(spool, "core.seq"), "3");
  assert.equal((await lane("report", { lane: "core", seq: 2, kind: "subagent", who: "explore", what: "Reads the spec" }))[0], 200);
  const rpc = laneTools(t, home);
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  const read = await rpc("tools/call", { name: "state", arguments: { lane: "core" } });
  const answer = JSON.parse(read.result.content[0].text);
  assert.equal(answer.earlierRefusal, undefined, "nothing kept was refused");
  const phases = (await spend()).lanes.find((entry) => entry.id === "core").phases.map((entry) => [entry.seq, entry.phase]);
  assert.deepEqual(phases, [[1, "Specify"], [3, "Review spec"], [4, "Implement"]], "both kept reports land after the taken number, in order");
  assert.equal(readFileSync(join(spool, "core.jsonl"), "utf8"), "", "the spool is empty");
  const reported = await rpc("tools/call", { name: "report", arguments: { lane: "core", kind: "phase", phase: "Spar" } });
  assert.equal(JSON.parse(reported.result.content[0].text).seq, 5, "the next report continues after the flushed ones");
});

test("a GitHub issue carries its parent so the Board can group lanes by it", () => {
  const child = issueToWorkItem({ number: 1, title: "Add", url: "u", state: "OPEN", parent: { number: 5, title: "Arithmetic helpers" } }, "me");
  assert.equal(child.parent, "5");
  assert.equal(child.parentTitle, "Arithmetic helpers");
  assert.equal(issueToWorkItem({ number: 2, title: "Top", url: "u", state: "OPEN", parent: null }, "me").parent, undefined);
});