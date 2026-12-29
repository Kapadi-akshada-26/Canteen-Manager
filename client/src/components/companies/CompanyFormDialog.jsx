import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { BILLING_CYCLES } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/common";

const EMPTY = {
  name: "",
  contactPerson: "",
  phone: "",
  email: "",
  address: "",
  billingAddress: "",
  gstNumber: "",
  billingCycle: "MONTHLY",
  openingBalance: "0",
  discountRate: "0",
};

// Add or edit a company. Pass `company` to edit, or null to add.
export default function CompanyFormDialog({ open, onOpenChange, company, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      company
        ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, company[k] == null ? "" : String(company[k])]))
        : EMPTY,
    );
  }, [open, company]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const body = { ...form, openingBalance: form.openingBalance === "" ? 0 : form.openingBalance, discountRate: form.discountRate || 0 };
      const res = company ? await api.put(`/companies/${company.id}`, body) : await api.post("/companies", body);
      toast.success(company ? "Company updated" : "Company added");
      onSaved?.(res.data.company);
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save company"));
    } finally {
      setSaving(false);
    }
  }

  const field = (key, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`c-${key}`}>{label}</Label>
      <Input id={`c-${key}`} value={form[key]} onChange={set(key)} aria-invalid={!!errors[key]} {...props} />
      <FieldError message={errors[key]} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{company ? "Edit company" : "Add company"}</DialogTitle>
          <DialogDescription>Details used for orders and on invoices.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{field("name", "Company name *", { required: true, autoFocus: true })}</div>
          {field("contactPerson", "Contact person *", { required: true })}
          {field("phone", "Phone *", { required: true, inputMode: "tel" })}
          {field("email", "Email", { type: "email" })}
          {field("gstNumber", "GST number", { placeholder: "27ABCDE1234F1Z5", className: "uppercase" })}

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="c-address">Address</Label>
            <Textarea id="c-address" rows={2} value={form.address} onChange={set("address")} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="c-billingAddress">Billing address</Label>
            <Textarea
              id="c-billingAddress"
              rows={2}
              placeholder="Leave empty if same as address"
              value={form.billingAddress}
              onChange={set("billingAddress")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="c-billingCycle">Billing cycle</Label>
            <NativeSelect id="c-billingCycle" value={form.billingCycle} onChange={set("billingCycle")}>
              {BILLING_CYCLES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-openingBalance">Opening balance (₹)</Label>
            <Input
              id="c-openingBalance"
              type="number"
              step="0.01"
              value={form.openingBalance}
              onChange={set("openingBalance")}
              aria-invalid={!!errors.openingBalance}
            />
            <p className="text-xs text-muted-foreground">Amount already owed before using MealFlow.</p>
            <FieldError message={errors.openingBalance} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="c-discountRate">Usual discount (%)</Label>
            <Input
              id="c-discountRate"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={form.discountRate}
              onChange={set("discountRate")}
              aria-invalid={!!errors.discountRate}
            />
            <p className="text-xs text-muted-foreground">Filled in on each new invoice. You can change it there.</p>
            <FieldError message={errors.discountRate} />
          </div>

          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {company ? "Save changes" : "Add company"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
