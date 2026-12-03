// Criteria one-decision, stale-rejected, survives-restart and any-harness-lane (decision delivery).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, classify } from "../dashboard/store.mjs";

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

test("a second answer for a revision the lane has since replaced is stale, not a repeat of the first answer", (t) => {
  const { store } = laneWaitingForApproval(t);
  const revise = approve(store, { answer: "revise" });
  assert.equal(revise.ok, true);
  store.report({ ...request(3, "r8"), seq: 3 });
  const late = approve(store, { answer: "approve" });
  assert.equal(late.ok, false);
  assert.equal(late.error, "stale");
  assert.equal(store.decisions("core").length, 1);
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

test("a decision for a running lane whose own turn ended without calling wait reads Not delivered yet, and reaches it at its next wait", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.setWaiting("core", true);
  store.setWaiting("core", false);
  // A turn end from before the last wait says nothing about the lane now.
  store.observe("core", { mainTurnEndedAt: new Date(now - 5000).toISOString() });
  assert.equal(store.delivery(approve(store).decision).word, "Authorized");
  store.observe("core", { mainTurnEndedAt: new Date(now + 500).toISOString() });
  const made = approve(store);
  assert.deepEqual(store.delivery(made.decision), { word: "Not delivered yet", reason: "its session ended its turn without calling wait", running: true });
  store.setWaiting("core", true);
  assert.equal(store.delivery(made.decision).word, "Authorized");
  assert.equal(store.take("core").id, made.decision.id);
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

test("a lane whose tools disconnect after receiving a decision makes it uncertain, never resent after a reconnect", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.connection("core", true);
  const made = approve(store);
  store.take("core");
  assert.equal(store.received("core", made.decision.id).state, "received");
  store.connection("core", false, "terminal closed");
  assert.equal(store.decision(made.decision.id).state, "uncertain");
  assert.equal(store.delivery(store.decision(made.decision.id)).word, "Uncertain");
  store.connection("core", true);
  assert.equal(store.take("core"), null);
  assert.equal(store.decision(made.decision.id).state, "uncertain");
});

test("a decision not yet handed out stays deliverable across a disconnect", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.connection("core", true);
  const made = approve(store);
  store.connection("core", false, "terminal closed");
  assert.equal(store.decision(made.decision.id).state, "authorized");
  store.connection("core", true);
  assert.equal(store.take("core").id, made.decision.id);
});

test("events survive a restart in order with no duplicates", (t) => {
  const { store, tmp } = laneWaitingForApproval(t);
  store.close();
  const reopened = tmp.open("foreman.db", { clock });
  const resent = reopened.events("core").find((event) => event.seq === 2).report;
  assert.equal(reopened.report(resent).duplicate, true);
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

test("a retry answers a recovery that needs the person, binds to its attempt, and resets the recovery once applied", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement", revision: "r7" });
  store.report({ lane: "core", seq: 4, kind: "recovery", what: "npm install failed", needs: "outside" });
  const early = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 0, answer: "retry", source: "pc" });
  assert.equal(early.error, "stale");
  const made = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, answer: "retry", source: "pc" });
  assert.equal(made.ok, true);
  const handed = store.take("core");
  assert.equal(handed.kind, "retry");
  store.report({ lane: "core", seq: 5, kind: "applied", decision: handed.id });
  assert.equal(store.decision(handed.id).state, "applied");
  assert.equal(store.lane("core").recovery.attempts, 0);
  assert.equal(store.lane("core").recovery.needs, null);
});

test("repeating an approval the lane already applied or confirmed returns the same record, not stale", (t) => {
  const { store } = laneWaitingForApproval(t);
  const made = approve(store);
  const handed = store.take("core");
  store.received("core", handed.id);
  store.report({ lane: "core", seq: 3, kind: "applied", decision: handed.id });
  const afterApplied = approve(store);
  assert.equal(afterApplied.ok, true);
  assert.equal(afterApplied.repeat, true);
  assert.equal(afterApplied.decision.id, made.decision.id);
  store.report({ lane: "core", seq: 4, kind: "phase", phase: "Implement" });
  const afterConfirmed = approve(store);
  assert.equal(afterConfirmed.repeat, true);
  assert.equal(afterConfirmed.decision.id, made.decision.id);
  assert.equal(store.decisions("core").length, 1);
  assert.equal(store.take("core"), null);
});

