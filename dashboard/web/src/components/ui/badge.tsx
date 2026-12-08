import * as React from "react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/model";
import { Tip } from "./tooltip";

const TONES: Record<Tone, string> = {
  red: "border-red-500/40 bg-red-500/15 text-red-300",
  amber: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  blue: "border-blue-500/40 bg-blue-500/15 text-blue-300",
  emerald: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  muted: "border-border bg-secondary text-muted-foreground",
};

// With a tip, the badge explains itself on hover, focus and tap, and becomes a keyboard stop.
// Inside a button, pass focusable={false}: the button is the keyboard stop and the tip stays hover only.
export const Badge = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; tip?: React.ReactNode; focusable?: boolean }>(({ className, tone = "muted", tip, focusable = true, tabIndex, ...props }, ref) => {
  const node = <span ref={ref} tabIndex={tip && focusable && tabIndex === undefined ? 0 : tabIndex} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-sm font-medium [&_svg]:size-3.5", TONES[tone], className)} {...props} />;
  return tip ? <Tip content={tip}>{node}</Tip> : node;
});
Badge.displayName = "Badge";

export function Count({ n, tone = "muted", className, tip }: { n: number; tone?: Tone; className?: string; tip?: React.ReactNode }) {
  const node = (
    <span tabIndex={tip ? 0 : undefined} className={cn("inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-sm font-semibold tabular-nums", tone === "red" ? "bg-red-500/20 text-red-300" : "bg-secondary text-muted-foreground", className)}>
      {n}
    </span>
  );
  return tip ? <Tip content={tip}>{node}</Tip> : node;
}
