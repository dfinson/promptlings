import * as React from "react";
import { HelpCircle, Users, Coins } from "lucide-react";
import { useApp, remembered, remember } from "@/lib/ctx";
import { ago, parse } from "@/lib/format";
import { arr, cn, num, obj, plural, str } from "@/lib/utils";
import { PHASES, PHASE_EMPTY, columnOf, entryOf, foundByScan, hostName, laneBranch, laneDoing, lanePr, needsYou, nameOf, phaseText, recoveryLimit, startOrder, viewOf, type State } from "@/lib/model";
import { Segmented, Empty } from "@/components/ui/misc";
import { Tip } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { ExtLink, Hint, LaneLinks, StateBadge, Time, laneSpend } from "./common";

const STATES = [
  { value: "all", label: "All", test: (_: any) => true },
  { value: "needs", label: "Needs me", test: needsYou },
  { value: "stalled", label: "Stalled", test: (l: any) => !!obj(l.attention)?.stalled },
  { value: "recovering", label: "Recovering", test: (l: any) => obj(l.attention)?.category === "recovering" },
  { value: "moving", label: "Moving", test: (l: any) => obj(l.attention)?.category === "moving" },
  { value: "queued", label: "Queued", test: (l: any) => obj(l.attention)?.category === "dependency" },
] as const;
type StateKey = (typeof STATES)[number]["value"];
const GROUP_BY = [
  { value: "none", label: "No grouping" },
  { value: "repo", label: "Repository" },
  { value: "project", label: "Tracker project" },
  { value: "parent", label: "Parent work item" },
] as const;
type GroupKey = (typeof GROUP_BY)[number]["value"];
const DONE_SHOWN = 5;

const itemIds = (l: any) => arr(l.workItems).map((x: any) => (obj(x) ? str(x.id) : str(x))).filter(Boolean);

