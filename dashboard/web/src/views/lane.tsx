import * as React from "react";
import { ChevronDown, Clock, Users } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { getJson } from "@/lib/api";
import { ago, when } from "@/lib/format";
import { arr, endless, num, obj, plural, str } from "@/lib/utils";
import { deliveryWord, entryOf, foundByScan, hostName, inboxFor, isDeferred, laneBranch, laneById, laneDoing, lanePr, nameOf, permissionText, phaseText, recoveryLimit, chatOf } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { Facts } from "@/components/ui/misc";
import { CopyBlock, ExtLink, Hint, LaneLinks, OpenInSession, StateBadge, Time, laneSpend } from "./common";
import { ScanBadge } from "./board";
import { Composer, Thread, type Turn } from "./chat";
import { DecisionActions, ItemBody } from "./inbox";
import { countWords, laneSites, siteKindTip, siteKindWord } from "./reviews";

const H3 = "text-sm font-medium uppercase tracking-wide text-muted-foreground";

// One lane event in words, never a raw kind or identifier.
function eventWords(e: any): string {
  const r = obj(e.report) || {};
  const kind = str(e.kind);
  if (kind === "phase" || (kind === "report" && str(r.phase))) return `Moved to ${str(r.phase)}${num(r.attempt) ? `, attempt ${r.attempt}` : ""}${str(r.doing) ? `: ${endless(r.doing)}` : ""}`;
  if (kind === "decision") return `Asked you: ${endless(r.question) || "a decision"}`;
  if (kind === "applied") return `Applied your answer${str(r.answer) ? ` (${str(r.answer)})` : ""}`;
  if (kind === "completion") return "Reported its work complete";
  if (kind === "recovery") return `Recovery attempt ${num(r.attempts) ?? "?"}${endless(r.what) ? `: ${endless(r.what)}` : ""}`;
  if (kind === "subagent") return `Started a helper${str(r.who || r.agent) ? `, ${str(r.who || r.agent)}` : ""}${endless(r.what || r.doing) ? `: ${endless(r.what || r.doing)}` : ""}`;
  if (kind === "repair") return `Started a repair round on ${str(r.finding) || [str(r.file), str(r.rule)].filter(Boolean).join(", ") || "a finding"}`;
  if (kind === "doing" || str(r.doing)) return endless(r.doing) || "Reported progress";
  if (kind === "blocked") return `Reported a blocker${endless(r.reason || r.what) ? `: ${endless(r.reason || r.what)}` : ""}`;
  return `${kind ? kind[0].toUpperCase() + kind.slice(1).replace(/-/g, " ") : "Event"}${endless(r.what || r.note) ? `: ${endless(r.what || r.note)}` : ""}`;
}

