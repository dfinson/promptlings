import * as React from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Copy, ExternalLink, Hand, Loader2, PauseCircle, RotateCw } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { credits, full } from "@/lib/format";
import { arr, cn, endless, num, obj, str } from "@/lib/utils";
import { VERBS, laneStateBadge } from "@/lib/model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/sheet";
import { Tip } from "@/components/ui/tooltip";

const ICONS: Record<string, React.ElementType> = {
  pause: PauseCircle,
  done: CheckCircle2,
  queued: Clock,
  recovering: RotateCw,
  outside: AlertTriangle,
  hand: Hand,
  working: Loader2,
};

// What each lane state means and whether it needs the person.
function stateTip(l: any, icon: string) {
  const a = obj(l.attention) || {};
  switch (icon) {
    case "pause":
      return a.disconnected && a.cause ? `Stopped because ${endless(a.cause)}. Open the lane to check its session.` : "No report from the lane for 20 minutes or more. Open the lane to check its session.";
    case "done":
      return "Finished. Nothing more is needed from you.";
    case "queued":
      return "Waiting for a lane it depends on to merge. Foreman starts it then.";
    case "recovering":
      return `Hit a problem and is handling it on its own${a.cause ? `: ${endless(a.cause)}` : ""}. Nothing needs you unless it asks.`;
    case "outside":
      return "Needs something done outside the lane's session. The Inbox says what.";
    case "hand":
      return str(a.category) === "authorization" ? "Waiting for your approval. Answer it in the Inbox." : "Waiting for your decision. Answer it in the Inbox.";
    default:
      return "Moving on its own. Nothing is needed from you.";
  }
}

// Inside a button, pass focusable={false} so the button stays the only keyboard stop.
export function StateBadge({ lane, focusable = true }: { lane: any; focusable?: boolean }) {
  const b = laneStateBadge(lane);
  const Icon = ICONS[b.icon] || Loader2;
  return (
    <Badge tone={b.tone} tip={stateTip(lane, b.icon)} focusable={focusable}>
      <Icon aria-hidden />
      {b.word}
    </Badge>
  );
}

// Text that explains itself in a tooltip. Inside a button, pass focusable={false}.
export function Hint({ tip, children, className, focusable = true }: { tip: React.ReactNode; children: React.ReactNode; className?: string; focusable?: boolean }) {
  if (!tip) return <span className={className}>{children}</span>;
  return (
    <Tip content={tip}>
      <span tabIndex={focusable ? 0 : undefined} className={className}>{children}</span>
    </Tip>
  );
}

// A short or relative time with the full local date and time in its tooltip.
export function Time({ at, children, className, focusable = true }: { at: unknown; children: React.ReactNode; className?: string; focusable?: boolean }) {
  return <Hint tip={full(at)} className={className} focusable={focusable}>{children}</Hint>;
}

const money = (spend: any, n: unknown) => `${str(obj(spend?.currency)?.symbol) || "$"}${(num(n) || 0).toFixed(2)}`;
const marked = (text: string, est: unknown) => (est ? `${text} estimated` : text);

// One lane's spend in words, or null when CodeBurn has nothing matched to it.
export function laneSpend(spend: any, id: string): string | null {
  if (spend?.status === "missing") return "CodeBurn not installed";
  const c = obj(obj(spend?.lanes)?.[id]);
  if (!c || !c.matched) return null;
  const parts: string[] = [];
  if (num(c.credits) || c.unit === "credits") parts.push(marked(`${credits(c.credits)} Copilot credits`, c.creditsEstimated));
  if (num(c.money)) parts.push(marked(`${money(spend, c.money)} on Claude Code`, c.moneyEstimated));
  return parts.length ? parts.join(" and ") : "No cost recorded";
}

export function OpenInSession({ lane, repo, primary }: { lane: string; repo: string; primary?: boolean }) {
  const { send } = useApp();
  return (
    <Button variant={primary ? "default" : "outline"} tip="Asks Foreman to bring this lane's session to the front on this computer" onClick={() => send({ request: "resume-lane", repo, lane })}>
      Open in session
    </Button>
  );
}

// Other lanes named by this one (waits on, blocks, depends on), each opening its own panel.
export function LaneLinks({ lanes }: { lanes: any[] }) {
  const { open, s } = useApp();
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
      {lanes.map((d: any) => {
        const id = str(d?.id ?? d);
        const known = arr(s?.lanes).find((l: any) => str(l.id) === id);
        const title = str(d?.title) || str(known?.title) || id;
        const text = `${title}${d?.merged ? " (merged)" : ""}`;
        return known ? (
          <Tip key={id} content="Opens this lane's details">
            <button type="button" onClick={(e) => { e.stopPropagation(); open({ kind: "lane", id }); }} className="tap text-left text-primary underline-offset-4 hover:underline">{text}</button>
          </Tip>
        ) : <Hint key={id} tip="This lane is no longer in Foreman's record, so it has no details to open">{text}</Hint>;
      })}
    </span>
  );
}

