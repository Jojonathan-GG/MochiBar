import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap",
  {
    variants: {
      tone: {
        active: "border-sage-200 bg-sage-100 text-sage-700",
        completed: "border-terracotta-200 bg-terracotta-100 text-terracotta-700",
        archived: "border-cream-300 bg-cream-200/70 text-cocoa-500",
        neutral: "border-cream-300 bg-cream-100 text-cocoa-600",
        overdue: "border-red-200 bg-red-50 text-red-700",
        outline: "border-cream-300 bg-transparent text-cocoa-600",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export interface BadgeProps
  extends React.ComponentProps<"span">,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ tone }), className)}
      {...props}
    />
  );
}
