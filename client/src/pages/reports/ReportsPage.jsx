import { useState } from "react";
import { Link } from "react-router-dom";
import { useFetch } from "@/hooks/useFetch";
import { categoryLabel, formatCurrency, formatDate, methodLabel, todayISO } from "@/lib/format";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/common";
import { RankBarChart, TrendChart } from "@/components/charts/charts";
import DateRangeFilter from "@/components/DateRangeFilter";

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const PRESETS = {
  today: { label: "Today", range: (t) => [t, t], groupBy: "day" },
  yesterday: { label: "Yesterday", range: (t) => Array(2).fill(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1)), groupBy: "day" },
  thisMonth: { label: "This month", range: (t) => [new Date(t.getFullYear(), t.getMonth(), 1), t], groupBy: "day" },
  lastMonth: { label: "Last month", range: (t) => [new Date(t.getFullYear(), t.getMonth() - 1, 1), new Date(t.getFullYear(), t.getMonth(), 0)], groupBy: "day" },
  last3: { label: "Last 3 months", range: (t) => [new Date(t.getFullYear(), t.getMonth() - 2, 1), t], groupBy: "week" },
  thisYear: { label: "This year", range: (t) => [new Date(t.getFullYear(), 0, 1), t], groupBy: "month" },
  custom: { label: "Custom dates" },
};

