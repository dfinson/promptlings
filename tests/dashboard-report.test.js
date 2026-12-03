// Criteria one-decision (report refusal), duplicate-and-late-events and live-board (reports reach the store in order).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, validateReport, laneStage, INBOX_FIELDS } from "../dashboard/store.mjs";

// Every store a test opens is closed before its folder is removed, which Windows requires.
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), "foreman-report-"));
  const opened = [];
  t.after(() => {
    for (const store of opened) try { store.close(); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, open: (name, options) => { const store = openStore(join(dir, name), options); opened.push(store); return store; } };
}

const complete = {
  lane: "core", seq: 1, kind: "decision", category: "judgment",
  question: "Which base?", why: "Two branches qualify.", recommendation: "main", reasoning: "It holds the producer.",
  alternatives: [{ option: "release", consequence: "Misses the producer." }], links: [{ url: "https://github.com/o/r/pull/1" }],
  attempt: 1, dependencies: [], binds: { kind: "answer", revision: "1", attempt: 1 },
};

test("a decision request with every Inbox field is accepted", () => {
  assert.deepEqual(validateReport(complete), { ok: true });
});

test("a decision request missing any Inbox field is refused and names what to add", () => {
  for (const field of Object.keys(INBOX_FIELDS)) {
    const report = { ...complete };
    delete report[field];
    const result = validateReport(report);
    assert.equal(result.ok, false, `missing ${field} should be refused`);
    assert.ok(result.missing.some((line) => line.startsWith(`${field}:`)), `the refusal names ${field}`);
    assert.match(result.message, /^Report refused\. Add: /);
  }
  assert.equal(validateReport({ ...complete, alternatives: [{ option: "release" }] }).ok, false);
  assert.equal(validateReport({ ...complete, binds: { kind: "answer", revision: "1" } }).ok, false);
});

test("the Inbox field rule applies to decision requests only", () => {
  assert.deepEqual(validateReport({ lane: "core", seq: 2, kind: "phase", phase: "Implement" }), { ok: true });
  assert.deepEqual(validateReport({ lane: "core", seq: 3, kind: "completion" }), { ok: true });
  assert.equal(validateReport({ lane: "core", seq: 4, kind: "phase", phase: "Coding" }).ok, false);
  assert.equal(validateReport({ lane: "core", seq: 0, kind: "phase", phase: "Implement" }).ok, false);
});

test("a report from a lane Foreman did not start is refused", (t) => {
  const store = temporary(t).open("f.db");
  const result = store.report({ lane: "stranger", seq: 1, kind: "phase", phase: "Implement" });
  assert.equal(result.ok, false);
  assert.match(result.message, /no record of a lane named stranger/);
});

test("a lane's start time given with a local offset is stored in UTC", (t) => {
  const store = temporary(t).open("f.db");
  assert.equal(store.registerLane({ id: "core", startedAt: "2026-12-03T10:47:57.4740215+02:00" }).startedAt, "2026-12-03T08:47:57.474Z");
  assert.equal(store.registerLane({ id: "docs", data: { queued: true } }).startedAt.endsWith("Z"), true);
  assert.equal(store.registerLane({ id: "docs", startedAt: "2026-12-03T12:00:00+01:00" }).startedAt, "2026-12-03T11:00:00.000Z");
});

test("a lane record with a malformed repository key is refused and records nothing", (t) => {
  const store = temporary(t).open("f.db");
  for (const repo of ["", "Foo", "a/b", "a_b", ".", "..", "a b", 7]) {
    assert.throws(() => store.registerLane({ id: "core", repo }), /repository key/, `repo ${JSON.stringify(repo)}`);
  }
  assert.equal(store.lane("core"), undefined);
  for (const repo of ["promptlings", "a.b-c", "local-e9922e4821d5"]) assert.equal(store.registerLane({ id: "core", repo }).repo, repo);
  assert.equal(store.registerLane({ id: "docs" }).repo, null);
});

test("a refused decision request records nothing", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  const { why, ...partial } = complete;
  assert.equal(store.report(partial).refused, true);
  assert.equal(store.events("core").length, 0);
  assert.equal(store.lane("core").openRequest, null);
});

