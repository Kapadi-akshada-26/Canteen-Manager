import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { CATEGORIES, MEAL_SESSIONS, WEEKDAYS, toDateInput, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/common";

let lineKey = 0;
const newLine = (foodItemId = "", quantity = "") => ({ key: ++lineKey, foodItemId: String(foodItemId), quantity: String(quantity) });

const formFor = (s) => ({
  mealSession: s?.mealSession ?? "",
  weekdays: s?.weekdays ?? WEEKDAYS.map((d) => d.value),
  startDate: s ? toDateInput(s.startDate) : todayISO(),
  endDate: toDateInput(s?.endDate),
  requestedDeliveryTime: s?.requestedDeliveryTime ?? "",
  notes: s?.notes ?? "",
  autoGenerate: s?.autoGenerate ?? true,
  lines: s ? s.items.map((i) => newLine(i.foodItemId, i.quantity)) : [newLine()],
});

// Add or edit a recurring schedule. Pass `schedule` to edit, or null to add.
export default function ScheduleFormDialog({ open, onOpenChange, companyId, schedule, onSaved }) {
  const [form, setForm] = useState(() => formFor(null));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const foods = useFetch(open ? "/food-items" : null).data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(formFor(schedule));
  }, [open, schedule]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (key, patch) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...patch } : l)) }));
  const toggleDay = (day) =>
    setForm((f) => ({ ...f, weekdays: f.weekdays.includes(day) ? f.weekdays.filter((d) => d !== day) : [...f.weekdays, day] }));
  const chosen = new Set(form.lines.map((l) => l.foodItemId));

  async function handleSubmit(e) {
    e.preventDefault();
    if (form.weekdays.length === 0) return toast.error("Choose at least one day");
    setSaving(true);
    setErrors({});
    try {
      const { lines, ...rest } = form;
      const body = { ...rest, companyId, items: lines.map((l) => ({ foodItemId: Number(l.foodItemId), quantity: Number(l.quantity) })) };
      const res = schedule ? await api.put(`/schedules/${schedule.id}`, body) : await api.post("/schedules", body);
      toast.success(schedule ? "Schedule updated" : "Schedule added");
      onSaved(res.data.generated);
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save schedule"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{schedule ? "Edit schedule" : "Add schedule"}</DialogTitle>
          <DialogDescription>
            Creates a pending order on each chosen day, except closed dates. Orders already created don&apos;t change.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="s-meal">Meal *</Label>
            <NativeSelect id="s-meal" required value={form.mealSession} onChange={(e) => set({ mealSession: e.target.value })}>
              <option value="">Choose a meal…</option>
              {MEAL_SESSIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-time">Deliver by</Label>
            <Input id="s-time" type="time" value={form.requestedDeliveryTime} onChange={(e) => set({ requestedDeliveryTime: e.target.value })} />
          </div>
          <fieldset className="space-y-1.5 sm:col-span-2">
            <legend className="text-sm font-medium">Days *</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {WEEKDAYS.map((d) => (
                <label key={d.value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={form.weekdays.includes(d.value)} onChange={() => toggleDay(d.value)} /> {d.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2 sm:col-span-2">
            <Label>Usual items *</Label>
            {form.lines.map((l) => (
              <div key={l.key} className="flex gap-2">
                <NativeSelect
                  className="min-w-0 flex-1"
                  required
                  aria-label="Item"
                  value={l.foodItemId}
                  onChange={(e) => setLine(l.key, { foodItemId: e.target.value })}
                >
                  <option value="">Choose an item…</option>
                  {CATEGORIES.map((cat) => {
                    const items = foods.filter(
                      (f) => f.category === cat.value && (String(f.id) === l.foodItemId || (f.isActive && !chosen.has(String(f.id)))),
                    );
                    return items.length ? (
                      <optgroup key={cat.value} label={cat.label}>
                        {items.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                            {!f.isActive ? " (inactive)" : ""}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </NativeSelect>
                <Input
                  className="w-24"
                  type="number"
                  min="1"
                  step="1"
                  required
                  placeholder="Qty"
                  aria-label="Quantity"
                  value={l.quantity}
                  onChange={(e) => setLine(l.key, { quantity: e.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove item"
                  disabled={form.lines.length === 1}
                  onClick={() => set({ lines: form.lines.filter((x) => x.key !== l.key) })}
                >
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => set({ lines: [...form.lines, newLine()] })}>
              <Plus /> Add item
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-start">Starts on *</Label>
            <Input id="s-start" type="date" required value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-end">Ends on</Label>
            <Input
              id="s-end"
              type="date"
              min={form.startDate}
              value={form.endDate}
              onChange={(e) => set({ endDate: e.target.value })}
              aria-invalid={!!errors.endDate}
            />
            <FieldError message={errors.endDate} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="s-notes">Notes</Label>
            <Input id="s-notes" value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium sm:col-span-2">
            <Checkbox checked={form.autoGenerate} onChange={(e) => set({ autoGenerate: e.target.checked })} />
            Create each day&apos;s order automatically
          </label>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {schedule ? "Save changes" : "Add schedule"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
