import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { categoryLabel, formatCurrency } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState } from "@/components/common";

const asText = (price) => (price === null ? "" : String(Number(price)));

// This company's own price for each menu item. Empty = the menu price.
export default function CompanyRates({ companyId }) {
  const { data, loading, error, reload } = useFetch(`/companies/${companyId}/rates`);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);

  const items = (data?.items ?? []).filter((i) => i.isActive || i.companyPrice !== null);
  const changed = items.filter((i) => draft[i.id] !== undefined && draft[i.id].trim() !== asText(i.companyPrice));

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const rates = changed.map((i) => ({ foodItemId: i.id, price: draft[i.id].trim() === "" ? null : Number(draft[i.id]) }));
      await api.put(`/companies/${companyId}/rates`, { rates });
      toast.success("Rates saved");
      setDraft({});
      reload();
    } catch (err) {
      toast.error(errorMessage(err, "Could not save the rates"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="gap-0 pb-0">
      <form onSubmit={save}>
        <CardHeader className="flex flex-row items-center justify-between gap-4 pb-4">
          <div className="space-y-1.5">
            <CardTitle>Rates for this company</CardTitle>
            <CardDescription>Leave a rate empty to use the menu price. New rates apply to new orders.</CardDescription>
          </div>
          <Button type="submit" size="sm" disabled={saving || changed.length === 0}>
            {saving && <Loader2 className="animate-spin" />} Save rates
          </Button>
        </CardHeader>
        {loading && !data ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : items.length === 0 ? (
          <EmptyState title="No menu items yet" description="Add items on the Menu page first." />
        ) : (
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Menu price</TableHead>
                  <TableHead className="w-40 text-right">Rate (₹)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="whitespace-normal">
                      {i.name}
                      <p className="text-xs text-muted-foreground">
                        {categoryLabel(i.category)}
                        {!i.isActive && ", inactive"}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{formatCurrency(i.price)}</TableCell>
                    <TableCell>
                      <Input
                        className="ml-auto w-28 text-right tabular-nums"
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Rate for ${i.name}`}
                        placeholder={asText(i.price)}
                        value={draft[i.id] ?? asText(i.companyPrice)}
                        onChange={(e) => setDraft((d) => ({ ...d, [i.id]: e.target.value }))}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </form>
    </Card>
  );
}
