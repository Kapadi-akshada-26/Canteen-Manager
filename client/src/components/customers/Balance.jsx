import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

// What a customer owes. Below zero means they paid in advance.
export default function Balance({ value, className }) {
  const n = Number(value);
  return (
    <span className={cn("tabular-nums", n > 0 ? "text-destructive" : n < 0 ? "text-emerald-700" : "", className)}>
      {formatCurrency(Math.abs(n))}
      {n < 0 && <span className="text-xs font-normal"> advance</span>}
    </span>
  );
}
