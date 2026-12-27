import { prisma } from "../../lib/prisma.js";
import { adminName } from "../orders/orderHistory.js";
import { deletePayment, paymentInclude, presentPayment, recordPayment } from "./payments.service.js";

export async function listPayments(req, res) {
  const { companyId, invoiceId, method, from, to, page, pageSize } = req.valid.query;
  const where = {
    ...(companyId && { companyId }),
    ...(invoiceId && { allocations: { some: { invoiceId } } }),
    ...(method && { method }),
    ...((from || to) && { paymentDate: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
  };
  const [total, payments, s] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        company: { select: { id: true, name: true } },
        ...paymentInclude,
      },
    }),
    prisma.payment.aggregate({ where, _sum: { amount: true } }),
  ]);
  res.json({
    payments: payments.map(presentPayment),
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    totalAmount: s._sum.amount ?? "0",
  });
}

export async function postPayment(req, res) {
  const payment = await recordPayment(req.valid.body);
  res.status(201).json({ payment });
}

export async function removePayment(req, res) {
  await deletePayment(req.valid.params.id, {
    reason: req.valid.body.reason,
    deletedBy: await adminName(req),
  });
  res.json({ message: "Payment deleted" });
}
