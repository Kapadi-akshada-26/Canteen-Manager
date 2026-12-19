import { cn } from "@/lib/utils";

// Two labelled date boxes for filtering a list between two days. Empty = no limit.
export default function DateRangeFilter({ from, to, onFrom, onTo, className }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3", className)}>
      <DateBox label="From" value={from} onChange={onFrom} />
      <DateBox label="To" value={to} onChange={onTo} min={from || undefined} />
    </div>
  );
}

function DateBox({ label, value, onChange, min }) {
  return (
    <label className="flex h-9 min-w-0 items-center rounded-md border border-input bg-card shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
      <span className="shrink-0 border-r px-2.5 text-xs font-medium text-muted-foreground">{label}</span>
      <input
        type="date"
        aria-label={`${label} date`}
        value={value}
        min={min}
        onChange={(e) => onChange(e.target.value)}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm outline-none"
      />
    </label>
  );
}
