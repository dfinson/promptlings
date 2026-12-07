import * as React from "react";
import { Bell, ChevronRight, CircleDot, Columns3, Inbox as InboxIcon, Activity as ActivityIcon, Coins, FileSearch, GitPullRequest, Menu, Smartphone, Target } from "lucide-react";
import { captureKey, getKey, onUnauthorized, setKey } from "@/lib/api";
import { AppCtx, useApp, useProvider, type Panel } from "@/lib/ctx";
import { ago } from "@/lib/format";
import { cn, obj, plural, str } from "@/lib/utils";
import { fileNeeds, inboxItems, laneById } from "@/lib/model";
import { TooltipProvider, Tip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Count } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Input } from "@/components/ui/misc";
import { BoardView } from "@/views/board";
import { InboxView, NeedPanel, FileNeedPanel } from "@/views/inbox";
import { LanePanel } from "@/views/lane";
import { FocusView } from "@/views/focus";
import { ChangesView, CrPanel } from "@/views/changes";
import { ActivityView } from "@/views/activity";
import { SpendView } from "@/views/spend";
import { ReviewsView } from "@/views/reviews";
import { PhoneView, portMovedText } from "@/views/phone";

type Route = "board" | "inbox" | "focus" | "changes" | "activity" | "spend" | "reviews" | "phone";
const NAV: { section: string; items: { route: Route; label: string; icon: React.ElementType; tip: string }[] }[] = [
  {
    section: "Lanes",
    items: [
      { route: "board", label: "Board", icon: Columns3, tip: "Every lane Foreman runs, by phase or by lane history" },
      { route: "inbox", label: "Inbox", icon: InboxIcon, tip: "Decisions and blocked lanes waiting on you" },
      { route: "focus", label: "Focus", icon: Target, tip: "What to do next across reviews, your changes and work items" },
    ],
  },
  {
    section: "Delivery",
    items: [
      { route: "changes", label: "Change requests", icon: GitPullRequest, tip: "Open pull requests with their checks and approvals" },
      { route: "activity", label: "Activity", icon: ActivityIcon, tip: "What Foreman and its lanes did, newest first" },
      { route: "spend", label: "Spend", icon: Coins, tip: "What lanes and Foreman cost, read from CodeBurn on this computer" },
      { route: "reviews", label: "Reviews", icon: FileSearch, tip: "Specification and code review sites your lanes are serving" },
    ],
  },
  { section: "Setup", items: [{ route: "phone", label: "Phone access", icon: Smartphone, tip: "Reach this dashboard from your phone through a private tunnel" }] },
];
const ROUTES = NAV.flatMap((g) => g.items.map((i) => i.route));
const routeOf = (): Route => {
  const h = location.hash.replace(/^#\/?/, "");
  return (ROUTES as string[]).includes(h) ? (h as Route) : "board";
};

export function App() {
  const [locked, setLocked] = React.useState(false);
  const [route, setRoute] = React.useState<Route>(() => {
    setKey(captureKey());
    return routeOf();
  });
  const [panel, setPanel] = React.useState<Panel>(null);
  const go = React.useCallback((r: string) => {
    if (location.hash !== `#${r}`) location.hash = r;
    setRoute(routeOf());
  }, []);
  const { value, toasts, setOffline, reload } = useProvider(go, panel, setPanel);

  React.useEffect(() => {
    onUnauthorized(() => setLocked(true));
    const onHash = () => setRoute(routeOf());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  React.useEffect(() => {
    if (locked) return;
    reload();
    let timer = 0;
    let offline = 0;
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reload, 150);
    };
    const events = new EventSource(`/events?key=${encodeURIComponent(getKey())}`);
    events.addEventListener("hello", () => { window.clearTimeout(offline); setOffline(false); soon(); });
    events.addEventListener("state", soon);
    events.onerror = () => {
      window.clearTimeout(offline);
      offline = window.setTimeout(() => setOffline(true), 10000);
    };
    // Relative times on the page age between pushes.
    const tick = window.setInterval(reload, 30000);
    return () => { events.close(); window.clearTimeout(timer); window.clearTimeout(offline); window.clearInterval(tick); };
  }, [locked, reload, setOffline]);

  if (locked) return <TooltipProvider><Locked onKey={(k) => { setKey(k); try { localStorage.setItem("foreman-page-key", k); } catch {} setLocked(false); }} /></TooltipProvider>;

  return (
    <AppCtx.Provider value={value}>
      <TooltipProvider>
        <Shell route={route} />
        <PanelHost />
        <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(28rem,calc(100vw-2rem))] flex-col gap-2">
          {toasts.map((t) => (
            <div key={t.id} role="status" className={cn("pointer-events-auto rounded-lg border bg-card px-4 py-3 text-base shadow-lg", t.tone === "error" ? "border-red-500/50 text-red-200" : "border-border text-foreground")}>
              {t.text}
            </div>
          ))}
        </div>
      </TooltipProvider>
    </AppCtx.Provider>
  );
}

