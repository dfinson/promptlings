import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Tip } from "./tooltip";

const buttonVariants = cva(
  "tap inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline: "border border-input bg-transparent hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-9 px-3",
        lg: "h-11 px-6 text-base",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Why the button cannot be used now. A button with a reason stays focusable, does nothing and explains itself. */
  reason?: string | null;
  /** What the button does, shown on hover, focus and tap. */
  tip?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild = false, reason, tip, onClick, type, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  const off = Boolean(reason);
  const node = (
    <Comp
      ref={ref}
      type={asChild ? undefined : (type ?? "button")}
      aria-disabled={off || undefined}
      data-disabled={off ? "" : undefined}
      className={cn(buttonVariants({ variant, size }), off && "cursor-not-allowed opacity-50 hover:bg-inherit", className)}
      onClick={(e: React.MouseEvent<HTMLButtonElement>) => {
        if (off) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      {...props}
    />
  );
  const content = reason || tip;
  return content ? <Tip content={content}>{node}</Tip> : node;
});
Button.displayName = "Button";

export { buttonVariants };
