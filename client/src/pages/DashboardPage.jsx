import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  ChefHat,
  FileText,
  IndianRupee,
  Plus,
  ReceiptText,
  TrendingUp,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import { useFetch } from "@/hooks/useFetch";
import { categoryLabel, formatCurrency, formatDate, statusInfo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ErrorState, InvoiceStatusBadge, LiveDot, LoadingState, OrderStatusBadge, PageHeader } from "@/components/common";
import { TrendChart } from "@/components/charts/charts";
import { FoodVisual } from "@/components/menu/FoodVisual";
import { useAuth } from "@/context/AuthContext";

const shortDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// Good morning / afternoon / evening, by India time
function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date()));
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

// Colours for order states in the "today" bar. Status colours are kept for states only.
const STATE_COLOURS = { PENDING: "#F59E0B", CONFIRMED: "#0EA5E9", DELIVERED: "#10B981" };

function Tile({ className, children }) {
  return (
    <section className={cn("min-w-0 rounded-2xl border border-border/80 bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6", className)}>
      {children}
    </section>
  );
}

function TileTitle({ icon: Icon, children, action }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-secondary text-brand-tangerine">
        <Icon className="size-4" />
      </span>
      <h3 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{children}</h3>
      {action}
    </div>
  );
}

function TileLink({ to, children }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-0.5 text-sm font-semibold text-brand-tangerine hover:underline">
      {children} <ArrowUpRight className="size-4" />
    </Link>
  );
}

