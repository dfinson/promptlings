import * as React from "react";
import { Bell, ChevronRight, Columns3, Inbox as InboxIcon, Activity as ActivityIcon, Coins, FileSearch, GitPullRequest, Menu, MessageSquare, Smartphone, Target } from "lucide-react";
import logoUrl from "@/assets/cohortex-logo.svg";
import { captureKey, getKey, onUnauthorized, setKey } from "@/lib/api";
import { AppCtx, useApp, useProvider, type Panel } from "@/lib/ctx";
import { ago, when } from "@/lib/format";
import { arr, cn, obj, plural, str } from "@/lib/utils";
import { entries, entryOf, fileNeeds, hostName, inboxItems, laneById, nameOf, type State } from "@/lib/model";
import { TooltipProvider, Tip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Count } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Input, Textarea } from "@/components/ui/misc";
import { BoardView } from "@/views/board";
import { InboxView, NeedPanel, FileNeedPanel } from "@/views/inbox";
import { LanePanel } from "@/views/lane";
import { FocusView } from "@/views/focus";
import { ChangesView, CrPanel } from "@/views/changes";
import { ActivityView } from "@/views/activity";
import { SpendView } from "@/views/spend";
import { ReviewsView } from "@/views/reviews";
import { PhoneView, portMovedText } from "@/views/phone";
import { CopyButton, Time } from "@/views/common";

// The floating chat opens from more than one place (the button and Foreman's status in the header).
const OPEN_CHAT = "cohortex-open-chat";
const openChat = () => window.dispatchEvent(new Event(OPEN_CHAT));

// Phone access states worth a notification: the tunnel needs a sign-in, access ends soon, or it ended within the last two hours.
function phoneNotice(phone: any): string | null {
  if (!phone) return null;
  if (phone.signInNeeded) return "Phone access needs you to sign in to the tunnel provider";
  const until = Date.parse(str(phone.until));
  if (!until) return null;
  const left = until - Date.now();
  if (phone.on && left > 0 && left < 15 * 60000) return `Phone access ends at ${when(phone.until)}`;
  if (!phone.on && left <= 0 && left > -2 * 3600000) return `Phone access ended ${ago(phone.until)}`;
  return null;
}
const repoWord = (s: State | null, repo: string) => { const e = entryOf(s, repo); return e ? nameOf(e) : repo.split(/[\\/]/).filter(Boolean).pop() || ""; };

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
        <ChatWithForeman />
        <div aria-live="polite" className="pointer-events-none fixed bottom-24 right-4 z-[60] flex w-[min(28rem,calc(100vw-2rem))] flex-col gap-2">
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
      <Logo className="h-9 self-start" />
      <h1 className="text-2xl font-semibold">This page needs its key</h1>
      <p className="text-muted-foreground">Open the Foreman dashboard from the address Foreman gave you, or paste the page key from Foreman's dashboard settings.</p>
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
  React.useEffect(() => { document.title = `${title}, Cohortex Foreman`; }, [title]);
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <Nav route={route} onPick={() => {}} />
      </aside>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" title="Cohortex Foreman" className="p-0">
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
        <main className="min-w-0 flex-1 px-4 pb-24 pt-6 lg:px-8">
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
  const hosts = Object.entries(obj(s?.footer?.hosts) || {}).filter(([, n]) => Number(n) > 0);
  const seen = str(obj(s?.footer?.foreman)?.lastChecked);
  return (
    <div className="flex h-full flex-col">
      <Tip content="Cohortex: collective intelligence, engineered execution. This is Foreman's dashboard." side="right">
        <a
          href="#board"
          aria-label="Cohortex Foreman, open the Board"
          onClick={(e) => { e.preventDefault(); e.currentTarget.blur(); go("board"); onPick(); }}
          className="tap flex h-16 items-center gap-3 border-b border-border px-5 hover:bg-accent/40"
        >
          <Logo className="h-6" />
          <span className="text-base font-medium text-muted-foreground">Foreman</span>
        </a>
      </Tip>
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
        <Tip content="Lanes by state, counted the same way as the board. Opens the Board." side="right">
          <button type="button" onClick={() => { go("board"); onPick(); }} className="tap block w-full rounded-md text-left text-base text-foreground hover:underline">{str(counts?.text) || "No lanes yet"}</button>
        </Tip>
        {hosts.length ? (
          <Tip content="Running lanes connected to the dashboard, by the app each one runs in. Opens the Board." side="right">
            <button type="button" onClick={() => { go("board"); onPick(); }} className="tap mt-1 block w-full rounded-md text-left hover:underline">{hosts.map(([h, n]) => `${n} in ${hostName(h)}`).join(", ")}</button>
          </Tip>
        ) : null}
        <p className="mt-1">{seen ? <>Foreman last checked in <Time at={seen}>{ago(seen)}</Time></> : "Foreman has not checked in yet"}</p>
      </div>
    </div>
  );
}

