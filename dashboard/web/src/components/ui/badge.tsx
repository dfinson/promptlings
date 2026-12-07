import * as React from "react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/model";

const TONES: Record<Tone, string> = {
  red: "border-red-500/40 bg-red-500/15 text-red-300",
  amber: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  blue: "border-blue-500/40 bg-blue-500/15 text-blue-300",
  emerald: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  muted: "border-border bg-secondary text-muted-foreground",
};

export const Badge = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }>(({ className, tone = "muted", ...props }, ref) => (
  <span ref={ref} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-sm font-medium [&_svg]:size-3.5", TONES[tone], className)} {...props} />
));
Badge.displayName = "Badge";

export function Count({ n, tone = "muted", className }: { n: number; tone?: Tone; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-6 items-center justify-center rounded-full px-1.5 text-sm font-semibold tabular-nums", tone === "red" ? "bg-red-500/20 text-red-300" : "bg-secondary text-muted-foreground", className)}>
      {n}
    </span>
  );
}
