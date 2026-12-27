import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../utils/AppError.js";
import { dateWindow } from "../../utils/dates.js";
import { adminName } from "./orderHistory.js";
import { createOrder, updateOrder, changeStatus, deleteOrder, orderInclude, setUndelivered } from "./orders.service.js";

export async function listOrders(req, res) {
  const { companyId, status, deliveryStatus, mealSession, billed, search, page, pageSize } = req.valid.query;
  const { from, to } = dateWindow(req.valid.query);
  const where = {
    ...(companyId && { companyId }),
    ...(status && { status }),
    ...(deliveryStatus && { deliveryStatus }),
    ...(mealSession && { mealSession }),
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
  const order = await createOrder(req.valid.body, await adminName(req));
  res.status(201).json({ order });
}

export async function putOrder(req, res) {
  const order = await updateOrder(req.valid.params.id, req.valid.body, await adminName(req));
  res.json({ order });
}

export async function patchOrderStatus(req, res) {
  const order = await changeStatus(req.valid.params.id, req.valid.body.status, {
    reason: req.valid.body.reason,
    changedBy: await adminName(req),
  });
  res.json({ order });
}

export async function patchOrderDelivery(req, res) {
  const order = await setUndelivered(req.valid.params.id, req.valid.body.deliveryStatus === "UNDELIVERED", {
    reason: req.valid.body.reason,
    changedBy: await adminName(req),
  });
  res.json({ order });
}

export async function removeOrder(req, res) {
  await deleteOrder(req.valid.params.id, {
    reason: req.valid.body.reason,
    deletedBy: await adminName(req),
  });
  res.json({ message: "Order deleted" });
}
