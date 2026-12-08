import * as React from "react";
import { AlertTriangle, ChevronRight, Clock, ExternalLink, Hand, MessageSquare, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { ago, when } from "@/lib/format";
import { arr, endless, num, obj, plural, str } from "@/lib/utils";
import { INBOX_GROUPS, allFileNeeds, crByNum, deliveryWord, entryOf, fileNeeds, hostName, inboxItems, isDeferred, kindOf, laneById, nameOf, needGroup, permissionText, phaseText, repliesFor, retryBind, type State } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { Empty, Section, Textarea } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Tip } from "@/components/ui/tooltip";
import { Hint, LaneLinks, OpenInSession, Row, Time } from "./common";

const GROUP_ICON: Record<string, React.ElementType> = { authorization: ShieldCheck, judgment: Hand, outside: AlertTriangle, stalled: Clock };

// The answer already recorded for exactly this request; a second answer would only repeat it.
function answeredOf(lane: any, item: any, bind: any) {
  if (!bind) return null;
  const ds = arr(lane?.decisions).length ? arr(lane.decisions) : arr(item.decisions);
  return ds.filter((d: any) => str(d.kind) === str(bind.kind) && str(d.revision) === str(bind.revision) && num(d.attempt) === num(bind.attempt)
    && (bind.escalation == null || (num(d.escalation) ?? 0) === bind.escalation)).slice(-1)[0] || null;
}

export function questionText(item: any, s?: State | null) {
  const r = obj(item.request) || {};
  const rec = obj(item.recovery);
  if (item.notReporting) return `Not reporting: ${str(item.cause) || "no connection and no turn within 2 minutes of starting"}`;
  if (item.stoppedWithoutReason) return "Stopped without saying why";
  if (item.category === "stalled") return `Stalled: ${str(item.cause) || "no report recently"}`;
  if (!str(r.question) && item.category === "authorization") {
    const p = permissionText(lanePermission(s, item));
    return p ? `Asking permission to ${p}` : "Asking for permission in its session";
  }
  return str(r.question) || (rec ? `${endless(rec.what) || "A recovery the lane could not finish"}.` : str(item.word));
}

// The permission prompt the lane's session is holding, from the lane record the Inbox item belongs to.
function lanePermission(s: State | null | undefined, item: any) {
  const lane = s ? laneById(s, str(item.lane)) : null;
  return obj(lane?.attention)?.permission || obj(lane?.data)?.permission || null;
}

// Where an Inbox item comes from: lane, repository, phase and host.
function itemMeta(s: State | null, i: any) {
  const lane = laneById(s, i.lane);
  const e = entryOf(s, str(i.repo || lane?.repo));
  return [
    str(i.title) || str(lane?.title) || i.lane,
    e ? nameOf(e) : str(i.repo),
    lane ? phaseText(lane) : "",
    hostName(i.harness || lane?.harness),
  ];
}

