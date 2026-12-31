import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { CATEGORIES, MEAL_SESSIONS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

let rowKey = 0;
const row = (c = {}) => ({ key: ++rowKey, name: c.name ?? "", foodItemId: String(c.foodItemId ?? ""), mealSession: c.mealSession ?? "" });

// A first guess from a heading such as "eve tea". The owner can change it.
function guess(name, foods) {
  const n = name.toLowerCase();
  const meal = /dinner|night/.test(n)
    ? "DINNER"
    : /eve/.test(n)
      ? "EVENING_SNACKS"
      : /lunch|afternoon/.test(n)
        ? "LUNCH"
        : /mid/.test(n)
          ? "MID_MORNING"
          : /breakfast|morning|tea|nasta|nashta/.test(n)
            ? "BREAKFAST"
            : "";
  const same = foods.filter((f) => f.isActive && f.name.toLowerCase() === n);
  return { name, mealSession: meal, foodItemId: same.length === 1 ? same[0].id : "" };
}

/** Sets what each column of the daily sheet stands for. newNames are headings from an uploaded file. */
export default function SheetColumnsDialog({ open, onClose, columns, newNames = [], onSaved }) {
  const foodQ = useFetch(open ? "/food-items" : null);
  const foods = foodQ.data?.items;
  const [rows, setRows] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !foods) return;
    const next = [...columns.map(row), ...newNames.map((n) => row(guess(n, foods)))];
    setRows(next.length ? next : [row()]);
    // Only when the window opens, so typing isn't lost
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, foods]);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = rows.map(({ name, foodItemId, mealSession }) => ({ name, foodItemId: Number(foodItemId), mealSession }));
      const res = await api.put("/daily-sheet/columns", { columns: body });
      onSaved(res.data.columns);
    } catch (err) {
      const detail = err.response?.data?.details?.[0]?.message;
      toast.error(detail ?? errorMessage(err, "Could not save the columns"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{newNames.length ? "New columns in your file" : "Sheet columns"}</DialogTitle>
          <DialogDescription>
            {newNames.length
              ? "Choose the menu item and meal for each one. This is remembered for the next file. Remove a column to ignore it."
              : "One column for each item you deliver. Uploaded Excel files are matched by column name."}{" "}
            Item missing? <Link to="/menu" className="underline">Add it to the menu</Link> first.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-3">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:border-0 sm:p-0">
              <Input
                className="col-span-2 sm:col-span-1"
                required
                maxLength={100}
                placeholder="Column name"
                aria-label="Column name"
                value={r.name}
                onChange={(e) => update(r.key, { name: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="sm:order-last"
                aria-label={`Remove column ${r.name}`}
                onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              >
                <Trash2 className="text-muted-foreground" />
              </Button>
              <NativeSelect required aria-label="Menu item" value={r.foodItemId} onChange={(e) => update(r.key, { foodItemId: e.target.value })}>
                <option value="">Menu item…</option>
                {CATEGORIES.map((cat) => (
                  <optgroup key={cat.value} label={cat.label}>
                    {(foods ?? [])
                      .filter((f) => f.category === cat.value && (f.isActive || String(f.id) === r.foodItemId))
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </NativeSelect>
              <NativeSelect required aria-label="Meal" value={r.mealSession} onChange={(e) => update(r.key, { mealSession: e.target.value })}>
                <option value="">Meal…</option>
                {MEAL_SESSIONS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ))}
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, row()])}>
              <Plus /> Add column
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !foods}>
              {saving && <Loader2 className="animate-spin" />} Save columns
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
