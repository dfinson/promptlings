import * as React from "react";
import { Clock, MonitorSmartphone, Power, Smartphone, X } from "lucide-react";
import { getJson, postJson } from "@/lib/api";
import { useApp } from "@/lib/ctx";
import { ago, duration, full, parse, untilText, when } from "@/lib/format";
import { arr, obj, str } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, Section } from "@/components/ui/misc";
import { Hint, Row, Time } from "./common";

// The bell and the page share this sentence, so the user reads the same words in both places.
export function portMovedText(phone: any): string | null {
  const moved = obj(phone?.portMoved);
  if (!moved || moved.to == null) return null;
  return `Phone access moved to port ${moved.to} because ${moved.from} was in use`;
}

const ACTION_WORD: Record<string, string> = { start: "start phone access", stop: "stop phone access", extend: "extend phone access", code: "show a pairing code", unpair: "unpair the device" };

export function PhoneView() {
  const { s, offline, toast } = useApp();
  const [st, setSt] = React.useState<any>(null);
  const [code, setCode] = React.useState<any>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [, tick] = React.useState(0);

  const load = React.useCallback(async () => {
    const r = await getJson("/api/phone");
    if (r.status === 200 && r.json) {
      setSt(r.json);
      if (!r.json.on || !r.json.code) setCode(null);
    } else if (r.status === 0) setError("The dashboard did not answer. It tries again every 10 seconds.");
    else if (r.status !== 401) setError("Phone access is not running in this dashboard. Restart the dashboard from Foreman, then open this page again.");
  }, []);
  React.useEffect(() => {
    load();
    const t = window.setInterval(() => { if (!document.hidden) load(); tick((n) => n + 1); }, 10000);
    return () => window.clearInterval(t);
  }, [load]);
  // The live update carries footer.phone, so pairing, unpairing and expiry show without waiting for the next poll.
  const footerSig = JSON.stringify(s?.footer?.phone ?? null);
  React.useEffect(() => { load(); }, [footerSig, load]);

  const act = async (action: string, body?: Record<string, unknown>) => {
    if (busy) return;
    setBusy(action);
    setError(null);
    const r = await postJson(`/api/phone/${action}`, body ?? {});
    setBusy(null);
    if (r.status === 0) { setError(`The dashboard did not answer, so it could not ${ACTION_WORD[action]}. Try again once it reconnects.`); return; }
    if (r.status < 200 || r.status >= 300) {
      setError(friendly(str(r.json?.message), action));
      if (typeof r.json?.on === "boolean") setSt(r.json);
      return;
    }
    if (action === "code") setCode(r.json);
    else if (typeof r.json?.on === "boolean") setSt(r.json);
    if (action === "stop") setCode(null);
    if (action === "unpair") toast("Device unpaired. It needs a new code to come back.", "ok");
    await load();
  };

  const notice = error ? <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-200">{error}</p> : null;
  if (!st) return <Section title="Phone access">{notice ?? <Empty>Reading phone access.</Empty>}</Section>;

  const why = offline ? "The dashboard is offline. Phone access can be changed once it reconnects." : busy ? "Another phone access request is still running." : null;
  const btn = (action: string, label: string, opts: { variant?: any; icon?: React.ElementType; body?: Record<string, unknown>; reason?: string | null; tip: string; size?: any } = { tip: "" }) => {
    const Icon = opts.icon;
    return (
      <Button variant={opts.variant} size={opts.size} reason={opts.reason ?? why} tip={opts.tip} onClick={() => act(action, opts.body)}>
        {Icon ? <Icon className="size-4" aria-hidden /> : null}
        {busy === action ? `${label}, working` : label}
      </Button>
    );
  };
  const moved = obj(st.portMoved);
  const movedNote = moved ? <p className="text-muted-foreground">Port {moved.from} was in use by another program, so phone access chose a free port. Scan the code again if your phone used the old address.</p> : null;
  const signIn = st.signInNeeded ? (
    <p role="alert" className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-amber-200">
      This computer's tunnel sign-in has lapsed. Run <span className="font-mono">devtunnel user login</span> with the Microsoft account that owns this computer's tunnel, then start phone access again.
    </p>
  ) : null;
  const portLine = st.port ? <p className="text-base font-medium">Listening on port <Hint tip="The second port on this computer that phone access uses. The tunnel forwards only to it." className="font-mono">{st.port}</Hint></p> : null;
  const pairings = arr(st.pairings);
  const liveCode = code && (parse(code.expires) ?? 0) > Date.now() ? code : null;
  const atLongest = parse(st.until) !== null && parse(st.longest) !== null && (parse(st.until) as number) >= (parse(st.longest) as number);

  return (
    <div className="space-y-8">
      <Section title="Phone access" action={<Badge tone={st.on ? "emerald" : "muted"} tip={st.on ? "A paired phone can reach this dashboard through the tunnel" : "No phone can reach this dashboard. Start phone access to open the tunnel."}>{st.on ? "On" : "Off"}</Badge>}>
        {notice}
        {signIn}
        <div className="space-y-3 rounded-lg border bg-card p-4">
          {portLine}
          {movedNote}
          {st.portError ? (
            <p role="alert" className="text-amber-200">Phone access could not open a port on this computer, not even a free one. Close programs you do not need, then restart the dashboard from Foreman.</p>
          ) : null}
          {st.on ? (
            <>
              <p className="text-base">Phone access is on until <Time at={st.until}>{untilText(st.until)}</Time>. The tunnel lets only your Microsoft account in.</p>
              <p className="text-muted-foreground">Your phone can see the Board, Inbox and lane details, approve, answer, retry and defer, and copy ready messages. Only this computer can open a lane's session, pair or unpair devices and start or stop phone access.</p>
              {st.url ? <p className="text-muted-foreground">Tunnel address: <Hint tip="The dev tunnel's public address. Only your Microsoft account can open it." className="break-all font-mono">{str(st.url)}</Hint></p> : null}
              <div className="flex flex-wrap gap-2">
                {btn("stop", "Stop phone access", { variant: "outline", icon: Power, tip: "Closes the tunnel at once. Paired phones stay paired for next time." })}
                {btn("extend", "Extend to 7 days", { variant: "ghost", icon: Clock, tip: "Keeps phone access on for 7 days from now", reason: why ?? (atLongest ? "Phone access has reached its longest span of 30 days. Stop and start it again to begin a new span." : null) })}
              </div>
            </>
          ) : (
            <>
              <p className="text-base">Phone access is off. Starting it opens a second port on this computer and a Microsoft dev tunnel to that port alone, restricted to your Microsoft account. It lasts 24 hours, can be extended to 7 days, and never longer than 30.</p>
              {st.endedAt ? <p className="text-muted-foreground">Phone access ended at <Time at={st.endedAt}>{untilText(st.endedAt)}</Time>{st.endReason === "expired" ? ", when its time ran out" : st.endReason === "stopped" ? ", when you stopped it" : ""}. Its tunnel was deleted.</p> : null}
              <div className="flex flex-wrap gap-2">
                {btn("start", "Start phone access", { icon: Smartphone, tip: "Opens the tunnel for your Microsoft account for 24 hours", reason: why ?? (st.portError ? "No port is open for phone access. Restart the dashboard from Foreman first." : null) })}
              </div>
            </>
          )}
        </div>
      </Section>

      {st.on ? (
        <Section title="Pair a phone">
          <div className="rounded-lg border bg-card p-4">
            {liveCode ? (
              <div className="flex flex-wrap items-start gap-6">
                <img className="size-48 rounded-md bg-white p-2" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(str(liveCode.qr))}`} alt={`QR code for the phone access address with pairing code ${str(liveCode.code)}`} />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-base font-medium">The code is valid for 5 minutes and works once.</p>
                  <p>Scan it with your phone's camera and sign in with the Microsoft account that owns this computer's tunnel.</p>
                  <p>Or type this code on the phone: <span className="font-mono text-2xl tracking-widest">{str(liveCode.code)}</span></p>
                  <p className="text-muted-foreground">Expires at <Time at={liveCode.expires}>{when(liveCode.expires)}</Time>.</p>
                  {btn("code", "New code", { variant: "outline", icon: MonitorSmartphone, tip: "Replaces this code with a fresh one" })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p>Show a QR code to scan with your phone, or a code to type on it. A code works once within 5 minutes.</p>
                {btn("code", "Show pairing code", { icon: MonitorSmartphone, tip: "Shows a one-time code and its QR code" })}
              </div>
            )}
          </div>
        </Section>
      ) : null}

      <Section title="Paired devices" count={pairings.length || undefined}>
        {pairings.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-lg border bg-card">
            {pairings.map((p) => (
              <Row
                key={str(p.id)}
                icon={Smartphone}
                title={str(p.name) || "Phone"}
                meta={[<Time key="seen" at={p.lastSeen}>{`Last seen ${ago(p.lastSeen)}`}</Time>, <Hint key="expires" tip={full(p.expires) ? `Unpairs itself on ${full(p.expires)}. Each use pushes this back.` : undefined}>{`expires in ${duration(Math.max(0, (parse(p.expires) ?? 0) - Date.now()))} unless used`}</Hint>]}
                action={btn("unpair", "Unpair", { variant: "outline", size: "sm", icon: X, body: { id: str(p.id) }, tip: "Removes this device. It needs a new code to come back." })}
              />
            ))}
          </ul>
        ) : <Empty>No phone is paired. A pairing lasts until you unpair it or it goes 30 days unused.</Empty>}
      </Section>
    </div>
  );
}

// Server messages can carry system error codes; the page says what happened and what to do instead.
function friendly(message: string, action: string): string {
  if (/EADDRINUSE|address already in use/i.test(message)) return "The phone port is in use and no free port could be found. Restart the dashboard from Foreman, then try again.";
  if (/devtunnel/i.test(message) && /not found|ENOENT/i.test(message)) return "The devtunnel tool is not installed on this computer. Rerun npx cohortex to install it, then start phone access again.";
  if (/sign.?in|login/i.test(message)) return "This computer's tunnel sign-in has lapsed. Run devtunnel user login, then try again.";
  if (message && !/^E[A-Z]+\b|^Error:/.test(message) && /[.!?]$/.test(message)) return message;
  return `The dashboard could not ${ACTION_WORD[action] ?? "do that"}. Try again, and if it keeps failing restart the dashboard from Foreman.`;
}
