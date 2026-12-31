import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { PAYMENT_METHODS, formatCurrency, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Balance from "@/components/customers/Balance";

export default function CustomerPaymentDialog({ open, onOpenChange, customer, balance, onSaved }) {
  const [form, setForm] = useState({ amount: "", paymentDate: todayISO(), method: "CASH", notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm({ amount: "", paymentDate: todayISO(), method: "CASH", notes: "" });
  }, [open]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/customers/${customer.id}/payments`, form);
      toast.success(`Payment of ${formatCurrency(form.amount)} recorded`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err.response?.data?.details?.[0]?.message ?? errorMessage(err, "Could not record the payment"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Payment from {customer?.name}</DialogTitle>
          <DialogDescription>Any extra amount is kept as an advance.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="y-amount">Amount (₹) *</Label>
            <Input id="y-amount" type="number" step="0.01" min="0.01" required autoFocus value={form.amount} onChange={set("amount")} />
            {Number(balance) > 0 && (
              <button type="button" className="text-xs text-primary hover:underline" onClick={() => setForm((f) => ({ ...f, amount: Number(balance).toFixed(2) }))}>
                Pay all: {formatCurrency(balance)}
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="y-method">Method</Label>
            <NativeSelect id="y-method" value={form.method} onChange={set("method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="y-date">Date</Label>
            <Input id="y-date" type="date" required max={todayISO()} value={form.paymentDate} onChange={set("paymentDate")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="y-notes">Notes</Label>
            <Input id="y-notes" maxLength={500} value={form.notes} onChange={set("notes")} />
          </div>
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Balance after: <Balance value={Number(balance) - (Number(form.amount) || 0)} />
          </p>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />} Record payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
