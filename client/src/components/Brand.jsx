import { cn } from "@/lib/utils";

export const SLOGAN = "Every meal, accounted for.";

/** The MealFlow logo: canteen building, name and (optionally) the slogan. */
export function Brand({ onDark = false, showSlogan = false, className, markClassName }) {
  return (
    <span className={cn("flex shrink-0 items-center gap-2.5", className)}>
      <img src={onDark ? "/logo-on-dark.svg" : "/logo.svg"} alt="" className={cn("h-10 w-auto", markClassName)} />
      <span className="flex flex-col">
        <span className="font-display leading-none font-extrabold tracking-tight">
          Meal<span className={onDark ? "text-brand-tangerine" : "text-brand-logo"}>Flow</span>
        </span>
        {showSlogan && (
          <span className={cn("mt-1.5 text-xs leading-none font-medium", onDark ? "text-white/70" : "text-muted-foreground")}>
            {SLOGAN}
          </span>
        )}
      </span>
    </span>
  );
}
