import { prisma } from "../../lib/prisma.js";
import { Decimal } from "../../lib/money.js";

// Sales = value of DELIVERED orders by order date (before GST). Cancelled/pending orders never count.
const delivered = (from, to) => ({ status: "DELIVERED", orderDate: { gte: from, lte: to } });

const GROUP_EXPR = {
  day: "DATE(o.orderDate)",
  week: "DATE_SUB(o.orderDate, INTERVAL WEEKDAY(o.orderDate) DAY)", // Monday of the week
  month: "DATE_FORMAT(o.orderDate, '%Y-%m-01')",
};

export async function salesOverTime(from, to, groupBy) {
  const expr = GROUP_EXPR[groupBy]; // fixed whitelist above, never user text
  const rows = await prisma.$queryRawUnsafe(
    `SELECT ${expr} AS period, COUNT(*) AS orders, SUM(o.totalAmount) AS amount
     FROM \`Order\` o
     WHERE o.status = 'DELIVERED' AND o.orderDate BETWEEN ? AND ?
     GROUP BY period ORDER BY period`,
    from,
    to,
  );
  const found = new Map(
    rows.map((r) => [
      typeof r.period === "string" ? r.period.slice(0, 10) : new Date(r.period).toISOString().slice(0, 10),
      { orders: Number(r.orders), amount: new Decimal(r.amount ?? 0) },
    ]),
  );
  // Every period in the range, including ones with no sales, so charts don't draw lines across gaps
  return periodsBetween(from, to, groupBy).map((period) => ({
    period,
    ...(found.get(period) ?? { orders: 0, amount: new Decimal(0) }),
  }));
}

// Start dates ("YYYY-MM-DD") of each day, week (Monday) or month between two dates
function periodsBetween(from, to, groupBy) {
  const d = new Date(from);
  if (groupBy === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (groupBy === "month") d.setUTCDate(1);
  const out = [];
  while (d <= to && out.length < 1000) {
    out.push(d.toISOString().slice(0, 10));
    if (groupBy === "day") d.setUTCDate(d.getUTCDate() + 1);
    else if (groupBy === "week") d.setUTCDate(d.getUTCDate() + 7);
    else d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

export async function companyRevenue(from, to) {
  const groups = await prisma.order.groupBy({
    by: ["companyId"],
    where: delivered(from, to),
    _count: { _all: true },
    _sum: { totalAmount: true },
  });
  const companies = await prisma.company.findMany({
    where: { id: { in: groups.map((g) => g.companyId) } },
    select: { id: true, name: true },
  });
  const names = new Map(companies.map((c) => [c.id, c.name]));
  return groups
    .map((g) => ({ companyId: g.companyId, name: names.get(g.companyId), orders: g._count._all, amount: g._sum.totalAmount ?? new Decimal(0) }))
    .sort((a, b) => b.amount.cmp(a.amount));
}

export async function topItems(from, to, limit = 10) {
  const groups = await prisma.orderItem.groupBy({
    by: ["foodItemId"],
    where: { order: delivered(from, to) },
    _sum: { quantity: true, lineTotal: true },
  });
  const items = await prisma.foodItem.findMany({
    where: { id: { in: groups.map((g) => g.foodItemId) } },
    select: { id: true, name: true, category: true },
  });
  const byId = new Map(items.map((i) => [i.id, i]));
  return groups
    .map((g) => ({
      foodItemId: g.foodItemId,
      name: byId.get(g.foodItemId)?.name,
      category: byId.get(g.foodItemId)?.category,
      quantity: g._sum.quantity ?? 0,
      amount: g._sum.lineTotal ?? new Decimal(0),
    }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, limit);
}

// Every item delivered in the range, with what it cost and earned (before discounts and GST).
// cost and profit are null for an item whose cost was never entered.
export async function itemProfit(from, to) {
  const rows = await prisma.$queryRaw`
    SELECT i.foodItemId, f.name, f.category,
           SUM(i.quantity) AS quantity,
           SUM(i.lineTotal) AS amount,
           SUM(i.quantity * COALESCE(i.unitCost, f.costPrice)) AS cost,
           SUM(CASE WHEN COALESCE(i.unitCost, f.costPrice) IS NULL THEN 1 ELSE 0 END) AS withoutCost
    FROM OrderItem i
    JOIN \`Order\` o ON o.id = i.orderId
    JOIN FoodItem f ON f.id = i.foodItemId
    WHERE o.status = 'DELIVERED' AND o.orderDate BETWEEN ${from} AND ${to}
    GROUP BY i.foodItemId, f.name, f.category
    ORDER BY quantity DESC, f.name`;
  return rows.map((r) => {
    const amount = new Decimal(r.amount);
    const cost = Number(r.withoutCost) > 0 ? null : new Decimal(r.cost);
    return { foodItemId: Number(r.foodItemId), name: r.name, category: r.category, quantity: Number(r.quantity), amount, cost, profit: cost && amount.sub(cost) };
  });
}

// What each company owes right now: opening balance + invoices - payments
export async function outstandingByCompany() {
  const [companies, inv, pay, open] = await Promise.all([
    prisma.company.findMany({ select: { id: true, name: true, openingBalance: true, isActive: true } }),
    prisma.invoice.groupBy({ by: ["companyId"], _sum: { totalAmount: true } }),
    prisma.payment.groupBy({ by: ["companyId"], _sum: { amount: true } }),
    prisma.invoice.groupBy({
      by: ["companyId"],
      where: { status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
      _count: { _all: true },
      _min: { invoiceDate: true },
    }),
  ]);
  const invoiced = new Map(inv.map((g) => [g.companyId, g._sum.totalAmount ?? 0]));
  const paid = new Map(pay.map((g) => [g.companyId, g._sum.amount ?? 0]));
  const openInv = new Map(open.map((g) => [g.companyId, g]));

  return companies
    .map((c) => ({
      companyId: c.id,
      name: c.name,
      isActive: c.isActive,
      totalInvoiced: new Decimal(invoiced.get(c.id) ?? 0),
      totalPaid: new Decimal(paid.get(c.id) ?? 0),
      outstanding: new Decimal(c.openingBalance).add(invoiced.get(c.id) ?? 0).sub(paid.get(c.id) ?? 0),
      openInvoices: openInv.get(c.id)?._count._all ?? 0,
      oldestOpenInvoice: openInv.get(c.id)?._min.invoiceDate ?? null,
    }))
    .filter((r) => !r.outstanding.isZero())
    .sort((a, b) => b.outstanding.cmp(a.outstanding));
}

export async function collections(from, to) {
  const [byMonth, byMethod] = await Promise.all([
    prisma.$queryRaw`
      SELECT DATE_FORMAT(paymentDate, '%Y-%m-01') AS period, COUNT(*) AS payments, SUM(amount) AS amount
      FROM Payment WHERE paymentDate BETWEEN ${from} AND ${to}
      GROUP BY period ORDER BY period`,
    prisma.payment.groupBy({
      by: ["method"],
      where: { paymentDate: { gte: from, lte: to } },
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);
  return {
    byMonth: byMonth.map((r) => ({ period: r.period, payments: Number(r.payments), amount: new Decimal(r.amount ?? 0) })),
    byMethod: byMethod
      .map((m) => ({ method: m.method, payments: m._count._all, amount: m._sum.amount ?? new Decimal(0) }))
      .sort((a, b) => b.amount.cmp(a.amount)),
  };
}
