import * as React from "react";
import { Activity, ArrowRight, CircleAlert, GitMerge, GitPullRequest, Hand, ListTodo, ScanEye, ShieldCheck } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { MAX_TARGETS, VERBS, entries, focusGroups, nameOf, sortedEntries, targetBody, type Entry, type FocusGroup, type FocusRow } from "@/lib/model";
import { plural, str } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Empty, Section } from "@/components/ui/misc";
import { Check, CopyBlock, RequestButton, Row } from "./common";

const CR_GROUPS = ["reviews", "blocked", "ready"];
const ICON: Record<string, [React.ElementType, string]> = {
  reviews: [ScanEye, "blue"],
  blocked: [CircleAlert, "red"],
  ready: [GitMerge, "emerald"],
  lanes: [Hand, "amber"],
  moves: [ShieldCheck, "emerald"],
  verify: [ShieldCheck, "blue"],
  items: [ListTodo, "muted"],
  busy: [Activity, "blue"],
  foremanMoves: [ArrowRight, "muted"],
};
const SHOWN = 12;

export function FocusView() {
  const { s } = useApp();
  const list = sortedEntries(s);
  const many = entries(s).length > 1;
  if (!list.length) return <Empty>No repository is connected to Foreman yet.</Empty>;
  return (
    <div className="space-y-10">
      {list.map((e) => (
        <RepoFocus key={e.key} e={e} heading={many} />
      ))}
      <DailyUpdate />
    </div>
  );
}

// The stand-up text Foreman drafts from finished, planned and waiting lanes, ready to paste.
function DailyUpdate() {
  const { s } = useApp();
  const u = s?.update;
  const text = str(u?.text);
  if (!text) return null;
  return (
    <Section title="Your daily update">
      <p className="text-muted-foreground">Drafted from what lanes finished, what is planned and what is waiting. Paste it into your stand-up channel.</p>
      <CopyBlock text={text} label="Copy update" tip="Copies the daily update so you can paste it into chat or email" />
    </Section>
  );
}

function RepoFocus({ e, heading }: { e: Entry; heading: boolean }) {
  const { s } = useApp();
  const groups = focusGroups(s, e).filter((g) => g.rows.length);
  const left = groups.filter((g) => CR_GROUPS.includes(g.key));
  const right = groups.filter((g) => !CR_GROUPS.includes(g.key));
  const nothing = !groups.some((g) => !g.info);
  return (
    <div className="space-y-5">
      {heading ? <h2 className="text-xl font-semibold">{nameOf(e)}</h2> : null}
      {nothing ? <Empty>Nothing needs you. Lanes keep working in their own sessions, and this page reads every source while it is open.</Empty> : null}
      <div className="grid gap-6 xl:grid-cols-[7fr_5fr]">
        <div className="min-w-0 space-y-6">
          {left.length ? left.map((g) => <Group key={g.key} e={e} g={g} />) : (
            <Section title="Change requests">
              <Empty>None of your change requests need you, and no one is waiting on your review.</Empty>
            </Section>
          )}
        </div>
        <div className="min-w-0 space-y-6">{right.map((g) => <Group key={g.key} e={e} g={g} />)}</div>
      </div>
    </div>
  );
}

function Group({ e, g }: { e: Entry; g: FocusGroup }) {
  const { open, offline } = useApp();
  const [chosen, setChosen] = React.useState<string[]>([]);
  const [all, setAll] = React.useState(false);
  const [Icon, tone] = ICON[g.key] || [GitPullRequest, "muted"];
  const eligible = g.rows.filter((r) => r.verb && !r.off).map((r) => r.id);
  const picked = chosen.filter((id) => eligible.includes(id));
  const canSelect = !g.single && !offline && eligible.length > 1;
  const rows = all ? g.rows : g.rows.slice(0, SHOWN);

  const bulk: React.ReactNode[] = [];
  if (!g.single) {
    for (const verb of [...new Set(g.rows.map((r) => r.verb).filter(Boolean) as string[])]) {
      const pool = g.rows.filter((r) => r.verb === verb && !r.off).map((r) => r.id);
      const targets = picked.length ? pool.filter((id) => picked.includes(id)) : pool;
      if (targets.length < 2) continue;
      const over = targets.length > MAX_TARGETS ? `Select up to ${MAX_TARGETS} change requests. ${targets.length} are selected.` : null;
      bulk.push(
        <RequestButton
          key={verb}
          verb={verb}
          variant="default"
          label={`${VERBS[verb]?.label || verb} for ${targets.length}`}
          body={targetBody(verb, e.key, targets)}
          items={g.rows.filter((r) => targets.includes(r.id)).map((r) => r.name)}
          reason={over}
        />,
      );
    }
  }

  const openRow = (r: FocusRow) => {
    if (r.cr) return () => open({ kind: "cr", repo: e.key, num: r.cr! });
    if (g.key === "lanes") return () => open({ kind: "need", lane: r.id });
    if (r.lanes.length) return () => open({ kind: "lane", id: r.lanes[0] });
    if (r.url) return () => window.open(r.url, "_blank", "noopener");
    return undefined;
  };

  return (
    <Section title={g.title} count={g.rows.length} action={bulk.length ? <div className="flex flex-wrap gap-2">{bulk}</div> : undefined}>
      {canSelect ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border bg-secondary/40 px-4 py-2">
          <span className={picked.length > MAX_TARGETS ? "text-amber-300" : "text-muted-foreground"}>
            {picked.length
              ? `${picked.length} of ${MAX_TARGETS} selected. The group button applies only to the selected rows.`
              : `Select up to ${MAX_TARGETS} rows, or the group button applies to every row.`}
          </span>
          {picked.length ? <Button variant="ghost" size="sm" className="ml-auto" tip="Unticks every selected item" onClick={() => setChosen([])}>Clear selection</Button> : null}
        </div>
      ) : null}
      <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
        {rows.map((r) => {
          const pickable = canSelect && r.verb && !r.off;
          const lead = canSelect ? (
            pickable ? (
              <Check checked={picked.includes(r.id)} label={`Select ${r.name}`} onChange={(on) => setChosen((c) => (on ? [...new Set([...c, r.id])] : c.filter((x) => x !== r.id)))} />
            ) : <span className="inline-block w-11" aria-hidden />
          ) : undefined;
          return (
            <Row
              key={r.id}
              icon={Icon}
              tone={tone}
              title={r.name}
              meta={[...r.why, r.lanes.length && g.key !== "lanes" && g.key !== "busy" ? plural(r.lanes.length, "lane") : null]}
              onClick={openRow(r)}
              label={`Open ${r.name}`}
              lead={lead}
              action={r.verb ? <RequestButton verb={r.verb} size="sm" body={targetBody(r.verb, e.key, [r.id])} items={[r.name]} reason={r.off} /> : undefined}
            />
          );
        })}
      </ul>
      {g.rows.length > SHOWN ? (
        <Button variant="link" tip={all ? "Lists only the first items" : "Lists every item in this group"} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "Show fewer" : `Show all ${g.rows.length}`}
        </Button>
      ) : null}
    </Section>
  );
}
