import * as React from "react";
import { ExternalLink, X } from "lucide-react";
import { getJson } from "@/lib/api";
import { useApp } from "@/lib/ctx";
import { arr, cn, obj, plural, str } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, Section, Segmented } from "@/components/ui/misc";
import { Tip } from "@/components/ui/tooltip";
import { Hint } from "./common";

type Kind = "spec" | "code-review";
const COLUMNS: Record<Kind, { value: string; label: string }[]> = {
  spec: [{ value: "open", label: "Open" }, { value: "approved", label: "Approved" }],
  "code-review": [{ value: "reviewing", label: "Reviewing" }, { value: "written-up", label: "Written up" }, { value: "posting", label: "Posting" }, { value: "posted", label: "Posted" }, { value: "stale", label: "Stale findings" }],
};
const KIND_WORD: Record<Kind, string> = { spec: "Specification", "code-review": "Code review" };
const KIND_TIP: Record<Kind, string> = { spec: "A specification site, where you read and comment on a design before work starts", "code-review": "A code review site, where you read a review's findings before they are posted" };
const COLUMN_TIP: Record<string, string> = {
  open: "Specifications still open for your comments",
  approved: "Specifications you have approved",
  reviewing: "The review is still reading the change",
  "written-up": "Findings are written and waiting for you to read them",
  posting: "Findings are being posted to the change",
  posted: "Findings are posted to the change",
  stale: "The change moved on after these findings, so some may no longer apply",
};

// Only a site on this computer's loopback address is shown or framed.
const loopback = (v: unknown) => {
  try {
    const u = new URL(str(v));
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost") ? u.href : null;
  } catch {
    return null;
  }
};

// The owner's copy opens only through the private launch link the lane reports.
const ownerLaunch = (v: unknown) => {
  const address = loopback(v);
  if (!address) return null;
  const u = new URL(address);
  return u.pathname === "/_review/owner" && u.searchParams.get("token") ? address : null;
};
// A cross-site frame cannot set the owner's SameSite cookie, so only a same-host owner copy opens on this page.
const inlineOwner = (owner: string | null) => (owner && new URL(owner).hostname === location.hostname ? owner : null);

export type Site = { kind: Kind; address: string; owner: string | null; here: string | null; title: string; state: string; revision: string; counts: Record<string, unknown>; laneId: string; laneName: string };

// The loopback review sites one lane reports.
export function laneSites(l: any): Site[] {
  return arr(obj(l?.data)?.sites).filter((x) => obj(x) && COLUMNS[x.kind as Kind] && loopback(x.address)).map((x) => ({
    kind: x.kind as Kind,
    address: loopback(x.address) as string,
    owner: ownerLaunch(x.ownerAddress),
    here: inlineOwner(ownerLaunch(x.ownerAddress)),
    title: str(x.title) || KIND_WORD[x.kind as Kind],
    state: str(x.state),
    revision: str(x.revision),
    counts: obj(x.counts) || {},
    laneId: str(l.id),
    laneName: str(l.title) || str(l.id),
  }));
}

function sitesOf(s: any): Site[] {
  return arr(s?.lanes).filter((l) => !l.endedAt).flatMap(laneSites);
}
// An unknown state goes in its kind's first column, so a site is never dropped.
const columnOf = (x: Site) => (COLUMNS[x.kind].some((c) => c.value === x.state) ? x.state : COLUMNS[x.kind][0].value);
const count = (x: Site, k: string) => { const n = x.counts[k]; return Number.isInteger(n) && (n as number) > 0 ? (n as number) : 0; };
export const siteKindWord = (x: Site) => KIND_WORD[x.kind];
export const siteKindTip = (x: Site) => KIND_TIP[x.kind];
export function countWords(x: Site) {
  const words: string[] = [];
  if (count(x, "waiting")) words.push(`${plural(count(x, "waiting"), "comment")} waiting`);
  if (count(x, "included")) words.push(`${count(x, "included")} included`);
  if (count(x, "posted")) words.push(`${count(x, "posted")} posted`);
  if (count(x, "stale")) words.push(`${count(x, "stale")} stale`);
  return words.length ? words.join(", ") : x.kind === "spec" ? "No comments waiting" : "No findings yet";
}