export function LanePanel({ id }: { id: string }) {
  const { s, spend, defer, offline } = useApp();
  const lane = laneById(s, id);
  const [allHelpers, setAllHelpers] = React.useState(false);
  const [openEvent, setOpenEvent] = React.useState<string | null>(null);
  if (!lane) {
    return (
      <SheetContent title="Lane not found">
        <p className="text-base">This lane is no longer in Foreman's record.</p>
      </SheetContent>
    );
  }
  const item = inboxFor(s, id);
  const a = obj(lane.attention) || {};
  const d = obj(lane.data) || {};
  const helpers = arr(lane.activity);
  const events = arr(lane.recentEvents).slice().reverse();
  const deps = arr(lane.dependsOn);
  const off = offline ? "The dashboard is reconnecting. Try again in a moment." : undefined;
  const stopped = lane.endedAt || lane.stopReason;
  const session = `${hostName(lane.harness)} session${stopped ? `, stopped${lane.endedAt ? ` at ${when(lane.endedAt)}` : ""}${lane.stopReason ? ` (${str(lane.stopReason)})` : ""}` : lane.connected ? `, running${lane.connectedAt ? ` since ${when(lane.connectedAt)}` : ""}` : lane.disconnectedAt ? `, disconnected at ${when(lane.disconnectedAt)}` : ""}`;
  const decisions = arr(lane.decisions);
  const last = decisions.slice(-1)[0];
  const pr = lanePr(lane);
  const branch = laneBranch(lane);
  const sites = laneSites(lane);
  const phases = arr(lane.phases).slice().reverse();
  const rr = obj(lane.reviewRequest);
  const rec = obj(lane.recovery);
  const tries = num(rec?.attempts);
  const limit = recoveryLimit(s);
  const repoEntry = entryOf(s, str(lane.repo));
  const why = endless(a.cause) || (a.stalled && lane.lastEventAt ? `no report for ${ago(lane.lastEventAt).replace(/ ago$/, "")}` : "");
  const prText = pr ? `${pr.number ? `#${pr.number}` : "Pull request"}${pr.merged ? `, merged${pr.mergedAt ? ` ${when(pr.mergedAt)}` : ""}${lane.verified ? " and verified" : ""}` : ""}` : "";
  return (
    <SheetContent title={str(lane.title) || "Untitled lane"} description={laneDoing(lane) || undefined}>
      <div className="space-y-6 text-base">
        <div className="flex flex-wrap gap-2">
          <StateBadge lane={lane} />
          {foundByScan(lane) ? <ScanBadge /> : null}
        </div>
        {!item && /recover/i.test(str(a.word)) ? (
          <p role="status" className="rounded-md border border-blue-500/40 bg-blue-500/10 px-3 py-2">
            Recovering on its own{a.cause ? `: ${endless(a.cause)}` : ""}. Nothing needs you unless it asks.
          </p>
        ) : null}
        {item ? (
          <section aria-label="Waiting on you" className="space-y-4 rounded-lg border border-amber-500/40 bg-amber-500/5 p-4">
            <p className="text-sm font-medium text-amber-200">Waiting on you</p>
            <ItemBody item={item} />
            <DecisionActions item={item} />
          </section>
        ) : null}
        <section className="space-y-3">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Where it stands</h3>
          <Facts
            rows={[
              ["Phase", (num(lane.attempt) ?? 0) > 1 ? <Hint tip="The lane's try number. Above 1 means Foreman restarted it after an earlier try.">{`${phaseText(lane)}, attempt ${lane.attempt}`}</Hint> : phaseText(lane)],
              ["State", `${str(a.word) || "Unknown"}${why ? `: ${why}` : ""}`],
              ["Doing", d.doingAt && str(lane.doing) ? <Time at={d.doingAt}>{`${endless(lane.doing)}, since ${ago(d.doingAt)}`}</Time> : null],
              ["Asking to", d.permission ? <Hint tip="The permission prompt waiting in the lane's session. Answer it there.">{`${permissionText(d.permission) || "do something that needs your permission"}${obj(d.permission)?.at ? `, waiting since ${ago(obj(d.permission)?.at)}` : ""}`}</Hint> : null],
              ["Retries", rec && tries ? <Hint tip={`Foreman retries a failed step up to ${limit} times before it asks you`}>{`${tries} of ${limit}${endless(rec.what) ? `, ${endless(rec.what)}` : ""}${endless(rec.fix) ? `. Trying: ${endless(rec.fix)}` : ""}`}</Hint> : null],
              ["Testing", lane.testing || d.testing ? "Checks or journeys are running now" : null],
              ["Escalations", num(d.escalations) ? <Hint tip="How many times this lane raised a question to you after its own retries ran out">{String(d.escalations)}</Hint> : null],
              ["Last report", lane.lastEventAt ? <Time at={lane.lastEventAt}>{ago(lane.lastEventAt)}</Time> : "No report yet"],
              ["Started", lane.startedAt ? when(lane.startedAt) : null],
              ["Spent", laneSpend(spend, id) ? <Hint tip="What this lane has cost so far, from CodeBurn">{laneSpend(spend, id)}</Hint> : "Nothing recorded yet"],
              ["Session", session],
              ["Repository", str(lane.repo) ? (repoEntry ? nameOf(repoEntry) : str(lane.repo).split(/[\\/]/).filter(Boolean).pop() || str(lane.repo)) : null],
              ["Worktree", str(lane.worktree) ? <span className="break-all font-mono text-sm">{str(lane.worktree)}</span> : null],
              ["Tab", str(lane.tab) || null],
              ["Waits on", deps.length ? <LaneLinks lanes={deps} /> : null],
              ["Blocks", arr(lane.blocks).length ? <LaneLinks lanes={arr(lane.blocks)} /> : null],
              ["Last answer", last ? <Hint tip="Your latest answer to this lane and whether it reached the lane">{`${str(last.answer)}, ${deliveryWord(last)}`}</Hint> : null],
            ]}
          />
        </section>
        {pr || branch ? (
          <section className="space-y-3">
            <h3 className={H3}>Pull request and branch</h3>
            <Facts
              rows={[
                ["Pull request", pr ? (pr.url ? <ExtLink href={pr.url}>{prText}</ExtLink> : prText) : null],
                ["Branch", branch ? <span className="break-all font-mono text-sm">{branch}</span> : null],
              ]}
            />
          </section>
        ) : null}
        {sites.length ? (
          <section className="space-y-3">
            <h3 className={H3}>Review sites</h3>
            <ul className="space-y-3">
              {sites.map((x) => (
                <li key={x.address} className="space-y-1">
                  <ExtLink href={x.owner || x.address} tip={x.owner ? siteKindTip(x) : `${siteKindTip(x)}. This opens the reviewer copy, because the lane has not reported your private link.`}>{`${siteKindWord(x)}: ${x.title}`}</ExtLink>
                  <p className="text-sm text-muted-foreground">{[x.revision, x.state, countWords(x)].filter(Boolean).join(", ")}</p>
                  {x.owner ? (
                    <ExtLink href={x.address} tip="The shared copy for other reviewers, which carries no owner access">Reviewer copy</ExtLink>
                  ) : <p role="status" className="text-sm text-amber-400">Owner link missing. The lane must report its private launch link.</p>}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {rr && str(rr.text) ? (
          <section className="space-y-3">
            <h3 className={H3}>Review request</h3>
            <p className="text-muted-foreground">{str(rr.colleague) ? `Ready to send to ${str(rr.colleague)}.` : "Ready to send to a reviewer."}</p>
            <CopyBlock text={str(rr.text)} label="Copy request" />
          </section>
        ) : null}
        {decisions.length ? (
          <section className="space-y-3">
            <h3 className={H3}>Your answers</h3>
            <ol className="space-y-3">
              {decisions.slice().reverse().map((x: any) => (
                <li key={str(x.id)} className="space-y-1">
                  <p>{str(x.answer) || "No answer yet"}{str(x.note) ? <span className="text-muted-foreground">: {endless(x.note)}</span> : null}</p>
                  <p className="text-sm text-muted-foreground">
                    <Hint tip="Whether your answer reached the lane and was applied">{deliveryWord(x)}</Hint>
                    {str(x.revision) ? `, revision ${str(x.revision)}` : ""}
                    {num(x.attempt) ? `, attempt ${x.attempt}` : ""}
                    {x.createdAt ? <>, answered <Time at={x.createdAt}>{when(x.createdAt)}</Time></> : null}
                    {str(obj(x.delivery)?.reason) ? `. ${endless(obj(x.delivery)?.reason)}` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {phases.length ? (
          <section className="space-y-3">
            <h3 className={H3}>Phase history</h3>
            <ol className="space-y-2">
              {phases.map((p: any, i: number) => (
                <li key={p.seq ?? i} className="flex items-start gap-3">
                  <Time at={p.at} className="w-28 shrink-0 font-mono text-sm text-muted-foreground">{when(p.at)}</Time>
                  <span className="min-w-0 flex-1">{str(p.phase)}{num(p.attempt) ? `, attempt ${p.attempt}` : ""}{str(p.by) ? <span className="text-muted-foreground"> (by {str(p.by)})</span> : null}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        <section className="space-y-3">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Working with</h3>
          {helpers.length ? (
            <ul className="space-y-2">
              {(allHelpers ? helpers : helpers.slice(-8)).slice().reverse().map((h: any, i: number) => (
                <li key={i} className="flex items-start gap-3">
                  <Users className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">{str(h.who) || "Helper"}{str(h.what) ? <span className="text-muted-foreground">: {str(h.what)}</span> : null}</span>
                  <Time at={h.at} className="shrink-0 text-sm text-muted-foreground">{ago(h.at)}</Time>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground">No helpers started yet.</p>}
          {helpers.length > 8 ? (
            <Button variant="ghost" size="sm" onClick={() => setAllHelpers((v) => !v)}>
              {allHelpers ? "Show fewer" : `Show all ${plural(helpers.length, "helper")}`}
            </Button>
          ) : null}
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Recent events</h3>
          {events.length ? (
            <ol className="space-y-2">
              {events.map((e: any) => {
                const key = str(e.seq ?? `${e.at}-${e.kind}`);
                const shown = openEvent === key;
                const details = Object.entries(obj(e.report) || {}).filter(([k, v]) => !["lane", "laneId", "kind"].includes(k) && v != null && str(typeof v === "object" ? JSON.stringify(v) : v));
                return (
                  <li key={key}>
                    <button type="button" aria-expanded={shown} onClick={() => setOpenEvent(shown ? null : key)} className="tap flex w-full items-start gap-3 rounded-md px-2 py-1 text-left hover:bg-accent">
                        <span className="w-28 shrink-0 font-mono text-sm text-muted-foreground">{when(e.at)}</span>
                        <span className="min-w-0 flex-1 break-words">{eventWords(e)}</span>
                        <ChevronDown className={`mt-1 size-4 shrink-0 text-muted-foreground transition-transform ${shown ? "rotate-180" : ""}`} aria-hidden />
                      </button>
                    {shown ? (
                      <dl className="ml-[8.5rem] mt-1 space-y-1 text-sm">
                        {details.length ? details.map(([k, v]) => (
                          <div key={k} className="flex gap-2">
                            <dt className="shrink-0 text-muted-foreground">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt>
                            <dd className="min-w-0 break-words">{typeof v === "object" ? JSON.stringify(v) : str(v)}</dd>
                          </div>
                        )) : <p className="text-muted-foreground">This event reported nothing more.</p>}
                        {e.at ? <p className="text-muted-foreground">at <Time at={e.at}>{when(e.at)}</Time>, {ago(e.at)}</p> : null}
                      </dl>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : <p className="text-muted-foreground">This lane has not reported any events yet.</p>}
        </section>
        <LaneChat id={id} lane={lane} off={off}>
          <OpenInSession lane={id} repo={str(lane.repo)} primary={!item} />
          <Button
            type="button"
            variant="ghost"
            reason={off || (!item ? "Nothing from this lane is in the Inbox, so there is nothing to defer" : undefined)}
            tip={item ? (isDeferred(item) ? "Moves it back into the Inbox now" : "Hides it from the Inbox for an hour. Nothing is sent to the lane.") : undefined}
            onClick={() => item && defer(item, isDeferred(item) ? 0 : 60)}
          >
            <Clock aria-hidden />{item && isDeferred(item) ? "Bring back now" : "Defer"}
          </Button>
        </LaneChat>
      </div>
    </SheetContent>
  );
}

type Said = { at: string | null; who: string; text: string };

// Whatever the session said or did, beside the messages sent from this page, in time order.
// A message sent from here reaches the session through its wait, so it is shown from the page's record.
function laneTurns(said: Said[], sent: ReturnType<typeof chatOf>, waiting: boolean): Turn[] {
  let last = "";
  const fromSession = said.map((e, i) => {
    if (e.at) last = e.at;
    const who: Turn["who"] = e.who === "user" ? "you" : e.who === "agent" ? "them" : "tool";
    const text = e.who === "subagent" ? `Started a helper: ${e.text}` : e.who === "permission" ? `Asked for permission: ${e.text}` : e.text;
    return { sort: last, turn: { key: `s${i}`, at: e.at, who, name: "Session", text } as Turn };
  });
  const fromPage = sent.map((c) => ({
    sort: c.at,
    turn: {
      key: c.id,
      at: c.at,
      who: c.from === "user" ? "you" : "them",
      name: "Foreman",
      text: c.text,
      status: c.from !== "user" ? undefined
        : c.deliveredBy === "lane" ? "Delivered to the session"
        : c.deliveredBy === "foreman" ? "Foreman passed it on"
        : waiting ? "Sent" : "Waiting for the session to pick it up",
    } as Turn,
  }));
  return [...fromSession, ...fromPage].map((x, i) => ({ ...x, i })).sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : a.i - b.i)).map((x) => x.turn);
}

function LaneChat({ id, lane, off, children }: { id: string; lane: any; off?: string; children?: React.ReactNode }) {
  const { s, chat } = useApp();
  const [said, setSaid] = React.useState<Said[]>([]);
  const [cut, setCut] = React.useState(0);
  const [gone, setGone] = React.useState(false);
  const sent = chatOf(s, id);
  const repo = str(lane.repo);
  // Read the session again when the lane reports or a message changes hands, and every few seconds while open.
  const beat = `${str(lane.lastEventAt)}|${sent.length}|${sent.filter((c) => c.deliveredAt).length}`;
  React.useEffect(() => {
    let live = true;
    const read = async () => {
      const r = await getJson(`/api/view?kind=session&id=${encodeURIComponent(id)}&repo=${encodeURIComponent(repo)}`);
      if (!live) return;
      if (r.status === 200 && r.json) { setSaid(arr(r.json.entries) as Said[]); setCut(num(r.json.cut) ?? 0); setGone(false); }
      else if (r.status === 404) setGone(true);
    };
    const first = setTimeout(read, 300);
    const every = setInterval(read, 8000);
    return () => { live = false; clearTimeout(first); clearInterval(every); };
  }, [id, repo, beat]);
  const turns = laneTurns(said, sent, Boolean(lane.waiting));
  return (
    <section className="space-y-3" aria-label="Chat with this session">
      <h3 className={H3}>Chat with this session</h3>
      {cut ? <p className="text-sm text-muted-foreground">Earlier messages are in the session itself.</p> : null}
      <Thread
        turns={turns}
        label="This session's conversation"
        empty={gone ? "This session's history is not on this machine. Messages you send still reach it." : "Nothing said in this session yet."}
      />
      <Composer
        label="Message this session"
        placeholder="Message this session"
        reason={off}
        onSend={(text) => chat({ text, lane: id, repo: repo || undefined })}
      >
        {children}
      </Composer>
      <p className="text-sm text-muted-foreground">Goes straight to the session when it is waiting. Otherwise Foreman passes it on.</p>
    </section>
  );
}