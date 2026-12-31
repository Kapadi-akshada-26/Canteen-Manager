import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, FilePlus2, Pencil, Plus, Power, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useFetch } from "@/hooks/useFetch";
import { cycleLabel, formatCurrency, formatDate } from "@/lib/format";
import { confirmDelete } from "@/lib/remove";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ActiveBadge,
  EmptyState,
  ErrorState,
  LoadingState,
  OrderStatusBadge,
  PageHeader,
  StatCard,
} from "@/components/common";
import CompanyFormDialog from "@/components/companies/CompanyFormDialog";
import CompanyHistory from "@/components/companies/CompanyHistory";
import CompanyLedger from "@/components/companies/CompanyLedger";
import CompanyRates from "@/components/companies/CompanyRates";
import CompanySchedules from "@/components/companies/CompanySchedules";
import RecordPaymentDialog from "@/components/billing/RecordPaymentDialog";

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm whitespace-pre-line">{children || "—"}</dd>
    </div>
  );
}

export default function CompanyDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useFetch(`/companies/${id}`);
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [ledgerKey, setLedgerKey] = useState(0);
  const [historyKey, setHistoryKey] = useState(0);

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const { company, stats, recentOrders } = data;
  const s = stats.ordersByStatus;

  async function toggleActive() {
    try {
      await api.patch(`/companies/${company.id}/status`, { isActive: !company.isActive });
      toast.success(company.isActive ? "Company deactivated" : "Company activated");
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <>
      <Link to="/companies" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Companies
      </Link>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {company.name} <ActiveBadge active={company.isActive} />
          </span>
        }
        description={`${cycleLabel(company.billingCycle)} billing${Number(company.discountRate) > 0 ? ` · ${Number(company.discountRate)}% discount` : ""}`}
        actions={
          <>
            <Button variant="outline" onClick={toggleActive}>
              <Power /> {company.isActive ? "Deactivate" : "Activate"}
            </Button>
            <Button
              variant="outline"
              onClick={async () => (await confirmDelete(`/companies/${company.id}`, company.name)) && navigate("/companies")}
            >
              <Trash2 /> Delete
            </Button>
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={() => setPaying(true)}>
              <Wallet /> Record payment
            </Button>
            <Button variant="outline" asChild>
              <Link to={`/billing/new?companyId=${company.id}`}>
                <FilePlus2 /> Generate invoice
              </Link>
            </Button>
            {company.isActive && (
              <Button asChild>
                <Link to={`/orders/new?companyId=${company.id}`}>
                  <Plus /> New order
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Delivered, not billed"
          value={formatCurrency(stats.unbilledDelivered.amount)}
          hint={`${stats.unbilledDelivered.count} order(s) waiting for an invoice`}
        />
        <StatCard label="Delivered orders" value={s.DELIVERED?.count ?? 0} hint={formatCurrency(s.DELIVERED?.amount ?? 0)} />
        <StatCard
          label="Open orders"
          value={(s.PENDING?.count ?? 0) + (s.CONFIRMED?.count ?? 0)}
          hint="Pending or confirmed"
        />
        <StatCard
          label="Outstanding balance"
          value={formatCurrency(stats.outstanding)}
          hint={`Includes opening balance of ${formatCurrency(company.openingBalance)}`}
          className={Number(stats.outstanding) > 0 ? "border-amber-200" : ""}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4">
              <Detail label="Contact person">{company.contactPerson}</Detail>
              <Detail label="Phone">{company.phone}</Detail>
              <Detail label="Email">{company.email}</Detail>
              <Detail label="GST number">{company.gstNumber}</Detail>
              <Detail label="Address">{company.address}</Detail>
              <Detail label="Billing address">{company.billingAddress || company.address}</Detail>
            </dl>
          </CardContent>
        </Card>

        <Card className="gap-0 pb-0 lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-4">
            <CardTitle>Recent orders</CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to={`/orders?companyId=${company.id}`}>View all</Link>
            </Button>
          </CardHeader>
          {recentOrders.length === 0 ? (
            <EmptyState title="No orders yet" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recentOrders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <Link to={`/orders/${o.id}`} className="font-medium text-primary hover:underline">
                        {o.orderNumber}
                      </Link>
                    </TableCell>
                    <TableCell>{formatDate(o.orderDate)}</TableCell>
                    <TableCell>
                      <OrderStatusBadge status={o.status} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(o.totalAmount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <div className="mt-6 space-y-6">
        <CompanyRates companyId={company.id} />
        <CompanySchedules
          companyId={company.id}
          canAdd={company.isActive}
          onOrdersCreated={() => {
            reload();
            setHistoryKey((k) => k + 1);
          }}
        />
        <CompanyHistory key={historyKey} companyId={company.id} />
        <CompanyLedger companyId={company.id} refreshKey={ledgerKey} />
      </div>

      <RecordPaymentDialog
        open={paying}
        onOpenChange={setPaying}
        companyId={company.id}
        onSaved={() => {
          reload();
          setLedgerKey((k) => k + 1);
        }}
      />
      <CompanyFormDialog open={editing} onOpenChange={setEditing} company={company} onSaved={reload} />
    </>
  );
}
