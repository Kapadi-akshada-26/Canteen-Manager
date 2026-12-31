import { Link, useSearchParams } from "react-router-dom";
import { Plus, Search, Table2, Trash2, ChevronLeft, ChevronRight, Lock, X } from "lucide-react";
import { useState } from "react";
import { useDebounced, useFetch } from "@/hooks/useFetch";
import { DELIVERY_STATUSES, MEAL_SESSIONS, ORDER_STATUSES, formatCurrency, formatDate, mealLabel, periodFor, previousPeriod, todayISO } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import DateRangeFilter from "@/components/DateRangeFilter";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, OrderStatusBadge, PageHeader } from "@/components/common";

const FILTER_KEYS = ["companyId", "status", "deliveryStatus", "mealSession", "billed", "from", "to"];

// Shortcuts that fill in the From and To dates. Weeks run Monday to Sunday.
const PERIODS = [
  { value: "today", label: "Today", range: () => periodFor("DAILY", todayISO()) },
  { value: "week", label: "This week", range: () => periodFor("WEEKLY", todayISO()) },
  { value: "last-week", label: "Last week", range: () => previousPeriod("WEEKLY") },
  { value: "month", label: "This month", range: () => periodFor("MONTHLY", todayISO()) },
  { value: "last-month", label: "Last month", range: () => previousPeriod("MONTHLY") },
];

export default function OrdersPage() {
  // Filters live in the URL so they survive reloads and can be linked to (e.g. from a company page)
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debounced = useDebounced(search);
  const page = Number(params.get("page") || 1);

  const query = { page, pageSize: 20, search: debounced || undefined };
  for (const k of FILTER_KEYS) if (params.get(k)) query[k] = params.get(k);

  const { data, loading, error, reload } = useFetch("/orders", query);
  const companies = useFetch("/companies").data?.companies ?? [];

  // Change several filters in one call: of two calls in the same click, only the last would stick
  function setFilters(changes) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }
  const setFilter = (key, value) => setFilters({ [key]: value });
  function setPeriod(value) {
    const range = PERIODS.find((p) => p.value === value)?.range();
    setFilters({ from: range?.start, to: range?.end });
  }
  const period =
    PERIODS.find((p) => {
      const { start, end } = p.range();
      return start === params.get("from") && end === params.get("to");
    })?.value ?? "";
  const goPage = (p) => {
    const next = new URLSearchParams(params);
    next.set("page", String(p));
    setParams(next);
  };
  const hasFilters = FILTER_KEYS.some((k) => params.get(k)) || debounced;
  const clearFilters = () => {
    setSearch("");
    setParams({}, { replace: true });
  };

  const orders = data?.orders ?? [];
  const pg = data?.pagination;

  return (
    <>
      <PageHeader
        title="Orders"
        description="Daily meal orders from companies."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/orders/sheet">
                <Table2 /> Daily sheet
              </Link>
            </Button>
            <Button asChild>
              <Link to={params.get("companyId") ? `/orders/new?companyId=${params.get("companyId")}` : "/orders/new"}>
                <Plus /> New order
              </Link>
            </Button>
          </>
        }
      />

      <Card className="gap-0 py-0">
        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative lg:col-span-2">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Order number" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect value={params.get("companyId") ?? ""} onChange={(e) => setFilter("companyId", e.target.value)} aria-label="Company">
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={params.get("status") ?? ""} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          <DateRangeFilter
            className="sm:col-span-2"
            from={params.get("from") ?? ""}
            to={params.get("to") ?? ""}
            onFrom={(v) => setFilter("from", v)}
            onTo={(v) => setFilter("to", v)}
          />
          <NativeSelect value={params.get("mealSession") ?? ""} onChange={(e) => setFilter("mealSession", e.target.value)} aria-label="Meal">
            <option value="">All meals</option>
            {MEAL_SESSIONS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={params.get("deliveryStatus") ?? ""} onChange={(e) => setFilter("deliveryStatus", e.target.value)} aria-label="Delivery">
            <option value="">Any delivery status</option>
            {DELIVERY_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
        </div>

        {(hasFilters || pg) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5 text-sm">
            <span className="text-muted-foreground">
              {pg ? `${pg.total} order(s)` : ""}
              {data && ` · Total ${formatCurrency(data.totalAmount)}`}
            </span>
            <div className="flex items-center gap-2">
              <NativeSelect className="w-36" value={period} onChange={(e) => setPeriod(e.target.value)} aria-label="Period">
                <option value="">Any dates</option>
                {PERIODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                className="w-36"
                value={params.get("billed") ?? ""}
                onChange={(e) => setFilter("billed", e.target.value)}
                aria-label="Billing"
              >
                <option value="">Billed or not</option>
                <option value="no">Not billed</option>
                <option value="yes">Billed</option>
              </NativeSelect>
              {hasFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <X /> Clear
                </Button>
              )}
            </div>
          </div>
        )}

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : orders.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No orders match" : "No orders yet"}
            description={hasFilters ? "Try changing the filters." : "Record a company's meal order to get started."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Company</TableHead>
                <TableHead className="text-right">Items</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Billing</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>
                    <Link to={`/orders/${o.id}`} className="font-medium text-primary hover:underline">
                      {o.orderNumber}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {formatDate(o.orderDate)}
                    <p className="text-xs text-muted-foreground">{mealLabel(o.mealSession)}</p>
                  </TableCell>
                  <TableCell>{o.company.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{o._count.items}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(o.totalAmount)}</TableCell>
                  <TableCell>
                    <OrderStatusBadge status={o.status} />
                    {o.deliveryStatus === "UNDELIVERED" && <p className="mt-1 text-xs text-destructive">Not delivered</p>}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {o.invoice ? (
                      <Link to={`/billing/${o.invoice.id}`} className="inline-flex items-center gap-1 hover:underline">
                        <Lock className="size-3" /> {o.invoice.invoiceNumber}
                      </Link>
                    ) : (
                      "Not billed"
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {!o.invoice && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${o.orderNumber}`}
                        onClick={async () => (await confirmDelete(`/orders/${o.id}`, o.orderNumber)) && reload()}
                      >
                        <Trash2 className="text-muted-foreground" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {pg && pg.pages > 1 && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              Page {pg.page} of {pg.pages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={pg.page <= 1} onClick={() => goPage(pg.page - 1)}>
                <ChevronLeft /> Previous
              </Button>
              <Button variant="outline" size="sm" disabled={pg.page >= pg.pages} onClick={() => goPage(pg.page + 1)}>
                Next <ChevronRight />
              </Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
