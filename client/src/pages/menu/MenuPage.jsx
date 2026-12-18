import { useState } from "react";
import { Plus, Search, Pencil, Power } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useDebounced, useFetch } from "@/hooks/useFetch";
import { CATEGORIES, categoryLabel, formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActiveBadge, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common";
import FoodItemFormDialog from "@/components/menu/FoodItemFormDialog";

const TABS = [{ value: "", label: "All" }, ...CATEGORIES];

export default function MenuPage() {
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const debounced = useDebounced(search);
  const { data, loading, error, reload } = useFetch("/food-items", {
    category: category || undefined,
    status,
    search: debounced || undefined,
  });
  const [dialog, setDialog] = useState({ open: false, item: null });

  async function toggleActive(item) {
    try {
      await api.patch(`/food-items/${item.id}/status`, { isActive: !item.isActive });
      toast.success(`${item.name} ${item.isActive ? "deactivated" : "activated"}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const items = data?.items ?? [];
  const filtered = Boolean(debounced || category || status !== "all");

  return (
    <>
      <PageHeader
        title="Menu"
        description="Food items and their current prices."
        actions={
          <Button onClick={() => setDialog({ open: true, item: null })}>
            <Plus /> Add item
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.value}
            onClick={() => setCategory(t.value)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
              category === t.value ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card className="gap-0 py-0">
        <div className="flex flex-col gap-3 border-b p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search items" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <NativeSelect className="sm:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All items</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </NativeSelect>
        </div>

        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : items.length === 0 ? (
          <EmptyState
            title={filtered ? "No items match" : "Your menu is empty"}
            description={filtered ? "Try another category or search." : "Add breakfast, tea, lunch and snack items with prices."}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="font-medium">{i.name}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{categoryLabel(i.category)}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatCurrency(i.price)}</TableCell>
                  <TableCell>
                    <ActiveBadge active={i.isActive} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => setDialog({ open: true, item: i })}>
                        <Pencil /> Edit
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => toggleActive(i)}>
                        <Power /> {i.isActive ? "Deactivate" : "Activate"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <FoodItemFormDialog
        open={dialog.open}
        item={dialog.item}
        defaultCategory={category}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />
    </>
  );
}
