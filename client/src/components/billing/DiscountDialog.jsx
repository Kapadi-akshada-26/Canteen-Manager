import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DiscountInput from "@/components/billing/DiscountInput";

const discountOf = (inv) =>
  inv.discountRate === null && Number(inv.discountAmount) > 0
    ? { type: "AMOUNT", value: String(Number(inv.discountAmount)) }
    : { type: "PERCENT", value: String(Number(inv.discountRate ?? 0)) };

// Changes the discount of an invoice that was already generated
export default function DiscountDialog({ open, onOpenChange, invoice, onSaved }) {
  const [discount, setDiscount] = useState(() => discountOf(invoice));
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDiscount(discountOf(invoice));
    setReason("");
  }, [open, invoice]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/invoices/${invoice.id}/discount`, { discountType: discount.type, discountValue: Number(discount.value) || 0, reason });
      toast.success("Discount saved");
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err, "Could not save the discount"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Discount on {invoice.invoiceNumber}</DialogTitle>
          <DialogDescription>
            Taken off the subtotal of {formatCurrency(invoice.subtotal)}
            {invoice.gstEnabled && ", before GST"}. Enter 0 to remove it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="d-value">Discount</Label>
            <DiscountInput id="d-value" value={discount} onChange={setDiscount} max={Number(invoice.subtotal)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="d-reason">Reason</Label>
            <Input id="d-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Save discount
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
