import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { PAYMENT_METHODS, formatCurrency, formatDate, methodLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import DateRangeFilter from "@/components/DateRangeFilter";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, PageHeader, Pagination } from "@/components/common";
import RecordPaymentDialog from "@/components/billing/RecordPaymentDialog";

const FILTERS = ["companyId", "method", "from", "to"];

export default function PaymentsPage() {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page") || 1);
  const query = { page, pageSize: 20 };
  for (const k of FILTERS) if (params.get(k)) query[k] = params.get(k);
  const { data, loading, error, reload } = useFetch("/payments", query);
  const companies = useFetch("/companies").data?.companies ?? [];
  const [recording, setRecording] = useState(false);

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
  const payments = data?.payments ?? [];

  async function remove(p) {
    if (!window.confirm(`Delete the payment of ${formatCurrency(p.amount)} from ${p.company.name}?`)) return;
    try {
      await api.delete(`/payments/${p.id}`);
      toast.success("Payment deleted");
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <>
      <PageHeader
        title="Payments"
        description="Money received from companies against their invoices."
        actions={
          <Button onClick={() => setRecording(true)}>
            <Plus /> Record payment
          </Button>
        }
      />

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
          <NativeSelect value={params.get("method") ?? ""} onChange={(e) => setFilter("method", e.target.value)} aria-label="Method">
            <option value="">All methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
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
        {data && (
          <div className="border-b bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
            {data.pagination.total} payment(s) · Total received {formatCurrency(data.totalAmount)}
          </div>
        )}

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : payments.length === 0 ? (
          <EmptyState title={hasFilters ? "No payments match" : "No payments yet"} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>For</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{formatDate(p.paymentDate)}</TableCell>
                  <TableCell>
                    <Link to={`/companies/${p.company.id}`} className="hover:underline">
                      {p.company.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {p.allocations.map((a) =>
                      a.invoice ? (
                        <Link key={a.id} to={`/billing/${a.invoice.id}`} className="block font-medium text-primary hover:underline">
                          {a.invoice.invoiceNumber}
                        </Link>
                      ) : (
                        <span key={a.id} className="block text-muted-foreground">
                          Opening balance
                        </span>
                      ),
                    )}
                  </TableCell>
                  <TableCell>{methodLabel(p.method)}</TableCell>
                  <TableCell className="text-muted-foreground">{p.reference || "—"}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatCurrency(p.amount)}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" aria-label="Delete payment" onClick={() => remove(p)}>
                      <Trash2 className="text-muted-foreground" />
                    </Button>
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

      <RecordPaymentDialog
        open={recording}
        onOpenChange={setRecording}
        companyId={params.get("companyId") ? Number(params.get("companyId")) : undefined}
        onSaved={reload}
      />
    </>
  );
}
