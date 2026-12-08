import * as React from "react";
import { ChevronDown, SendHorizontal, Wrench } from "lucide-react";
import { ago, when } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/misc";
import { Time } from "./common";

// One line of a conversation, whichever side it came from.
export type Turn = { key: string; at: string | null; who: "you" | "them" | "tool"; name?: string; text: string; status?: string };

// Tool calls between two messages fold into one row, so the conversation stays readable.
type Row = { kind: "turn"; turn: Turn } | { kind: "tools"; key: string; tools: Turn[] };
function rowsOf(turns: Turn[]): Row[] {
  const rows: Row[] = [];
  for (const t of turns) {
    const last = rows[rows.length - 1];
    if (t.who === "tool") {
      if (last?.kind === "tools") last.tools.push(t);
      else rows.push({ kind: "tools", key: `tools-${t.key}`, tools: [t] });
    } else rows.push({ kind: "turn", turn: t });
  }
  return rows;
}

function Tools({ tools }: { tools: Turn[] }) {
  const [shown, setShown] = React.useState(false);
  return (
    <li className="pl-1">
      <button type="button" aria-expanded={shown} onClick={() => setShown((v) => !v)} className="tap inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">
        <Wrench className="size-4" aria-hidden />
        {tools.length === 1 ? "1 tool call" : `${tools.length} tool calls`}
        <ChevronDown className={cn("size-4 transition-transform", shown && "rotate-180")} aria-hidden />
      </button>
      {shown ? (
        <ol className="ml-3 mt-1 space-y-1 border-l pl-4 text-sm text-muted-foreground">
          {tools.map((t) => (
            <li key={t.key} className="break-words"><span className="text-foreground">{t.text}</span>{t.at ? <> <Time at={t.at}>{when(t.at)}</Time></> : null}</li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}

export function Thread({ turns, empty, label }: { turns: Turn[]; empty: React.ReactNode; label: string }) {
  const end = React.useRef<HTMLDivElement>(null);
  const count = turns.length;
  React.useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);
  if (!count) return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-muted-foreground">{empty}</p>;
  return (
    <div aria-label={label} className="space-y-1">
      <ol className="space-y-4">
        {rowsOf(turns).map((r) => r.kind === "tools" ? <Tools key={r.key} tools={r.tools} /> : (
          <li key={r.turn.key} className={cn("flex flex-col gap-1", r.turn.who === "you" ? "items-end" : "items-start")}>
            <span className="px-1 text-sm text-muted-foreground">
              {r.turn.who === "you" ? "You" : r.turn.name}
              {r.turn.at ? <>, <Time at={r.turn.at}>{ago(r.turn.at)}</Time></> : null}
            </span>
            <div className={cn("max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-base leading-relaxed", r.turn.who === "you" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-card")}>
              {r.turn.text}
            </div>
            {r.turn.status ? <span className="px-1 text-sm text-muted-foreground">{r.turn.status}</span> : null}
          </li>
        ))}
      </ol>
      <div ref={end} />
    </div>
  );
}

// Enter sends; Shift+Enter starts a new line.
export function Composer({ label, placeholder, reason, onSend, children }: { label: string; placeholder: string; reason?: string | null; onSend: (text: string) => Promise<boolean>; children?: React.ReactNode }) {
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const why = reason || (busy ? "Sending" : !text.trim() ? "Type a message first" : null);
  const submit = async () => {
    if (why) return;
    setBusy(true);
    const ok = await onSend(text.trim());
    setBusy(false);
    if (ok) setText("");
  };
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Textarea
        aria-label={label}
        rows={3}
        className="min-h-20 resize-y"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }}
        placeholder={placeholder}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">{children}</div>
        <Button type="submit" reason={why} tip="Enter sends. Shift+Enter starts a new line.">
          <SendHorizontal aria-hidden />Send
        </Button>
      </div>
    </form>
  );
}
