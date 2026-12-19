import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { PAYMENT_METHODS, formatCurrency, formatDate, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/common";

const OPENING = "opening";

/**
 * Records a payment. Pass companyId and/or invoiceId to pre-select them
 * (e.g. from an invoice page); otherwise the user picks both.
 */
export default function RecordPaymentDialog({ open, onOpenChange, companyId: fixedCompanyId, invoiceId: fixedInvoiceId, onSaved }) {
  const [companyId, setCompanyId] = useState("");
  const [target, setTarget] = useState("");
  const [form, setForm] = useState({ amount: "", paymentDate: todayISO(), method: "UPI", reference: "", notes: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const companiesQ = useFetch(open && !fixedCompanyId ? "/companies" : null);
  const payablesQ = useFetch(open && companyId ? `/companies/${companyId}/payables` : null);

  useEffect(() => {
    if (!open) return;
    setCompanyId(fixedCompanyId ? String(fixedCompanyId) : "");
    setTarget(fixedInvoiceId ? String(fixedInvoiceId) : "");
    setForm({ amount: "", paymentDate: todayISO(), method: "UPI", reference: "", notes: "" });
    setErrors({});
  }, [open, fixedCompanyId, fixedInvoiceId]);

  const invoices = useMemo(() => payablesQ.data?.invoices ?? [], [payablesQ.data]);
  const openingDue = Number(payablesQ.data?.openingBalanceDue ?? 0);

  // Amount still due on the chosen invoice (or opening balance)
  const due = useMemo(() => {
    if (target === OPENING) return openingDue;
    const inv = invoices.find((i) => String(i.id) === target);
    return inv ? Number(inv.totalAmount) - Number(inv.amountPaid) : null;
  }, [target, invoices, openingDue]);

  // Pick the oldest open invoice by default, and pre-fill the full amount due
  useEffect(() => {
    if (!payablesQ.data || target) return;
    if (invoices.length) setTarget(String(invoices[0].id));
    else if (openingDue > 0) setTarget(OPENING);
  }, [payablesQ.data, invoices, openingDue, target]);
  useEffect(() => {
    if (due != null) setForm((f) => ({ ...f, amount: due.toFixed(2) }));
  }, [due]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    if (!target) return toast.error("Choose what this payment is for");
    setSaving(true);
    setErrors({});
    try {
      await api.post("/payments", {
        companyId: Number(companyId),
        invoiceId: target === OPENING ? null : Number(target),
        ...form,
      });
      toast.success(`Payment of ${formatCurrency(form.amount)} recorded`);
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not record payment"));
    } finally {
      setSaving(false);
    }
  }

  const nothingDue = payablesQ.data && invoices.length === 0 && openingDue <= 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>Partial payments are fine. A payment can't be more than what is due.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          {!fixedCompanyId && (
            <div className="space-y-1.5">
              <Label htmlFor="p-company">Company *</Label>
              <NativeSelect
                id="p-company"
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setTarget("");
                }}
                required
              >
                <option value="">Choose a company…</option>
                {(companiesQ.data?.companies ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}

          {companyId && (
            <div className="space-y-1.5">
              <Label htmlFor="p-target">Paying for *</Label>
              {payablesQ.loading ? (
                <p className="text-sm text-muted-foreground">Loading open invoices…</p>
              ) : nothingDue ? (
                <p className="rounded-md bg-muted px-3 py-2 text-sm">This company has nothing due right now.</p>
              ) : (
                <NativeSelect id="p-target" value={target} onChange={(e) => setTarget(e.target.value)} required>
                  {invoices.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.invoiceNumber} · {formatDate(i.invoiceDate)} · due {formatCurrency(Number(i.totalAmount) - Number(i.amountPaid))}
                    </option>
                  ))}
                  {openingDue > 0 && <option value={OPENING}>Opening balance · due {formatCurrency(openingDue)}</option>}
                </NativeSelect>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-amount">Amount (₹) *</Label>
              <Input
                id="p-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={due ?? undefined}
                required
                value={form.amount}
                onChange={set("amount")}
                aria-invalid={!!errors.amount}
              />
              {due != null && <p className="text-xs text-muted-foreground">Due: {formatCurrency(due)}</p>}
              <FieldError message={errors.amount} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-date">Payment date *</Label>
              <Input id="p-date" type="date" required value={form.paymentDate} onChange={set("paymentDate")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-method">Method *</Label>
              <NativeSelect id="p-method" value={form.method} onChange={set("method")}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-ref">Reference</Label>
              <Input id="p-ref" placeholder="UTR, cheque no." value={form.reference} onChange={set("reference")} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-notes">Notes</Label>
            <Textarea id="p-notes" rows={2} value={form.notes} onChange={set("notes")} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !target || nothingDue}>
              {saving && <Loader2 className="animate-spin" />}
              Record payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
