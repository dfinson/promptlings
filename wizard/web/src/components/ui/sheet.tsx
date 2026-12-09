import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tip } from "@/components/ui/tooltip";

export const Sheet = DialogPrimitive.Root;

// A side panel. It is full width at phone width and closes on Escape, on the close button and outside.
export function SheetContent({ title, description, side = "right", className, children, onOpenAutoFocus, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { title: React.ReactNode; description?: React.ReactNode; side?: "right" | "left" }) {
  // Radix focuses the first focusable element, the tooltipped close button, which would pop its tooltip on every open.
  // Focus the panel itself instead; Tab still reaches the close button first.
  const openFocus = (e: Event) => {
    onOpenAutoFocus?.(e);
    if (e.defaultPrevented) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus();
  };
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
      <DialogPrimitive.Content
        className={cn(
          "fixed inset-y-0 z-50 flex w-full flex-col border-border bg-card shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:duration-200",
          side === "right" ? "right-0 border-l sm:max-w-xl data-[state=open]:slide-in-from-right" : "left-0 border-r sm:max-w-xs data-[state=open]:slide-in-from-left",
          className,
        )}
        onOpenAutoFocus={openFocus}
        {...props}
      >
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-lg font-semibold leading-snug">{title}</DialogPrimitive.Title>
            {description ? <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">Details</DialogPrimitive.Description>}
          </div>
          <Tip content="Close this panel (Esc)" side="left">
            <DialogPrimitive.Close className="tap -mr-2 -mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close">
              <X className="size-5" />
            </DialogPrimitive.Close>
          </Tip>
        </div>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-4">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, footer }: { open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; footer: React.ReactNode }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-card p-5 shadow-2xl outline-none">
          <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
          {description ? <DialogPrimitive.Description className="mt-1 text-muted-foreground">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">Confirm</DialogPrimitive.Description>}
          {children ? <div className="mt-4 space-y-3">{children}</div> : null}
          <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
