import * as React from "react";
import { cn } from "@/lib/utils";

// Native checkbox styled with the brand colour
function Checkbox({ className, ...props }) {
  return (
    <input
      type="checkbox"
      data-slot="checkbox"
      className={cn(
        "size-4 shrink-0 cursor-pointer rounded border-input accent-[var(--brand-tangerine)] focus-visible:ring-ring/50 focus-visible:ring-[3px] focus-visible:outline-none",
        className,
      )}
      {...props}
    />
  );
}

export { Checkbox };
