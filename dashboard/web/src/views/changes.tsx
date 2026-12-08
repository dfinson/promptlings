import * as React from "react";
import { ExternalLink, Loader2, CircleCheck, CircleX, CircleMinus, ChevronRight } from "lucide-react";
import { useApp, remember, remembered } from "@/lib/ctx";
import { ago, duration, parse, when } from "@/lib/format";
import { arr, cn, num, obj, plural, str } from "@/lib/utils";
import { CI, STAGES, STAGE_ORDER, VERBS, approvalsOf, authorOf, ciDetail, ciOf, crByNum, crName, crNum, crRef, crWhy, entries, entryOf, laneById, lanesFor, nameOf, openCrs, personName, sortedEntries, srcOf, stageOf, threadsOf, type Entry } from "@/lib/model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SheetContent } from "@/components/ui/sheet";
import { Empty, Facts, Section, Segmented } from "@/components/ui/misc";
import { Tip } from "@/components/ui/tooltip";
import { Hint, RequestButton, Row, StateBadge, Time } from "./common";

type Filter = "all" | "me" | "mine";
const FILTERS: [Filter, string, (c: any) => boolean][] = [
  ["all", "All", () => true],
  ["me", "Waiting on me", (c) => c.waitingOnMe === true],
  ["mine", "Mine", (c) => c.mine === true],
];
const SHOWN = 40;
const CI_ICON: Record<string, React.ElementType> = { failing: CircleX, running: Loader2, passing: CircleCheck, none: CircleMinus };

function rank(c: any) {
  if (c.waitingOnMe === true) return 0;
  if (c.mine === true && !c.draft && (ciOf(c) === "failing" || c.conflicts === true || c.changesRequested === true)) return 1;
  if (c.mine === true && stageOf(c) === "ready") return 2;
  const i = STAGE_ORDER.indexOf(stageOf(c));
  return 3 + (i < 0 ? 9 : i);
}

export function ChangesView() {
  const { s } = useApp();
  const list = sortedEntries(s);
  const many = entries(s).length > 1;
  if (!list.length) return <Empty>No repository is connected to Foreman yet.</Empty>;
  return (
    <div className="space-y-10">
      {list.map((e) => <RepoChanges key={e.key} e={e} heading={many} />)}
    </div>
  );
}

const STAGE_TIPS: Record<string, string> = {
  ready: "Approved, checks passing and no conflicts. It can merge.",
  review: "Waiting for the approvals its merge rule needs",
  changes: "A reviewer asked for changes. The author needs to update it.",
  blocked: "Failing checks or merge conflicts stop it from merging",
  draft: "Marked as a draft, so it is not ready for review yet",
  merged: "Merged into its target branch",
  closed: "Closed without merging",
};

// Inside a button, pass focusable={false} so the button stays the only keyboard stop.
export function StageBadge({ c, focusable = true }: { c: any; focusable?: boolean }) {
  const st = STAGES[stageOf(c)];
  return st ? <Badge tone={st.tone} tip={STAGE_TIPS[stageOf(c)]} focusable={focusable}>{st.word}</Badge> : null;
}

const CHECK_TIPS: Record<string, string> = {
  failing: "Some checks failed. Open the change request to see which.",
  running: "Checks are still running",
  passing: "Every check passed",
  none: "No checks run on this change request",
};

export function ChecksBadge({ c, focusable = true }: { c: any; focusable?: boolean }) {
  const d = ciDetail(c);
  if (!d.ci) return <Hint tip="The dashboard has not read this change request's checks yet" focusable={focusable} className="text-muted-foreground">Not read</Hint>;
  const def = CI[d.ci];
  const Icon = CI_ICON[d.ci];
  const tip = d.title || (d.ci === "running" && d.count ? `${plural(d.count, "check")} still running` : CHECK_TIPS[d.ci]);
  return (
    <Badge tone={def.tone} tip={tip} focusable={focusable}>
      <Icon className={cn("size-4", d.ci === "running" && "animate-spin")} aria-hidden />
      {def.word}{d.count ? ` ${d.count}` : ""}
    </Badge>
  );
}

export function approvalsText(c: any) {
  const a = approvalsOf(c);
  return a ? `${a.have} of ${a.need}` : null;
}