test("a second escalation at the same revision takes a new retry, which reaches the lane", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.report({ lane: "core", seq: 3, kind: "phase", phase: "Implement", revision: "r7" });
  store.report({ lane: "core", seq: 4, kind: "recovery", what: "sign-in expired", needs: "outside" });
  const escalation = store.lane("core").recovery.escalation;
  const first = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, escalation, answer: "retry", source: "pc" });
  assert.equal(first.ok, true);
  assert.equal(first.decision.escalation, escalation);
  const handed = store.take("core");
  store.report({ lane: "core", seq: 5, kind: "applied", decision: handed.id });
  // A repeat of the applied retry returns it rather than sending a second one.
  const repeat = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 0, escalation, answer: "retry", source: "pc" });
  assert.equal(repeat.ok, false);
  assert.equal(store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, escalation, answer: "retry", source: "pc" }).decision.id, first.decision.id);
  store.report({ lane: "core", seq: 6, kind: "recovery", what: "sign-in expired again", needs: "outside" });
  const next = store.lane("core").recovery.escalation;
  assert.ok(next > escalation);
  // The page still showing the first escalation gets the first retry back, and nothing new reaches the lane.
  const old = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, escalation, answer: "retry", source: "pc" });
  assert.equal(old.repeat, true);
  assert.equal(old.decision.id, first.decision.id);
  assert.equal(store.take("core"), null);
  const second = store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, escalation: next, answer: "retry", source: "pc" });
  assert.equal(second.ok, true);
  assert.notEqual(second.decision.id, first.decision.id);
  assert.equal(second.repeat, undefined);
  assert.equal(store.take("core").id, second.decision.id);
});

test("an applied decision returns the lane to Moving without waiting for another report", (t) => {
  const { store } = laneWaitingForApproval(t);
  // The session history showed the turn end while the person was deciding.
  store.observe("core", { turnSeen: true, turnEndedAt: new Date(now + 1).toISOString() });
  assert.equal(classify(store.lane("core"), now).word, "Needs approval");
  const made = approve(store);
  const handed = store.take("core");
  store.received("core", handed.id);
  assert.equal(store.report({ lane: "core", seq: 3, kind: "applied", decision: made.decision.id }).ok, true);
  const after = classify(store.lane("core"), now);
  assert.equal(after.inbox, false);
  assert.equal(after.word, "Moving");
});

test("a lane's 40 s wait cycles keep the same attention on both sides of each wait, so Foreman's agenda does not change", (t) => {
  const tmp = temporary(t);
  const store = tmp.open("foreman.db", { clock });
  store.registerLane({ id: "core", repo: "promptlings", title: "Core", harness: "copilot-cli" });
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Implement", revision: "r7" });
  now += 30 * 60 * 1000;
  const words = [];
  for (let cycle = 0; cycle < 3; cycle += 1) {
    store.setWaiting("core", true);
    words.push(classify(store.lane("core"), now).word);
    now += 40 * 1000;
    store.setWaiting("core", false);
    words.push(classify(store.lane("core"), now).word);
  }
  assert.deepEqual(words, Array(6).fill("Moving"), "a lane that keeps calling its wait is alive, whatever its last report");
  now += 21 * 60 * 1000;
  assert.equal(classify(store.lane("core"), now).word, "Stalled", "a lane silent for 20 minutes after its last wait is still Stalled");
});

test("work the session history shows keeps a lane out of Stalled without another report, and never moves its alive time back", (t) => {
  const tmp = temporary(t);
  const store = tmp.open("foreman.db", { clock });
  store.registerLane({ id: "core", repo: "promptlings", title: "Core", harness: "copilot-cli" });
  store.report({ lane: "core", seq: 1, kind: "phase", phase: "Implement", revision: "r7" });
  now += 30 * 60 * 1000;
  assert.equal(classify(store.lane("core"), now).word, "Stalled");
  const recent = new Date(now - 60 * 1000).toISOString();
  store.observe("core", { turnSeen: true, turnEndedAt: null, activeAt: recent });
  assert.equal(store.lane("core").aliveAt, recent);
  assert.equal(classify(store.lane("core"), now).word, "Moving");
  store.observe("core", { turnSeen: true, turnEndedAt: null, activeAt: new Date(now - 25 * 60 * 1000).toISOString() });
  assert.equal(store.lane("core").aliveAt, recent);
});

test("a lane's new revision or attempt closes the request it raised for the earlier one", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.report({ lane: "core", seq: 3, kind: "phase", phase: "Specify", revision: "r7", doing: "Still waiting." });
  assert.equal(store.lane("core").openRequest?.seq, 2);
  store.report({ lane: "core", seq: 4, kind: "phase", phase: "Specify", revision: "r8", attempt: 2, doing: "Revising after page feedback." });
  assert.equal(store.lane("core").openRequest, null);
  assert.equal(classify(store.lane("core"), now).inbox, false);
  assert.equal(approve(store).error, "stale");
});

test("a retry is stale while the lane is still recovering on its own", (t) => {
  const { store } = laneWaitingForApproval(t);
  store.report({ lane: "core", seq: 3, kind: "recovery", what: "flaky test" });
  assert.equal(store.decide({ lane: "core", kind: "retry", revision: "r7", attempt: 1, answer: "retry", source: "pc" }).error, "stale");
});

test("deferring an Inbox item hides it until the time passes, and zero minutes brings it back", (t) => {
  const { store } = laneWaitingForApproval(t);
  const until = new Date(now + 60 * 60 * 1000).toISOString();
  assert.equal(store.defer("core", until), until);
  assert.equal(store.deferredUntil("core"), until);
  assert.equal(store.defer("core", null), null);
  assert.equal(store.deferredUntil("core"), null);
  store.defer("core", new Date(now + 2000).toISOString());
  clock(); clock(); clock();
  assert.equal(store.deferredUntil("core"), null);
  assert.equal(store.defer("nobody", until), null);
});
