import { cn } from "@/lib/utils";

export const SLOGAN = "Every meal, accounted for.";

/**
 * The MealFlow logo: canteen building, name and (optionally) the slogan.
 * Use onOrange on tangerine backgrounds: the building sits on a white tile and the text turns white.
 */
export function Brand({ onOrange = false, showSlogan = false, className, markClassName }) {
  const mark = <img src="/logo.svg" alt="" className={cn("h-10 w-auto", markClassName)} />;
  return (
    <span className={cn("flex shrink-0 items-center gap-2.5", className)}>
      {onOrange ? <span className="rounded-2xl bg-white p-2 shadow-lg">{mark}</span> : mark}
      <span className="flex flex-col">
        <span className="font-display leading-none font-extrabold tracking-tight">
          Meal<span className={onOrange ? undefined : "text-brand-logo"}>Flow</span>
        </span>
        {showSlogan && (
          <span className={cn("mt-1.5 text-xs leading-none font-medium", onOrange ? "text-white" : "text-muted-foreground")}>
            {SLOGAN}
          </span>
        )}
      </span>
    </span>
  );
}
