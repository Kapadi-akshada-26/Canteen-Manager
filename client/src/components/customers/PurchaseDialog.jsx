import { useEffect, useState } from "react";
import { Loader2, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Balance from "@/components/customers/Balance";

let lineKey = 0;

// Adds what a customer took on credit. Tapping a menu item again adds one more.
export default function PurchaseDialog({ open, onOpenChange, customer, balance, onSaved }) {
  const foodQ = useFetch(open ? "/food-items" : null, { status: "active" });
  const [date, setDate] = useState(todayISO());
  const [lines, setLines] = useState([]);
  const [filter, setFilter] = useState("");
  const [other, setOther] = useState({ name: "", price: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(todayISO());
    setLines([]);
    setFilter("");
    setOther({ name: "", price: "" });
  }, [open]);

  const foods = foodQ.data?.items ?? [];
  const shown = foods.filter((f) => f.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const total = lines.reduce((sum, l) => sum + Math.round(Number(l.price) * 100) * (Number(l.quantity) || 0), 0) / 100;
  const setQuantity = (key, quantity) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, quantity } : l)));

  function pick(food) {
    setLines((ls) =>
      ls.some((l) => l.foodItemId === food.id)
        ? ls.map((l) => (l.foodItemId === food.id ? { ...l, quantity: String((Number(l.quantity) || 0) + 1) } : l))
        : [...ls, { key: ++lineKey, foodItemId: food.id, name: food.name, price: food.price, quantity: "1" }],
    );
  }

  function addOther() {
    if (!other.name.trim() || !(Number(other.price) > 0)) return toast.error("Enter a name and a price");
    setLines((ls) => [...ls, { key: ++lineKey, name: other.name.trim(), price: other.price, quantity: "1" }]);
    setOther({ name: "", price: "" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (other.name.trim() || other.price) return toast.error("Press Add next to the other item first, or clear it");
    setSaving(true);
    try {
      const items = lines.map(({ foodItemId, name, price, quantity }) =>
        foodItemId ? { foodItemId, quantity: Number(quantity) } : { name, price: Number(price), quantity: Number(quantity) },
      );
      await api.post(`/customers/${customer.id}/purchases`, { purchaseDate: date, items });
      toast.success(`${formatCurrency(total)} added for ${customer.name}`);
      onSaved();
      onOpenChange(false);
    } catch (err) {
      toast.error(err.response?.data?.details?.[0]?.message ?? errorMessage(err, "Could not add the purchase"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add purchase for {customer?.name}</DialogTitle>
          <DialogDescription>Tap an item to add it. Tap again for one more.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          {foods.length > 10 && (
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" placeholder="Find an item" value={filter} onChange={(e) => setFilter(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
            </div>
          )}
          <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto p-0.5">
            {foodQ.loading && !foodQ.data && <p className="text-sm text-muted-foreground">Loading the menu…</p>}
            {shown.map((f) => (
              <Button key={f.id} type="button" variant="outline" size="sm" onClick={() => pick(f)}>
                {f.name} <span className="font-normal text-muted-foreground tabular-nums">₹{Number(f.price)}</span>
              </Button>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="u-other">Something else</Label>
            <div className="flex gap-2">
              <Input id="u-other" maxLength={100} placeholder="Name" value={other.name} onChange={(e) => setOther((o) => ({ ...o, name: e.target.value }))} />
              <Input
                className="w-24"
                type="number"
                step="0.01"
                min="0"
                placeholder="₹"
                aria-label="Price"
                value={other.price}
                onChange={(e) => setOther((o) => ({ ...o, price: e.target.value }))}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addOther())}
              />
              <Button type="button" variant="outline" onClick={addOther}>
                <Plus /> Add
              </Button>
            </div>
          </div>

          {lines.length > 0 && (
            <ul className="divide-y rounded-xl border px-3">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                  <Input
                    className="h-9 w-18"
                    type="number"
                    min="1"
                    step="1"
                    required
                    aria-label={`Quantity of ${l.name}`}
                    value={l.quantity}
                    onChange={(e) => setQuantity(l.key, e.target.value)}
                  />
                  <span className="w-20 text-right tabular-nums">{formatCurrency(Number(l.price) * (Number(l.quantity) || 0))}</span>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${l.name}`} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                    <Trash2 className="text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="grid grid-cols-2 items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="u-date">Date</Label>
              <Input id="u-date" type="date" required max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="text-right">
              <p className="font-display text-2xl font-bold tabular-nums">{formatCurrency(total)}</p>
              <p className="text-xs text-muted-foreground">
                Balance after: <Balance value={Number(balance) + total} />
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || lines.length === 0}>
              {saving && <Loader2 className="animate-spin" />} Add purchase
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
