import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { formatDate, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/common";

const TYPES = { NATIONAL_HOLIDAY: "National holiday", CLOSURE: "Canteen closed" };
const EMPTY = { date: "", name: "", type: "NATIONAL_HOLIDAY" };

// Dates when regular orders are not created. The owner can still add an order by hand.
export default function ClosureDates() {
  const { data, loading, error, reload } = useFetch("/closures", { from: todayISO() });
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const { data: saved } = await api.post("/closures", form);
      toast.success(`${formatDate(saved.closure.date)} added`);
      if (saved.openOrders > 0) toast.warning(`${saved.openOrders} open order(s) already exist for that date. Cancel them if they are not needed.`);
      setForm(EMPTY);
      reload();
    } catch (err) {
      toast.error(errorMessage(err, "Could not add the date"));
    } finally {
      setSaving(false);
    }
  }

  async function remove(closure) {
    if (!window.confirm(`Remove ${closure.name} on ${formatDate(closure.date)}? Regular orders will be created for that day.`)) return;
    try {
      await api.delete(`/closures/${closure.id}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Card className="mt-6 max-w-3xl">
      <CardHeader>
        <CardTitle>Holidays and closed dates</CardTitle>
        <CardDescription>Regular orders are not created on these dates.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <form onSubmit={handleSubmit} className="grid items-end gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="c-date">Date *</Label>
            <Input id="c-date" type="date" required min={todayISO()} value={form.date} onChange={set("date")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-type">Type</Label>
            <NativeSelect id="c-type" value={form.type} onChange={set("type")}>
              {Object.entries(TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-name">Name *</Label>
            <Input id="c-name" required minLength={2} maxLength={100} placeholder="Republic Day" value={form.name} onChange={set("name")} />
          </div>
          <Button type="submit" variant="outline" className="justify-self-start" disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Plus />} Add date
          </Button>
        </form>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : data.closures.length === 0 ? (
          <p className="text-sm text-muted-foreground">No upcoming closed dates.</p>
        ) : (
          <ul className="divide-y border-t text-sm">
            {data.closures.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <div>
                  <p className="font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(c.date)} · {TYPES[c.type]}
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Remove ${c.name}`} onClick={() => remove(c)}>
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