function Locked({ onKey }: { onKey: (k: string) => void }) {
  const [v, setV] = React.useState("");
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-semibold">This page needs its key</h1>
      <p className="text-muted-foreground">Open the dashboard from the address Foreman gave you, or paste the page key from Foreman's dashboard settings.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (v.trim()) onKey(v.trim()); }}>
        <Input aria-label="Page key" value={v} onChange={(e) => setV(e.target.value)} placeholder="Page key" />
        <Button type="submit" tip="Opens the dashboard with this key">Open</Button>
      </form>
    </main>
  );
}

function Shell({ route }: { route: Route }) {
  const { s, offline } = useApp();
  const [navOpen, setNavOpen] = React.useState(false);
  const title = NAV.flatMap((g) => g.items).find((i) => i.route === route)?.label ?? "Board";
  React.useEffect(() => { document.title = `${title}, Foreman`; }, [title]);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <Nav route={route} onPick={() => {}} />
      </aside>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" title="Foreman" className="p-0">
          <Nav route={route} onPick={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" tip="Open navigation" onClick={() => setNavOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-xl font-semibold">{title}</h1>
          {offline ? <span className="text-base text-amber-300">Reconnecting to the dashboard</span> : null}
          <ForemanStatus />
          <BellButton />
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-8">
          {!s ? <p className="text-muted-foreground">Reading the dashboard state</p> : <RouteView route={route} />}
        </main>
      </div>
    </div>
  );
}

function RouteView({ route }: { route: Route }) {
  switch (route) {
    case "inbox": return <InboxView />;
    case "focus": return <FocusView />;
    case "changes": return <ChangesView />;
    case "activity": return <ActivityView />;
    case "spend": return <SpendView />;
    case "reviews": return <ReviewsView />;
    case "phone": return <PhoneView />;
    default: return <BoardView />;
  }
}

