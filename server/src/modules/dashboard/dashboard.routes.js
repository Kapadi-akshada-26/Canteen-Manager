import { Router } from "express";
import { prisma } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { addDays, businessDateString, dateOnlyUTC, monthStart, toISODate } from "../../utils/dates.js";
import { salesOverTime, outstandingByCompany } from "../reports/reports.service.js";

const router = Router();

router.get("/", async (_req, res) => {
  const today = dateOnlyUTC(businessDateString());
  const monthFrom = monthStart(today);
  const chartFrom = addDays(today, -29);

  const [todaySales, monthSales, activeCompanies, todayOrders, openInvoices, outstanding, daily, statusMonth, recentPayments, recentInvoices] =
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
      prisma.payment.findMany({ orderBy: [{ createdAt: "desc" }], take: 8, include: { company: { select: { name: true } }, invoice: { select: { invoiceNumber: true } } } }),
      prisma.invoice.findMany({ orderBy: [{ createdAt: "desc" }], take: 8, include: { company: { select: { name: true } } } }),
    ]);

  // Fill in days with no sales so the chart has a continuous 30-day axis
  const byDay = new Map(daily.map((d) => [d.period, d]));
  const last30Days = Array.from({ length: 30 }, (_, i) => {
    const day = toISODate(addDays(chartFrom, i));
    return { date: day, amount: byDay.get(day)?.amount ?? new Decimal(0), orders: byDay.get(day)?.orders ?? 0 };
  });

  const recent = [
    ...recentPayments.map((p) => ({
      type: "PAYMENT",
      id: p.id,
      at: p.createdAt,
      date: p.paymentDate,
      company: p.company.name,
      label: p.invoice ? `Payment for ${p.invoice.invoiceNumber}` : "Opening balance payment",
      amount: p.amount,
      linkId: p.invoiceId,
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
    todaySales: todaySales._sum.totalAmount ?? new Decimal(0),
    todayDelivered: todaySales._count._all,
    monthSales: monthSales._sum.totalAmount ?? new Decimal(0),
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
  });
});

export default router;
