import * as React from "react";
import { GitPullRequest, Layers, Dot } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { isToday, when } from "@/lib/format";
import { crByNum, entryOf, eventsOf, laneById, type EventRow } from "@/lib/model";
import { Button } from "@/components/ui/button";
import { Empty, Section } from "@/components/ui/misc";
import { Hint, Row, Time } from "./common";

const LIMIT = 150;

export function ActivityView() {
  const { s, open } = useApp();
  const [earlier, setEarlier] = React.useState(false);
  const all = eventsOf(s);
  const today = all.filter((r) => isToday(r.at));
  const rows = (earlier ? all : today).slice(0, LIMIT);
  const target = (r: EventRow) => {
    const lane = r.lane ? laneById(s, r.lane) : null;
    if (lane) return { icon: Layers, tip: "Opens this lane's panel", go: () => open({ kind: "lane", id: r.lane }) };
    const e = r.cr ? entryOf(s, r.repo) : null;
    const c = e && r.cr ? crByNum(e, r.cr) : null;
    if (c) return { icon: GitPullRequest, tip: "Opens this change request's panel", go: () => open({ kind: "cr", repo: r.repo, num: r.cr }) };
    return null;
  };
  return (
    <Section title="Activity" count={all.length || undefined}>
      <p className="text-muted-foreground">What Foreman and its lanes did, newest first. Repeated events are folded into one row.</p>
      {rows.length ? (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
          {rows.map((r, i) => {
            const t = target(r);
            return (
              <Row
                key={`${r.at}-${i}`}
                icon={t?.icon ?? Dot}
                tone={t ? "blue" : "muted"}
                title={r.text}
                meta={[
                  <Time key="at" at={r.at} focusable={!t} className="font-mono">{when(r.at)}</Time>,
                  r.source ? `from ${r.source}` : null,
                  r.count > 1 ? <Hint key="n" tip="The same event repeated, folded into one row" focusable={!t}>{`${r.count} times`}</Hint> : null,
                ].filter(Boolean) as React.ReactNode[]}
                onClick={t?.go}
                tip={t?.tip}
              />
            );
          })}
        </ul>
      ) : <Empty>{all.length ? "No activity recorded today." : "No activity recorded yet."}</Empty>}
      {!earlier && all.length > today.length ? <Button variant="outline" tip="Adds the activity recorded before today" onClick={() => setEarlier(true)}>Show earlier days</Button> : null}
    </Section>
  );
}