function laneGroup(s: State | null, l: any, by: GroupKey) {
  const e = entryOf(s, str(l.repo));
  if (by === "repo") return l.repo ? (e ? nameOf(e) : str(l.repo)) : "No repository";
  const ids = itemIds(l);
  if (!ids.length) return "No work item";
  const items = arr(viewOf(e).workItems);
  if (by === "parent") {
    for (const id of ids) {
      const w = items.find((x: any) => str(x.id) === id);
      const p = str(w?.parent);
      if (p) return str(w?.parentTitle) ? `${p} ${str(w.parentTitle)}` : p;
    }
    const reported = str(obj(l.data)?.parent).replace(/^#/, "");
    return reported || "No parent work item";
  }
  const t = obj(viewOf(e).config?.tracker) || {};
  return str(t.title) || str(t.project) || "No project";
}

// Phase reports that land before the phase they came from: where a lane went back.
function returnsOf(l: any) {
  const idx = (p: unknown) => Math.max(0, PHASES.indexOf(str(p) as any));
  const ph = arr(l.phases);
  const out: { from: string; to: string; attempt: number | null; by: string }[] = [];
  for (let i = 1; i < ph.length; i++) if (idx(ph[i].phase) < idx(ph[i - 1].phase)) out.push({ from: str(ph[i - 1].phase), to: str(ph[i].phase), attempt: num(ph[i].attempt), by: str(ph[i].by) });
  return out;
}

export function BoardView() {
  const { s } = useApp();
  const [state, setState] = React.useState<StateKey>(() => remembered("foreman-board-state", "all", STATES.map((x) => x.value)));
  const [layout, setLayout] = React.useState<"phases" | "lifecycle">(() => remembered("foreman-layout", "phases", ["phases", "lifecycle"] as const));
  const [by, setBy] = React.useState<GroupKey>(() => remembered("foreman-group-by", "none", GROUP_BY.map((g) => g.value)));
  const [phase, setPhase] = React.useState<string | null>(null);
  const [moreDone, setMoreDone] = React.useState(false);

  const all = arr(s?.lanes).slice().sort(startOrder);
  const test = STATES.find((x) => x.value === state)!.test;
  const lanes = all.filter(test);

  if (!all.length) {
    return (
      <div className="space-y-3 rounded-lg border bg-card p-6">
        <h2 className="text-xl font-semibold">No lanes yet</h2>
        <p className="max-w-prose text-muted-foreground">
          Ask Foreman in its session to start a lane, for example "start a lane for #219". Each lane shows here as it moves through Specify, Review spec, Implement, Spar and PR open.
        </p>
      </div>
    );
  }

  const groups: [string, any[]][] = [];
  if (by === "none") groups.push(["", lanes]);
  else {
    const m = new Map<string, any[]>();
    for (const l of lanes) {
      const g = laneGroup(s, l, by);
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(l);
    }
    groups.push(...[...m.entries()].sort((a, b) => Number(/^No /.test(a[0])) - Number(/^No /.test(b[0])) || a[0].localeCompare(b[0])));
  }

  const waited = lanes.filter(needsYou).sort((a, b) => (parse(a.lastEventAt) ?? Infinity) - (parse(b.lastEventAt) ?? Infinity))[0];
  const picked = phase && (PHASES as readonly string[]).includes(phase) ? phase : waited ? columnOf(waited) : PHASES.find((p) => lanes.some((l) => columnOf(l) === p)) || PHASES[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Board layout"
          value={layout}
          onChange={(v) => { setLayout(v); remember("foreman-layout", v); }}
          tip="By phase shows a column for each phase. By lane history shows each lane's path through the phases, including where it went back."
          options={[{ value: "phases", label: "By phase" }, { value: "lifecycle", label: "By lane history" }]}
        />
        <Segmented
          label="Show lanes"
          className="max-w-full overflow-x-auto"
          value={state}
          onChange={(v) => { setState(v); remember("foreman-board-state", v); }}
          tip="Which lanes to show, by what they are doing now"
          options={STATES.map((x) => ({ value: x.value, label: x.label, count: all.filter(x.test).length }))}
        />
        <label className="flex items-center gap-2 text-base text-muted-foreground">
          Group by
          <Tip content="Splits the board into one section per repository, tracker project or parent work item">
            <select
              className="tap h-10 rounded-md border border-input bg-background px-3 text-base text-foreground"
              value={by}
              onChange={(e) => { const v = e.target.value as GroupKey; setBy(v); remember("foreman-group-by", v); }}
            >
              {GROUP_BY.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select>
          </Tip>
        </label>
      </div>

      {layout === "phases" ? (
        <div className="md:hidden">
          <Segmented
            label="Phase"
            className="flex w-full overflow-x-auto"
            value={picked}
            onChange={setPhase}
            tip="Which phase column to show on a narrow screen"
            options={PHASES.map((p) => ({ value: p, label: p, count: lanes.filter((l) => columnOf(l) === p).length }))}
          />
        </div>
      ) : null}

      {!lanes.length ? <Empty>No lanes match this filter.</Empty> : null}

      {lanes.length
        ? groups.map(([name, ls]) => (
            <section key={name || "all"} className="space-y-3">
              {name ? <h2 className="text-lg font-semibold">{name} <Hint tip="Lanes in this group that match the filter" className="font-normal text-muted-foreground">{plural(ls.length, "lane")}</Hint></h2> : null}
              {layout === "lifecycle" ? (
                <ul className="space-y-3">{ls.map((l) => <HistoryRow key={l.id} lane={l} />)}</ul>
              ) : (
                <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
                  {PHASES.map((p) => {
                    let col = ls.filter((l) => columnOf(l) === p);
                    const total = col.length;
                    const need = col.filter(needsYou).length;
                    if (p === "Done" && total > DONE_SHOWN && !moreDone) col = col.slice().sort((a, b) => (parse(b.lastEventAt) ?? 0) - (parse(a.lastEventAt) ?? 0)).slice(0, DONE_SHOWN);
                    return (
                      <div key={p} role="group" aria-label={`${p}, ${plural(total, "lane")}`} className={cn("min-w-0 flex-col gap-3", picked === p ? "flex" : "hidden md:flex")}>
                        <div className="flex items-baseline justify-between border-b border-border pb-2">
                          <h3 className="text-base font-semibold"><Hint tip={PHASE_EMPTY[p]}>{p}</Hint></h3>
                          <Hint tip={`Lanes in ${p} that match the filter`} className="tabular-nums text-muted-foreground">{total}</Hint>
                        </div>
                        {need ? <p className="text-base text-red-300"><Hint tip="Lanes in this phase waiting for your approval or decision. Answer them in the Inbox.">{need} need{need === 1 ? "s" : ""} you</Hint></p> : null}
                        {!total ? <p className="text-sm text-muted-foreground">{PHASE_EMPTY[p]}</p> : null}
                        {col.map((l) => <LaneCard key={l.id} lane={l} />)}
                        {p === "Done" && total > DONE_SHOWN ? (
                          <Tip content={moreDone ? "Shows only the most recently finished lanes" : "Shows every finished lane"}>
                            <button type="button" className="tap self-start text-base text-primary hover:underline" aria-expanded={moreDone} onClick={() => setMoreDone(!moreDone)}>
                              {moreDone ? `Show the latest ${DONE_SHOWN}` : `and ${total - DONE_SHOWN} more`}
                            </button>
                          </Tip>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))
        : null}
    </div>
  );
}

export function LaneCard({ lane: l }: { lane: any }) {
  const { open, spend, s } = useApp();
  const title = str(l.title) || l.id;
  const helpers = arr(obj(l.data)?.subagents).length;
  const cost = laneSpend(spend, l.id);
  const deps = arr(l.dependsOn).filter((d: any) => !d.merged);
  const a = obj(l.attention) || {};
  const d = obj(l.data) || {};
  const pr = lanePr(l);
  const branch = laneBranch(l);
  const tries = num(obj(l.recovery)?.attempts);
  const limit = recoveryLimit(s);
  const cause = str(a.cause);
  const prText = `${pr?.number ? `PR #${pr.number}` : "Pull request"}${pr?.merged ? ", merged" : ""}`;
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-border bg-card transition-colors hover:border-primary focus-within:border-primary">
      <Tip content="Opens the lane panel with its status, history and actions">
        <button
          type="button"
          onClick={() => open({ kind: "lane", id: l.id })}
          aria-label={`${title}. Open the lane panel`}
          className="flex w-full min-w-0 flex-col gap-2 rounded-lg p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Hint tip={title} focusable={false} className="line-clamp-2 break-words text-base font-semibold leading-snug">{title}</Hint>
          <span className="flex flex-wrap gap-1.5">
            <StateBadge lane={l} focusable={false} />
            {foundByScan(l) ? <ScanBadge /> : null}
          </span>
          {!str(l.phase) ? <Hint tip="The lane has not reported a phase yet, so the board shows it at the start" focusable={false} className="text-sm text-muted-foreground">{phaseText(l)}</Hint> : null}
          <Hint tip={laneDoing(l)} focusable={false} className="line-clamp-3 break-words text-sm text-muted-foreground">{laneDoing(l)}{d.doingAt && str(l.doing) ? `, since ${ago(d.doingAt)}` : ""}</Hint>
          {cause ? <Hint tip="Why Foreman shows this state" focusable={false} className="line-clamp-2 break-words text-sm text-amber-300">{cause}</Hint> : null}
          {tries ? <Hint tip={`Foreman retries a failed step up to ${limit} times before it asks you`} focusable={false} className="text-sm text-amber-300">Retry {tries} of {limit}</Hint> : null}
          {branch ? <Hint tip={`Branch: ${branch}`} focusable={false} className="min-w-0 truncate font-mono text-sm text-muted-foreground">{branch}</Hint> : null}
          {num(l.attempt) && num(l.attempt)! > 1 ? <Hint tip="The lane's try number. Above 1 means Foreman restarted it after an earlier try." focusable={false} className="text-sm text-amber-300">Attempt {l.attempt}</Hint> : null}
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <Hint tip="The tool running this lane's session" focusable={false}>{hostName(l.harness)}</Hint>
            {l.lastEventAt ? <Time at={l.lastEventAt} focusable={false} className="font-mono">{ago(l.lastEventAt)}</Time> : <span className="font-mono">not reported yet</span>}
            {helpers ? <Hint tip={`Helper agents this lane started: ${helpers}`} focusable={false} className="inline-flex items-center gap-1"><Users className="size-4" aria-hidden />{helpers}</Hint> : null}
            {cost ? <Hint tip="What this lane has cost so far, from CodeBurn" focusable={false} className="inline-flex items-center gap-1"><Coins className="size-4" aria-hidden />{cost}</Hint> : null}
          </span>
        </button>
      </Tip>
      {pr || deps.length ? (
        <div className="flex min-w-0 flex-col gap-1 border-t border-border px-4 py-2 text-sm text-muted-foreground">
          {pr ? (
            pr.url ? (
              <ExtLink href={pr.url} tip={pr.merged ? "Opens the lane's merged pull request on the code host" : "Opens the lane's pull request on the code host"}>{prText}</ExtLink>
            ) : (
              <Hint tip={pr.merged ? "The lane's pull request has merged" : "The lane reported a pull request without a link"} className={pr.merged ? "text-emerald-300" : undefined}>{prText}</Hint>
            )
          ) : null}
          {deps.length ? (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <Hint tip="Lanes that must merge before Foreman starts this one">Waits on</Hint>
              <LaneLinks lanes={deps} />
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
export function ScanBadge() {
  return (
    <Tip content="This lane has not reported yet. Foreman found it by scanning sessions.">
      <Badge tone="muted" tabIndex={0}>
        <HelpCircle aria-hidden />
        Found by session scan
      </Badge>
    </Tip>
  );
}

const SEG_WORDS: Record<string, string> = { finished: "finished", progress: "in progress", recovering: "recovering", stalled: "stalled", needs: "needs you", back: "went back from here", todo: "not reached" };
const SEG_TIPS: Record<string, string> = {
  finished: "The lane finished this phase",
  progress: "The lane is in this phase now",
  recovering: "The lane is in this phase and handling a problem on its own",
  stalled: "The lane is in this phase but has stopped reporting",
  needs: "The lane is in this phase and waiting for you",
  back: "The lane went back from this phase to an earlier one",
  todo: "The lane has not reached this phase yet",
};
const SEG_CLASS: Record<string, string> = {
  finished: "bg-emerald-500/25 text-emerald-200",
  progress: "bg-blue-500/30 text-blue-100",
  recovering: "bg-amber-500/25 text-amber-100",
  stalled: "bg-amber-500/25 text-amber-100",
  needs: "bg-red-500/30 text-red-100",
  back: "bg-amber-500/10 text-amber-200",
  todo: "bg-secondary text-muted-foreground",
};

function HistoryRow({ lane: l }: { lane: any }) {
  const { open } = useApp();
  const a = obj(l.attention) || {};
  const now = Math.max(0, PHASES.indexOf(columnOf(l) as any));
  const back = returnsOf(l);
  const wentBack = new Set(back.map((x) => PHASES.indexOf(x.from as any)));
  const nowTone = a.category === "done" ? "finished" : needsYou(l) ? "needs" : a.stalled ? "stalled" : a.category === "recovering" ? "recovering" : "progress";
  const title = str(l.title) || l.id;
  return (
    <li>
      <Tip content="Opens the lane panel with its status, history and actions">
      <button
        type="button"
        onClick={() => open({ kind: "lane", id: l.id })}
        aria-label={`${title}. Open the lane panel`}
        className="flex w-full min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="flex flex-wrap items-center gap-2">
          <StateBadge lane={l} focusable={false} />
          {foundByScan(l) ? <ScanBadge /> : null}
          <span className="min-w-0 break-words text-base font-semibold">{title}</span>
        </span>
        <ol className="grid grid-cols-3 gap-1 sm:grid-cols-6" aria-label={`Phases of ${title}`}>
          {PHASES.map((p, i) => {
            const tone = i < now ? "finished" : i === now ? nowTone : wentBack.has(i) ? "back" : "todo";
            return (
              <Tip key={p} content={SEG_TIPS[tone]}>
                <li className={cn("rounded px-2 py-1 text-sm", SEG_CLASS[tone])}>
                  {p}
                  <span className="sr-only">, {SEG_WORDS[tone]}</span>
                </li>
              </Tip>
            );
          })}
        </ol>
        <span className="text-sm text-muted-foreground">Now: {phaseText(l)}, {laneDoing(l)}</span>
        {back.map((x, i) => (
          <Hint key={i} tip="The lane returned to an earlier phase, for example after a review asked for changes" focusable={false} className="text-sm text-amber-300">From {x.from}: back to {x.to}{x.attempt ? `, attempt ${x.attempt}` : ""}{x.by ? ` (${x.by})` : ""}</Hint>
        ))}
      </button>
      </Tip>
    </li>
  );
}