test("resent and late, out-of-order events each appear once and in order, and no card moves back", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  assert.equal(store.report({ lane: "core", seq: 1, kind: "phase", phase: "Specify" }).ok, true);
  assert.equal(store.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement" }).held, true);
  assert.equal(store.lane("core").phase, "Specify");
  assert.equal(store.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement" }).duplicate, true);
  assert.equal(store.report({ lane: "core", seq: 2, kind: "phase", phase: "Review spec" }).lastSeq, 3);
  assert.equal(store.report({ lane: "core", seq: 1, kind: "phase", phase: "Specify" }).duplicate, true);
  assert.deepEqual(store.events("core").map((event) => [event.seq, event.report.phase]), [[1, "Specify"], [2, "Review spec"], [3, "Implement"]]);
  assert.equal(store.lane("core").phase, "Implement");
  assert.deepEqual(store.phases("core").map((entry) => entry.phase), ["Specify", "Review spec", "Implement"]);
});

test("a different report under a sequence number already held is refused as a conflict, not dropped as a repeat", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  assert.equal(store.report({ lane: "core", seq: 1, kind: "phase", phase: "Specify", at: "2026-11-20T10:00:00Z" }).ok, true);
  assert.equal(store.report({ lane: "core", seq: 1, kind: "phase", phase: "Specify", at: "2026-11-20T10:00:05Z" }).duplicate, true);
  const conflict = store.report({ lane: "core", seq: 1, kind: "phase", phase: "Implement", doing: "Writing the store." });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, "seq-conflict");
  assert.equal(conflict.lastSeq, 1);
  assert.equal(store.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement" }).held, true);
  assert.equal(store.report({ lane: "core", seq: 3, kind: "phase", phase: "PR open" }).error, "seq-conflict");
  assert.equal(store.lane("core").phase, "Specify");
});

test("each recovery attempt stays listed after the next one is reported", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  store.report({ lane: "core", seq: 1, kind: "recovery", attempts: 1, what: "tests fail", fix: "fixed the import" });
  store.report({ lane: "core", seq: 2, kind: "recovery", attempts: 2, what: "tests fail", fix: "pinned the version" });
  store.report({ lane: "core", seq: 3, kind: "recovery", attempts: 3, what: "tests fail", fix: "reverted the change" });
  const recovery = store.lane("core").recovery;
  assert.equal(recovery.attempts, 3);
  assert.equal(recovery.fix, "reverted the change");
  assert.deepEqual(recovery.history.map((entry) => [entry.attempts, entry.fix]), [[1, "fixed the import"], [2, "pinned the version"]]);
});

test("the doing sentence a lane reports is kept on the lane", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core", data: { kind: "implementation" } });
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Implement", doing: "Wiring the collector", testing: false });
  const data = store.lane("core").data;
  assert.equal(data.doing, "Wiring the collector");
  assert.equal(data.testing, false);
  assert.equal(data.kind, "implementation");
  store.report({ lane: "core", seq: 2, kind: "subagent", agent: "Sparring Partner", what: "review" });
  assert.equal(store.lane("core").data.doing, "Wiring the collector", "a report without doing keeps the last sentence");
});

