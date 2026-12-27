import { useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { CATEGORIES } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldError } from "@/components/common";

export default function FoodItemFormDialog({ open, onOpenChange, item, defaultCategory, onSaved }) {
  const [form, setForm] = useState({ name: "", category: "BREAKFAST", price: "" });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(
      item
        ? { name: item.name, category: item.category, price: String(item.price) }
        : { name: "", category: defaultCategory || "BREAKFAST", price: "" },
    );
  }, [open, item, defaultCategory]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const res = item ? await api.put(`/food-items/${item.id}`, form) : await api.post("/food-items", form);
      toast.success(item ? "Item updated" : "Item added");
      onSaved?.(res.data.item);
      onOpenChange(false);
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err, "Could not save item"));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!(await confirmDelete(`/food-items/${item.id}`, item.name))) return;
    onSaved?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? "Edit menu item" : "Add menu item"}</DialogTitle>
          <DialogDescription>
            {item ? "A new price applies to new orders only. Existing orders keep their price." : "Add a food item with its price."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="f-name">Item name *</Label>
            <Input id="f-name" required autoFocus value={form.name} onChange={set("name")} aria-invalid={!!errors.name} />
            <FieldError message={errors.name} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="f-category">Category *</Label>
              <NativeSelect id="f-category" value={form.category} onChange={set("category")}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-price">Price (₹) *</Label>
              <Input
                id="f-price"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.price}
                onChange={set("price")}
                aria-invalid={!!errors.price}
              />
              <FieldError message={errors.price} />
            </div>
          </div>
          <DialogFooter>
            {item && (
              <Button type="button" variant="ghost" className="sm:mr-auto" onClick={handleDelete}>
                <Trash2 /> Delete
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              {item ? "Save changes" : "Add item"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
