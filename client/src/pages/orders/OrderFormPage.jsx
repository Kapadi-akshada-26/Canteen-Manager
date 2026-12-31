import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { CATEGORIES, MEAL_SESSIONS, formatCurrency, nowInIndia, toDateInput, todayISO } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, PageHeader } from "@/components/common";

const toPaise = (v) => Math.round(Number(v) * 100);
let lineKey = 0;
const newLine = (foodItemId = "", quantity = 1) => ({ key: ++lineKey, foodItemId: String(foodItemId), quantity: String(quantity) });

// Used for both "New order" (/orders/new) and "Edit order" (/orders/:id/edit)
export default function OrderFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const companiesQ = useFetch("/companies");
  const foodQ = useFetch("/food-items");
  const orderQ = useFetch(isEdit ? `/orders/${id}` : null);

  const [companyId, setCompanyId] = useState(searchParams.get("companyId") ?? "");
  const ratesQ = useFetch(companyId ? `/companies/${companyId}/rates` : null);
  const [orderDate, setOrderDate] = useState(todayISO());
  const [mealSession, setMealSession] = useState("");
  const [placedAt, setPlacedAt] = useState(nowInIndia);
  const [deliveryTime, setDeliveryTime] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  // "+ Add" on a dish (menu or dashboard) opens a new order with that dish already on it
  const [lines, setLines] = useState(() => [newLine(isEdit ? "" : (searchParams.get("item") ?? ""))]);
  const [saving, setSaving] = useState(false);

  const existing = orderQ.data?.order;

  // Fill the form when editing
  useEffect(() => {
    if (!existing) return;
    setCompanyId(String(existing.companyId));
    setOrderDate(toDateInput(existing.orderDate));
    setMealSession(existing.mealSession);
    setDeliveryTime(existing.requestedDeliveryTime ?? "");
    setNotes(existing.notes ?? "");
    setLines(existing.items.map((i) => newLine(i.foodItemId, i.quantity)));
  }, [existing]);

  // Items already on the order keep their saved price; new items use the company's rate or the menu price
  const savedPrices = useMemo(
    () => new Map((existing?.items ?? []).map((i) => [String(i.foodItemId), i])),
    [existing],
  );
  const foods = useMemo(() => foodQ.data?.items ?? [], [foodQ.data]);
  const foodById = useMemo(() => new Map(foods.map((f) => [String(f.id), f])), [foods]);

  const rates = useMemo(() => new Map((ratesQ.data?.items ?? []).map((i) => [String(i.id), i.companyPrice])), [ratesQ.data]);

  // Saved prices belong to the order's company: moving the order to another one re-prices it
  const sameCompany = String(existing?.companyId) === companyId;
  const priceOf = (foodItemId) =>
    (sameCompany ? savedPrices.get(foodItemId)?.unitPrice : null) ?? rates.get(foodItemId) ?? foodById.get(foodItemId)?.price ?? 0;
  const lineTotal = (l) => (l.foodItemId ? toPaise(priceOf(l.foodItemId)) * (Number(l.quantity) || 0) : 0);
  const totalPaise = lines.reduce((sum, l) => sum + lineTotal(l), 0);

  const companies = (companiesQ.data?.companies ?? []).filter((c) => c.isActive || String(c.id) === companyId);

  if (companiesQ.loading || foodQ.loading || (isEdit && orderQ.loading)) return <LoadingState />;
  const loadError = companiesQ.error || foodQ.error || orderQ.error;
  if (loadError) return <ErrorState message={loadError} />;
  if (existing && (existing.invoiceId || existing.status === "CANCELLED")) {
    return (
      <ErrorState
        message={existing.invoiceId ? "This order is billed and locked." : "Restore this cancelled order before editing it."}
      />
    );
  }

  const updateLine = (key, patch) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const removeLine = (key) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
  const chosen = new Set(lines.map((l) => l.foodItemId).filter(Boolean));

  // Options for one line: active items, plus whatever this line (or the saved order) already has
  function optionsFor(line) {
    return CATEGORIES.map((cat) => ({
      ...cat,
      items: foods.filter(
        (f) =>
          f.category === cat.value &&
          (f.isActive || savedPrices.has(String(f.id))) &&
          (!chosen.has(String(f.id)) || String(f.id) === line.foodItemId),
      ),
    })).filter((g) => g.items.length);
  }

  // Once an order is confirmed, every change needs a reason for the order's history
  const needsReason = isEdit && existing && existing.status !== "PENDING";

  async function handleSubmit(e) {
    e.preventDefault();
    const items = lines
      .filter((l) => l.foodItemId)
      .map((l) => ({ foodItemId: Number(l.foodItemId), quantity: Number(l.quantity) }));
    if (!companyId) return toast.error("Choose a company");
    if (items.length === 0) return toast.error("Add at least one item");
    if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity < 1)) return toast.error("Quantities must be whole numbers of at least 1");

    setSaving(true);
    try {
      const body = {
        companyId: Number(companyId),
        orderDate,
        mealSession,
        requestedDeliveryTime: deliveryTime,
        notes,
        items,
        ...(isEdit ? { reason } : { placedAt: `${placedAt}:00+05:30` }),
      };
      const res = isEdit ? await api.put(`/orders/${id}`, body) : await api.post("/orders", body);
      toast.success(isEdit ? "Order updated" : `Order ${res.data.order.orderNumber} created`);
      navigate(`/orders/${res.data.order.id}`);
    } catch (err) {
      toast.error(errorMessage(err, "Could not save order"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Link
        to={isEdit ? `/orders/${id}` : "/orders"}
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {isEdit ? existing?.orderNumber : "Orders"}
      </Link>
      <PageHeader
        title={isEdit ? `Edit ${existing?.orderNumber}` : "New order"}
        description={isEdit ? "Items already on the order keep their original price." : "Prices are the company's own rates, or the menu price if it has none."}
      />

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="hidden grid-cols-12 gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid">
              <span className="col-span-5">Item</span>
              <span className="col-span-2">Qty</span>
              <span className="col-span-2 text-right">Price</span>
              <span className="col-span-2 text-right">Total</span>
            </div>
            {lines.map((l) => (
              <div key={l.key} className="grid grid-cols-12 items-center gap-3 rounded-lg border p-3 sm:border-0 sm:p-0">
                <NativeSelect
                  className="col-span-12 sm:col-span-5"
                  value={l.foodItemId}
                  onChange={(e) => updateLine(l.key, { foodItemId: e.target.value })}
                  aria-label="Item"
                >
                  <option value="">Choose an item…</option>
                  {optionsFor(l).map((g) => (
                    <optgroup key={g.value} label={g.label}>
                      {g.items.map((f) => (
                        <option key={f.id} value={f.id}>
                          {savedPrices.get(String(f.id))?.itemName ?? f.name}
                          {!f.isActive ? " (inactive)" : ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </NativeSelect>
                <Input
                  className="col-span-4 sm:col-span-2"
                  type="number"
                  min="1"
                  step="1"
                  value={l.quantity}
                  onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                  aria-label="Quantity"
                />
                <span className="col-span-3 text-right text-sm tabular-nums text-muted-foreground sm:col-span-2">
                  {l.foodItemId ? formatCurrency(priceOf(l.foodItemId)) : "—"}
                </span>
                <span className="col-span-3 text-right text-sm font-medium tabular-nums sm:col-span-2">
                  {formatCurrency(lineTotal(l) / 100)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="col-span-2 justify-self-end sm:col-span-1"
                  onClick={() => removeLine(l.key)}
                  disabled={lines.length === 1}
                  aria-label="Remove item"
                >
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, newLine()])}>
              <Plus /> Add item
            </Button>
            {foods.filter((f) => f.isActive).length === 0 && (
              <p className="text-sm text-warning">
                Your menu has no active items. <Link to="/menu" className="underline">Add menu items</Link> first.
              </p>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Order details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="o-company">Company *</Label>
                <NativeSelect id="o-company" value={companyId} onChange={(e) => setCompanyId(e.target.value)} required>
                  <option value="">Choose a company…</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </NativeSelect>
                {companies.length === 0 && (
                  <p className="text-sm text-warning">
                    No active companies. <Link to="/companies" className="underline">Add a company</Link> first.
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-date">Order date *</Label>
                <Input id="o-date" type="date" required value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-meal">Meal *</Label>
                <NativeSelect id="o-meal" value={mealSession} onChange={(e) => setMealSession(e.target.value)} required>
                  <option value="">Choose a meal…</option>
                  {MEAL_SESSIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {!isEdit && (
                <div className="space-y-1.5">
                  <Label htmlFor="o-placed">Order received at *</Label>
                  <Input id="o-placed" type="datetime-local" required value={placedAt} onChange={(e) => setPlacedAt(e.target.value)} />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="o-time">Deliver by</Label>
                <Input id="o-time" type="time" value={deliveryTime} onChange={(e) => setDeliveryTime(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="o-notes">Notes</Label>
                <Textarea id="o-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
              {needsReason && (
                <div className="space-y-1.5">
                  <Label htmlFor="o-reason">Reason for change *</Label>
                  <Input id="o-reason" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <p className="text-xs text-muted-foreground">This order is already confirmed. The original stays in its history.</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted-foreground">Order total</span>
                <span className="text-2xl font-semibold tabular-nums">{formatCurrency(totalPaise / 100)}</span>
              </div>
              <Button type="submit" className="h-10 w-full" disabled={saving}>
                {saving && <Loader2 className="animate-spin" />}
                {isEdit ? "Save changes" : "Create order"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </form>
    </>
  );
}