// What an Inbox item says: the question, why, the recommendation and its reasoning, the other options, links and what an answer binds to.
export function ItemBody({ item }: { item: any }) {
  const { s } = useApp();
  const perm = item.category === "authorization" ? obj(lanePermission(s, item)) : null;
  const r = obj(item.request) || {};
  const b = obj(r.binds);
  const rec = obj(item.recovery);
  const alts = arr(r.alternatives).filter((a: any) => str(obj(a)?.option));
  const links = arr(r.links).map((x: any) => (typeof x === "string" ? { url: x, label: x } : { url: str(x?.url), label: str(x?.label) || str(x?.title) || str(x?.url) })).filter((x) => /^https?:/i.test(x.url));
  const tries = rec ? [...arr(rec.history), rec].filter((x: any) => num(obj(x)?.attempts)) : [];
  const last = arr(item.decisions).slice(-1)[0];
  return (
    <div className="space-y-3 text-base">
      <p className="text-lg font-medium leading-snug">{questionText(item, s)}</p>
      {perm ? (
        <p className="text-muted-foreground">
          The session is holding a permission prompt{str(perm.kind) ? ` (${str(perm.kind).replace(/[-_]/g, " ")})` : ""}
          {perm.at || perm.since ? <>, waiting since <Time at={perm.at || perm.since}>{ago(perm.at || perm.since)}</Time></> : ""}. Answer it in the lane's tab: {hostName(item.harness)}{str(item.where) && str(item.where) !== str(item.lane) ? `, ${str(item.where)}` : ""}.
        </p>
      ) : null}
      {item.notReporting ? <p className="text-muted-foreground">Where: {hostName(item.harness)}{item.where && str(item.where) !== str(item.sessionId) && str(item.where) !== str(item.lane) ? `, ${str(item.where)}` : ""}</p> : null}
      {item.stoppedWithoutReason && item.lastMessage ? <p className="text-muted-foreground">Last message: {str(item.lastMessage).slice(0, 400)}</p> : null}
      {str(r.why) ? <p className="text-muted-foreground">{str(r.why)}</p> : null}
      {rec ? <p className="text-muted-foreground">Retried {plural(num(rec.attempts) ?? 0, "time")}{item.escalated ? ", and every try failed, so the lane stopped to ask you." : "."}</p> : null}
      {rec && endless(rec.fix) && !str(r.recommendation) ? (
        <div><p className="text-sm font-medium text-muted-foreground">Recommended</p><p>{endless(rec.fix)}, then retry.</p></div>
      ) : null}
      {tries.length > 1 || (rec && item.escalated) ? (
        <ol className="list-decimal space-y-1 pl-5 text-muted-foreground" aria-label="Recovery attempts">
          {tries.map((x: any, i: number) => (
            <li key={i}>Attempt {num(x.attempts)}: {endless(x.what) || "no description"}{endless(x.fix) ? `. Needs: ${endless(x.fix)}` : ""}{x.at ? <>, <Time at={x.at}>{when(x.at)}</Time></> : ""}.</li>
          ))}
        </ol>
      ) : null}
      {str(r.recommendation) ? (
        <div>
          <p className="text-sm font-medium text-muted-foreground">Recommended</p>
          <p>{endless(r.recommendation)}.{str(r.reasoning) ? <span className="text-muted-foreground"> {str(r.reasoning)}</span> : null}</p>
        </div>
      ) : null}
      {alts.length ? (
        <div>
          <p className="text-sm font-medium text-muted-foreground">Other options</p>
          <ul className="space-y-1">
            {alts.map((a: any, i: number) => <li key={i}>{str(a.option)}{str(a.consequence) ? <span className="text-muted-foreground">: {str(a.consequence)}</span> : null}</li>)}
          </ul>
        </div>
      ) : null}
      {links.length ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {links.map((x, i) => <Tip key={i} content="Opens this link in a new tab"><a href={x.url} target="_blank" rel="noreferrer" className="tap inline-flex items-center gap-1 text-primary hover:underline">{x.label}<ExternalLink className="size-4" aria-hidden /></a></Tip>)}
        </div>
      ) : null}
      {arr(item.dependsOn).length ? <p className="text-muted-foreground">Depends on <LaneLinks lanes={arr(item.dependsOn)} /></p> : null}
      {item.category === "stalled" ? <p className="text-muted-foreground">The lane has not reported in a while. Open its session to see whether it is still working, or defer this if you know it is.</p> : null}
      {b ? (
        <p className="text-sm text-muted-foreground">
          This answer applies to {str(b.kind).replace(/-/g, " ")}{str(b.revision) && str(b.revision) !== "none" ? `, revision ${str(b.revision)}` : ""}, <Hint tip="The lane's try number when it asked. An answer for an older try is not applied.">lane attempt {str(b.attempt)}</Hint>.
        </p>
      ) : rec ? <p className="text-sm text-muted-foreground">This answer applies to retry attempt {num(rec.attempts) ?? 0}.</p> : null}
      {last ? <p className="text-sm">Your last answer: {str(last.answer)}, {deliveryWord(last)}{last.delivery?.reason ? ` (${str(last.delivery.reason)})` : ""}</p> : null}
      {isDeferred(item) ? <p className="text-sm text-muted-foreground">Deferred until <Time at={item.deferredUntil}>{when(item.deferredUntil)}</Time></p> : null}
    </div>
  );
}

