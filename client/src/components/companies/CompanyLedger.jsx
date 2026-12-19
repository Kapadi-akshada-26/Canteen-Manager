import { Link } from "react-router-dom";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency, formatDate } from "@/lib/format";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ErrorState, InvoiceStatusBadge, LoadingState } from "@/components/common";

// The company's account statement: opening balance, invoices and payments with a running balance
export default function CompanyLedger({ companyId, refreshKey }) {
  const { data, loading, error, reload } = useFetch(`/companies/${companyId}/ledger`, { r: refreshKey });
  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const { summary, entries } = data.ledger;

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <CardTitle>Ledger</CardTitle>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Details</TableHead>
            <TableHead className="text-right">Billed</TableHead>
            <TableHead className="text-right">Received</TableHead>
            <TableHead className="text-right">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="text-muted-foreground">—</TableCell>
            <TableCell>Opening balance</TableCell>
            <TableCell />
            <TableCell />
            <TableCell className="text-right font-medium tabular-nums">{formatCurrency(summary.openingBalance)}</TableCell>
          </TableRow>
          {entries.map((e) => (
            <TableRow key={`${e.type}-${e.id}`}>
              <TableCell>{formatDate(e.date)}</TableCell>
              <TableCell className="whitespace-normal">
                {e.type === "INVOICE" ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <Link to={`/billing/${e.id}`} className="font-medium text-primary hover:underline">
                      {e.reference}
                    </Link>
                    <InvoiceStatusBadge status={e.status} />
                  </span>
                ) : (
                  <span>
                    {e.description}
                    {e.reference && <span className="text-muted-foreground"> · {e.reference}</span>}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{Number(e.debit) ? formatCurrency(e.debit) : ""}</TableCell>
              <TableCell className="text-right tabular-nums text-brand-emerald">{Number(e.credit) ? formatCurrency(e.credit) : ""}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">{formatCurrency(e.balance)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-muted/50 font-semibold">
            <TableCell />
            <TableCell>Total</TableCell>
            <TableCell className="text-right tabular-nums">{formatCurrency(summary.totalInvoiced)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCurrency(summary.totalPaid)}</TableCell>
            <TableCell className="text-right tabular-nums">{formatCurrency(summary.outstanding)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>
  );
}
