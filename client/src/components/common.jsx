import { Loader2, AlertCircle, Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { invoiceStatusInfo, statusInfo } from "@/lib/format";
import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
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
      <div className="rounded-full bg-muted p-3 text-muted-foreground">
        <Inbox className="size-6" />
      </div>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ActiveBadge({ active }) {
  return <Badge variant={active ? "success" : "muted"}>{active ? "Active" : "Inactive"}</Badge>;
}

export function OrderStatusBadge({ status }) {
  const s = statusInfo(status);
  return <Badge variant={s.variant}>{s.label}</Badge>;
}

export function InvoiceStatusBadge({ status }) {
  const s = invoiceStatusInfo(status);
  return <Badge variant={s.variant}>{s.label}</Badge>;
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
          className="rounded-md border bg-card px-3 py-1.5 font-medium shadow-xs hover:bg-muted disabled:opacity-50"
          disabled={pagination.page <= 1}
          onClick={() => onPage(pagination.page - 1)}
        >
          Previous
        </button>
        <button
          className="rounded-md border bg-card px-3 py-1.5 font-medium shadow-xs hover:bg-muted disabled:opacity-50"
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

export function StatCard({ label, value, hint, className }) {
  return (
    <div className={cn("rounded-xl border bg-card p-5 shadow-sm", className)}>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