// The answers an Inbox item allows. The lane panel offers the same set.
export function DecisionActions({ item }: { item: any }) {
  const { s, decide, defer, offline } = useApp();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<{ label: string; answer: string | null; text: string } | null>(null);
  const [changed, setChanged] = React.useState(false);
  const [other, setOther] = React.useState("");
  const lane = laneById(s, item.lane) || {};
  const r = obj(item.request) || {};
  const b = obj(r.binds);
  const rec = obj(item.recovery);
  const answered = answeredOf(lane, item, b || (rec ? retryBind(lane, rec) : null));
  const repo = str(item.repo) || str(lane.repo);
  const off = offline ? "The dashboard is reconnecting. Try again in a moment." : busy ? "Sending your answer" : undefined;

  const run = async (key: string, f: () => Promise<boolean | "changed">) => {
    setBusy(key);
    setChanged(false);
    const out = await f();
    setBusy(null);
    if (out === "changed") setChanged(true);
    if (out === true) setDraft(null);
  };
  const say = (key: string, label: string, kind: string, answer: string, note: string | null, tip: string, primary = false, escalation?: number) => (
    <Button key={key} variant={primary ? "default" : "outline"} reason={off} tip={tip} onClick={() => run(key, () => decide(item, kind, b?.revision ?? retryBind(lane, rec).revision, b?.attempt ?? retryBind(lane, rec).attempt, answer, note, escalation))}>
      {busy === key ? "Sending" : label}
    </Button>
  );

  const out: React.ReactNode[] = [];
  if (item.notReporting || (item.stoppedWithoutReason && !b)) {
    out.push(<OpenInSession key="open" lane={item.lane} repo={repo} primary />);
  } else if (answered) {
    out.push(
      <p key="done" role="status" className="w-full text-base">
        {/uncertain/i.test(deliveryWord(answered))
          ? `Answered already (${str(answered.answer)}). It is uncertain whether the lane got it, so nothing more is sent from here. Open its session to check.`
          : `Answered already: ${str(answered.answer)}, ${deliveryWord(answered)}. Nothing more to send.`}
      </p>,
      <OpenInSession key="open" lane={item.lane} repo={repo} primary />,
    );
  } else if (rec && !b) {
    const bind = retryBind(lane, rec);
    const sessionFirst = item.escalated && rec.needs !== "outside";
    const retry = (
      <Button key="retry" variant={sessionFirst ? "outline" : "default"} reason={off} tip="Tells the lane the problem is fixed so it tries again" onClick={() => run("retry", () => decide(item, "retry", bind.revision, bind.attempt, "retry", null, bind.escalation))}>
        {busy === "retry" ? "Sending" : "I fixed it, retry"}
      </Button>
    );
    out.push(...(sessionFirst ? [<OpenInSession key="open" lane={item.lane} repo={repo} primary />, retry] : [retry, <OpenInSession key="open" lane={item.lane} repo={repo} />]));
  } else if (b && item.category === "authorization") {
    out.push(say("approve", str(b.revision) && str(b.revision) !== "none" ? `Approve revision ${str(b.revision)}` : "Approve", str(b.kind), "approve", null, "Approves exactly this revision and lets the lane continue", true));
    out.push(<Button key="revise" variant="outline" reason={off} tip="Opens a box to say what should change before you approve" onClick={() => setDraft({ label: "Request revision", answer: "revise", text: "" })}>Request revision</Button>);
    out.push(say("reject", "Reject", str(b.kind), "reject", null, "Rejects this revision. The lane stops this path."));
    out.push(<OpenInSession key="open" lane={item.lane} repo={repo} />);
  } else if (b) {
    if (str(r.recommendation)) out.push(say("rec", "Use recommended", str(b.kind), str(r.recommendation), null, "Answers with the recommendation shown above", true));
    const alts = arr(r.alternatives).map((a: any) => str(obj(a)?.option)).filter(Boolean);
    if (alts.length) {
      const pick = other && alts.includes(other) ? other : alts[0];
      out.push(
        <span key="other" className="inline-flex flex-wrap gap-2">
          <Tip content="Picks one of the other options listed above">
            <select aria-label="Another answer" className="tap h-10 max-w-full rounded-md border border-input bg-background px-3 text-base" value={pick} onChange={(e) => setOther(e.target.value)}>
              {alts.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </Tip>
          <Button variant="outline" reason={off} tip="Answers with the option picked beside it" onClick={() => run("other", () => decide(item, str(b.kind), b.revision, b.attempt, pick, null))}>{busy === "other" ? "Sending" : "Use this answer"}</Button>
        </span>,
      );
    }
    out.push(<Button key="words" variant="outline" reason={off} tip="Opens a box to write your own answer" onClick={() => setDraft({ label: "Answer in my words", answer: null, text: "" })}><MessageSquare aria-hidden />Answer in my words</Button>);
    out.push(<OpenInSession key="open" lane={item.lane} repo={repo} />);
  } else out.push(<OpenInSession key="open" lane={item.lane} repo={repo} primary />);

  if (!item.notReporting) {
    out.push(
      <Button key="defer" variant="ghost" reason={off} tip={isDeferred(item) ? "Moves it back into the Inbox now" : "Hides it from the Inbox for an hour. Nothing is sent to the lane."} onClick={() => run("defer", () => defer(item, isDeferred(item) ? 0 : 60))}>
        <Clock aria-hidden />{isDeferred(item) ? "Bring back now" : "Defer 1 hour"}
      </Button>,
    );
  }

  return (
    <div className="space-y-3">
      {changed ? (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-base text-amber-100">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />This question changed before your answer arrived. Nothing was sent.
        </p>
      ) : null}
      {draft ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = draft.text.trim();
            if (!text || !b) return;
            run("draft", () => decide(item, str(b.kind), b.revision, b.attempt, draft.answer || text, draft.answer ? text : null));
          }}
        >
          <label className="block text-sm font-medium text-muted-foreground" htmlFor={`draft-${item.lane}`}>{draft.label}</label>
          <Textarea id={`draft-${item.lane}`} maxLength={1000} autoFocus value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
          <div className="flex gap-2">
            <Button type="submit" tip="Sends what you wrote to the lane" reason={off || (!draft.text.trim() ? "Write your answer first" : undefined)}>{busy === "draft" ? "Sending" : "Send"}</Button>
            <Button type="button" variant="ghost" tip="Closes this box without sending anything" onClick={() => setDraft(null)}>Cancel</Button>
          </div>
        </form>
      ) : null}
      <div className="flex flex-wrap items-start gap-2">{out}</div>
    </div>
  );
}

