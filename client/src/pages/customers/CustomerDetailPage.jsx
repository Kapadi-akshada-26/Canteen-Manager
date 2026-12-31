import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Pencil, Plus, Power, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency, formatDate, methodLabel } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActiveBadge, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/common";
import Balance from "@/components/customers/Balance";
import CustomerFormDialog from "@/components/customers/CustomerFormDialog";
import CustomerPaymentDialog from "@/components/customers/CustomerPaymentDialog";
import PurchaseDialog from "@/components/customers/PurchaseDialog";

const PAGE = 50;

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useFetch(`/customers/${id}`);
  const [dialog, setDialog] = useState(null);
  const [limit, setLimit] = useState(PAGE);

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const { customer, balance, bought, paid, entries } = data;

  async function toggleActive() {
    try {
      await api.patch(`/customers/${customer.id}/status`, { isActive: !customer.isActive });
      toast.success(customer.isActive ? "Customer deactivated" : "Customer activated");
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const dialogProps = (name) => ({ open: dialog === name, onOpenChange: (open) => !open && setDialog(null), customer, balance, onSaved: reload });

  return (
    <>
      <Link to="/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Customers
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {customer.name} <ActiveBadge active={customer.isActive} />
          </span>
        }
        description={[customer.phone, customer.notes].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button variant="outline" onClick={toggleActive}>
              <Power /> {customer.isActive ? "Deactivate" : "Activate"}
            </Button>
            {entries.length === 0 && (
              <Button variant="outline" onClick={async () => (await confirmDelete(`/customers/${customer.id}`, customer.name)) && navigate("/customers")}>
                <Trash2 /> Delete
              </Button>
            )}
            <Button variant="outline" onClick={() => setDialog("edit")}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={() => setDialog("payment")}>
              <Wallet /> Record payment
            </Button>
            {customer.isActive && (
              <Button onClick={() => setDialog("purchase")}>
                <Plus /> Add purchase
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label={Number(balance) < 0 ? "Paid in advance" : "Owes now"}
          value={<Balance value={Math.abs(Number(balance)) * (Number(balance) < 0 ? -1 : 1)} />}
          hint={Number(customer.openingBalance) !== 0 ? `Includes old balance of ${formatCurrency(customer.openingBalance)}` : undefined}
        />
        <StatCard label="Total purchases" value={formatCurrency(bought)} />
        <StatCard label="Total paid" value={formatCurrency(paid)} />
      </div>

      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4">
          <CardTitle>History</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Details</TableHead>
              <TableHead className="text-right">Purchase</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {entries.slice(0, limit).map((e) => {
              const isPurchase = e.type === "PURCHASE";
              return (
                <TableRow key={`${e.type}-${e.id}`}>
                  <TableCell>{formatDate(e.date)}</TableCell>
                  <TableCell className="min-w-40 whitespace-normal">
                    {isPurchase ? e.items.map((i) => `${i.quantity} × ${i.itemName}`).join(", ") : `Payment, ${methodLabel(e.method)}`}
                    {e.notes && <p className="text-xs text-muted-foreground">{e.notes}</p>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{isPurchase ? formatCurrency(e.amount) : ""}</TableCell>
                  <TableCell className="text-right tabular-nums text-emerald-700">{isPurchase ? "" : formatCurrency(e.amount)}</TableCell>
                  <TableCell className="text-right font-medium">
                    <Balance value={e.balance} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${isPurchase ? "purchase" : "payment"} of ${formatCurrency(e.amount)}`}
                      onClick={async () =>
                        (await confirmDelete(
                          `/customers/${isPurchase ? "purchases" : "payments"}/${e.id}`,
                          `${isPurchase ? "Purchase" : "Payment"} of ${formatCurrency(e.amount)}`,
                        )) && reload()
                      }
                    >
                      <Trash2 className="text-muted-foreground" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
            {entries.length <= limit && (
              <TableRow>
                <TableCell className="text-muted-foreground">—</TableCell>
                <TableCell>Old balance</TableCell>
                <TableCell />
                <TableCell />
                <TableCell className="text-right font-medium">
                  <Balance value={customer.openingBalance} />
                </TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
        {entries.length > limit && (
          <div className="border-t p-3 text-center">
            <Button variant="outline" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
              Show older entries
            </Button>
          </div>
        )}
      </Card>

      <CustomerFormDialog {...dialogProps("edit")} />
      <PurchaseDialog {...dialogProps("purchase")} />
      <CustomerPaymentDialog {...dialogProps("payment")} />
    </>
  );
}
