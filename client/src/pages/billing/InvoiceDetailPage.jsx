import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Loader2, Percent, Printer, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { downloadFile, errorMessage, printPdf } from "@/lib/api";
import { confirmDelete } from "@/lib/remove";
import { useFetch } from "@/hooks/useFetch";
import { discountLabel, formatCurrency, formatDate, formatDateTime, mealLabel, methodLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, InvoiceStatusBadge, LoadingState, PageHeader } from "@/components/common";
import DiscountDialog from "@/components/billing/DiscountDialog";
import RecordPaymentDialog from "@/components/billing/RecordPaymentDialog";

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useFetch(`/invoices/${id}`);
  const [paying, setPaying] = useState(false);
  const [discounting, setDiscounting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const inv = data.invoice;
  const due = Number(inv.totalAmount) - Number(inv.amountPaid);

  async function downloadPdf() {
    setDownloading(true);
    try {
      await downloadFile(`/invoices/${inv.id}/pdf`, `${inv.invoiceNumber}.pdf`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not download the PDF"));
    } finally {
      setDownloading(false);
    }
  }

  async function printBill() {
    setPrinting(true);
    try {
      await printPdf(`/invoices/${inv.id}/pdf?size=80mm`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not open the bill for printing"));
    } finally {
      setPrinting(false);
    }
  }

  async function removeInvoice() {
    const note = `Its ${inv.orders.length} order(s) can then be billed again.`;
    if (await confirmDelete(`/invoices/${inv.id}`, inv.invoiceNumber, note)) navigate("/billing");
  }

  async function removePayment(p) {
    if (await confirmDelete(`/payments/${p.id}`, `Payment of ${formatCurrency(p.paymentTotal)}`)) reload();
  }

  return (
    <>
      <Link to="/billing" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Billing
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {inv.invoiceNumber} <InvoiceStatusBadge status={inv.status} />
          </span>
        }
        description={
          <>
            <Link to={`/companies/${inv.company.id}`} className="text-primary hover:underline">
              {inv.company.name}
            </Link>{" "}
            · {formatDate(inv.periodStart)} to {formatDate(inv.periodEnd)}
          </>
        }
        actions={
          <>
            <Button variant="outline" onClick={printBill} disabled={printing}>
              {printing ? <Loader2 className="animate-spin" /> : <Printer />} Print bill
            </Button>
            <Button variant="outline" onClick={downloadPdf} disabled={downloading}>
              {downloading ? <Loader2 className="animate-spin" /> : <Download />} A4 PDF
            </Button>
            <Button variant="outline" onClick={() => setDiscounting(true)}>
              <Percent /> Discount
            </Button>
            {inv.payments.length === 0 && (
              <Button variant="outline" onClick={removeInvoice}>
                <Trash2 /> Delete invoice
              </Button>
            )}
            {due > 0 && (
              <Button onClick={() => setPaying(true)}>
                <Wallet /> Record payment
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>Items</CardTitle>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inv.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">
                      {i.description}
                      {i.mealSession && <p className="text-xs font-normal text-muted-foreground">{mealLabel(i.mealSession)}</p>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(i.unitPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(i.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="ml-auto w-full max-w-xs space-y-2 border-t p-6 text-sm">
              <Line label="Subtotal" value={inv.subtotal} />
              {Number(inv.discountAmount) > 0 && <Line label={discountLabel(inv.discountRate)} value={-inv.discountAmount} />}
              {inv.gstEnabled && (
                <>
                  <Line label={`CGST @ ${Number(inv.gstRate) / 2}%`} value={inv.cgstAmount} />
                  <Line label={`SGST @ ${Number(inv.gstRate) / 2}%`} value={inv.sgstAmount} />
                </>
              )}
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatCurrency(inv.totalAmount)}</span>
              </div>
              <Line label="Paid" value={inv.amountPaid} />
              <div className="flex justify-between font-semibold text-primary">
                <span>Balance due</span>
                <span className="tabular-nums">{formatCurrency(due)}</span>
              </div>
              {inv.discountAt && (
                <p className="text-xs text-muted-foreground">
                  Discount changed {formatDateTime(inv.discountAt)} by {inv.discountBy}
                  {inv.discountReason && `: ${inv.discountReason}`}
                </p>
              )}
            </div>
          </Card>

          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            {inv.payments.length === 0 ? (
              <EmptyState title="No payments yet" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inv.payments.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{formatDate(p.paymentDate)}</TableCell>
                      <TableCell>{methodLabel(p.method)}</TableCell>
                      <TableCell className="text-muted-foreground">{p.reference || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(p.amount)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" aria-label="Delete payment" onClick={() => removePayment(p)}>
                          <Trash2 className="text-muted-foreground" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Bill to</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="font-medium">{inv.company.name}</p>
              <p className="whitespace-pre-line text-muted-foreground">{inv.company.billingAddress || inv.company.address || ""}</p>
              {inv.company.gstNumber && <p>GSTIN: {inv.company.gstNumber}</p>}
              <p className="pt-2 text-muted-foreground">
                Invoice date: <span className="text-foreground">{formatDate(inv.invoiceDate)}</span>
              </p>
              {inv.notes && <p className="whitespace-pre-line pt-2">{inv.notes}</p>}
            </CardContent>
          </Card>
          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>Orders on this invoice</CardTitle>
            </CardHeader>
            <Table>
              <TableBody>
                {inv.orders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <Link to={`/orders/${o.id}`} className="font-medium text-primary hover:underline">
                        {o.orderNumber}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(o.orderDate)} · {mealLabel(o.mealSession)}
                      </p>
                      <p className="text-xs whitespace-normal text-muted-foreground">
                        {o.items.map((i) => `${i.quantity} × ${i.itemName}`).join(", ")}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(o.totalAmount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </div>
      </div>

      <DiscountDialog open={discounting} onOpenChange={setDiscounting} invoice={inv} onSaved={reload} />
      <RecordPaymentDialog open={paying} onOpenChange={setPaying} companyId={inv.companyId} invoiceId={inv.id} onSaved={reload} />
    </>
  );
}

function Line({ label, value }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{formatCurrency(value)}</span>
    </div>
  );
}
