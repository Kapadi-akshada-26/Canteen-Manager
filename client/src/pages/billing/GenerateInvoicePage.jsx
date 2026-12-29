import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, FileCheck2, Info } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useDebounced, useFetch } from "@/hooks/useFetch";
import { BILLING_CYCLES, discountLabel, formatCurrency, formatDate, mealLabel, periodFor, previousPeriod, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common";
import DiscountInput from "@/components/billing/DiscountInput";

const CUSTOM = "CUSTOM";

export default function GenerateInvoicePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const companiesQ = useFetch("/companies");
  const companies = companiesQ.data?.companies ?? [];

  const [companyId, setCompanyId] = useState(searchParams.get("companyId") ?? "");
  const [cycle, setCycle] = useState("MONTHLY");
  const [period, setPeriod] = useState(previousPeriod("MONTHLY"));
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [gstEnabled, setGstEnabled] = useState(false);
  const [gstRate, setGstRate] = useState("5");
  const [discount, setDiscount] = useState({ type: "PERCENT", value: "0" });
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // When a company is chosen, switch to its billing cycle, the last complete period and its usual discount
  const company = companies.find((c) => String(c.id) === companyId);
  useEffect(() => {
    if (!company) return;
    setCycle(company.billingCycle);
    setPeriod(previousPeriod(company.billingCycle));
    setDiscount({ type: "PERCENT", value: String(Number(company.discountRate)) });
  }, [company]);

  const changeCycle = (value) => {
    setCycle(value);
    if (value !== CUSTOM) setPeriod(periodFor(value, period.start));
  };
  // Picking any date inside a period selects the whole period (day, week or month)
  const pickDate = (value) => value && setPeriod(cycle === CUSTOM ? { ...period, start: value } : periodFor(cycle, value));

  const previewParams = useDebounced(
    companyId && period.start && period.end
      ? {
          companyId,
          periodStart: period.start,
          periodEnd: period.end,
          gstEnabled: String(gstEnabled),
          gstRate: gstRate || 0,
          discountType: discount.type,
          discountValue: discount.value || 0,
        }
      : null,
    250,
  );
  const previewQ = useFetch(previewParams ? "/invoices/preview" : null, previewParams);
  const preview = previewQ.data?.preview;

  async function generate() {
    setSaving(true);
    try {
      const res = await api.post("/invoices", {
        companyId: Number(companyId),
        periodStart: period.start,
        periodEnd: period.end,
        invoiceDate,
        gstEnabled,
        gstRate: Number(gstRate) || 0,
        discountType: discount.type,
        discountValue: Number(discount.value) || 0,
        notes,
      });
      toast.success(`Invoice ${res.data.invoice.invoiceNumber} created`);
      navigate(`/billing/${res.data.invoice.id}`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not create invoice"));
    } finally {
      setSaving(false);
    }
  }

  if (companiesQ.loading) return <LoadingState />;
  if (companiesQ.error) return <ErrorState message={companiesQ.error} />;

  const canGenerate = preview && preview.orders.length > 0 && !(gstEnabled && !(Number(gstRate) > 0));

  return (
    <>
      <Link to="/billing" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Billing
      </Link>
      <PageHeader title="Generate invoice" description="Bills every delivered order in the period that isn't on an invoice yet." />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Company and period</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="g-company">Company *</Label>
                <NativeSelect id="g-company" value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                  <option value="">Choose a company…</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                      {!c.isActive ? " (inactive)" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="g-cycle">Billing period</Label>
                <NativeSelect id="g-cycle" value={cycle} onChange={(e) => changeCycle(e.target.value)}>
                  {BILLING_CYCLES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom dates</option>
                </NativeSelect>
              </div>
              {cycle === CUSTOM ? (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="g-start">From</Label>
                    <Input id="g-start" type="date" value={period.start} onChange={(e) => setPeriod((p) => ({ ...p, start: e.target.value }))} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="g-end">To</Label>
                    <Input id="g-end" type="date" value={period.end} onChange={(e) => setPeriod((p) => ({ ...p, end: e.target.value }))} />
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="g-date">{cycle === "MONTHLY" ? "Any date in the month" : cycle === "WEEKLY" ? "Any date in the week" : "Day"}</Label>
                  <Input id="g-date" type="date" value={period.start} onChange={(e) => pickDate(e.target.value)} />
                </div>
              )}
              <p className="rounded-md bg-muted px-3 py-2 text-sm">
                Period: <span className="font-medium">{formatDate(period.start)}</span> to{" "}
                <span className="font-medium">{formatDate(period.end)}</span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invoice options</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="g-invdate">Invoice date</Label>
                <Input id="g-invdate" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="g-discount">Discount</Label>
                <DiscountInput id="g-discount" value={discount} onChange={setDiscount} />
              </div>
              <label className="flex items-center gap-2.5 text-sm font-medium">
                <Checkbox checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} id="g-gst" />
                Add GST to this invoice
              </label>
              {gstEnabled && (
                <div className="space-y-1.5">
                  <Label htmlFor="g-rate">GST rate (%)</Label>
                  <Input id="g-rate" type="number" step="0.01" min="0.01" max="28" value={gstRate} onChange={(e) => setGstRate(e.target.value)} />
                  <p className="text-xs text-muted-foreground">Split equally into CGST and SGST.</p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="g-notes">Notes</Label>
                <Textarea id="g-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="gap-0 pb-0 lg:col-span-2">
          <CardHeader className="pb-4">
            <CardTitle>Preview</CardTitle>
          </CardHeader>
          {!companyId ? (
            <EmptyState title="Choose a company" description="The invoice preview appears here." />
          ) : previewQ.loading && !preview ? (
            <LoadingState />
          ) : previewQ.error ? (
            <ErrorState message={previewQ.error} />
          ) : preview && preview.orders.length === 0 ? (
            <EmptyState
              title="Nothing to bill in this period"
              description="There are no delivered orders without an invoice between these dates."
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link to={`/orders?companyId=${companyId}&from=${period.start}&to=${period.end}`}>See orders in this period</Link>
                </Button>
              }
            />
          ) : preview ? (
            <>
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
                  {preview.items.map((i) => (
                    <TableRow key={`${i.mealSession}-${i.foodItemId}-${i.unitPrice}`}>
                      <TableCell className="font-medium">
                        {i.description}
                        <p className="text-xs font-normal text-muted-foreground">{mealLabel(i.mealSession)}</p>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(i.unitPrice)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(i.lineTotal)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="space-y-2 border-t p-6 text-sm">
                <Row label="Subtotal" value={preview.subtotal} />
                {Number(preview.discountAmount) > 0 && <Row label={discountLabel(preview.discountRate)} value={-preview.discountAmount} />}
                {preview.gstEnabled && (
                  <>
                    <Row label={`CGST @ ${Number(preview.gstRate) / 2}%`} value={preview.cgstAmount} />
                    <Row label={`SGST @ ${Number(preview.gstRate) / 2}%`} value={preview.sgstAmount} />
                  </>
                )}
                <div className="flex justify-between border-t pt-3 text-base font-semibold">
                  <span>Invoice total</span>
                  <span className="tabular-nums">{formatCurrency(preview.totalAmount)}</span>
                </div>
                <p className="flex items-start gap-2 pt-2 text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" />
                  Includes {preview.orders.length} delivered order(s):{" "}
                  {preview.orders.map((o) => o.orderNumber).join(", ")}. They will be locked once billed.
                </p>
                <Button className="mt-2 h-10 w-full" disabled={!canGenerate || saving} onClick={generate}>
                  {saving ? <Loader2 className="animate-spin" /> : <FileCheck2 />}
                  Generate invoice
                </Button>
              </div>
            </>
          ) : null}
        </Card>
      </div>
    </>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{formatCurrency(value)}</span>
    </div>
  );
}
