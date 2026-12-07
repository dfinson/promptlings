import * as React from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Clock, Hand, Loader2, PauseCircle, RotateCw } from "lucide-react";
import { useApp } from "@/lib/ctx";
import { credits } from "@/lib/format";
import { cn, num, obj, str } from "@/lib/utils";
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

export function StateBadge({ lane }: { lane: any }) {
  const b = laneStateBadge(lane);
  const Icon = ICONS[b.icon] || Loader2;
  return (
    <Badge tone={b.tone}>
      <Icon aria-hidden />
      {b.word}
    </Badge>
  );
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