function ForemanStatus() {
  const { s } = useApp();
  const f = obj(s?.footer?.foreman) || {};
  const online = f.online === true;
  const last = str(f.lastChecked);
  const tip = `${last ? `Foreman last checked in ${ago(last)}` : "Foreman has not checked in since this dashboard started"}${online ? "" : ". It counts as offline after 2 minutes without a check-in"}. Opens Chat with Foreman.`;
  return (
    <Tip content={tip}>
      <button type="button" onClick={openChat} aria-label={`${online ? "Foreman online" : "Foreman offline"}, open Chat with Foreman`} className="tap flex items-center gap-2 rounded-md px-2 py-1 text-base hover:bg-accent">
        <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", online ? "bg-emerald-400" : "bg-muted-foreground")} />
        <span className="hidden sm:inline">{online ? "Foreman online" : "Foreman offline"}</span>
      </button>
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
  const notice = phoneNotice(phone);
  const n = items.length + own.length + (moved ? 1 : 0) + (notice ? 1 : 0);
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
          {notice ? (
            <li>
              <Tip content="Opens Phone access" side="left">
                <button type="button" className="tap w-full px-4 py-3 text-left text-base hover:bg-accent" onClick={() => { setShown(false); go("phone"); }}>
                  {notice}
                </button>
              </Tip>
            </li>
          ) : null}
          {items.map((i) => {
            const lane = laneById(s, i.lane);
            const where = repoWord(s, str(i.repo || lane?.repo));
            return (
              <li key={i.lane}>
                <Tip content="Opens this item with its actions" side="left">
                  <button type="button" className="tap flex w-full flex-col gap-0.5 px-4 py-3 text-left hover:bg-accent" onClick={() => { setShown(false); open({ kind: "need", lane: i.lane }); }}>
                    <span className="text-base text-foreground">{str(i.title) || str(lane?.title) || i.lane}</span>
                    <span className="text-sm text-muted-foreground">{[str(i.word), where].filter(Boolean).join(", ")}, <Time at={i.at} focusable={false}>{ago(i.at)}</Time></span>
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
                  <span className="text-sm text-muted-foreground">{[str(x.item.word) || str(x.item.kind), repoWord(s, x.repo)].filter(Boolean).join(", ")}{x.item.since || x.item.at ? <>, <Time at={x.item.since || x.item.at} focusable={false}>{ago(x.item.since || x.item.at)}</Time></> : null}</span>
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

function Logo({ className }: { className?: string }) {
  return <img src={logoUrl} alt="Cohortex" className={cn("w-auto shrink-0", className)} />;
}

function ChatWithForeman() {
  const { s, offline, send } = useApp();
  const [shown, setShown] = React.useState(false);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const repos = entries(s).filter((e) => e.status === "ok");
  const [picked, setPicked] = React.useState("");
  React.useEffect(() => {
    const show = () => setShown(true);
    window.addEventListener(OPEN_CHAT, show);
    return () => window.removeEventListener(OPEN_CHAT, show);
  }, []);
  const f = obj(s?.footer?.foreman) || {};
  const waiting = arr(s?.requests).filter((r: any) => str(obj(r.request)?.request || r.request) === "ask" && !str(r.lane || obj(r.request)?.lane));
  const repo = repos.some((e) => e.key === picked) ? picked : repos[0]?.key || "";
  const reason = offline ? "The dashboard cannot reach Foreman's server right now"
    : !repo ? "Foreman has not reported a repository yet, so there is nowhere to send this"
    : !text.trim() ? "Type a message first"
    : busy ? "Sending" : null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason) return;
    setBusy(true);
    const ok = await send({ request: "ask", repo, text: text.trim() });
    setBusy(false);
    if (ok) { setText(""); setShown(false); }
  };
  return (
    <>
      <Button
        className="fixed bottom-6 right-6 z-[55] h-12 rounded-full px-5 shadow-lg shadow-black/40"
        aria-label="Chat with Foreman"
        tip="Send Foreman a message. It answers in its own session."
        onClick={openChat}
      >
        <MessageSquare /> <span className="hidden sm:inline">Chat with Foreman</span>
      </Button>
      <Sheet open={shown} onOpenChange={setShown}>
        {shown ? (
          <SheetContent title="Chat with Foreman" description="Your message goes to Foreman, which picks it up at its next check-in and replies in its session.">
            <form className="flex flex-col gap-4" onSubmit={submit}>
              {repos.length > 1 ? (
                <label className="flex flex-col gap-2 text-sm text-muted-foreground">
                  Repository
                  <Tip content="The repository this message is about">
                    <select aria-label="Repository" className="tap h-10 rounded-md border border-input bg-background px-3 text-base text-foreground" value={repo} onChange={(e) => setPicked(e.target.value)}>
                      {repos.map((e) => <option key={e.key} value={e.key}>{nameOf(e)}</option>)}
                    </select>
                  </Tip>
                </label>
              ) : null}
              <label className="flex flex-col gap-2 text-sm text-muted-foreground">
                Message
                <Textarea aria-label="Message to Foreman" rows={6} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask a question or give Foreman an instruction" />
              </label>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-muted-foreground">{text.length} of 1000</span>
                <Button type="submit" reason={reason} tip="Sends this message to Foreman">Send</Button>
              </div>
            </form>
            <section className="mt-6 space-y-3 border-t border-border pt-4 text-base">
              <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">Waiting for Foreman</h3>
              {waiting.length ? (
                <ul className="space-y-2">
                  {waiting.map((r: any) => (
                    <li key={str(r.id)} className="space-y-1 rounded-md border px-3 py-2">
                      <p className="break-words">{str(obj(r.request)?.text || r.text || r.displayPrompt).replace(/^Dashboard: /, "")}</p>
                      <p className="text-sm text-muted-foreground">Sent <Time at={r.at}>{ago(r.at)}</Time>{str(r.repo) ? `, about ${repoWord(s, str(r.repo))}` : ""}</p>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground">Nothing waiting. Foreman has read every message you sent.</p>}
              <p className="text-muted-foreground">Foreman answers in its own session{str(f.harness) ? ` in ${hostName(f.harness)}` : ""}, not on this page.</p>
              {str(f.sessionId) ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">Foreman's session</span>
                  <span className="break-all font-mono text-sm">{str(f.sessionId)}</span>
                  <CopyButton text={str(f.sessionId)} label="Copy" tip="Copies Foreman's session identifier so you can find or resume that session" />
                </div>
              ) : null}
            </section>
          </SheetContent>
        ) : null}
      </Sheet>
    </>
  );
}
