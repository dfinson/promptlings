// Criteria one-decision (report refusal), duplicate-and-late-events and live-board (reports reach the store in order).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, validateReport, INBOX_FIELDS } from "../dashboard/store.mjs";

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
