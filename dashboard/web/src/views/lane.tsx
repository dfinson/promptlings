import * as React from "react";
import { Clock, MessageSquare, Users } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { ago, when } from "@/lib/format";
import { arr, endless, num, obj, plural, str } from "@/lib/utils";
import { foundByScan, hostName, inboxFor, isDeferred, laneById, laneDoing } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { Facts, Textarea } from "@/components/ui/misc";
import { Hint, OpenInSession, StateBadge, Time, laneSpend } from "./common";
import { ScanBadge } from "./board";
import { DecisionActions, ItemBody } from "./inbox";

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
  if (kind === "doing" || str(r.doing)) return endless(r.doing) || "Reported progress";
  if (kind === "blocked") return `Reported a blocker${endless(r.reason || r.what) ? `: ${endless(r.reason || r.what)}` : ""}`;
  return `${kind ? kind[0].toUpperCase() + kind.slice(1).replace(/-/g, " ") : "Event"}${endless(r.what || r.note) ? `: ${endless(r.what || r.note)}` : ""}`;
}

export function LanePanel({ id }: { id: string }) {
  const { s, spend, send, defer, offline } = useApp();
  const lane = laneById(s, id);
  const [ask, setAsk] = React.useState("");
  const [asking, setAsking] = React.useState(false);
  if (!lane) {
    return (
      <SheetContent title="Lane not found">
        <p className="text-base">This lane is no longer in Foreman's record.</p>
      </SheetContent>
    );
  }
  const item = inboxFor(s, id);
  const a = obj(lane.attention) || {};
  const helpers = arr(lane.activity);
  const events = arr(lane.recentEvents).slice(-10).reverse();
  const deps = arr(lane.dependsOn);
  const off = offline ? "The dashboard is reconnecting. Try again in a moment." : undefined;
  const stopped = lane.endedAt || lane.stopReason;
  const session = `${hostName(lane.harness)} session${stopped ? `, stopped${lane.endedAt ? ` at ${when(lane.endedAt)}` : ""}${lane.stopReason ? ` (${str(lane.stopReason)})` : ""}` : lane.connected ? ", running" : ""}`;
  const last = arr(lane.decisions).slice(-1)[0];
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
              ["Phase", num(lane.attempt) ? <Hint tip="The lane's try number. Above 1 means Foreman restarted it after an earlier try.">{`${str(lane.phase) || "Starting"}, attempt ${lane.attempt}`}</Hint> : str(lane.phase) || "Starting"],
              ["State", `${str(a.word) || "Unknown"}${a.cause && !item ? `: ${endless(a.cause)}` : ""}`],
              ["Last report", lane.lastEventAt ? <Time at={lane.lastEventAt}>{ago(lane.lastEventAt)}</Time> : "No report yet"],
              ["Started", lane.startedAt ? when(lane.startedAt) : null],
              ["Spent", laneSpend(spend, id) ? <Hint tip="What this lane has cost so far, from CodeBurn">{laneSpend(spend, id)}</Hint> : "Nothing recorded yet"],
              ["Session", session],
              ["Waits on", deps.length ? deps.map((d: any) => `${str(d.title) || d.id}${d.merged ? " (merged)" : ""}`).join(", ") : null],
              ["Blocks", arr(lane.blocks).length ? arr(lane.blocks).map((b: any) => str(b.title) || b.id).join(", ") : null],
              ["Last answer", last ? <Hint tip="Your latest answer to this lane and whether it reached the lane">{`${str(last.answer)}, ${str(obj(last.delivery)?.word) || str(last.state)}`}</Hint> : null],
            ]}
          />
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Working with</h3>
          {helpers.length ? (
            <ul className="space-y-2">
              {helpers.slice(-8).reverse().map((h: any, i: number) => (
                <li key={i} className="flex items-start gap-3">
                  <Users className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">{str(h.who) || "Helper"}{str(h.what) ? <span className="text-muted-foreground">: {str(h.what)}</span> : null}</span>
                  <Time at={h.at} className="shrink-0 text-sm text-muted-foreground">{ago(h.at)}</Time>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground">No helpers started yet.</p>}
          {helpers.length > 8 ? <p className="text-sm text-muted-foreground">and {plural(helpers.length - 8, "earlier helper")}</p> : null}
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Recent events</h3>
          {events.length ? (
            <ol className="space-y-2">
              {events.map((e: any) => (
                <li key={e.seq ?? `${e.at}-${e.kind}`} className="flex items-start gap-3">
                  <Time at={e.at} className="w-16 shrink-0 font-mono text-sm text-muted-foreground">{when(e.at).split(" ").slice(-1)[0]}</Time>
                  <span className="min-w-0 flex-1 break-words">{eventWords(e)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="text-muted-foreground">This lane has not reported any events yet.</p>}
        </section>
        <form
          className="space-y-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!ask.trim()) return;
            setAsking(true);
            const ok = await send({ request: "ask", repo: str(lane.repo), lane: id, text: ask.trim() });
            setAsking(false);
            if (ok) setAsk("");
          }}
        >
          <label htmlFor={`ask-${id}`} className="block text-sm font-medium text-muted-foreground">Ask Foreman about this lane</label>
          <Textarea id={`ask-${id}`} maxLength={1000} value={ask} onChange={(ev) => setAsk(ev.target.value)} placeholder="For example: why is this lane stalled?" />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <OpenInSession lane={id} repo={str(lane.repo)} primary={!item} />
            <Button type="submit" variant="outline" tip="Sends your question to Foreman. The answer appears in this lane's history." reason={off || (asking ? "Sending" : !ask.trim() ? "Write your question first" : undefined)}>
              <MessageSquare aria-hidden />Ask Foreman
            </Button>
            <Button
              type="button"
              variant="ghost"
              reason={off || (!item ? "Nothing from this lane is in the Inbox, so there is nothing to defer" : undefined)}
              tip={item ? (isDeferred(item) ? "Moves it back into the Inbox now" : "Hides it from the Inbox for an hour. Nothing is sent to the lane.") : undefined}
              onClick={() => item && defer(item, isDeferred(item) ? 0 : 60)}
            >
              <Clock aria-hidden />{item && isDeferred(item) ? "Bring back now" : "Defer"}
            </Button>
          </div>
        </form>
      </div>
    </SheetContent>
  );
}
