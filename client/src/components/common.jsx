import { Loader2, AlertCircle, Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { invoiceStatusInfo, statusInfo } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions, eyebrow }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-xs font-semibold tracking-wider text-brand-tangerine uppercase">{eyebrow}</p>}
        <h2 className="text-3xl font-bold sm:text-[2.1rem]">{title}</h2>
        {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function LoadingState({ label = "Loading…" }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center gap-3 py-16 text-center text-sm">
      <AlertCircle className="size-6 text-destructive" />
      <p className="text-destructive">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="text-primary underline underline-offset-4">
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center">
      <div className="rounded-2xl bg-secondary p-3 text-brand-tangerine">
        <Inbox className="size-6" />
      </div>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

// Small pulsing dot for "live" states (active, delivered, paid)
export function LiveDot({ className }) {
  return (
    <span className={cn("relative flex size-1.5", className)} aria-hidden="true">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />
      <span className="relative inline-flex size-1.5 rounded-full bg-current" />
    </span>
  );
}

export function ActiveBadge({ active }) {
  return (
    <Badge variant={active ? "success" : "muted"}>
      {active && <LiveDot />}
      {active ? "Active" : "Inactive"}
    </Badge>
  );
}

export function OrderStatusBadge({ status }) {
  const s = statusInfo(status);
  return (
    <Badge variant={s.variant}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {s.label}
    </Badge>
  );
}

export function InvoiceStatusBadge({ status }) {
  const s = invoiceStatusInfo(status);
  return (
    <Badge variant={s.variant}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {s.label}
    </Badge>
  );
}

export function Pagination({ pagination, onPage }) {
  if (!pagination || pagination.pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
      <span className="text-muted-foreground">
        Page {pagination.page} of {pagination.pages}
      </span>
      <div className="flex gap-2">
        <button
          className="rounded-full border bg-card px-4 py-1.5 font-medium shadow-xs hover:bg-muted disabled:opacity-50"
          disabled={pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
        >
          Previous
        </button>
        <button
          className="rounded-full border bg-card px-4 py-1.5 font-medium shadow-xs hover:bg-muted disabled:opacity-50"
          disabled={pagination.page >= pagination.pages}
          onClick={() => onPage(pagination.page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

export function FieldError({ message }) {
  if (!message) return null;
  return <p className="text-xs text-destructive">{message}</p>;
}

export function StatCard({ label, value, hint, icon: Icon, className }) {
  return (
    <div className={cn("rounded-2xl border border-border/80 bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]", className)}>
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
        {Icon && (
          <span className="flex size-7 items-center justify-center rounded-lg bg-secondary text-brand-tangerine">
            <Icon className="size-4" />
          </span>
        )}
        {label}
      </div>
      <p className="mt-3 font-display text-[1.75rem] leading-none font-bold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
