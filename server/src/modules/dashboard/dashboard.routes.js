import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { addDays, businessDateString, dateOnlyUTC, monthStart, toISODate } from "../../utils/dates.js";
import { paymentInclude, presentPayment } from "../payments/payments.service.js";
import { salesOverTime, outstandingByCompany, companyRevenue, topItems } from "../reports/reports.service.js";

const router = Router();

router.get("/", async (_req, res) => {
  const today = dateOnlyUTC(businessDateString());
  const monthFrom = monthStart(today);
  const chartFrom = addDays(today, -29);

  const [todaySales, monthSales, activeCompanies, todayOrders, openInvoices, outstanding, daily, statusMonth, recentPayments, recentInvoices, creditToday, creditMonth] =
    await Promise.all([
      prisma.order.aggregate({ where: { status: "DELIVERED", orderDate: today }, _sum: { totalAmount: true }, _count: { _all: true } }),
      prisma.order.aggregate({ where: { status: "DELIVERED", orderDate: { gte: monthFrom, lte: today } }, _sum: { totalAmount: true } }),
      prisma.company.count({ where: { isActive: true } }),
      prisma.order.groupBy({ by: ["status"], where: { orderDate: today }, _count: { _all: true } }),
      prisma.invoice.aggregate({
        where: { status: { in: ["UNPAID", "PARTIALLY_PAID"] } },
        _count: { _all: true },
        _sum: { totalAmount: true, amountPaid: true },
      }),
      outstandingByCompany(),
      salesOverTime(chartFrom, today, "day"),
      prisma.order.groupBy({ by: ["status"], where: { orderDate: { gte: monthFrom, lte: today } }, _count: { _all: true }, _sum: { totalAmount: true } }),
      prisma.payment.findMany({ orderBy: [{ createdAt: "desc" }], take: 8, include: { company: { select: { name: true } }, ...paymentInclude } }),
      prisma.invoice.findMany({ orderBy: [{ createdAt: "desc" }], take: 8, include: { company: { select: { name: true } } } }),
      prisma.customerPurchase.aggregate({ where: { purchaseDate: today }, _sum: { totalAmount: true } }),
      prisma.customerPurchase.aggregate({ where: { purchaseDate: { gte: monthFrom, lte: today } }, _sum: { totalAmount: true } }),
    ]);

  // Extra cards for the bento dashboard: this month's top companies, popular dishes,
  // today's open orders (the "queue") and this month's invoice totals.
  const popularFrom = addDays(today, -89);
  const [topCompanies, popular, queue, queueCount, monthInvoices, latestInvoices] = await Promise.all([
    companyRevenue(monthFrom, today),
    topItems(popularFrom, today, 6),
    prisma.order.findMany({
      where: { orderDate: today, deliveryStatus: "PENDING" },
      orderBy: [{ createdAt: "asc" }],
      take: 6,
      select: {
        id: true,
        orderNumber: true,
        status: true,
        totalAmount: true,
        company: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.order.count({ where: { orderDate: today, deliveryStatus: "PENDING" } }),
    prisma.invoice.aggregate({
      where: { invoiceDate: { gte: monthFrom, lte: today } },
      _count: { _all: true },
      _sum: { totalAmount: true, amountPaid: true },
    }),
    prisma.invoice.findMany({
      orderBy: [{ invoiceDate: "desc" }, { id: "desc" }],
      take: 4,
      select: { id: true, invoiceNumber: true, status: true, totalAmount: true, amountPaid: true, company: { select: { name: true } } },
    }),
  ]);

  // Popular dishes: best sellers of the last 90 days that are still on the menu,
  // topped up with other active items so the menu card is never empty.
  const popularIds = popular.map((p) => p.foodItemId);
  const select = { id: true, name: true, category: true, price: true, imageKey: true };
  const [popularActive, others] = await Promise.all([
    prisma.foodItem.findMany({ where: { isActive: true, id: { in: popularIds } }, select }),
    prisma.foodItem.findMany({ where: { isActive: true, id: { notIn: popularIds } }, orderBy: { name: "asc" }, take: 3, select }),
  ]);
  const soldQty = new Map(popular.map((p) => [p.foodItemId, p.quantity]));
  const menuPicks = [
    ...popularIds.map((id) => popularActive.find((m) => m.id === id)).filter(Boolean),
    ...others,
  ]
    .slice(0, 3)
    .map((m) => ({ ...m, soldLast90Days: soldQty.get(m.id) ?? 0 }));

  const invTotal = new Decimal(monthInvoices._sum.totalAmount ?? 0);
  const invPaid = new Decimal(monthInvoices._sum.amountPaid ?? 0);

  // Fill in days with no sales so the chart has a continuous 30-day axis
  const byDay = new Map(daily.map((d) => [d.period, d]));
  const last30Days = Array.from({ length: 30 }, (_, i) => {
    const day = toISODate(addDays(chartFrom, i));
    return { date: day, amount: byDay.get(day)?.amount ?? new Decimal(0), orders: byDay.get(day)?.orders ?? 0 };
  });

  const recent = [
    ...recentPayments.map(presentPayment).map((p) => ({
      type: "PAYMENT",
      id: p.id,
      at: p.createdAt,
      date: p.paymentDate,
      company: p.company.name,
      label: p.invoice
        ? `Payment for ${p.invoice.invoiceNumber}`
        : p.allocations.length > 1
          ? `Payment for ${p.allocations.length} dues`
          : "Opening balance payment",
      amount: p.amount,
      linkId: p.invoice?.id ?? null,
    })),
    ...recentInvoices.map((i) => ({
      type: "INVOICE",
      id: i.id,
      at: i.createdAt,
      date: i.invoiceDate,
      company: i.company.name,
      label: `Invoice ${i.invoiceNumber}`,
      amount: i.totalAmount,
      linkId: i.id,
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, 8);

  const todayCounts = Object.fromEntries(todayOrders.map((g) => [g.status, g._count._all]));

  res.json({
    today: toISODate(today),
    // Sales include what credit customers bought
    todaySales: new Decimal(todaySales._sum.totalAmount ?? 0).add(creditToday._sum.totalAmount ?? 0),
    todayDelivered: todaySales._count._all,
    monthSales: new Decimal(monthSales._sum.totalAmount ?? 0).add(creditMonth._sum.totalAmount ?? 0),
    activeCompanies,
    todayOrders: {
      total: Object.entries(todayCounts).filter(([s]) => s !== "CANCELLED").reduce((n, [, c]) => n + c, 0),
      byStatus: todayCounts,
    },
    pendingPayments: {
      invoices: openInvoices._count._all,
      due: new Decimal(openInvoices._sum.totalAmount ?? 0).sub(openInvoices._sum.amountPaid ?? 0),
    },
    totalOutstanding: sum(outstanding.map((o) => o.outstanding)),
    topDebtors: outstanding.slice(0, 5),
    last30Days,
    monthOrders: statusMonth.map((s) => ({ status: s.status, count: s._count._all, amount: s._sum.totalAmount ?? new Decimal(0) })),
    recent,
    topCompanies: topCompanies.slice(0, 4),
    menuPicks,
    queue: { count: queueCount, orders: queue.map(({ _count, ...o }) => ({ ...o, itemCount: _count.items })) },
    invoiceSummary: {
      month: { count: monthInvoices._count._all, total: invTotal, paid: invPaid, due: invTotal.sub(invPaid) },
      latest: latestInvoices,
    },
  });
});

export default router;