test("the pull request and branch a lane reports are kept on the lane, so its merge can be read from the code host", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Implement", branch: "foreman-core", parent: "#12" });
  assert.deepEqual([store.lane("core").data.branch, store.lane("core").data.parent], ["foreman-core", "#12"]);
  store.report({ lane: "core", seq: 2, kind: "phase", phase: "PR open", pr: { number: 6, url: "https://github.com/o/r/pull/6" } });
  assert.deepEqual([store.lane("core").data.pr, store.lane("core").data.branch], [{ number: 6, url: "https://github.com/o/r/pull/6" }, "foreman-core"]);
  store.report({ lane: "core", seq: 3, kind: "phase", phase: "PR open", pr: 7 });
  assert.deepEqual(store.lane("core").data.pr, { number: 7, url: null });
  store.markMerged("core", { number: 7, url: "https://github.com/o/r/pull/7", mergedAt: "2026-11-20T10:00:00Z" });
  const merged = store.lane("core").data;
  assert.deepEqual([merged.merged, merged.verified, merged.mergedPr.number, merged.branch], [true, true, 7, "foreman-core"]);
});

test("the lane's open pull request on the code host marks it verified but not merged, and the merge later marks it merged", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "multiply" });
  store.report({ lane: "multiply", seq: 1, kind: "phase", phase: "PR open", pr: 39 });
  store.markVerified("multiply", { number: 39, url: "https://github.com/o/r/pull/39" });
  const verified = store.lane("multiply").data;
  assert.deepEqual([verified.verified, Boolean(verified.merged), verified.verifiedPr.number], [true, false, 39]);
  assert.notEqual(laneStage({ ...store.lane("multiply"), merged: false, verified: true, phase: "PR open" }), "Accepting", "verified alone never reaches Accepting");
  store.markMerged("multiply", { number: 39, url: "https://github.com/o/r/pull/39", mergedAt: "2026-12-03T15:00:00Z" });
  const merged = store.lane("multiply").data;
  assert.deepEqual([merged.merged, merged.verified, merged.mergedPr.number], [true, true, 39]);
});

test("a turn end the collector saw is cleared once the session's turn is open again, and a permission prompt is kept", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  store.observe("core", { turnSeen: true, turnEndedAt: "2026-11-20T10:00:00.000Z", lastMessage: "Calling a tool" });
  assert.equal(store.lane("core").turnEndedAt, "2026-11-20T10:00:00.000Z");
  store.observe("core", { turnSeen: true, turnEndedAt: null, lastMessage: "Calling a tool" });
  assert.equal(store.lane("core").turnEndedAt, null);
  const permission = { at: "2026-11-20T10:01:00.000Z", kind: "read", intention: "Read C:\\Users\\Public" };
  store.observe("core", { turnSeen: true, turnEndedAt: null, permission });
  assert.deepEqual(store.lane("core").data.permission, permission);
  store.observe("core", { turnSeen: true, turnEndedAt: null, permission: null });
  assert.equal(store.lane("core").data.permission ?? null, null);
});

test("subagents the history showed are kept once the history tail no longer holds them", (t) => {
  const store = temporary(t).open("f.db");
  store.registerLane({ id: "core" });
  const first = { id: "c1", at: "2026-11-20T10:00:00.000Z", who: "spec-master", what: "Specify multiply" };
  const second = { id: "c2", at: "2026-11-20T10:05:00.000Z", who: "spec-master", what: "Recover specification authoring stage" };
  store.observe("core", { turnSeen: true, subagents: [first] });
  store.observe("core", { turnSeen: true, subagents: [second] });
  store.observe("core", { turnSeen: true, subagents: [second] });
  assert.deepEqual(store.lane("core").data.subagents, [first, second]);
});
test("changes are numbered for replay after a reconnect", (t) => {
  const seen = [];
  const store = temporary(t).open("f.db", { onChange: (change) => seen.push(change.id) });
  store.registerLane({ id: "core" });
  const mark = store.lastFeedId();
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Specify" });
  store.report({ lane: "core", seq: 2, kind: "subagent", agent: "Context Scout", what: "mapped the collector" });
  const missed = store.since(mark);
  assert.deepEqual(missed.map((entry) => entry.body.seq).filter(Boolean), [1, 2]);
  assert.deepEqual(seen, [...seen].sort((a, b) => a - b));
});
