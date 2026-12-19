import { Link } from "react-router-dom";
import { ArrowDownLeft, FileText, Plus } from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { formatCurrency, formatDate, statusInfo } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, LoadingState, PageHeader, StatCard, EmptyState } from "@/components/common";
import { TrendChart } from "@/components/charts/charts";
import { useAuth } from "@/context/AuthContext";

const shortDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export default function DashboardPage() {
  const { admin } = useAuth();
  const { data, loading, error, reload } = useFetch("/dashboard");

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const d = data;
  const monthLabel = new Date().toLocaleDateString("en-IN", { month: "long" });
  const hasSales = d.last30Days.some((x) => Number(x.amount) > 0);

  return (
    <>
      <PageHeader
        title={`Welcome, ${admin?.name}`}
        description={`Figures for today, ${formatDate(d.today)}. Sales are delivered orders, before GST.`}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/billing/new">
                <FileText /> Generate invoice
              </Link>
            </Button>
            <Button asChild>
              <Link to="/orders/new">
                <Plus /> New order
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="Today's sales" value={formatCurrency(d.todaySales)} hint={`${d.todayDelivered} order(s) delivered today`} />
        <StatCard label={`${monthLabel} sales`} value={formatCurrency(d.monthSales)} hint="Delivered orders this month" />
        <StatCard
          label="Today's orders"
          value={d.todayOrders.total}
          hint={
            Object.entries(d.todayOrders.byStatus)
              .filter(([s]) => s !== "CANCELLED")
              .map(([s, n]) => `${n} ${statusInfo(s).label.toLowerCase()}`)
              .join(" · ") || "None yet"
          }
        />
        <StatCard label="Active companies" value={d.activeCompanies} />
        <StatCard
          label="Pending payments"
          value={formatCurrency(d.pendingPayments.due)}
          hint={`${d.pendingPayments.invoices} unpaid or part-paid invoice(s)`}
        />
        <StatCard
          label="Total outstanding"
          value={formatCurrency(d.totalOutstanding)}
          hint="Including opening balances"
          className={Number(d.totalOutstanding) > 0 ? "border-amber-200" : ""}
        />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Sales, last 30 days</CardTitle>
          </CardHeader>
          <CardContent>
            {hasSales ? (
              <TrendChart
                data={d.last30Days.map((x) => ({ ...x, amount: Number(x.amount) }))}
                xKey="date"
                yKey="amount"
                tickFormatter={shortDay}
                labelFormatter={(v) => formatDate(v)}
                extra={(row) => `${row.orders} order(s) delivered`}
              />
            ) : (
              <EmptyState title="No deliveries in the last 30 days" description="Mark orders as delivered to see sales here." />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{monthLabel} orders</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {d.monthOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground">No orders this month yet.</p>
            ) : (
              ["PENDING", "CONFIRMED", "DELIVERED", "CANCELLED"].map((s) => {
                const row = d.monthOrders.find((m) => m.status === s);
                return (
                  <div key={s} className="flex items-center justify-between text-sm">
                    <span>{statusInfo(s).label}</span>
                    <span className="tabular-nums">
                      <span className="font-semibold">{row?.count ?? 0}</span>
                      <span className="ml-2 text-muted-foreground">{formatCurrency(row?.amount ?? 0)}</span>
                    </span>
                  </div>
                );
              })
            )}
            {d.topDebtors.length > 0 && (
              <div className="border-t pt-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Who owes the most</p>
                {d.topDebtors.map((t) => (
                  <Link key={t.companyId} to={`/companies/${t.companyId}`} className="flex justify-between py-1 text-sm hover:underline">
                    <span className="truncate">{t.name}</span>
                    <span className="ml-3 font-medium tabular-nums">{formatCurrency(t.outstanding)}</span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent transactions</CardTitle>
        </CardHeader>
        <CardContent>
          {d.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">No invoices or payments yet.</p>
          ) : (
            <ul className="divide-y">
              {d.recent.map((r) => (
                <li key={`${r.type}-${r.id}`} className="flex items-center gap-3 py-3">
                  <span className={`rounded-full p-2 ${r.type === "PAYMENT" ? "bg-emerald-50 text-brand-emerald" : "bg-muted text-primary"}`}>
                    {r.type === "PAYMENT" ? <ArrowDownLeft className="size-4" /> : <FileText className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    {r.linkId ? (
                      <Link to={`/billing/${r.linkId}`} className="text-sm font-medium hover:underline">
                        {r.label}
                      </Link>
                    ) : (
                      <p className="text-sm font-medium">{r.label}</p>
                    )}
                    <p className="truncate text-xs text-muted-foreground">
                      {r.company} · {formatDate(r.date)}
                    </p>
                  </div>
                  <span className={`text-sm font-semibold tabular-nums ${r.type === "PAYMENT" ? "text-brand-emerald" : ""}`}>
                    {r.type === "PAYMENT" ? "+" : ""}
                    {formatCurrency(r.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
