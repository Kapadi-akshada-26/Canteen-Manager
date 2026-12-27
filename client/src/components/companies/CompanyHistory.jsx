import { useState } from "react";
import { Link } from "react-router-dom";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency, formatDate, formatDateTime, formatTime, mealLabel, periodFor, todayISO } from "@/lib/format";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import DateRangeFilter from "@/components/DateRangeFilter";
import { EmptyState, ErrorState, LoadingState, OrderStatusBadge } from "@/components/common";

// Exactly what the company ordered, day by day. Set From and To to the same date to see one day.
export default function CompanyHistory({ companyId }) {
  const [range, setRange] = useState(() => ({ from: periodFor("MONTHLY", todayISO()).start, to: todayISO() }));
  const { data, loading, error, reload } = useFetch(`/companies/${companyId}/history`, {
    from: range.from || undefined,
    to: range.to || undefined,
  });

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <CardTitle>Order history</CardTitle>
      </CardHeader>
      <div className="grid gap-3 border-t p-4 sm:grid-cols-2">
        <DateRangeFilter
          from={range.from}
          to={range.to}
          onFrom={(from) => setRange((r) => ({ from, to: r.to && from > r.to ? from : r.to }))}
          onTo={(to) => setRange((r) => ({ ...r, to }))}
        />
        {data && (
          <p className="self-center text-sm text-muted-foreground">
            {data.summary.orders} order(s) · {data.summary.delivered} delivered, {formatCurrency(data.summary.deliveredAmount)}
            {data.summary.cancelled > 0 && ` · ${data.summary.cancelled} cancelled`}
            {data.summary.undelivered > 0 && ` · ${data.summary.undelivered} not delivered`}
          </p>
        )}
      </div>
      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data.days.length === 0 ? (
        <EmptyState title="No orders between these dates" />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Order</TableHead>
              <TableHead>Items</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.days.flatMap((day) =>
              day.orders.map((o, i) => (
                <TableRow key={o.id}>
                  <TableCell className="align-top font-medium">{i === 0 ? formatDate(day.date) : ""}</TableCell>
                  <TableCell className="align-top">
                    {mealLabel(o.mealSession)}
                    <Link to={`/orders/${o.id}`} className="block font-medium text-primary hover:underline">
                      {o.orderNumber}
                    </Link>
                    <span className="block text-xs text-muted-foreground">Received {formatDateTime(o.placedAt)}</span>
                    {o.requestedDeliveryTime && (
                      <span className="block text-xs text-muted-foreground">Deliver by {formatTime(o.requestedDeliveryTime)}</span>
                    )}
                  </TableCell>
                  <TableCell className="min-w-48 align-top whitespace-normal">
                    {o.items.map((it) => (
                      <span key={it.id} className="block">
                        {it.quantity} × {it.itemName} <span className="text-muted-foreground">@ {formatCurrency(it.unitPrice)}</span>
                      </span>
                    ))}
                  </TableCell>
                  <TableCell className="align-top">
                    <OrderStatusBadge status={o.status} />
                    {o.deliveryStatus === "UNDELIVERED" && <p className="mt-1 text-xs text-destructive">Not delivered</p>}
                    {o.changes.some((c) => c.action === "EDITED") && <p className="mt-1 text-xs text-muted-foreground">Changed</p>}
                    {o.invoice && (
                      <Link to={`/billing/${o.invoice.id}`} className="mt-1 block text-xs text-primary hover:underline">
                        {o.invoice.invoiceNumber}
                      </Link>
                    )}
                  </TableCell>
                  <TableCell className="text-right align-top tabular-nums">{formatCurrency(o.totalAmount)}</TableCell>
                </TableRow>
              )),
            )}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
