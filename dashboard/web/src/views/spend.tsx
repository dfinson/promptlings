import * as React from "react";
import { RefreshCw } from "lucide-react";
import { getJson } from "@/lib/api";
import { remember, remembered, useApp } from "@/lib/ctx";
import { ago, credits, when } from "@/lib/format";
import { arr, cn, num, obj, plural, str } from "@/lib/utils";
import { laneById } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { Empty, Section, Segmented } from "@/components/ui/misc";
import { Tip } from "@/components/ui/tooltip";
import { Hint, Time } from "./common";

const PERIODS = [{ value: "today", label: "Today" }, { value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }] as const;
const BY = [{ value: "lane", label: "Lane" }, { value: "item", label: "Work item" }, { value: "host", label: "Host" }, { value: "model", label: "Model" }, { value: "phase", label: "Phase" }] as const;
type Period = (typeof PERIODS)[number]["value"];
type By = (typeof BY)[number]["value"];

// A read takes minutes, so opening Spend starts one at most every 45 seconds and then asks until it finishes.
let lastRead = 0;

function useSpend() {
  const [data, setData] = React.useState<any>(null);
  const [error, setError] = React.useState<string | null>(null);
  const timer = React.useRef(0);
  const load = React.useCallback(async (read: boolean) => {
    window.clearTimeout(timer.current);
    if (read) lastRead = Date.now();
    const r = await getJson(`/api/spend${read ? "?read=1" : ""}`);
    if (r.status === 200) { setData(r.json); setError(null); }
    else if (r.status === 0) setError("The dashboard could not reach its server to read spend. It tries again shortly.");
    else if (r.status !== 401) setError(`The dashboard could not read spend (HTTP ${r.status}). Refresh to try again.`);
    if (r.json?.status === "reading" || r.status === 0) timer.current = window.setTimeout(() => load(false), 3000);
  }, []);
  React.useEffect(() => {
    load(Date.now() - lastRead > 45000);
    return () => window.clearTimeout(timer.current);
  }, [load]);
  return { data, error, load };
}

