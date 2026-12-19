import * as React from "react";

import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[96px] w-full rounded-xl border border-cream-300 bg-white/80 px-3.5 py-2.5 text-sm leading-relaxed text-cocoa-800 shadow-xs outline-none transition-colors placeholder:text-cocoa-400 hover:border-cream-400 focus-visible:border-terracotta-400 focus-visible:ring-2 focus-visible:ring-terracotta-400/25 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