const periodLabel = (p, groupBy) => {
  const [y, m, d] = p.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (groupBy === "month") return date.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  if (groupBy === "week") return `Week of ${date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const monthLabel = (p) => periodLabel(p, "month");

export default function ReportsPage() {
  const today = new Date(`${todayISO()}T00:00:00`);
  const [preset, setPreset] = useState("thisMonth");
  const [groupBy, setGroupBy] = useState("day");
  const [range, setRange] = useState(() => PRESETS.thisMonth.range(today).map(iso));

  function choosePreset(key) {
    setPreset(key);
    if (key !== "custom") {
      setRange(PRESETS[key].range(today).map(iso));
      setGroupBy(PRESETS[key].groupBy);
    }
  }

  const valid = range[0] && range[1] && range[0] <= range[1];
  const { data, loading, error, reload } = useFetch(valid ? "/reports" : null, { from: range[0], to: range[1], groupBy });

  const salesTotal = data?.sales.reduce((s, r) => s + Number(r.amount), 0) ?? 0;
  const customerSales = data?.sales.reduce((s, r) => s + Number(r.customerAmount), 0) ?? 0;
  const companySales = salesTotal - customerSales;
  const orderCount = data?.sales.reduce((s, r) => s + r.orders, 0) ?? 0;
  // Profit can only be worked out for items that have a cost price
  const costed = data?.items.filter((i) => i.cost !== null) ?? [];
  const sumOf = (key) => costed.reduce((s, i) => s + Number(i[key]), 0);
  const withoutCost = (data?.items.length ?? 0) - costed.length;
  const collected = data?.collections.byMonth.reduce((s, r) => s + Number(r.amount), 0) ?? 0;
  const outstanding = data?.outstanding.reduce((s, r) => s + Number(r.outstanding), 0) ?? 0;

  return (
    <>
      <PageHeader title="Reports" description="Sales count delivered orders and credit customers' purchases by date, before GST." />

      <div className="mb-6 flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm lg:flex-row lg:items-center">
        <NativeSelect className="lg:w-44" value={preset} onChange={(e) => choosePreset(e.target.value)} aria-label="Date range">
          {Object.entries(PRESETS).map(([k, p]) => (
            <option key={k} value={k}>
              {p.label}
            </option>
          ))}
        </NativeSelect>
        <DateRangeFilter
          className="lg:w-96"
          from={range[0]}
          to={range[1]}
          onFrom={(v) => {
            setPreset("custom");
            setRange(([, to]) => [v, to]);
          }}
          onTo={(v) => {
            setPreset("custom");
            setRange(([from]) => [from, v]);
          }}
        />
        <NativeSelect className="lg:w-40" value={groupBy} onChange={(e) => setGroupBy(e.target.value)} aria-label="Group sales by">
          <option value="day">By day</option>
          <option value="week">By week</option>
          <option value="month">By month</option>
        </NativeSelect>
        {!valid && <p className="text-sm text-destructive">Choose a From date on or before the To date.</p>}
      </div>

      {loading && !data ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Sales" value={formatCurrency(salesTotal)} hint={`${orderCount} delivered order(s)${customerSales ? `, plus ${formatCurrency(customerSales)} from credit customers` : ""}`} />
            <StatCard label="Average per order" value={formatCurrency(orderCount ? companySales / orderCount : 0)} />
            <StatCard label="Payments collected" value={formatCurrency(collected)} hint="From companies, in the selected dates" />
            <StatCard label="Outstanding now" value={formatCurrency(outstanding)} hint="All companies, today" />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Sales {groupBy === "day" ? "by day" : groupBy === "week" ? "by week" : "by month"}</CardTitle>
            </CardHeader>
            <CardContent>
              {data.sales.length === 0 ? (
                <EmptyState title="No sales in these dates" />
              ) : (
                <TrendChart
                  data={data.sales.map((s) => ({ ...s, amount: Number(s.amount) }))}
                  xKey="period"
                  yKey="amount"
                  tickFormatter={(p) => periodLabel(p, groupBy).replace("Week of ", "")}
                  labelFormatter={(p) => periodLabel(p, groupBy)}
                  extra={(r) => `${r.orders} order(s)`}
                />
              )}
            </CardContent>
          </Card>

          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>Items sold and profit</CardTitle>
              <CardDescription>
                All companies and credit customers, before discounts and GST.
                {withoutCost > 0 && (
                  <>
                    {" "}
                    {withoutCost} item(s) have no cost price, so their profit is not counted. <Link to="/menu" className="underline">Add it on the Menu page</Link>.
                  </>
                )}
              </CardDescription>
            </CardHeader>
            {data.items.length === 0 ? (
              <EmptyState title="No items sold in these dates" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qty sold</TableHead>
                    <TableHead className="text-right">Sales</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">Profit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((i) => (
                    <TableRow key={`${i.foodItemId}-${i.name}`}>
                      <TableCell className="font-medium">{i.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{i.quantity.toLocaleString("en-IN")}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatCurrency(i.amount)}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{i.cost === null ? "—" : formatCurrency(i.cost)}</TableCell>
                      <TableCell className={`text-right font-medium tabular-nums ${Number(i.profit) < 0 ? "text-destructive" : ""}`}>
                        {i.profit === null ? "—" : formatCurrency(i.profit)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{data.items.reduce((s, i) => s + i.quantity, 0).toLocaleString("en-IN")}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatCurrency(salesTotal)}</TableCell>
                    <TableCell className="text-right tabular-nums">{costed.length ? formatCurrency(sumOf("cost")) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{costed.length ? formatCurrency(sumOf("profit")) : "—"}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-0 pb-0">
              <CardHeader className="pb-4">
                <CardTitle>Revenue by company</CardTitle>
              </CardHeader>
              {data.companies.length === 0 ? (
                <EmptyState title="No sales in these dates" />
              ) : (
                <>
                  <CardContent className="pb-4">
                    <RankBarChart
                      data={data.companies.slice(0, 8).map((c) => ({ ...c, amount: Number(c.amount) }))}
                      labelKey="name"
                      valueKey="amount"
                      extra={(r) => `${r.orders} order(s)`}
                    />
                  </CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Company</TableHead>
                        <TableHead className="text-right">Orders</TableHead>
                        <TableHead className="text-right">Sales</TableHead>
                        <TableHead className="text-right">Share</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.companies.map((c) => (
                        <TableRow key={c.companyId}>
                          <TableCell>
                            <Link to={`/companies/${c.companyId}`} className="hover:underline">
                              {c.name}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{c.orders}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatCurrency(c.amount)}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {companySales ? `${((Number(c.amount) / companySales) * 100).toFixed(1)}%` : "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </Card>

            <Card className="gap-0 pb-0">
              <CardHeader className="pb-4">
                <CardTitle>Most ordered items</CardTitle>
              </CardHeader>
              {data.items.length === 0 ? (
                <EmptyState title="No items sold in these dates" />
              ) : (
                <>
                  <CardContent className="pb-4">
                    <RankBarChart
                      data={data.items.slice(0, 8)}
                      labelKey="name"
                      valueKey="quantity"
                      valueFormatter={(v) => `${Number(v).toLocaleString("en-IN")} sold`}
                      extra={(r) => formatCurrency(r.amount)}
                    />
                  </CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Sales</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.items.slice(0, 10).map((i) => (
                        <TableRow key={`${i.foodItemId}-${i.name}`}>
                          <TableCell className="font-medium">{i.name}</TableCell>
                          <TableCell className="text-muted-foreground">{categoryLabel(i.category)}</TableCell>
                          <TableCell className="text-right tabular-nums">{i.quantity.toLocaleString("en-IN")}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatCurrency(i.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-0 pb-0">
              <CardHeader className="pb-4">
                <CardTitle>Outstanding payments (today)</CardTitle>
              </CardHeader>
              {data.outstanding.length === 0 ? (
                <EmptyState title="Nothing outstanding" description="Every company is fully paid up." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Company</TableHead>
                      <TableHead className="text-right">Open invoices</TableHead>
                      <TableHead>Oldest unpaid</TableHead>
                      <TableHead className="text-right">Outstanding</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.outstanding.map((o) => (
                      <TableRow key={o.companyId}>
                        <TableCell>
                          <Link to={`/companies/${o.companyId}`} className="hover:underline">
                            {o.name}
                          </Link>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{o.openInvoices}</TableCell>
                        <TableCell className="text-muted-foreground">{o.oldestOpenInvoice ? formatDate(o.oldestOpenInvoice) : "Opening balance"}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{formatCurrency(o.outstanding)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>

            <Card className="gap-0 pb-0">
              <CardHeader className="pb-4">
                <CardTitle>Payment collections</CardTitle>
              </CardHeader>
              {data.collections.byMonth.length === 0 ? (
                <EmptyState title="No payments in these dates" />
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Month</TableHead>
                        <TableHead className="text-right">Payments</TableHead>
                        <TableHead className="text-right">Collected</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.collections.byMonth.map((m) => (
                        <TableRow key={m.period}>
                          <TableCell>{monthLabel(m.period)}</TableCell>
                          <TableCell className="text-right tabular-nums">{m.payments}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatCurrency(m.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Method</TableHead>
                        <TableHead className="text-right">Payments</TableHead>
                        <TableHead className="text-right">Collected</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.collections.byMethod.map((m) => (
                        <TableRow key={m.method}>
                          <TableCell>{methodLabel(m.method)}</TableCell>
                          <TableCell className="text-right tabular-nums">{m.payments}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatCurrency(m.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </>
  );
}