export function SpendView() {
  const { s, open } = useApp();
  const { data: d, error, load } = useSpend();
  const [period, setPeriod] = React.useState<Period>(() => remembered("foreman-spend-period", "7d", PERIODS.map((p) => p.value)));
  const [by, setBy] = React.useState<By>(() => remembered("foreman-spend-by", "lane", BY.map((b) => b.value)));
  const reading = d?.status === "reading";
  const missing = d?.status === "missing";
  const symbol = str(obj(d?.currency)?.symbol) || "$";
  const money = (n: unknown) => `${symbol}${(num(n) || 0).toFixed(2)}`;
  const moneyName = str(d?.moneyLabel) || "Claude Code";
  const marked = (text: string, est: unknown) => (est ? `${text} estimated` : text);
  const amount = (t: any) => {
    const out: string[] = [];
    if (num(t.credits) || !num(t.money)) out.push(marked(`${credits(t.credits)} credits`, t.creditsEstimated));
    if (num(t.money)) out.push(marked(money(t.money), t.moneyEstimated));
    return out.join(", ");
  };
  const perDelivery = (t: any, n: number) => (n ? amount({ ...t, credits: (num(t.credits) || 0) / n, money: (num(t.money) || 0) / n }) : "None delivered yet");

  const refresh = (
    <Button variant="outline" onClick={() => load(true)} reason={missing ? "CodeBurn is not installed on this computer, so there is nothing to read." : reading ? "CodeBurn is being read now. The figures update when it finishes." : null} tip="Reads CodeBurn on this computer again. A 30-day read can take a few minutes.">
      <RefreshCw className={cn("size-4", reading && "animate-spin")} aria-hidden />
      {reading ? "Reading CodeBurn" : "Refresh"}
    </Button>
  );
  const source = d?.readAt ? <>From CodeBurn on this computer, read <Time at={d.readAt}>{ago(d.readAt)}</Time></> : reading ? "Reading CodeBurn on this computer" : "From CodeBurn on this computer";

  if (!d) return <Section title="Spend" action={refresh}>{error ? <p className="text-red-300">{error}</p> : <Empty>Reading spend.</Empty>}</Section>;
  if (missing) {
    return (
      <Section title="Spend" action={refresh}>
        <Empty>CodeBurn is not installed. Spend reads CodeBurn's export on this computer: rerun <span className="font-mono">npx cohortex</span> to install it, then open Spend again. The first read can take a couple of minutes.</Empty>
      </Section>
    );
  }
  const p = obj(obj(d.periods)?.[period]);
  const controls = (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented label="Period" value={period} options={PERIODS.map((x) => ({ ...x }))} onChange={(v) => { setPeriod(v); remember("foreman-spend-period", v); }} tip="Which days the figures cover" />
      <span className="text-muted-foreground">{source}</span>
    </div>
  );
  const notes = (
    <>
      {error ? <p className="text-red-300">{error}</p> : null}
      {d.status === "failed" ? <p className="text-red-300">The last CodeBurn read failed: {str(d.error) || "no reason given"}. Refresh to try again.</p> : null}
      {reading && p ? <p className="text-muted-foreground">Reading CodeBurn again since {when(d.readingSince)}. These figures are from the previous read.</p> : null}
    </>
  );
  if (!p) {
    return (
      <Section title="Spend" action={refresh}>
        {controls}
        {notes}
        <Empty>{reading ? `Reading CodeBurn on this computer since ${when(d.readingSince)}. A 30-day read can take a few minutes.` : "Not read yet. Refresh reads CodeBurn on this computer."}</Empty>
      </Section>
    );
  }
  const periodWord = PERIODS.find((x) => x.value === period)?.label ?? "";
  const all = obj(p.all) || {}, lanesT = obj(p.lanes) || {}, fm = obj(p.foreman) || {}, other = obj(p.other) || {};
  const dl = obj(p.deliveries) || {}, dc = obj(p.deliveryCost) || {};
  const share = num(all.credits) ? Math.round(((num(fm.credits) || 0) / (num(all.credits) || 1)) * 100) : 0;
  const days = arr(p.daily);
  const rows = arr(obj(p.by)?.[by]);
  const isLane = by === "lane";
  const head = BY.find((b) => b.value === by)?.label ?? "Lane";
  const nameOf = (r: any) => {
    const lane = r.lane ? laneById(s, str(r.lane)) : null;
    const text = str(r.label) || str(r.lane) || "Unnamed";
    if (!lane) return <span>{text}</span>;
    return (
      <Tip content="Opens this lane's panel">
        <button type="button" className="text-left text-primary underline-offset-4 hover:underline" onClick={() => open({ kind: "lane", id: lane.id })}>
          {text}
        </button>
      </Tip>
    );
  };
  const items = (r: any) => arr(r.workItems).map(str).filter(Boolean).join(", ") || "No work item";

  return (
    <div className="space-y-8">
      <Section title="Spend" action={refresh}>
        {controls}
        {notes}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Figure tip="Copilot credits CodeBurn counted in this period, split by who used them" label={`Copilot, ${periodWord}`} value={`${all.creditsEstimated ? "about " : ""}${credits(all.credits)} credits`} sub={`${credits(lanesT.credits)} on lanes, ${credits(fm.credits)} on Foreman, ${credits(other.credits)} in other sessions`} />
          <Figure tip={`${moneyName} spend priced by CodeBurn, counted apart from Copilot credits`} label={`${moneyName}, ${periodWord}`} value={marked(money(all.money), all.moneyEstimated)} sub={[`${money(lanesT.money)} on lanes`, num(fm.money) ? `${money(fm.money)} on Foreman` : "", `${money(other.money)} in other sessions`].filter(Boolean).join(", ")} />
          <Figure
            tip="Lane spend in this period divided by the lane deliveries you accepted"
            label="Per accepted delivery"
            value={num(dl.credits) ? marked(`${credits((num(dc.credits) || 0) / (num(dl.credits) || 1))} credits`, dc.creditsEstimated) : "None delivered yet"}
            sub={[
              num(dl.credits) ? `${credits(dc.credits)} Copilot lane credits over ${plural(num(dl.credits) || 0, "accepted delivery", "accepted deliveries")}` : "No Copilot lane delivered yet",
              num(dl.money) ? `${marked(money((num(dc.money) || 0) / (num(dl.money) || 1)), dc.moneyEstimated)} per ${moneyName} delivery` : `no ${moneyName} lane delivered yet`,
            ].join(", ")}
          />
          <Figure tip="What Foreman's own session spent coordinating, apart from its lanes" label="Foreman itself" value={d.foremanKnown ? amount(fm) : "Not known yet"} sub={d.foremanKnown ? `${share}% of Copilot spend, ${plural(num(fm.calls) || 0, "model call")}` : "Foreman has not reported its own session yet, so its calls count as other sessions"} />
        </div>
        {days.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <DayChart title="Copilot credits per day" days={days} field="credits" fmt={(v) => `${credits(v)} credits`} />
            <DayChart title={`${moneyName} per day, counted apart from Copilot credits`} days={days} field="money" fmt={money} />
          </div>
        ) : null}
        {num(all.unpriced) ? <p className="text-muted-foreground">CodeBurn could not price {plural(num(all.unpriced) || 0, "call")} in this period. They count as zero.</p> : null}
      </Section>

      <Section title="Breakdown" action={<Segmented label="Break down by" value={by} options={BY.map((x) => ({ ...x }))} onChange={(v) => { setBy(v); remember("foreman-spend-by", v); }} tip="Group the period's spend by lane, work item, host, model or phase" />}>
        {rows.length ? (
          <>
            <div className="hidden overflow-hidden rounded-lg border bg-card md:block">
              <table className="w-full text-left">
                <thead className="border-b bg-secondary/40 text-sm text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">{head}</th>
                    {isLane ? <><th className="px-4 py-3 font-medium"><Hint tip="The work items the lane delivers">Work items</Hint></th><th className="px-4 py-3 font-medium"><Hint tip="The tool that ran the lane's session">Host</Hint></th></> : null}
                    <th className="px-4 py-3 text-right font-medium"><Hint tip="Model calls CodeBurn recorded in this period">Calls</Hint></th>
                    <th className="px-4 py-3 font-medium"><Hint tip="Copilot credits and priced spend for this row in this period">Spend</Hint></th>
                    {isLane ? <><th className="px-4 py-3 text-right font-medium"><Hint tip="Deliveries from the lane that you accepted in this period">Accepted deliveries</Hint></th><th className="px-4 py-3 font-medium"><Hint tip="The lane's spend divided by its accepted deliveries">Per delivery</Hint></th></> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r, i) => (
                    <tr key={`${str(r.label)}-${i}`}>
                      <td className="px-4 py-3">{nameOf(r)}</td>
                      {isLane ? <><td className="px-4 py-3 text-muted-foreground">{r.lane ? items(r) : ""}</td><td className="px-4 py-3 text-muted-foreground">{str(r.host)}</td></> : null}
                      <td className="px-4 py-3 text-right tabular-nums">{num(r.calls) || 0}</td>
                      <td className="px-4 py-3">{amount(r)}</td>
                      {isLane ? <><td className="px-4 py-3 text-right tabular-nums">{r.lane ? num(r.deliveries) || 0 : ""}</td><td className="px-4 py-3">{r.lane ? perDelivery(r, num(r.deliveries) || 0) : ""}</td></> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card md:hidden">
              {rows.map((r, i) => (
                <li key={`${str(r.label)}-${i}`} className="px-4 py-3">
                  <div className="text-base">{nameOf(r)}</div>
                  <div className="text-sm text-muted-foreground">
                    {[isLane && r.lane ? items(r) : "", isLane && r.lane ? str(r.host) : "", amount(r), `${plural(num(r.calls) || 0, "call")}`, isLane && r.lane ? `per delivery ${perDelivery(r, num(r.deliveries) || 0)}` : ""].filter(Boolean).join(", ")}
                  </div>
                </li>
              ))}
            </ul>
            {by === "item" ? <p className="text-muted-foreground">A lane with several work items counts in full under each of them, so these rows can add up to more than the total.</p> : null}
          </>
        ) : <Empty>CodeBurn recorded no calls in this period.</Empty>}
        <p className="text-muted-foreground">Spend only reads CodeBurn. It sets no budget, raises no alert and never stops or holds a lane.</p>
      </Section>
    </div>
  );
}

function Figure({ label, value, sub, tip }: { label: string; value: string; sub: string; tip?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="text-sm text-muted-foreground"><Hint tip={tip}>{label}</Hint></div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-1 text-sm text-muted-foreground">{sub}</div>
    </div>
  );
}

function DayChart({ title, days, field, fmt }: { title: string; days: any[]; field: string; fmt: (v: number) => string }) {
  const vals = days.map((d) => num(d[field]) || 0);
  const max = Math.max(0, ...vals);
  const many = days.length > 7;
  const dayName = (day: string) => {
    const t = new Date(`${day}T12:00:00`);
    return many ? String(t.getDate()) : t.toLocaleDateString(undefined, { weekday: "short" });
  };
  const said = days.map((d, i) => `${str(d.day)} ${fmt(vals[i])}${d[`${field}Estimated`] ? " estimated" : ""}`).join(", ");
  return (
    <figure className="rounded-lg border bg-card p-4">
      <figcaption className="mb-3 text-sm text-muted-foreground">{title}</figcaption>
      <div role="img" aria-label={`${title}: ${said}`} className="flex h-36 items-end gap-1">
        {days.map((d, i) => {
          const est = Boolean(d[`${field}Estimated`]);
          return (
            <Tip key={str(d.day)} content={`${str(d.day)}: ${fmt(vals[i])}${est ? " estimated" : ""}`}>
              <div tabIndex={-1} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <div className={cn("w-full rounded-t-sm", est ? "bg-primary/50" : "bg-primary")} style={{ height: `${max ? Math.max(vals[i] ? 2 : 0, (vals[i] / max) * 100) : 0}%` }} />
                <span aria-hidden className="text-sm text-muted-foreground">{!many || i % 5 === 0 || i === days.length - 1 ? dayName(str(d.day)) : "\u00a0"}</span>
              </div>
            </Tip>
          );
        })}
      </div>
    </figure>
  );
}