function RepoChanges({ e, heading }: { e: Entry; heading: boolean }) {
  const key = `changes-filter:${e.key}`;
  const [filter, setFilter] = React.useState<Filter>(() => remembered<Filter>(key, "all", ["all", "me", "mine"]));
  const [all, setAll] = React.useState(false);
  const crs = openCrs(e);
  const pick = FILTERS.find((f) => f[0] === filter) || FILTERS[0];
  const rows = crs.filter(pick[2]).sort((a, b) => rank(a) - rank(b) || (parse(b.updatedAt || b.createdAt) ?? 0) - (parse(a.updatedAt || a.createdAt) ?? 0));
  const shown = all ? rows : rows.slice(0, SHOWN);
  const src = srcOf(e, "codeHost");
  const empty = crs.length ? "No change requests match this filter." : src?.state === "ok" ? "No open change requests." : "No change requests read yet. The dashboard reads the code host while this page is open.";
  return (
    <div className="space-y-4">
      {heading ? <h2 className="text-xl font-semibold">{nameOf(e)}</h2> : null}
      <Section
        title="Open change requests"
        count={crs.length}
        action={
          <Segmented
            label="Which change requests to show"
            value={filter}
            onChange={(v) => { setFilter(v); remember(key, v); }}
            tip="Which open change requests to list: all, yours, those waiting on your review, or those with a problem"
            options={FILTERS.map(([value, label, f]) => ({ value, label, count: crs.filter(f).length }))}
          />
        }
      >
        {shown.length ? (
          <div className="overflow-hidden rounded-lg border bg-card">
            <div className="hidden grid-cols-[minmax(0,1fr)_9rem_8rem_7rem_1.25rem] gap-4 border-b px-4 py-2 text-sm font-medium text-muted-foreground lg:grid" aria-hidden>
              <span>Change request</span><span>State</span><span>Checks</span><span>Approvals</span><span />
            </div>
            <ul className="divide-y divide-border">
              {shown.map((c) => <CrRow key={crNum(c)} e={e} c={c} />)}
            </ul>
          </div>
        ) : <Empty>{empty}</Empty>}
        {rows.length > SHOWN ? (
          <Button variant="link" tip={all ? "Lists only the first change requests" : "Lists every change request in this filter"} onClick={() => setAll((v) => !v)} aria-expanded={all}>{all ? "Show fewer" : `Show all ${rows.length}`}</Button>
        ) : null}
      </Section>
    </div>
  );
}

function CrRow({ e, c }: { e: Entry; c: any }) {
  const { open } = useApp();
  const who = authorOf(e, c);
  const t = threadsOf(c);
  const sub = [c.mine === true ? "Yours" : who, t ? plural(t, "open thread") : null, c.createdAt ? `opened ${ago(c.createdAt)}` : null].filter(Boolean).join(", ");
  const ap = approvalsText(c);
  return (
    <li>
      <Tip content="Opens this change request's details, checks and lanes">
      <button
        type="button"
        onClick={() => open({ kind: "cr", repo: e.key, num: crNum(c) })}
        aria-label={`Open ${crName(c)}`}
        className="tap grid w-full grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none lg:grid-cols-[minmax(0,1fr)_9rem_8rem_7rem_1.25rem]"
      >
        <span className="min-w-0">
          <span className="block break-words text-base text-foreground"><Hint tip="Its number on the code host" focusable={false} className="font-mono text-muted-foreground">{crRef(c)}</Hint> {str(c.title)}</span>
          <span className="block break-words text-sm text-muted-foreground">{sub}{c.waitingOnMe === true ? ", waiting on your review" : ""}</span>
        </span>
        <ChevronRight className="row-start-1 size-5 text-muted-foreground lg:col-start-5" aria-hidden />
        <span className="col-span-2 flex flex-wrap items-center gap-2 lg:contents">
          <span className="lg:col-start-2 lg:row-start-1"><StageBadge c={c} focusable={false} /></span>
          <span className="lg:col-start-3 lg:row-start-1"><ChecksBadge c={c} focusable={false} /></span>
          <Hint tip={ap ? "Approvals it has, out of the number its merge rule needs" : "No required approval count was read for this change request"} focusable={false} className="font-mono text-base lg:col-start-4 lg:row-start-1">
            {ap ? <><span className="sr-only">Approvals </span><span className="lg:hidden text-muted-foreground font-sans">Approvals </span>{ap}</> : <span className="text-muted-foreground font-sans">No approval rule</span>}
          </Hint>
        </span>
      </button>
      </Tip>
    </li>
  );
}