export function ReviewsView() {
  const { s, open } = useApp();
  const [health, setHealth] = React.useState<Record<string, any>>({});
  const [shown, setShown] = React.useState<string | null>(null);
  const [picked, setPicked] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    let live = true;
    const load = async () => {
      if (document.hidden) return;
      const r = await getJson("/api/sites/health");
      if (live && r.status === 200) setHealth(obj(r.json) || {});
    };
    load();
    const t = window.setInterval(load, 10000);
    return () => { live = false; window.clearInterval(t); };
  }, []);
  const sites = sitesOf(s);
  const current = sites.find((x) => x.address === shown && x.here) || null;
  const frameRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (current) frameRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [current?.address]);

  if (!sites.length) {
    return (
      <Section title="Reviews">
        <Empty>No lane is serving a review site. A specification or code review appears here when its lane reports it, and leaves when the lane ends.</Empty>
      </Section>
    );
  }
  return (
    <div className="space-y-8">
      {current ? (
        <section ref={frameRef} aria-label={`${current.title}, open here`} className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 text-lg font-semibold">{current.title}</h2>
            <Button variant="outline" asChild tip={current.kind === "spec" ? "Opens your own copy in a new browser tab, where you comment and approve" : "Opens your own copy in a new browser tab, where findings are posted"}>
              <a href={current.owner as string} target="_blank" rel="noreferrer" referrerPolicy="no-referrer"><ExternalLink className="size-4" aria-hidden />Open in new tab</a>
            </Button>
            <Button variant="ghost" onClick={() => setShown(null)} tip="Closes the site on this page"><X className="size-4" aria-hidden />Close</Button>
          </div>
          <iframe src={current.here as string} referrerPolicy="no-referrer" title={`${current.title}, ${KIND_WORD[current.kind]}`} sandbox="allow-scripts allow-same-origin allow-forms allow-popups" className="h-[75vh] w-full rounded-md border bg-background" />
        </section>
      ) : null}
      {(["code-review", "spec"] as Kind[]).map((kind) => {
        const mine = sites.filter((x) => x.kind === kind);
        if (!mine.length) return null;
        const cols = COLUMNS[kind];
        const fallback = (cols.find((c) => mine.some((x) => columnOf(x) === c.value)) || cols[0]).value;
        const pick = cols.some((c) => c.value === picked[kind]) ? picked[kind] : fallback;
        return (
          <Section key={kind} title={kind === "spec" ? "Specifications" : "Code reviews"} count={mine.length}>
            <Segmented
              label={`${KIND_WORD[kind]} stage`}
              value={pick}
              options={cols.map((c) => ({ ...c, count: mine.filter((x) => columnOf(x) === c.value).length }))}
              onChange={(v) => setPicked((p) => ({ ...p, [kind]: v }))}
              tip="Show the sites at one stage on a narrow screen"
              className="lg:hidden"
            />
            <div className={cn("grid gap-4", kind === "spec" ? "lg:grid-cols-2" : "lg:grid-cols-5")}>
              {cols.map((c) => {
                const col = mine.filter((x) => columnOf(x) === c.value);
                return (
                  <div key={c.value} role="group" aria-label={`${c.label}, ${plural(col.length, "site")}`} className={cn("space-y-3", pick === c.value ? "block" : "hidden lg:block")}>
                    <h3 className="flex items-center justify-between text-base font-semibold"><Hint tip={COLUMN_TIP[c.value]}>{c.label}</Hint><Hint tip={`${KIND_WORD[kind]} sites at this stage`} className="font-normal tabular-nums text-muted-foreground">{col.length}</Hint></h3>
                    {col.length ? col.map((x) => {
                      const down = obj(health[x.address])?.answering === false;
                      const isShown = shown === x.address;
                      return (
                        <article key={x.address} className={cn("space-y-3 rounded-lg border bg-card p-4", down && "border-amber-500/40")}>
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="blue" tip={KIND_TIP[x.kind]}>{KIND_WORD[x.kind]}</Badge>
                            {x.revision ? <Hint tip={x.kind === "spec" ? "Which version of the specification the site shows. It goes up each time the lane revises it." : "Which pass of the review the site shows. It goes up each time the change is reviewed again."} className="text-sm text-muted-foreground">{/^\d+$/.test(x.revision) ? `${x.kind === "spec" ? "Revision" : "Review round"} ${x.revision}` : x.revision}</Hint> : null}
                            {down ? <Badge tone="amber" tip="The site did not answer its last health check. Its lane may have stopped serving it.">Not answering</Badge> : null}
                          </div>
                          <div className="text-base font-medium">{x.title}</div>
                          <Tip content="Opens the panel of the lane serving this site"><button type="button" className="text-left text-sm text-primary underline-offset-4 hover:underline" onClick={() => open({ kind: "lane", id: x.laneId })}>Lane: {x.laneName}</button></Tip>
                          <p className="text-sm text-muted-foreground"><Hint tip="Waiting: not yet acted on. Included: taken into a revision. Posted: sent to the change. Stale: written against an older version.">{countWords(x)}</Hint></p>
                          {!x.owner ? <p role="status" className="text-sm text-amber-400">Owner link missing. The lane must report its private launch link.</p>
                            : !x.here ? <p role="status" className="text-sm text-muted-foreground">Open in a new tab to start your private owner session.</p> : null}
                          <div className="flex flex-wrap gap-2">
                            <Button size="sm" variant={isShown ? "secondary" : "default"} aria-expanded={isShown}
                              reason={down ? "The site is not answering. Its lane may have stopped serving it." : !x.owner ? "The lane has not reported its private launch link, so your copy cannot open." : !x.here ? "Your copy is served from another host, so it opens only in a new tab." : null}
                              tip="Shows your own copy on this page" onClick={() => setShown(isShown ? null : x.address)}>
                              {isShown ? "Close" : "Open here"}
                            </Button>
                            {x.owner ? (
                              <Button size="sm" variant="outline" asChild tip={x.kind === "spec" ? "Opens your own copy in a new browser tab, where you comment and approve" : "Opens your own copy in a new browser tab, where findings are posted"}>
                                <a href={x.owner} target="_blank" rel="noreferrer" referrerPolicy="no-referrer">Open in new tab</a>
                              </Button>
                            ) : null}
                            <Button size="sm" variant="outline" asChild tip="Opens the shared reviewer copy, which carries no owner access">
                              <a href={x.address} target="_blank" rel="noreferrer">Reviewer copy</a>
                            </Button>
                          </div>
                        </article>
                      );
                    }) : <p className="rounded-lg border border-dashed px-4 py-4 text-center text-sm text-muted-foreground">No sites here</p>}
                  </div>
                );
              })}
            </div>
          </Section>
        );
      })}
    </div>
  );
}
