import * as React from "react";
import { cn } from "@/lib/utils";
import { Tip } from "./tooltip";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn("flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} {...props} />
));
Textarea.displayName = "Textarea";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn("flex h-10 w-full rounded-md border border-input bg-background px-3 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", className)} {...props} />
));
Input.displayName = "Input";

// A labelled two-or-more-way switch: one choice is always on, and each choice says what it shows.
export function Segmented<T extends string>({ label, value, options, onChange, tip, className }: { label: string; value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; tip?: string; className?: string }) {
  const group = (
    <div role="radiogroup" aria-label={label} tabIndex={tip ? 0 : undefined} className={cn("inline-flex rounded-lg border bg-secondary/60 p-1", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn("tap inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors", on ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground")}
          >
            {o.label}
            {o.count !== undefined ? <span className="tabular-nums text-muted-foreground">{o.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
  return tip ? <Tip content={tip}>{group}</Tip> : group;
}

export function Section({ title, count, children, action, id }: { title: React.ReactNode; count?: number; children: React.ReactNode; action?: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {title}
          {count !== undefined ? <span className="text-base font-normal tabular-nums text-muted-foreground">{count}</span> : null}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-6 text-center text-muted-foreground">{children}</p>;
}

export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2">
      {rows.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => (
        <React.Fragment key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}
