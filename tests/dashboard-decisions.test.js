// Criteria one-decision, stale-rejected, survives-restart and any-harness-lane (decision delivery).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../dashboard/store.mjs";

// Every store a test opens is closed before its folder is removed, which Windows requires.
function temporary(t) {
  const dir = mkdtempSync(join(tmpdir(), "foreman-store-"));
  const opened = [];
  t.after(() => {
    for (const store of opened) try { store.close(); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, open: (name, options) => { const store = openStore(join(dir, name), options); opened.push(store); return store; } };
}

let now = Date.parse("2026-11-20T10:00:00Z");
const clock = () => (now += 1000);

const request = (seq, revision = "r7", attempt = 1) => ({
  lane: "core", seq, kind: "decision", category: "authorization", needs: "Needs approval",
  question: "Approve the specification?", why: "Implementation needs it.", recommendation: "Approve", reasoning: "All comments are resolved.",
  alternatives: [{ option: "Request a revision", consequence: "Another review round." }], links: ["http://127.0.0.1:4893/"],
  attempt, dependencies: [], binds: { kind: "spec-approval", revision, attempt },
});

function laneWaitingForApproval(t) {
  const tmp = temporary(t);
  const store = tmp.open("foreman.db", { clock });
  store.registerLane({ id: "core", repo: "promptlings", title: "Core", harness: "copilot-cli", sessionId: "11111111-1111-1111-1111-111111111111" });
  assert.equal(store.report({ lane: "core", seq: 1, kind: "phase", phase: "Review spec", revision: "r7" }).ok, true);
  assert.equal(store.report(request(2)).ok, true);
  return { store, tmp };
}

const approve = (store, extra = {}) => store.decide({ lane: "core", kind: "spec-approval", revision: "r7", attempt: 1, answer: "approve", source: "pc", ...extra });

test("a decision moves through recorded, authorized, dispatched, received, applied and confirmed", (t) => {
  const { store } = laneWaitingForApproval(t);
  const made = approve(store);
  assert.equal(made.ok, true);
  assert.equal(made.decision.state, "authorized");
  assert.equal(made.decision.source, "pc");
  const handed = store.take("core");
  assert.equal(handed.id, made.decision.id);
  assert.equal(handed.state, "dispatched");
  assert.equal(store.received("core", handed.id).state, "received");
  assert.equal(store.report({ lane: "core", seq: 3, kind: "applied", decision: handed.id }).ok, true);
  assert.equal(store.decision(handed.id).state, "applied");
  store.report({ lane: "core", seq: 4, kind: "phase", phase: "Implement" });
  const final = store.decision(handed.id);
  assert.equal(final.state, "confirmed");
  assert.deepEqual(final.history.map((entry) => entry.state), ["recorded", "authorized", "dispatched", "received", "applied", "confirmed"]);
});

test("repeating a decision returns the one already recorded", (t) => {
  const { store } = laneWaitingForApproval(t);
  const first = approve(store);
  const second = approve(store, { answer: "approve" });
  assert.equal(second.repeat, true);
  assert.equal(second.decision.id, first.decision.id);
  assert.equal(store.decisions("core").length, 1);
});

test("an approval of a superseded revision or another attempt is rejected as stale and nothing reaches the lane", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.report({ ...request(3, "r8"), seq: 3 });
  const stale = approve(store);
  assert.equal(stale.ok, false);
  assert.equal(stale.error, "stale");
  const otherAttempt = store.decide({ lane: "core", kind: "spec-approval", revision: "r8", attempt: 2, answer: "approve", source: "pc" });
  assert.equal(otherAttempt.error, "stale");
  const wrongKind = store.decide({ lane: "core", kind: "merge", revision: "r8", attempt: 1, answer: "approve", source: "pc" });
  assert.equal(wrongKind.error, "stale");
  assert.equal(store.decisions("core").length, 0);
  assert.equal(store.take("core"), null);
});

test("only the PC page or a paired phone records a decision, and the source is kept", (t) => {
  const { store } = laneWaitingForApproval(t);
  assert.equal(approve(store, { source: "lane" }).error, "unauthorized");
  assert.equal(approve(store, { source: "phone" }).decision.source, "phone");
});

test("a wait that lost its answer gets the decision again, but a received decision is never handed over a second time after a resume", (t) => {
  const { store } = laneWaitingForApproval(t);
  const made = approve(store);
  const lost = store.take("core");
  assert.equal(lost.id, made.decision.id);
  // The wait timed out before the lane read the answer, so it calls wait again.
  const again = store.take("core");
  assert.equal(again.id, made.decision.id);
  store.received("core", again.id);
  // The terminal closes and Foreman resumes the session with the same id; the resumed lane calls wait.
  store.connection("core", false, "terminal closed");
  store.connection("core", true);
  assert.equal(store.take("core"), null);
});

test("a decision for a lane whose terminal closed reads Not delivered yet with the reason, then reaches the resumed lane once", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.connection("core", false, "terminal closed");
  const made = approve(store);
  assert.deepEqual(store.delivery(made.decision), { word: "Not delivered yet", reason: "terminal closed" });
  store.connection("core", true);
  const handed = store.take("core");
  assert.equal(handed.id, made.decision.id);
  store.received("core", handed.id);
  assert.equal(store.take("core"), null);
});

test("a person typing into the session is shown as taken over", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.setWaiting("core", true);
  store.setWaiting("core", false, "session taken over");
  const made = approve(store);
  assert.deepEqual(store.delivery(made.decision), { word: "Not delivered yet", reason: "session taken over" });
});

test("after a restart decisions remain, lanes read PC restarted, and a decision whose lane vanished is uncertain and never resent", (t) => {
  const { store, tmp } = laneWaitingForApproval(t);
  const made = approve(store);
  store.take("core");
  store.close();
  const reopened = tmp.open("foreman.db", { clock });
  reopened.restarted();
  assert.equal(reopened.decision(made.decision.id).state, "dispatched");
  assert.equal(reopened.lane("core").stopReason, "PC restarted");
  assert.equal(reopened.delivery(reopened.decision(made.decision.id)).word, "Not delivered yet");
  reopened.vanish("core", "session gone");
  assert.equal(reopened.decision(made.decision.id).state, "uncertain");
  assert.equal(reopened.take("core"), null);
});

test("events survive a restart in order with no duplicates", (t) => {
  const { store, tmp } = laneWaitingForApproval(t);
  store.close();
  const reopened = tmp.open("foreman.db", { clock });
  assert.equal(reopened.report({ lane: "core", seq: 2, kind: "phase", phase: "Implement" }).duplicate, true);
  reopened.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement" });
  assert.deepEqual(reopened.events("core").map((event) => event.seq), [1, 2, 3]);
  const ids = reopened.since(0).map((entry) => entry.id);
  assert.deepEqual(ids, [...ids].sort((a, b) => a - b));
});

test("a phone decision names the paired phone and a PC decision names none", (t) => {
  const { store } = laneWaitingForApproval(t);
  const made = approve(store, { source: "phone", device: "Pixel 9" });
  assert.equal(made.decision.source, "phone");
  assert.equal(made.decision.device, "Pixel 9");
  const other = laneWaitingForApproval(t).store;
  assert.equal(approve(other, { device: "Pixel 9" }).decision.device, null);
});
