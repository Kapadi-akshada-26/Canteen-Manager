import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { createOrder, updateOrder, changeStatus, orderInclude } from "./orders.service.js";

export async function listOrders(req, res) {
  const { companyId, status, billed, from, to, search, page, pageSize } = req.valid.query;
  const where = {
    ...(companyId && { companyId }),
    ...(status && { status }),
    ...(billed === "yes" && { invoiceId: { not: null } }),
    ...(billed === "no" && { invoiceId: null }),
    ...((from || to) && { orderDate: { ...(from && { gte: from }), ...(to && { lte: to }) } }),
    ...(search && { orderNumber: { contains: search } }),
  };

  const [total, orders, sum] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: [{ orderDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        company: { select: { id: true, name: true } },
        invoice: { select: { id: true, invoiceNumber: true } },
        _count: { select: { items: true } },
      },
    }),
    prisma.order.aggregate({ where, _sum: { totalAmount: true } }),
  ]);

  res.json({
    orders,
    pagination: { page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) },
    totalAmount: sum._sum.totalAmount ?? "0",
  });
}

export async function getOrder(req, res) {
  const order = await prisma.order.findUnique({ where: { id: req.valid.params.id }, include: orderInclude });
  if (!order) throw new AppError(404, "Order not found");
  res.json({ order });
}

export async function postOrder(req, res) {
  const order = await createOrder(req.valid.body);
  res.status(201).json({ order });
}

export async function putOrder(req, res) {
  const order = await updateOrder(req.valid.params.id, req.valid.body);
  res.json({ order });
}

export async function patchOrderStatus(req, res) {
  const order = await changeStatus(req.valid.params.id, req.valid.body.status);
  res.json({ order });
}