// A link that opens outside the dashboard, in a new tab.
export function ExtLink({ href, tip, children }: { href: string; tip: string; children: React.ReactNode }) {
  return (
    <Tip content={tip}>
      <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline">
        {children}
        <ExternalLink className="size-4" aria-hidden />
      </a>
    </Tip>
  );
}

// Copies text to the clipboard and says so.
export function CopyButton({ text, label = "Copy", tip = "Copies this text so you can paste it elsewhere" }: { text: string; label?: string; tip?: string }) {
  const { toast } = useApp();
  return (
    <Button
      variant="outline"
      size="sm"
      tip={tip}
      reason={text ? null : "There is no text to copy yet"}
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(text);
          toast("Copied");
        } catch {
          toast("The browser did not allow copying. Select the text and copy it instead.", "error");
        }
      }}
    >
      <Copy aria-hidden />
      {label}
    </Button>
  );
}

// Preformatted text a person may copy, such as a review request or a daily update.
export function CopyBlock({ text, label, tip }: { text: string; label?: string; tip?: string }) {
  return (
    <div className="space-y-2">
      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-background px-3 py-2 font-sans text-base">{text}</pre>
      <CopyButton text={text} label={label} tip={tip} />
    </div>
  );
}

export const OFFLINE_REASON = "The dashboard is offline. Requests can be sent again once it reconnects.";

// A button that sends one Foreman request after a confirmation naming what it writes and what it never does.
export function RequestButton({ verb, body, items, label, reason, variant = "outline", size }: { verb: string; body: Record<string, unknown>; items: string[]; label?: string; reason?: string | null; variant?: "default" | "outline" | "secondary"; size?: "default" | "sm" }) {
  const { send, offline } = useApp();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const v = VERBS[verb];
  const text = label || v?.label || verb;
  const off = offline ? OFFLINE_REASON : reason || null;
  return (
    <>
      <Button variant={variant} size={size} reason={off} tip={v ? `${v.writes} ${v.never}` : "Sends this request to Foreman after you confirm it"} onClick={(e) => { e.stopPropagation(); setOpen(true); }}>
        {text}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={text}
        description={v?.writes}
        footer={
          <>
            <Button variant="ghost" tip="Closes this without sending anything" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              reason={busy ? "Sending this request now" : null}
              tip="Sends this request to Foreman"
              onClick={async () => {
                setBusy(true);
                const ok = await send(body);
                setBusy(false);
                if (ok) setOpen(false);
              }}
            >
              {busy ? "Sending" : text}
            </Button>
          </>
        }
      >
        {v?.never ? <p className="text-muted-foreground">{v.never}</p> : null}
        {items.length ? (
          <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border bg-background px-3 py-2">
            {items.map((i) => <li key={i} className="break-words">{i}</li>)}
          </ul>
        ) : null}
      </Dialog>
    </>
  );
}

const TONE: Record<string, string> = { authorization: "text-blue-300", judgment: "text-amber-300", outside: "text-red-300", red: "text-red-300", amber: "text-amber-300", blue: "text-blue-300", emerald: "text-emerald-300", muted: "text-muted-foreground" };

// One list row. With onClick it is a button with a hover state and a chevron; without, it is plain text.
// Lead (a checkbox) and action (a button) sit beside the row, never inside its own button.
export function Row({ icon: Icon, tone = "muted", title, meta, onClick, lead, action, label, tip = "Opens its details beside this list" }: { icon?: React.ElementType; tone?: string; title: React.ReactNode; meta: React.ReactNode[]; onClick?: () => void; lead?: React.ReactNode; action?: React.ReactNode; label?: string; tip?: string }) {
  const body = (
    <>
      {Icon ? <Icon className={cn("mt-0.5 size-5 shrink-0", TONE[tone])} aria-hidden /> : null}
      <span className="min-w-0 flex-1">
        <span className="block break-words text-base text-foreground">{title}</span>
        <span className="block break-words text-sm text-muted-foreground">{meta.filter(Boolean).map((m, i) => <React.Fragment key={i}>{i ? ", " : ""}{m}</React.Fragment>)}</span>
      </span>
    </>
  );
  return (
    <li className="flex flex-wrap items-center gap-x-2 sm:flex-nowrap">
      {lead ? <span className="flex shrink-0 items-center self-stretch pl-4">{lead}</span> : null}
      {onClick ? (
        <Tip content={tip}>
          <button type="button" onClick={onClick} aria-label={label} className="tap flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
            {body}
            <ChevronRight className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </Tip>
      ) : (
        <div className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3">{body}</div>
      )}
      {action ? <span className="flex shrink-0 items-center gap-2 px-4 pb-3 sm:pb-0 sm:pl-0">{action}</span> : null}
    </li>
  );
}

export function Check({ checked, onChange, label, tip }: { checked: boolean; onChange: (v: boolean) => void; label: string; tip?: string }) {
  return (
    <Tip content={tip || (checked ? "Removes it from the selection" : "Adds it to the selection, so one request covers several")}>
      <label className="tap flex cursor-pointer items-center justify-center">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} className="size-5 cursor-pointer accent-[hsl(var(--primary))]" />
      </label>
    </Tip>
  );
}

export function Line({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={className ?? "text-base text-muted-foreground"}>{children}</p>;
}