function Nav({ route, onPick }: { route: Route; onPick: () => void }) {
  const { s, go } = useApp();
  const needs = inboxItems(s).length + fileNeeds(s).length;
  const counts = obj(s?.footer?.counts);
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 border-b border-border px-5">
        <CircleDot className="h-5 w-5 text-primary" />
        <span className="text-lg font-semibold">Foreman</span>
      </div>
      <nav aria-label="Pages" className="scroll-thin flex-1 overflow-y-auto px-3 py-4">
        {NAV.map((g) => (
          <div key={g.section} className="mb-5">
            <div className="px-3 pb-2 text-sm font-medium uppercase tracking-wide text-muted-foreground">{g.section}</div>
            <ul className="flex flex-col gap-1">
              {g.items.map((i) => {
                const Icon = i.icon;
                const active = i.route === route;
                return (
                  <li key={i.route}>
                    <Tip content={i.tip} side="right">
                      <a
                        href={`#${i.route}`}
                        aria-current={active ? "page" : undefined}
                        onClick={(e) => { e.preventDefault(); e.currentTarget.blur(); go(i.route); onPick(); }}
                        className={cn("tap flex items-center gap-3 rounded-md px-3 py-2 text-base transition-colors", active ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
                      >
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="flex-1">{i.label}</span>
                        {i.route === "inbox" && needs ? <Count n={needs} tone="red" /> : null}
                      </a>
                    </Tip>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-border px-5 py-4 text-sm text-muted-foreground">
        <Tip content="Lanes by state, counted the same way as the board">
          <p tabIndex={0} className="text-base text-foreground">{str(counts?.text) || "No lanes yet"}</p>
        </Tip>
      </div>
    </div>
  );
}

function ForemanStatus() {
  const { s } = useApp();
  const f = obj(s?.footer?.foreman) || {};
  const online = f.online === true;
  const last = str(f.lastChecked);
  const tip = last ? `Foreman last checked in ${ago(last)}` : "Foreman has not checked in since this dashboard started";
  return (
    <Tip content={tip}>
      <span tabIndex={0} role="status" className="flex items-center gap-2 rounded-md px-2 py-1 text-base">
        <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", online ? "bg-emerald-400" : "bg-muted-foreground")} />
        <span className="hidden sm:inline">{online ? "Foreman online" : "Foreman offline"}</span>
        <span className="sr-only sm:hidden">{online ? "Foreman online" : "Foreman offline"}</span>
      </span>
    </Tip>
  );
}

function BellButton() {
  const { s, open, go } = useApp();
  const [shown, setShown] = React.useState(false);
  const items = inboxItems(s);
  const own = fileNeeds(s);
  const phone = obj(s?.footer?.phone);
  const moved = portMovedText(phone);
  const n = items.length + own.length + (moved ? 1 : 0);
  return (
    <Popover open={shown} onOpenChange={setShown}>
      <Tip content={n ? `${plural(n, "notification")}` : "No notifications"}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={n ? `Notifications, ${n}` : "Notifications"} className="relative">
            <Bell className="h-5 w-5" />
            {n ? <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-sm font-semibold leading-none text-white">{n}</span> : null}
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent>
        <div className="border-b border-border px-4 py-3 text-base font-semibold">Notifications</div>
        <ul className="scroll-thin max-h-[60vh] overflow-y-auto">
          {moved ? (
            <li>
              <Tip content="Opens Phone access" side="left">
                <button type="button" className="tap w-full px-4 py-3 text-left text-base hover:bg-accent" onClick={() => { setShown(false); go("phone"); }}>
                  {moved}
                </button>
              </Tip>
            </li>
          ) : null}
          {items.map((i) => {
            const lane = laneById(s, i.lane);
            return (
              <li key={i.lane}>
                <Tip content="Opens this item with its actions" side="left">
                  <button type="button" className="tap flex w-full flex-col gap-0.5 px-4 py-3 text-left hover:bg-accent" onClick={() => { setShown(false); open({ kind: "need", lane: i.lane }); }}>
                    <span className="text-base text-foreground">{str(i.title) || str(lane?.title) || i.lane}</span>
                    <span className="text-sm text-muted-foreground">{str(i.word)}, {ago(i.at)}</span>
                  </button>
                </Tip>
              </li>
            );
          })}
          {own.map((x) => (
            <li key={x.key}>
              <Tip content="Opens this item with its actions" side="left">
                <button type="button" className="tap flex w-full flex-col gap-0.5 px-4 py-3 text-left hover:bg-accent" onClick={() => { setShown(false); open({ kind: "file", key: x.key }); }}>
                  <span className="text-base text-foreground">{str(x.item.title) || str(x.item.lane)}</span>
                  <span className="text-sm text-muted-foreground">{str(x.item.word) || str(x.item.kind)}</span>
                </button>
              </Tip>
            </li>
          ))}
          {!n ? <li className="px-4 py-6 text-base text-muted-foreground">Nothing needs you.</li> : null}
        </ul>
        {items.length + own.length ? (
          <Tip content="Shows everything that needs you" side="left">
            <button type="button" className="tap flex w-full items-center justify-between border-t border-border px-4 py-3 text-base text-primary hover:bg-accent" onClick={() => { setShown(false); go("inbox"); }}>
              Open the Inbox <ChevronRight className="h-4 w-4" />
            </button>
          </Tip>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function PanelHost() {
  const { panel, open } = useApp();
  const close = (v: boolean) => { if (!v) open(null); };
  return (
    <Sheet open={Boolean(panel)} onOpenChange={close}>
      {panel?.kind === "lane" ? <LanePanel id={panel.id} /> : null}
      {panel?.kind === "need" ? <NeedPanel lane={panel.lane} /> : null}
      {panel?.kind === "file" ? <FileNeedPanel needKey={panel.key} /> : null}
      {panel?.kind === "cr" ? <CrPanel repo={panel.repo} num={panel.num} /> : null}
    </Sheet>
  );
}
