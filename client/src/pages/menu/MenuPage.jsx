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
import { Link } from "react-router-dom";
import { ActiveBadge, EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/common";
import FoodItemFormDialog from "@/components/menu/FoodItemFormDialog";
import { FoodVisual } from "@/components/menu/FoodVisual";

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
        description="Your dishes and today's prices. Tap Add to start an order with a dish."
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
              "rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
              category === t.value ? "border-brand-ink bg-brand-ink text-white" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search dishes" className="rounded-full bg-card pl-10" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <NativeSelect className="rounded-full sm:w-44" value={status} onChange={(e) => setStatus(e.target.value)}>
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
        <div className="rounded-2xl border bg-card">
          <EmptyState
            title={filtered ? "No items match" : "Your menu is empty"}
            description={filtered ? "Try another category or search." : "Add breakfast, tea, lunch and snack items with prices."}
          />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((i) => (
            <article
              key={i.id}
              className={cn(
                "flex flex-col overflow-hidden rounded-2xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-shadow hover:shadow-md",
                !i.isActive && "opacity-75",
              )}
            >
              <div className="relative">
                <FoodVisual category={i.category} imageKey={i.imageKey} className={cn("h-32", !i.isActive && "grayscale")} />
                <span className="absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-foreground shadow-sm backdrop-blur">
                  {categoryLabel(i.category)}
                </span>
                <span className="absolute top-3 right-3">
                  <ActiveBadge active={i.isActive} />
                </span>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="line-clamp-2 text-base leading-snug font-semibold">{i.name}</h3>
                  <p className="shrink-0 font-display text-lg leading-tight font-bold tabular-nums">{formatCurrency(i.price)}</p>
                </div>
                <div className="mt-auto flex items-center gap-1 pt-4">
                  <Button variant="ghost" size="sm" onClick={() => setDialog({ open: true, item: i })}>
                    <Pencil /> Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => toggleActive(i)}>
                    <Power /> {i.isActive ? "Deactivate" : "Activate"}
                  </Button>
                  {i.isActive && (
                    <Button size="sm" className="ml-auto" asChild>
                      <Link to={`/orders/new?item=${i.id}`} aria-label={`New order with ${i.name}`}>
                        <Plus /> Add
                      </Link>
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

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
