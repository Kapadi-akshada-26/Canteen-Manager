import { Link, useSearchParams } from "react-router-dom";
import { FilePlus2, Trash2, X } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { INVOICE_STATUSES, formatCurrency, formatDate } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import DateRangeFilter from "@/components/DateRangeFilter";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, InvoiceStatusBadge, LoadingState, PageHeader, Pagination, StatCard } from "@/components/common";

const FILTERS = ["companyId", "status", "from", "to"];

export default function BillingPage() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") || 1);
  const query = { page, pageSize: 20 };
  for (const k of FILTERS) if (params.get(k)) query[k] = params.get(k);

  const { data, loading, error, reload } = useFetch("/invoices", query);
  const companies = useFetch("/companies").data?.companies ?? [];

  // Uses the latest URL params, so two quick changes (e.g. From then To) both stick
  function setFilter(key, value) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }
  const hasFilters = FILTERS.some((k) => params.get(k));
  const invoices = data?.invoices ?? [];
  const billed = Number(data?.totals.totalAmount ?? 0);
  const collected = Number(data?.totals.amountPaid ?? 0);

  return (
    <>
      <PageHeader
        title="Billing"
        description="Invoices are built from delivered orders that are not billed yet."
        actions={
          <Button asChild>
            <Link to={params.get("companyId") ? `/billing/new?companyId=${params.get("companyId")}` : "/billing/new"}>
              <FilePlus2 /> Generate invoice
            </Link>
          </Button>
        }
      />

      {data && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label={hasFilters ? "Billed (filtered)" : "Total billed"} value={formatCurrency(billed)} hint={`${data.pagination.total} invoice(s)`} />
          <StatCard label="Collected" value={formatCurrency(collected)} />
          <StatCard label="Still due" value={formatCurrency(billed - collected)} className={billed - collected > 0 ? "border-amber-200" : ""} />
        </div>
      )}

      <Card className="gap-0 py-0">
        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-4">
          <NativeSelect value={params.get("companyId") ?? ""} onChange={(e) => setFilter("companyId", e.target.value)} aria-label="Company">
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect value={params.get("status") ?? ""} onChange={(e) => setFilter("status", e.target.value)} aria-label="Payment status">
            <option value="">All statuses</option>
            {INVOICE_STATUSES.map((s) => (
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
          {hasFilters && (
            <Button variant="ghost" onClick={() => setParams({}, { replace: true })}>
              <X /> Clear filters
            </Button>
          )}
        </div>

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : invoices.length === 0 ? (
          <EmptyState
            title={hasFilters ? "No invoices match" : "No invoices yet"}
            description={hasFilters ? "Try changing the filters." : "Mark orders as delivered, then generate an invoice for the billing period."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Period</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((i) => (
                <TableRow key={i.id}>
                  <TableCell>
                    <Link to={`/billing/${i.id}`} className="font-medium text-primary hover:underline">
                      {i.invoiceNumber}
                    </Link>
                    {i.gstEnabled && <p className="text-xs text-muted-foreground">GST {Number(i.gstRate)}%</p>}
                  </TableCell>
                  <TableCell>{formatDate(i.invoiceDate)}</TableCell>
                  <TableCell>{i.company.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDate(i.periodStart)} – {formatDate(i.periodEnd)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(i.totalAmount)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(i.amountPaid)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatCurrency(Number(i.totalAmount) - Number(i.amountPaid))}
                  </TableCell>
                  <TableCell>
                    <InvoiceStatusBadge status={i.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    {Number(i.amountPaid) === 0 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${i.invoiceNumber}`}
                        onClick={async () =>
                          (await confirmDelete(`/invoices/${i.id}`, i.invoiceNumber, "Its orders can then be billed again.")) && reload()
                        }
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
        <Pagination
          pagination={data?.pagination}
          onPage={(p) => {
            const next = new URLSearchParams(params);
            next.set("page", String(p));
            setParams(next);
          }}
        />
      </Card>
    </>
  );
}
