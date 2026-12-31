import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/common";

const EMPTY = { name: "", phone: "", openingBalance: "0", notes: "" };

export default function CustomerFormDialog({ open, onOpenChange, customer, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(customer ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String(customer[k] ?? "")])) : EMPTY);
  }, [open, customer]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    const body = { ...form, openingBalance: form.openingBalance || 0 };
    try {
      const res = customer ? await api.put(`/customers/${customer.id}`, body) : await api.post("/customers", body);
      toast.success(customer ? "Customer updated" : "Customer added");
      onSaved(res.data.customer);
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save the customer"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{customer ? "Edit customer" : "Add customer"}</DialogTitle>
          <DialogDescription>A person who eats now and pays later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="u-name">Name *</Label>
            <Input id="u-name" required autoFocus maxLength={100} value={form.name} onChange={set("name")} aria-invalid={!!errors.name} />
            <FieldError message={errors.name} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-phone">Phone</Label>
            <Input id="u-phone" type="tel" maxLength={20} value={form.phone} onChange={set("phone")} aria-invalid={!!errors.phone} />
            <FieldError message={errors.phone} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="u-opening">Old balance (₹)</Label>
            <Input id="u-opening" type="number" step="0.01" value={form.openingBalance} onChange={set("openingBalance")} aria-invalid={!!errors.openingBalance} />
            <p className="text-xs text-muted-foreground">What they already owe in the notebook.</p>
            <FieldError message={errors.openingBalance} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="u-notes">Notes</Label>
            <Textarea id="u-notes" rows={2} maxLength={1000} value={form.notes} onChange={set("notes")} />
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />} {customer ? "Save changes" : "Add customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
