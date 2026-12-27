import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { Decimal, sum } from "../../lib/money.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../utils/AppError.js";
import { addDays, businessToday, dateWindow, toISODate } from "../../utils/dates.js";
import { dateOnly, idParam } from "../../utils/validators.js";
import { orderInclude } from "../orders/orders.service.js";
import { paymentInclude, presentPayment } from "../payments/payments.service.js";

const MAX_DAYS = 366;

const historyQuery = z
  .object({ date: dateOnly.optional(), from: dateOnly.optional(), to: dateOnly.optional() })
  .transform((q) => {
    const { from, to } = dateWindow(q);
    const end = to ?? (from ? addDays(from, 30) : businessToday());
    return { from: from ?? addDays(end, -30), to: end };
  })
  .refine((q) => q.from <= q.to, { message: "From must be on or before To", path: ["to"] })
  .refine((q) => addDays(q.from, MAX_DAYS) > q.to, { message: "Choose at most one year", path: ["to"] });

const router = Router();

// GET /api/companies/:id/history: everything that happened with a company between two dates
// (default: the last 31 days), newest day first. ?date= shows a single day.
router.get("/:id/history", validate({ params: idParam, query: historyQuery }), async (req, res) => {
  const companyId = req.valid.params.id;
  const { from, to } = req.valid.query;
  const between = { gte: from, lte: to };

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { id: true, name: true } });
  if (!company) throw new AppError(404, "Company not found");

  const [orders, invoices, payments] = await Promise.all([
    prisma.order.findMany({
      where: { companyId, orderDate: between },
      orderBy: [{ orderDate: "desc" }, { mealSession: "asc" }, { placedAt: "asc" }, { id: "asc" }],
      include: orderInclude,
    }),
    prisma.invoice.findMany({ where: { companyId, invoiceDate: between }, orderBy: [{ invoiceDate: "desc" }, { id: "desc" }] }),
    prisma.payment.findMany({
      where: { companyId, paymentDate: between },
      orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
      include: paymentInclude,
    }),
  ]);

  const days = new Map();
  for (const { company: _company, ...order } of orders) {
    const date = toISODate(order.orderDate);
    if (!days.has(date)) days.set(date, { date, deliveredAmount: new Decimal(0), orders: [] });
    const day = days.get(date);
    day.orders.push(order);
    if (order.status === "DELIVERED") day.deliveredAmount = day.deliveredAmount.add(order.totalAmount);
  }

  res.json({
    company,
    from: toISODate(from),
    to: toISODate(to),
    summary: {
      orders: orders.length,
      delivered: orders.filter((o) => o.deliveryStatus === "DELIVERED").length,
      undelivered: orders.filter((o) => o.deliveryStatus === "UNDELIVERED").length,
      cancelled: orders.filter((o) => o.status === "CANCELLED").length,
      deliveredAmount: sum([...days.values()].map((d) => d.deliveredAmount)),
    },
    days: [...days.values()],
    invoices,
    payments: payments.map(presentPayment),
  });
});

export default router;
