import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Lock, Pencil, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { STATUS_TRANSITIONS, deliveryLabel, formatCurrency, formatDate, formatDateTime, formatTime, mealLabel, statusInfo } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import OrderHistory from "@/components/orders/OrderHistory";
import { ErrorState, LoadingState, OrderStatusBadge, PageHeader } from "@/components/common";

const ACTION_LABEL = {
  CONFIRMED: { from: { DELIVERED: "Undo delivery" }, default: "Confirm" },
  DELIVERED: { default: "Mark delivered" },
  CANCELLED: { default: "Cancel order" },
  PENDING: { from: { CANCELLED: "Restore order" }, default: "Back to pending" },
};
const ACTION_VARIANT = { DELIVERED: "default", CANCELLED: "destructive" };

export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useFetch(`/orders/${id}`);
  const [busy, setBusy] = useState(null);

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const { order } = data;
  const locked = Boolean(order.invoiceId);
  const actions = locked ? [] : STATUS_TRANSITIONS[order.status];

  async function changeStatus(status) {
    let reason;
    if (status === "CANCELLED") {
      reason = window.prompt(`Why is ${order.orderNumber} being cancelled? Cancelled orders are never billed.`);
      if (reason === null) return;
    }
    setBusy(status);
    try {
      await api.patch(`/orders/${order.id}/status`, { status, reason });
      toast.success(`Order marked ${statusInfo(status).label.toLowerCase()}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const undelivered = order.deliveryStatus === "UNDELIVERED";
  const canMarkUndelivered = !locked && (undelivered || ["PENDING", "CONFIRMED"].includes(order.status));

  async function toggleUndelivered() {
    let reason;
    if (!undelivered) {
      reason = window.prompt(`Why was ${order.orderNumber} not delivered? It will not be billed.`);
      if (reason === null) return;
    }
    setBusy("UNDELIVERED");
    try {
      await api.patch(`/orders/${order.id}/delivery`, { deliveryStatus: undelivered ? "PENDING" : "UNDELIVERED", reason });
      toast.success(undelivered ? "Order is open again" : "Order marked not delivered");
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Orders
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {order.orderNumber} <OrderStatusBadge status={order.status} />
          </span>
        }
        description={
          <>
            <Link to={`/companies/${order.company.id}`} className="text-primary hover:underline">
              {order.company.name}
            </Link>{" "}
            · {formatDate(order.orderDate)} · {mealLabel(order.mealSession)}
          </>
        }
        actions={
          <>
            {!locked && order.status !== "CANCELLED" && (
              <Button variant="outline" asChild>
                <Link to={`/orders/${order.id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            )}
            {actions.map((s) => (
              <Button
                key={s}
                variant={ACTION_VARIANT[s] ?? "outline"}
                disabled={busy !== null}
                onClick={() => changeStatus(s)}
              >
                {busy === s && <Loader2 className="animate-spin" />}
                {ACTION_LABEL[s].from?.[order.status] ?? ACTION_LABEL[s].default}
              </Button>
            ))}
            {canMarkUndelivered && (
              <Button variant="outline" disabled={busy !== null} onClick={toggleUndelivered}>
                {busy === "UNDELIVERED" && <Loader2 className="animate-spin" />}
                {undelivered ? "Undo not delivered" : "Not delivered"}
              </Button>
            )}
            {!locked && ["PENDING", "CANCELLED"].includes(order.status) && (
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={async () => (await confirmDelete(`/orders/${order.id}`, order.orderNumber)) && navigate("/orders")}
              >
                <Trash2 /> Delete
              </Button>
            )}
          </>
        }
      />

      {locked && (
        <div className="mb-6 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <Lock className="size-4" /> Billed on invoice{" "}
          <Link to={`/billing/${order.invoice.id}`} className="font-medium underline">
            {order.invoice.invoiceNumber}
          </Link>
          . This order can no longer be changed.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>Items</CardTitle>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {order.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">{i.itemName}</TableCell>
                    <TableCell className="text-right tabular-nums">{i.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(i.unitPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(i.lineTotal)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={3} className="text-right">
                    Order total
                  </TableCell>
                  <TableCell className="text-right text-base tabular-nums">{formatCurrency(order.totalAmount)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </Card>
          <OrderHistory changes={order.changes} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</dt>
                <dd className="mt-1">
                  <OrderStatusBadge status={order.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivery</dt>
                <dd className="mt-1">
                  {deliveryLabel(order.deliveryStatus)}
                  {order.requestedDeliveryTime && ` · asked for by ${formatTime(order.requestedDeliveryTime)}`}
                </dd>
              </div>
              {order.deliveredAt && (
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivered at</dt>
                  <dd className="mt-1">{formatDateTime(order.deliveredAt)}</dd>
                </div>
              )}
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Billing</dt>
                <dd className="mt-1">
                  {locked ? (
                    <Link to={`/billing/${order.invoice.id}`} className="text-primary hover:underline">
                      Invoice {order.invoice.invoiceNumber}
                    </Link>
                  ) : order.status === "DELIVERED" ? (
                    "Ready to bill"
                  ) : (
                    "Only delivered orders are billed"
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Notes</dt>
                <dd className="mt-1 whitespace-pre-line">{order.notes || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Order received</dt>
                <dd className="mt-1">{formatDateTime(order.placedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Created</dt>
                <dd className="mt-1">{formatDateTime(order.createdAt)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
