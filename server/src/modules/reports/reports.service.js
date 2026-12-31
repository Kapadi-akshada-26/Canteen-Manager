import { prisma } from "../../lib/prisma.js";
import { Decimal } from "../../lib/money.js";

// Company sales = value of DELIVERED orders by order date (before GST). Cancelled/pending orders never count.
const delivered = (from, to) => ({ status: "DELIVERED", orderDate: { gte: from, lte: to } });

const GROUP_EXPR = {
  day: (col) => `DATE(${col})`,
  week: (col) => `DATE_SUB(${col}, INTERVAL WEEKDAY(${col}) DAY)`, // Monday of the week
  month: (col) => `DATE_FORMAT(${col}, '%Y-%m-01')`,
};

// Every period in the range, including ones with no sales, so charts don't draw lines across gaps.
// amount = delivered orders + credit customers' purchases; customerAmount is the second part alone.
export async function salesOverTime(from, to, groupBy) {
  const expr = GROUP_EXPR[groupBy]; // fixed whitelist above, never user text
  const [orders, purchases] = await Promise.all([
    prisma.$queryRawUnsafe(
      `SELECT ${expr("o.orderDate")} AS period, COUNT(*) AS n, SUM(o.totalAmount) AS amount
       FROM \`Order\` o
       WHERE o.status = 'DELIVERED' AND o.orderDate BETWEEN ? AND ?
       GROUP BY period`,
      from,
      to,
    ),
    prisma.$queryRawUnsafe(
      `SELECT ${expr("p.purchaseDate")} AS period, COUNT(*) AS n, SUM(p.totalAmount) AS amount
       FROM CustomerPurchase p
       WHERE p.purchaseDate BETWEEN ? AND ?
       GROUP BY period`,
      from,
      to,
    ),
  ]);
  const byPeriod = (rows) =>
    new Map(rows.map((r) => [typeof r.period === "string" ? r.period.slice(0, 10) : new Date(r.period).toISOString().slice(0, 10), r]));
  const fromOrders = byPeriod(orders);
  const fromCustomers = byPeriod(purchases);
  return periodsBetween(from, to, groupBy).map((period) => {
    const customerAmount = new Decimal(fromCustomers.get(period)?.amount ?? 0);
    return {
      period,
      orders: Number(fromOrders.get(period)?.n ?? 0),
      amount: new Decimal(fromOrders.get(period)?.amount ?? 0).add(customerAmount),
      customerAmount,
    };
  });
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

// Every item sold in the range, to companies and to credit customers, with what it cost and earned
// (before discounts and GST). cost and profit are null for an item whose cost was never entered.
export async function itemProfit(from, to) {
  const rows = await prisma.$queryRaw`
    SELECT s.foodItemId, s.name, SUM(s.quantity) AS quantity, SUM(s.lineTotal) AS amount,
           SUM(s.quantity * s.cost) AS cost,
           SUM(CASE WHEN s.cost IS NULL THEN 1 ELSE 0 END) AS withoutCost
    FROM (
      SELECT i.foodItemId, f.name AS name, i.quantity, i.lineTotal, COALESCE(i.unitCost, f.costPrice) AS cost
      FROM OrderItem i
      JOIN \`Order\` o ON o.id = i.orderId
      JOIN FoodItem f ON f.id = i.foodItemId
      WHERE o.status = 'DELIVERED' AND o.orderDate BETWEEN ${from} AND ${to}
      UNION ALL
      SELECT i.foodItemId, COALESCE(f.name, i.itemName) AS name, i.quantity, i.lineTotal, COALESCE(i.unitCost, f.costPrice) AS cost
      FROM CustomerPurchaseItem i
      JOIN CustomerPurchase p ON p.id = i.purchaseId
      LEFT JOIN FoodItem f ON f.id = i.foodItemId
      WHERE p.purchaseDate BETWEEN ${from} AND ${to}
    ) s
    GROUP BY s.foodItemId, s.name
    ORDER BY quantity DESC, s.name`;
  const items = await prisma.foodItem.findMany({
    where: { id: { in: rows.filter((r) => r.foodItemId !== null).map((r) => Number(r.foodItemId)) } },
    select: { id: true, category: true },
  });
  const categories = new Map(items.map((i) => [i.id, i.category]));
  return rows.map((r) => {
    const amount = new Decimal(r.amount);
    const cost = Number(r.withoutCost) > 0 ? null : new Decimal(r.cost);
    const foodItemId = r.foodItemId === null ? null : Number(r.foodItemId); // null = typed in by hand
    return { foodItemId, name: r.name, category: categories.get(foodItemId) ?? "OTHERS", quantity: Number(r.quantity), amount, cost, profit: cost && amount.sub(cost) };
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