export function CrPanel({ repo, num: n }: { repo: string; num: string }) {
  const { s, open, offline } = useApp();
  const e = entryOf(s, repo);
  const c = e ? crByNum(e, n) : null;
  if (!e || !c) {
    return (
      <SheetContent title={`Change request #${n}`}>
        <p className="text-muted-foreground">The dashboard has not read this change request. It may have closed, or the code host has not been read yet.</p>
      </SheetContent>
    );
  }
  const checks = obj(c.checks) || {};
  const failing = arr(checks.failing);
  const t = obj(c.threads);
  const laneIds = [...new Set([...arr(c.lanes).map(str), ...lanesFor(e, "changeRequests", crNum(c))].filter(Boolean))];
  const changers = arr(c.changers).map((l) => personName(e, l)).filter(Boolean);
  const stage = stageOf(c);
  const closed = stage === "merged" || stage === "closed";
  const reviewOff = offline ? null : closed ? "This change request is no longer open, so there is nothing to review." : c.mine === true ? "This change request is yours. Review lanes are for other people's changes." : null;
  return (
    <SheetContent title={crName(c)} description={[c.mine === true ? "Yours" : authorOf(e, c) ? `By ${authorOf(e, c)}` : "", nameOf(e)].filter(Boolean).join(", ")}>
      <div className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {str(c.url) ? (
            <Button asChild variant="default" tip="Opens this change request on the code host in a new tab">
              <a href={str(c.url)} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" aria-hidden />Open on the code host</a>
            </Button>
          ) : null}
          {!closed ? <RequestButton verb="review" label={VERBS.review.label} body={{ request: "review", repo, targets: [crNum(c)] }} items={[crName(c)]} reason={reviewOff} /> : null}
        </div>
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Details</h3>
          <Facts
            rows={[
              ["State", <StageBadge c={c} />],
              ["Checks", <ChecksBadge c={c} />],
              ["Approvals", approvalsText(c) ? <Hint tip="Approvals it has, out of the number its merge rule needs">{approvalsText(c)}</Hint> : null],
              ["Threads", t ? <Hint tip="Review conversations not yet resolved, and those on code that has changed since">{`${num(t.unresolved) ?? 0} open, ${num(t.outdated) ?? 0} outdated`}</Hint> : null],
              ["Changes asked by", c.changesRequested === true ? changers.join(", ") || "a reviewer" : null],
              ["Conflicts", c.conflicts === true ? "Yes, the branch needs updating" : null],
              ["Merge when ready", c.autoMerge === true ? <Hint tip="The code host merges it on its own once checks and approvals pass">On</Hint> : null],
              ["Draft", c.draft === true ? "Yes" : null],
              ["Opened", c.createdAt ? `${when(c.createdAt)}, ${ago(c.createdAt)}` : null],
              ["Updated", c.updatedAt ? <Time at={c.updatedAt}>{ago(c.updatedAt)}</Time> : null],
            ]}
          />
          {crWhy(e, c).length ? <p className="text-muted-foreground">{crWhy(e, c).join(", ")}</p> : null}
        </section>
        {failing.length ? (
          <section className="space-y-3">
            <h3 className="text-lg font-semibold">Failing checks</h3>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border">
              {failing.map((f: any, i: number) => {
                const name = typeof f === "string" ? f : str(f.name);
                const url = typeof f === "string" ? "" : str(f.url);
                const took = typeof f === "object" && num(f.duration) !== null ? duration(num(f.duration)! * 1000) : "";
                return (
                  <li key={i} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <CircleX className="size-5 text-red-300" aria-hidden />
                    <span className="min-w-0 flex-1 break-words">{name}{took ? <span className="text-muted-foreground">, {took}</span> : null}</span>
                    {url ? <Tip content="Opens this check's log on the code host in a new tab"><a className="tap inline-flex items-center gap-1 text-primary hover:underline" href={url} target="_blank" rel="noopener noreferrer">Open the log<ExternalLink className="size-4" aria-hidden /></a></Tip> : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        <section className="space-y-3">
          <h3 className="text-lg font-semibold">Lanes</h3>
          {laneIds.length ? (
            <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
              {laneIds.map((id) => {
                const lane = laneById(s, id);
                return (
                  <Row
                    key={id}
                    title={str(lane?.title) || id}
                    meta={[lane ? <StateBadge key="b" lane={lane} focusable={false} /> : "Not in the lane store", str(lane?.phase)]}
                    onClick={lane ? () => open({ kind: "lane", id }) : undefined}
                    label={`Open lane ${str(lane?.title) || id}`}
                    tip="Opens this lane's panel"
                  />
                );
              })}
            </ul>
          ) : <p className="text-muted-foreground">No Foreman lane works on this change request.</p>}
        </section>
      </div>
    </SheetContent>
  );
}