// Ring showing what share of this month's invoiced amount has been collected
function CollectedRing({ percent }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return (
    <svg viewBox="0 0 100 100" className="size-28 shrink-0 -rotate-90" role="img" aria-label={`${Math.round(p)}% collected`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#F1F3F5" strokeWidth="11" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke="#10B981"
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray={`${(p / 100) * c} ${c}`}
      />
    </svg>
  );
}

export default function DashboardPage() {
  const { admin } = useAuth();
  const { data, loading, error, reload } = useFetch("/dashboard");

  if (loading && !data) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const d = data;
  const monthLabel = new Date().toLocaleDateString("en-IN", { month: "long" });
  const hasSales = d.last30Days.some((x) => Number(x.amount) > 0);

  const todayStates = ["PENDING", "CONFIRMED", "DELIVERED"].map((s) => ({ status: s, count: d.todayOrders.byStatus[s] ?? 0 }));
  const todayTotal = todayStates.reduce((n, s) => n + s.count, 0);

  const inv = d.invoiceSummary.month;
  const collectedPct = Number(inv.total) > 0 ? (Number(inv.paid) / Number(inv.total)) * 100 : 0;

  const maxCompany = Math.max(1, ...d.topCompanies.map((c) => Number(c.amount)));

  return (
    <>
      <PageHeader
        eyebrow={formatDate(d.today)}
        title={`${greeting()}, ${admin?.name ?? "there"} 👋`}
        description="Your canteen at a glance. Sales are delivered orders, before GST."
        actions={
          <Button variant="outline" asChild>
            <Link to="/billing/new">
              <FileText /> Generate invoice
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Today's sales */}
        <Tile className="lg:col-span-4">
          <TileTitle icon={TrendingUp}>Today's sales</TileTitle>
          <p className="font-display text-[2.2rem] leading-none sm:text-[2.6rem] font-bold tracking-tight tabular-nums">{formatCurrency(d.todaySales)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {d.todayDelivered} order{d.todayDelivered === 1 ? "" : "s"} delivered today
          </p>
          <div className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {todayTotal > 0 &&
              todayStates
                .filter((s) => s.count > 0)
                .map((s) => (
                  <div key={s.status} className="h-full first:rounded-l-full last:rounded-r-full" style={{ width: `${(s.count / todayTotal) * 100}%`, background: STATE_COLOURS[s.status] }} />
                ))}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {todayStates.map((s) => (
              <span key={s.status} className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: STATE_COLOURS[s.status] }} />
                {statusInfo(s.status).label}: <span className="font-semibold text-foreground tabular-nums">{s.count}</span>
              </span>
            ))}
          </div>
          <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <IndianRupee className="size-3.5" />
            {formatCurrency(d.monthSales)} in {monthLabel}
          </p>
        </Tile>

        {/* Collections */}
        <Tile className="lg:col-span-4">
          <TileTitle icon={Wallet} action={<TileLink to="/payments">Payments</TileLink>}>
            Payments due
          </TileTitle>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-display text-[2.2rem] leading-none sm:text-[2.6rem] font-bold tracking-tight tabular-nums">{formatCurrency(d.pendingPayments.due)}</p>
              <p className="mt-2 text-sm text-muted-foreground">
                on {d.pendingPayments.invoices} open invoice{d.pendingPayments.invoices === 1 ? "" : "s"}
              </p>
            </div>
            <div className="relative">
              <CollectedRing percent={collectedPct} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-xl font-bold tabular-nums">{Math.round(collectedPct)}%</span>
                <span className="text-[10px] text-muted-foreground">collected</span>
              </div>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
            <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
              Total outstanding <span className="text-foreground">{formatCurrency(d.totalOutstanding)}</span>
            </span>
            <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">
              {d.activeCompanies} active compan{d.activeCompanies === 1 ? "y" : "ies"}
            </span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Ring: share of {monthLabel}'s invoiced amount already paid.</p>
        </Tile>

        {/* Top companies this month */}
        <Tile className="lg:col-span-4">
          <TileTitle icon={Building2} action={<TileLink to="/companies">All</TileLink>}>
            Top companies, {monthLabel}
          </TileTitle>
          {d.topCompanies.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No delivered orders this month yet.</p>
          ) : (
            <ul className="space-y-3.5">
              {d.topCompanies.map((c) => (
                <li key={c.companyId}>
                  <Link to={`/companies/${c.companyId}`} className="group flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border bg-white text-xs font-bold text-brand-ink">
                      {c.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-sm font-semibold group-hover:underline">{c.name}</span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(c.amount)}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-brand-emerald" style={{ width: `${(Number(c.amount) / maxCompany) * 100}%` }} />
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                          {c.orders} order{c.orders === 1 ? "" : "s"}
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tile>

        {/* Menu picks with quick add */}
        <Tile className="lg:col-span-8">
          <TileTitle icon={UtensilsCrossed} action={<TileLink to="/menu">Menu</TileLink>}>
            Popular on the menu
          </TileTitle>
          {d.menuPicks.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              No active dishes yet. <Link to="/menu" className="font-semibold text-brand-tangerine hover:underline">Add your menu</Link>
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              {d.menuPicks.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-2xl border bg-card transition-shadow hover:shadow-md">
                  <FoodVisual category={m.category} imageKey={m.imageKey} className="h-36" />
                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-semibold">{m.name}</p>
                      <p className="shrink-0 text-sm font-bold tabular-nums">{formatCurrency(m.price)}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-muted-foreground">
                        {m.soldLast90Days > 0 ? `${m.soldLast90Days} sold · 90 days` : categoryLabel(m.category)}
                      </span>
                      <Link
                        to={`/orders/new?item=${m.id}`}
                        className="flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition-colors hover:bg-brand-tangerine-dark"
                        aria-label={`New order with ${m.name}`}
                      >
                        <Plus className="size-3.5" /> Add
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Tile>

        {/* Today's open orders */}
        <Tile className="lg:col-span-4">
          <TileTitle icon={ChefHat} action={<TileLink to={`/orders?from=${d.today}&to=${d.today}`}>Today</TileLink>}>
            Today's queue
          </TileTitle>
          <p className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
            {d.queue.count > 0 && <LiveDot className="text-brand-emerald" />}
            {d.queue.count} order{d.queue.count === 1 ? "" : "s"} still to deliver
          </p>
          {d.queue.orders.length === 0 ? (
            <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">All caught up for today 🎉</p>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-1 xl:grid-cols-2">
              {d.queue.orders.map((o) => (
                <Link key={o.id} to={`/orders/${o.id}`} className="rounded-2xl border p-3 transition-colors hover:border-primary/40 hover:bg-accent/50">
                  <p className="text-xs font-semibold text-muted-foreground tabular-nums">{o.orderNumber}</p>
                  <p className="mt-0.5 line-clamp-2 text-sm leading-snug font-semibold">{o.company.name}</p>
                  <div className="mt-2 flex items-center justify-between gap-1">
                    <OrderStatusBadge status={o.status} />
                    <span className="text-[11px] whitespace-nowrap text-muted-foreground">
                      {o.itemCount} item{o.itemCount === 1 ? "" : "s"}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Tile>

        {/* B2B invoice summary */}
        <Tile className="lg:col-span-7">
          <TileTitle icon={ReceiptText} action={<TileLink to="/billing/new">Generate invoice</TileLink>}>
            B2B invoice summary
          </TileTitle>
          <div className="grid gap-6 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:grid-cols-1 xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
            <div>
              <p className="text-sm text-muted-foreground">Invoiced in {monthLabel}</p>
              <p className="mt-1 font-display text-[2.4rem] leading-none font-bold tracking-tight tabular-nums">{formatCurrency(inv.total)}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {inv.count} invoice{inv.count === 1 ? "" : "s"}, including GST
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-emerald-700">
                  <span className="size-1.5 rounded-full bg-current" /> Paid {formatCurrency(inv.paid)}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-amber-700">
                  <span className="size-1.5 rounded-full bg-current" /> Due {formatCurrency(inv.due)}
                </span>
              </div>
            </div>
            <div className="min-w-0">
              {d.invoiceSummary.latest.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">No invoices yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="pb-2 font-medium">Latest invoices</th>
                      <th className="pb-2 text-right font-medium">Amount</th>
                      <th className="pb-2 text-right font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.invoiceSummary.latest.map((i) => (
                      <tr key={i.id}>
                        <td className="max-w-0 py-2.5 pr-2">
                          <Link to={`/billing/${i.id}`} className="block truncate font-medium hover:underline">
                            {i.company.name}
                          </Link>
                          <span className="text-xs text-muted-foreground tabular-nums">{i.invoiceNumber}</span>
                        </td>
                        <td className="py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatCurrency(i.totalAmount)}</td>
                        <td className="py-2.5 pl-2 text-right">
                          <InvoiceStatusBadge status={i.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </Tile>

        {/* Sales trend */}
        <Tile className="lg:col-span-5">
          <TileTitle icon={TrendingUp} action={<TileLink to="/reports">Reports</TileLink>}>
            Sales, last 30 days
          </TileTitle>
          {hasSales ? (
            <TrendChart
              data={d.last30Days.map((x) => ({ ...x, amount: Number(x.amount) }))}
              xKey="date"
              yKey="amount"
              tickFormatter={shortDay}
              labelFormatter={(v) => formatDate(v)}
              extra={(row) => `${row.orders} order(s) delivered`}
              height={220}
            />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">No deliveries in the last 30 days yet.</p>
          )}
        </Tile>

        {/* Who owes the most */}
        <Tile className="lg:col-span-5">
          <TileTitle icon={IndianRupee}>Who owes the most</TileTitle>
          {d.topDebtors.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">Nobody owes anything right now. 🙌</p>
          ) : (
            <ul className="divide-y">
              {d.topDebtors.map((t) => (
                <li key={t.companyId}>
                  <Link to={`/companies/${t.companyId}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:underline">
                    <span className="truncate font-medium">{t.name}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(t.outstanding)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Tile>

        {/* Recent activity */}
        <Tile className="lg:col-span-7">
          <TileTitle icon={ArrowDownLeft}>Recent activity</TileTitle>
          {d.recent.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No invoices or payments yet.</p>
          ) : (
            <ul className="divide-y">
              {d.recent.map((r) => (
                <li key={`${r.type}-${r.id}`} className="flex items-center gap-3 py-2.5">
                  <span className={cn("rounded-xl p-2", r.type === "PAYMENT" ? "bg-emerald-50 text-emerald-600" : "bg-secondary text-brand-tangerine")}>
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
                  <span className={cn("text-sm font-semibold tabular-nums", r.type === "PAYMENT" && "text-emerald-600")}>
                    {r.type === "PAYMENT" ? "+" : ""}
                    {formatCurrency(r.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Tile>
      </div>
    </>
  );
}
