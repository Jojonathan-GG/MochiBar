import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-semibold outline-none transition-all focus-visible:ring-2 focus-visible:ring-terracotta-400/60 focus-visible:ring-offset-1 focus-visible:ring-offset-cream-50 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-terracotta-500 text-white shadow-sm shadow-terracotta-700/25 hover:bg-terracotta-600 active:scale-[0.98]",
        sage: "bg-sage-600 text-white shadow-sm shadow-sage-700/25 hover:bg-sage-700 active:scale-[0.98]",
        secondary: "bg-cream-200 text-cocoa-800 hover:bg-cream-300 active:scale-[0.98]",
        outline:
          "border border-cream-300 bg-white/70 text-cocoa-800 hover:border-cream-400 hover:bg-cream-50 active:scale-[0.98]",
        ghost: "text-cocoa-600 hover:bg-cream-200/70 hover:text-cocoa-900",
        destructive: "bg-red-600/90 text-white hover:bg-red-700 active:scale-[0.98]",
        "ghost-danger": "text-cocoa-400 hover:bg-red-50 hover:text-red-700",
      },
      size: {
        default: "h-10 px-5 text-sm",
        sm: "h-8 gap-1.5 px-3.5 text-xs",
        lg: "h-11 px-6 text-sm",
        icon: "size-9",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ComponentProps<"button">,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