function allNeeds(s: State | null) {
  const items = inboxItems(s);
  const own = fileNeeds(s);
  return INBOX_GROUPS.map(([k, title]) => ({
    key: k,
    title,
    rows: items.filter((i) => i.category === k).sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0)),
    own: own.filter((x) => needGroup(x.item) === k),
  }));
}

export function InboxView() {
  const { s, open } = useApp();
  const groups = allNeeds(s);
  const deferred = inboxItems(s, true);
  const deferredOwn = fileNeeds(s, true);
  const none = groups.every((g) => !g.rows.length && !g.own.length);
  return (
    <div className="space-y-8">
      {none ? <Empty>Nothing needs you. Lanes keep moving on their own and reach you here only for a judgment call, an authorization or something outside their session.</Empty> : null}
      {groups.map((g) => {
        const Icon = GROUP_ICON[g.key] || Hand;
        const n = g.rows.length + g.own.length;
        return (
          <Section key={g.key} title={g.title} count={n}>
            {n ? (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
                {g.rows.map((i) => (
                  <Row key={i.lane} icon={Icon} tone={g.key} onClick={() => open({ kind: "need", lane: i.lane })} title={questionText(i, s)} meta={[...itemMeta(s, i), <Time key="at" at={i.at} focusable={false}>{ago(i.at)}</Time>]} />
                ))}
                {g.own.map((x) => {
                  const replies = repliesFor(s, { lane: str(x.item.lane), title: str(x.item.title) });
                  return (
                    <Row key={x.key} icon={Icon} tone={g.key} onClick={() => open({ kind: "file", key: x.key })} title={str(x.item.title)} meta={[kindOf(x.item)[0], x.item.since || x.item.at ? <Time key="at" at={x.item.since || x.item.at} focusable={false}>{ago(x.item.since || x.item.at)}</Time> : "", replies.length ? "Reply waiting for Foreman" : ""]} />
                  );
                })}
              </ul>
            ) : <Empty>Nothing here.</Empty>}
          </Section>
        );
      })}
      {deferred.length || deferredOwn.length ? (
        <Section title="Deferred" count={deferred.length + deferredOwn.length}>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
            {deferred.map((i) => <Row key={i.lane} icon={Clock} tone="muted" onClick={() => open({ kind: "need", lane: i.lane })} title={questionText(i, s)} meta={[...itemMeta(s, i), <Time key="until" at={i.deferredUntil} focusable={false}>{`until ${when(i.deferredUntil)}`}</Time>]} />)}
            {deferredOwn.map((x) => <Row key={x.key} icon={Clock} tone="muted" onClick={() => open({ kind: "file", key: x.key })} title={str(x.item.title)} meta={[kindOf(x.item)[0], <Time key="until" at={x.item.deferredUntil} focusable={false}>{`until ${when(x.item.deferredUntil)}`}</Time>]} />)}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}


export function NeedPanel({ lane: id }: { lane: string }) {
  const { s, open } = useApp();
  const item = arr(s?.inbox).find((i) => i.lane === id);
  const lane = laneById(s, id);
  if (!item) {
    return (
      <SheetContent title={str(lane?.title) || id}>
        <div className="space-y-4">
          <p className="text-base">This item left the Inbox. The lane no longer waits on you for it.</p>
          {lane ? <Button variant="outline" tip="Opens the lane panel with its status, history and actions" onClick={() => open({ kind: "lane", id })}>Open lane</Button> : null}
        </div>
      </SheetContent>
    );
  }
  return (
    <SheetContent title={str(item.title) || str(lane?.title) || id} description={[lane ? phaseText(lane) : str(item.phase), str(item.word), ago(item.at)].filter(Boolean).join(", ")}>
      <div className="space-y-6">
        <ItemBody item={item} />
        <DecisionActions item={item} />
        {lane ? (
          <Button variant="link" className="px-0" tip="Opens the lane panel with its status, history and actions" onClick={() => open({ kind: "lane", id })}>
            Open the lane panel<ChevronRight aria-hidden />
          </Button>
        ) : null}
      </div>
    </SheetContent>
  );
}

const ACTION_FOR: Record<string, [string, string, string]> = {
  decision: ["launch-lane", "Launch this lane", "Asks Foreman to start this prepared lane"],
  "re-review": ["review-new-head", "Review the new head", "Asks Foreman to review the change request's newest commits"],
  "lane-failed": ["recover-lane", "Recover this lane", "Asks Foreman to diagnose the failed lane and try again"],
};

export function FileNeedPanel({ needKey }: { needKey: string }) {
  const { s, send, defer, open, offline } = useApp();
  const x = allFileNeeds(s).find((n) => n.key === needKey);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  if (!x) {
    return (
      <SheetContent title="Item resolved">
        <p className="text-base">This item is no longer in Foreman's record.</p>
      </SheetContent>
    );
  }
  const { item, repo } = x;
  const e = entryOf(s, repo);
  const laneRow = arr(e?.file?.lanes).find((l: any) => l && l.id === item.lane);
  const stored = item.lane ? laneById(s, item.lane) : null;
  const crNumber = str(item.cr) || str(item.pr) || (str(item.title).match(/#(\d{1,7})\b/)?.[1] ?? "");
  const cr = e && crNumber ? crByNum(e, crNumber) : null;
  const crUrl = str(cr?.url) || str(item.url);
  const act = laneRow && !laneRow.lead ? ACTION_FOR[str(item.kind)] : null;
  const showAct = act && !(str(item.kind) === "decision" && laneRow.state !== "prepared");
  const replies = repliesFor(s, { lane: str(item.lane), title: str(item.title) });
  const off = offline ? "The dashboard is reconnecting. Try again in a moment." : busy ? "Sending" : undefined;
  return (
    <SheetContent title={str(item.title)} description={[kindOf(item)[0], item.since || item.at ? `since ${when(item.since || item.at)}` : "", str(item.source) ? `from ${str(item.source)}` : ""].filter(Boolean).join(", ")}>
      <div className="space-y-6 text-base">
        <div className="flex flex-wrap gap-2">
          <Badge tone={needGroup(item) === "outside" ? "red" : "amber"} tip={needGroup(item) === "outside" ? "Needs something done outside the lane's session, such as a sign-in or a setting" : "Needs your judgment before Foreman can go on"}>{needGroup(item) === "outside" ? <AlertTriangle aria-hidden /> : <Hand aria-hidden />}{kindOf(item)[0]}</Badge>
        </div>
        {str(item.detail) ? <p className="text-muted-foreground">{str(item.detail)}</p> : null}
        {item.lane ? <p className="text-muted-foreground">Lane: {str(laneRow?.title) || str(stored?.title) || str(item.lane)}</p> : null}
        {replies.length ? <p role="status" className="text-sm text-muted-foreground">Your reply is waiting for Foreman to read it.</p> : null}
        <form
          className="space-y-2"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (!text.trim()) return;
            setBusy(true);
            // Name the lane only when Foreman knows it; the quoted title still ties the reply to this item.
            const ok = await send({ request: "ask", repo, ...(laneRow || stored ? { lane: str(item.lane) } : {}), text: `About "${str(item.title)}": ${text.trim()}`.slice(0, 1000) });
            setBusy(false);
            if (ok) setText("");
          }}
        >
          <label htmlFor="reply-foreman" className="block text-sm font-medium text-muted-foreground">Reply to Foreman</label>
          <Textarea id="reply-foreman" maxLength={900} value={text} onChange={(ev) => setText(ev.target.value)} placeholder="What Foreman should do about this" />
          <Button type="submit" tip="Sends your reply to Foreman about this item" reason={off || (!text.trim() ? "Write your reply first" : undefined)}><MessageSquare aria-hidden />Reply to Foreman</Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {showAct ? <Button reason={off} tip={act![2]} onClick={() => send({ request: act![0], repo, lane: laneRow.id })}>{act![1]}</Button> : null}
          {stored ? <Button variant="outline" tip="Opens the lane panel with its status, history and actions" onClick={() => open({ kind: "lane", id: stored.id })}>Open lane</Button> : null}
          {crUrl && /^https?:/i.test(crUrl) ? (
            <Button variant="outline" asChild tip="Opens the change request on its code host in a new tab">
              <a href={crUrl} target="_blank" rel="noreferrer"><ExternalLink aria-hidden />Open on the code host</a>
            </Button>
          ) : null}
          <Button variant="ghost" reason={off} tip={isDeferred(item) ? "Moves it back into the Inbox now" : "Hides it from the Inbox and the bell for an hour. Nothing is sent to Foreman."} onClick={() => defer(item, isDeferred(item) ? 0 : 60)}>
            <Clock aria-hidden />{isDeferred(item) ? "Bring back now" : "Defer 1 hour"}
          </Button>
        </div>
      </div>
    </SheetContent>
  );
}
