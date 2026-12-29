import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import ClosureDates from "@/components/settings/ClosureDates";
import ExcelDownload from "@/components/settings/ExcelDownload";
import RecycleBin from "@/components/settings/RecycleBin";
import { ErrorState, FieldError, LoadingState, PageHeader } from "@/components/common";

const FIELDS = ["businessName", "address", "phone", "email", "gstNumber", "paymentDetails", "invoiceFooter"];

export default function SettingsPage() {
  const { data, loading, error, reload } = useFetch("/settings");
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data) setForm(Object.fromEntries(FIELDS.map((k) => [k, data.settings[k] ?? ""])));
  }, [data]);

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!form) return null;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const field = (k, label, props = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`s-${k}`}>{label}</Label>
      <Input id={`s-${k}`} value={form[k]} onChange={set(k)} aria-invalid={!!errors[k]} {...props} />
      <FieldError message={errors[k]} />
    </div>
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await api.put("/settings", form);
      toast.success("Settings saved. New PDFs will use these details.");
      reload();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save settings"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Settings" description="Your canteen's details, printed on every invoice PDF." />
      <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Business details</CardTitle>
            <CardDescription>Shown at the top of invoices.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">{field("businessName", "Business name *", { required: true })}</div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="s-address">Address</Label>
              <Textarea id="s-address" rows={2} value={form.address} onChange={set("address")} />
            </div>
            {field("phone", "Phone")}
            {field("email", "Email", { type: "email" })}
            {field("gstNumber", "GSTIN (optional)", { className: "uppercase", placeholder: "27ABCDE1234F1Z5" })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Invoice text</CardTitle>
            <CardDescription>Optional lines printed below the totals.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="s-paymentDetails">Payment details</Label>
              <Textarea
                id="s-paymentDetails"
                rows={3}
                placeholder={"Bank: …, A/c …, IFSC …\nUPI: …"}
                value={form.paymentDetails}
                onChange={set("paymentDetails")}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-invoiceFooter">Footer note</Label>
              <Input id="s-invoiceFooter" placeholder="Thank you for your business." value={form.invoiceFooter} onChange={set("invoiceFooter")} />
            </div>
          </CardContent>
        </Card>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Save />}
          Save settings
        </Button>
      </form>
      <ClosureDates />
      <ExcelDownload />
      <RecycleBin />
    </>
  );
}
